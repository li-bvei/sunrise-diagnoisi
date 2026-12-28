#!/usr/bin/env bash
#
# 在 Mac 上构建镜像，只把成品传到服务器并切换容器。服务器不跑构建。
#
# 用法（在 Mac 的仓库里执行，需要先打开 Docker Desktop）：
#   bash scripts/deploy-from-mac.sh                      # 部署 origin/main
#   bash scripts/deploy-from-mac.sh <分支|标签|提交号>     # 部署指定版本，也用于回退到旧提交
#   bash scripts/deploy-from-mac.sh --dry-run [版本]      # 只在 Mac 上构建和检查，不上传、不切换
#
# 为什么不在服务器上构建：服务器内存只有 1.7GB，还跑着别的正式服务，而前端构建峰值约 700～800MB。
# 2026-12-26 在服务器上构建时，整台机器的网站和 SSH 都失去响应，只能重启。
#
# 说明：
# - 只部署已经推送到 GitHub 的提交；本地没提交的改动不会被带上去。
# - 服务器地址读环境变量 DEPLOY_HOST，没有就读 ACCOUNTS.local.md 的「地址」一行（该文件不进仓库）。
# - 题库 API（takken-api）只在 server/ 或 docker-compose.yml 有变化时才一起更新。
# - 新容器健康检查不通过时，自动换回原来的镜像和代码。

set -euo pipefail

SERVER_DIR="${DEPLOY_DIR:-/www/wwwroot/sunrise-diagnoisi}"
SITE="${DEPLOY_SITE:-https://www.sunrise-nskt.com}"
IMAGE_PREFIX="$(basename "${SERVER_DIR}")" # Compose 项目名（默认取目录名），镜像名是 <项目名>-<服务名>

die() { echo "!! $*" >&2; exit 1; }

DRY_RUN=0
if [ "${1:-}" = "--dry-run" ]; then DRY_RUN=1; shift; fi
REF="${1:-main}"

[ "$(uname -s)" = "Darwin" ] || die "这个脚本要在 Mac 上执行，不要在服务器上执行。"
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
docker info >/dev/null 2>&1 || die "Docker 没有运行，请先打开 Docker Desktop。"

HOST="${DEPLOY_HOST:-}"
if [ -z "${HOST}" ] && [ -f ACCOUNTS.local.md ]; then
  # 这一行的标题里本身有「user@host」字样，要排除
  HOST="$(grep '^- 地址' ACCOUNTS.local.md | grep -oE '[A-Za-z0-9._-]+@[A-Za-z0-9.-]+' | grep -vx 'user@host' | head -n1 || true)"
fi
[ -n "${HOST}" ] || die "不知道服务器地址：请在 ACCOUNTS.local.md 的「地址」一行填 user@host，或设置 DEPLOY_HOST。"
remote() { ssh -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o LogLevel=ERROR "${HOST}" "$@"; }

# 1. 确定要部署的提交
git fetch --quiet --prune origin
# 分支名以 GitHub 上的为准；HEAD 除外，否则 origin/HEAD 会悄悄变成远端的默认分支
COMMIT=""
[ "${REF}" = "HEAD" ] || COMMIT="$(git rev-parse --verify --quiet "refs/remotes/origin/${REF}^{commit}" || true)"
[ -n "${COMMIT}" ] || COMMIT="$(git rev-parse --verify --quiet "${REF}^{commit}" || true)"
[ -n "${COMMIT}" ] || die "找不到版本：${REF}"
[ -n "$(git branch -r --contains "${COMMIT}")" ] || die "提交 ${COMMIT} 还没推送到 GitHub，请先推送。"
SHORT="$(git rev-parse --short=7 "${COMMIT}")"
git --no-pager log -1 --format='==> 要部署：%h %s (%ci)' "${COMMIT}"
[ -z "$(git status --porcelain)" ] || echo "    注意：本地有未提交的改动，这次不会部署它们。"

# 2. 读取服务器现状（只读）
INFO="$(remote "cd '${SERVER_DIR}' && git rev-parse HEAD && uname -m \
  && { docker image inspect ${IMAGE_PREFIX}-takken-api:latest >/dev/null 2>&1 && echo api-ok || echo api-missing; } \
  && { grep -E '^VITE_BASE_PATH=' .env || true; }")" || die "连不上服务器，或服务器上没有 ${SERVER_DIR}。"
OLD_COMMIT="$(echo "${INFO}" | sed -n 1p)"
ARCH="$(echo "${INFO}" | sed -n 2p)"
API_STATE="$(echo "${INFO}" | sed -n 3p)"
# 与服务器根目录 .env 保持一致；没写就是默认的 /server/
BASE_PATH="$(echo "${INFO}" | sed -n '4,$p' | tail -n1 | cut -d= -f2- | tr -d "\"' ")"
BASE_PATH="/$(echo "${BASE_PATH:-/server/}" | sed 's#^/*##; s#/*$##')/" # /app 和 /app/ 都写成 /app/
[ "${BASE_PATH}" != "//" ] || BASE_PATH="/"
case "${ARCH}" in
  x86_64) PLATFORM="linux/amd64" ;;
  aarch64 | arm64) PLATFORM="linux/arm64" ;;
  *) die "不认识的服务器架构：${ARCH}" ;;
esac

SERVICES="web"
if [ "${API_STATE}" != "api-ok" ] || ! git cat-file -e "${OLD_COMMIT}" 2>/dev/null \
  || ! git diff --quiet "${OLD_COMMIT}" "${COMMIT}" -- server docker-compose.yml; then
  SERVICES="takken-api web"
fi
echo "==> 服务器当前代码：$(echo "${OLD_COMMIT}" | cut -c1-7)；访问路径：${BASE_PATH}；要更新的容器：${SERVICES}"

# 3. 在 Mac 上用这个提交的干净代码构建
TMP="$(mktemp -d)"
TEST_CONTAINER="sunrise-deploy-check-$$"
IMAGES=""
cleanup() {
  docker rm -f "${TEST_CONTAINER}" >/dev/null 2>&1 || true
  # shellcheck disable=SC2086
  [ -z "${IMAGES}" ] || docker rmi ${IMAGES} >/dev/null 2>&1 || true
  rm -rf "${TMP}"
}
trap cleanup EXIT
git archive "${COMMIT}" | tar -x -C "${TMP}"

build() { # build <服务名> <构建目录> <Dockerfile> [其他参数]
  local service="$1" context="$2" dockerfile="$3"
  shift 3
  echo "==> 构建 ${service}（${PLATFORM}）..."
  if ! docker buildx build --progress=plain --platform "${PLATFORM}" --provenance=false --load \
    -t "${IMAGE_PREFIX}-${service}:${SHORT}" -f "${dockerfile}" "$@" "${context}" >"${TMP}/build.log" 2>&1; then
    tail -n 40 "${TMP}/build.log" >&2
    die "构建失败，服务器没有任何改动。"
  fi
}
for service in ${SERVICES}; do
  case "${service}" in
    web) build web "${TMP}" "${TMP}/frontend/Dockerfile" --build-arg "VITE_BASE_PATH=${BASE_PATH}" ;;
    takken-api) build takken-api "${TMP}/server" "${TMP}/server/Dockerfile" ;;
  esac
  IMAGES="${IMAGES} ${IMAGE_PREFIX}-${service}:${SHORT}"
done

# 4. 上传前先在本机试运行网页容器
docker run -d --name "${TEST_CONTAINER}" --platform "${PLATFORM}" -p 127.0.0.1::80 "${IMAGE_PREFIX}-web:${SHORT}" >/dev/null
TEST_URL="http://$(docker port "${TEST_CONTAINER}" 80 | head -n1)"
curl -fsS --retry 10 --retry-delay 1 --retry-all-errors -m 5 -o /dev/null "${TEST_URL}/healthz" 2>/dev/null || die "镜像在本机启动失败，服务器没有任何改动。"
ENTRY_JS="$(curl -fsS -m 5 "${TEST_URL}/" | grep -oE "\"${BASE_PATH}assets/index-[^\"]+\.js\"" | tr -d '"' | head -n1 || true)"
[ -n "${ENTRY_JS}" ] || die "网页里的资源路径不是 ${BASE_PATH}assets/，上线会白屏。服务器没有任何改动。"
echo "==> 本机检查通过：${ENTRY_JS}"

if [ "${DRY_RUN}" = 1 ]; then
  echo "==> --dry-run：到此为止，没有上传，也没有切换。"
  exit 0
fi

# 5. 上传镜像（此时线上还是旧版）
echo "==> 上传镜像..."
# shellcheck disable=SC2086
docker save --platform "${PLATFORM}" ${IMAGES} | gzip -1 | remote 'gunzip | docker load' || die "上传失败，线上仍是旧版。"

# 6. 切换容器；失败自动换回
echo "==> 切换容器..."
# shellcheck disable=SC2086
remote bash -s -- "${SERVER_DIR}" "${COMMIT}" "${SHORT}" "${IMAGE_PREFIX}" ${SERVICES} <<'REMOTE' || die "部署没有成功，请看上面的输出。"
set -euo pipefail
DIR="$1" COMMIT="$2" SHORT="$3" PREFIX="$4"
shift 4
SERVICES="$*"
cd "${DIR}"
OLD_COMMIT="$(git rev-parse HEAD)"

# 服务器上被跟踪的文件如有改动，先存成补丁（下面的 reset --hard 会还原它们）
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  mkdir -p .deploy-backups
  PATCH=".deploy-backups/local-changes-$(date +%Y%m%d-%H%M%S).patch"
  git diff HEAD >"${PATCH}"
  echo "!! 服务器上有未提交的改动，会被还原，已备份为 ${PATCH}" >&2
fi
git fetch --quiet --prune origin </dev/null
git reset --quiet --hard "${COMMIT}"

restore_code() { git reset --quiet --hard "${OLD_COMMIT}"; }
abort() { # 容器还没换时出错：还原代码，去掉刚上传的镜像
  local service
  trap - ERR
  restore_code
  for service in ${SERVICES}; do docker rmi "${PREFIX}-${service}:${SHORT}" >/dev/null 2>&1 || true; done
  echo "!! $*，线上仍是旧版" >&2
  exit 1
}
# .env 缺少数据库变量时，compose 会在这里报错
docker compose config -q </dev/null || abort "配置检查没通过"
SOCKET="$(grep -E '^TAKKEN_DB_SOCKET=' .env | tail -n1 | cut -d= -f2- || true)"
SOCKET="${SOCKET:-/tmp/mysql.sock}"
[ -S "${SOCKET}" ] || abort "找不到 MySQL socket：${SOCKET}（可在 .env 写 TAKKEN_DB_SOCKET=<路径>）"

# 正在用的镜像留作 previous，新镜像设为 latest
trap 'abort "切换前出错"' ERR
ROLLBACK="" OLDER="" NEW_IDS=""
for service in ${SERVICES}; do
  repo="${PREFIX}-${service}"
  new="$(docker image inspect -f '{{.Id}}' "${repo}:${SHORT}")"
  container="$(docker compose ps -a -q "${service}" </dev/null)"
  current=""
  [ -z "${container}" ] || current="$(docker inspect -f '{{.Image}}' "${container}")"
  if [ -n "${current}" ] && [ "${current}" != "${new}" ]; then
    ROLLBACK="${ROLLBACK} ${service}=${current}"
    older="$(docker image inspect -f '{{.Id}}' "${repo}:previous" 2>/dev/null || true)"
    [ -z "${older}" ] || OLDER="${OLDER} ${service}=${older}"
    docker tag "${current}" "${repo}:previous"
  fi
  NEW_IDS="${NEW_IDS} ${new}"
  docker tag "${new}" "${repo}:latest"
  docker rmi "${repo}:${SHORT}" >/dev/null # 只去掉临时标签，镜像还在 latest 名下
done
trap - ERR

start_and_wait() {
  local service status
  # shellcheck disable=SC2086
  docker compose up -d --no-build --no-deps ${SERVICES} </dev/null || return 1
  for service in ${SERVICES}; do
    status=""
    for _ in $(seq 1 25); do
      status="$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -a -q "${service}" </dev/null)" 2>/dev/null || true)"
      [ "${status}" != "healthy" ] || break
      sleep 2
    done
    echo "==> ${service}：${status:-没有启动}"
    [ "${status}" = "healthy" ] || return 1
  done
}

# 只清理本项目的镜像：没有任何标签、也没有容器在用时才会删掉
drop_untagged() {
  local id
  for id in "$@"; do
    if [ "$(docker image inspect -f '{{len .RepoTags}}' "${id}" 2>/dev/null || echo 1)" = 0 ]; then
      docker image rm "${id}" >/dev/null 2>&1 || true
    fi
  done
}

if ! start_and_wait; then
  # shellcheck disable=SC2086
  docker compose logs --tail=40 ${SERVICES} </dev/null >&2 || true
  [ -n "${ROLLBACK}" ] || { echo "!! 新容器没有通过健康检查，也没有旧镜像可换回" >&2; exit 1; }
  echo "!! 新容器没有通过健康检查，正在换回旧版..." >&2
  for item in ${ROLLBACK}; do docker tag "${item#*=}" "${PREFIX}-${item%%=*}:latest"; done
  for item in ${OLDER}; do docker tag "${item#*=}" "${PREFIX}-${item%%=*}:previous"; done
  restore_code
  if start_and_wait; then echo "!! 已换回旧版" >&2; else echo "!! 换回旧版后仍不正常，请马上检查服务器" >&2; fi
  # shellcheck disable=SC2086
  drop_untagged ${NEW_IDS}
  exit 1
fi

for item in ${OLDER}; do drop_untagged "${item#*=}"; done
git --no-pager log -1 --format='==> 服务器当前提交：%h %s'
REMOTE

# 7. 从外部确认线上已经是新版
LIVE_JS=""
for _ in 1 2 3 4 5; do
  LIVE_JS="$(curl -fsS -m 10 "${SITE}${BASE_PATH}" 2>/dev/null | grep -oE "\"${BASE_PATH}assets/index-[^\"]+\.js\"" | tr -d '"' | head -n1 || true)"
  [ "${LIVE_JS}" != "${ENTRY_JS}" ] || break
  sleep 2
done
[ "${LIVE_JS}" = "${ENTRY_JS}" ] || die "容器已切换，但 ${SITE}${BASE_PATH} 返回的不是新版（${LIVE_JS:-没有响应}），请检查。"
curl -fsS -m 10 --retry 3 --retry-delay 2 --retry-all-errors -o /dev/null "${SITE}${BASE_PATH}api/health" 2>/dev/null || die "网页已是新版，但题库接口没有响应，请检查。"
echo "==> 部署完成：${SHORT} 已上线。请在浏览器强制刷新（Cmd+Shift+R）。"
