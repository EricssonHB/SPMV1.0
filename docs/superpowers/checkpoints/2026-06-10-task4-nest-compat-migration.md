---
status: in-progress
branch: unknown
timestamp: 2026-06-10T00:00:00+08:00
files_modified: []
---

## Working on: Task4 Nest compat migration

### Summary

当前正在按照 `docs/superpowers/plans/2026-06-09-online-monitoring-production.md` 执行在线监测报警模块开发计划，并已完成计划与现状代码的逐项对照。确认当前工程状态是：后端完成了 NestJS 基础脚手架、配置校验、Prisma 数据模型与 TimescaleDB migration，前端完成了 14 个监测页面路由和占位页面。

本次准备从 Task4 开始开发，即把现有兼容接口从旧的 `server/src/server.js` 迁移到 Nest 模块体系中，作为后续监测点、适配器、时序写入和规则引擎的真实后端入口。

### Decisions Made

- 以现有设计文档 `docs/superpowers/specs/2026-06-09-online-monitoring-production-design.md` 作为已批准的设计基线继续实施，不再额外输出阶段清单。
- Task4 的目标不是新增业务能力，而是完成后端入口统一，把 `/login`、`/updateToken`、`/safety/overview`、`/master-data/:entity` 等兼容接口迁入 Nest。
- 建议的实施方向已经明确：把 `server/src/server.js` 中的兼容逻辑迁入 Nest，并将 `server/package.json` 的默认开发入口切到 Nest，旧入口退场。
- 在开始改代码前，向用户确认了上述切换方向。用户没有反对迁移本身，只是临时离线。
- 后续实现必须按 TDD 进行，先补契约测试，再迁移实现。

### Remaining Work

1. 为 Task4 补充并收敛测试基线，覆盖 `/login`、`/updateToken`、`/safety/overview`、`/master-data/:entity` 的兼容契约。
2. 在 Nest 下新增 `auth` 与 `legacy-compat` 模块，迁移旧 `server.js` 的登录、概览和基础数据兼容逻辑。
3. 保持现有前端返回结构兼容，尤其是登录响应、分页结构、基础数据 CRUD 行为和状态切换接口。
4. 调整 `server/package.json` 启动脚本，使 `dev/start` 默认走 Nest 入口。
5. 运行 `server` 相关测试和构建，确认旧前端登录及基础数据页面不回归。
6. Task4 完成后，再进入 Task5-7，开始监测点、模拟适配器和时序数据链路实现。

### Notes

- 当前仓库里同时存在新的 Nest 入口 `server/src/main.ts`、`server/src/worker.ts`，以及旧的兼容 HTTP 服务 `server/src/server.js`。这就是 Task4 要消除的双入口状态。
- `git status` 在本次会话里未能返回仓库信息，报错为“not a git repository”。这更像当前工具会话环境问题，不影响后续在仓库内继续开发，但回来后最好先重新确认 git 根目录和工作树状态。
- 当前尚未开始任何代码修改，仓库源码还停留在分析阶段。
- 前端监测模块 API 文件 `nova-admin-main/src/service/api/monitoring.ts` 和类型文件 `nova-admin-main/src/typings/entities/monitoring.d.ts` 仍不存在，这是后续 Task16 之后继续补齐的事项，不属于当前 Task4 范围。
