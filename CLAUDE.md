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
- 流程：**合并到 `main` → 服务器执行 `bash scripts/deploy.sh` → 浏览器强制刷新**
- 只推分支不会部署；部署读的是 `origin/main`，看日志里的提交号是否等于预期
- `deploy.sh` 会 `git reset --hard`，服务器只做部署目标；配置写在服务器根目录 `.env`
- `VITE_BASE_PATH` 默认必须保持 `/server/`
- 宅建题库 API 需要服务器 `.env` 里的 `TAKKEN_DB_*` 和 `TAKKEN_ADMIN_TOKEN`（不要写进仓库）
- 服务器地址见 `ACCOUNTS.local.md`
