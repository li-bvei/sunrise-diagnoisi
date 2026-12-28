# sunrise-diagnoisi（SUNRISE 专业诊断前台）

每个新窗口先读本文件，再读 `STATUS.md`。做完一项工作就更新 `STATUS.md`。

## 必读顺序
1. `STATUS.md`
2. `docs/PROJECT_HANDOFF.md`（已做的产品决定不要擅自推翻，见其第 2 节）
3. `DEVELOPMENT.md`、`SUBDIRECTORY_DEPLOYMENT.md`

## 本地启动
- `npm --prefix frontend run dev -- --port 5190 --strictPort`（已配置 `.claude/launch.json`，名称 `sunrise-dev`）
- **启动前先看 5190 是否已经在运行**（控制台或别的窗口可能开着），在运行就直接用 `http://localhost:5190`，不要换端口再开一份。

## 部署
- 服务器目录示例：`/www/wwwroot/sunrise-diagnoisi`，线上路径 `/server/`
- 流程：**合并到 `main` 并推送 → 在 Mac 上执行 `bash scripts/deploy-from-mac.sh` → 浏览器强制刷新**
- **不要在服务器上构建**（包括 `scripts/deploy.sh`、`docker compose up --build`）：服务器内存只有 1.7GB，2026-12-26 因此整台没有响应，影响了同机的其他正式服务
- 部署会影响线上，AI 会话要先得到业主同意；只想检查就用 `--dry-run`（不上传、不切换）
- 只推分支不会部署；部署读的是 `origin/main`，看日志里的提交号是否等于预期
- 部署脚本会在服务器上 `git reset --hard`，服务器只做部署目标；配置写在服务器根目录 `.env`
- `VITE_BASE_PATH` 默认必须保持 `/server/`
- 宅建题库 API 需要服务器 `.env` 里的 `TAKKEN_DB_*` 和 `TAKKEN_ADMIN_TOKEN`（不要写进仓库）
- 服务器地址见 `ACCOUNTS.local.md`
