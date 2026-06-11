# 安全生产管控系统架构说明

## 当前范围

当前仓库覆盖安全生产管控系统首版的两大层面：

- `nova-admin-main`：Vue 3 + TypeScript + Vite 的管理端前端。
- `server`：NestJS API，当前以文件型存储模拟领域数据和集成状态。

在线监测报警模块已经打通从监测点、遥测写入、规则计算、统一报警、报警处置到隐患任务 Outbox 的主链路，并提供 14 个对应前端页面。

## 前端架构

- 技术栈：Vue 3、TypeScript、Naive UI、Alova、Vite。
- 路由：静态路由，在线监测模块位于 `src/router/routes.static.ts`。
- API 访问：统一通过 `src/service/http` 封装；在线监测模块集中在 `src/service/api/monitoring.ts`。
- 页面组织：
  - `views/monitoring/production-line`：产线看板、实时台账、巡检、运行台账、设备报警、环境台账。
  - `views/monitoring/video`：视频看板、视频报警台账。
  - `views/monitoring/personnel`：人员看板、人员报警台账。
  - `views/monitoring/configuration`：规则引擎、监测点配置。
  - `views/monitoring/disposal`：报警处置清单、处置记录。

## 后端架构

- 技术栈：NestJS。
- 当前存储形态：JSON 文件型仓储，按模块拆分数据文件。
- API 风格：REST，统一返回 `{ code, message, data }`。

当前在线监测相关模块：

- `monitoring-points`：监测点 CRUD、启停、预览、导入导出占位。
- `integrations`：适配器契约与 mock 适配器。
- `telemetry`：遥测写入、最新值缓存、运行台账查询。
- `rule-engine`：规则定义、草稿/发布、新版本、试运行。
- `alarms`：统一报警中心，支持创建、去重、恢复、升级。
- `inspections`：巡检任务列表、到期触发、手动执行、执行记录。
- `disposals`：报警处置动作、待处理/已完成记录。
- `hazard-task-integration`：Outbox 记录、投递处理、幂等回写。
- `dashboards`：产线、视频、人员看板聚合接口。
- `realtime`：内存态实时事件通道读取。

## 在线监测主链路

1. 监测点定义数据采集边界。
2. 遥测写入后更新最新值，并生成运行台账视图。
3. 已发布规则根据遥测进行计算，驱动统一报警中心。
4. 巡检任务读取最新值，触发正常/异常执行结果，并将异常并入统一报警中心。
5. 报警处置根据动作生成处置记录；如选择生成隐患任务，则写入 Outbox。
6. Outbox 处理器投递隐患任务，并回写处置记录与报警状态。

## 当前约束

- 文件型存储适合开发和验收，不适合高并发生产环境。
- `realtime` 当前为进程内事件通道，不是持久化消息系统。
- 视频、人员看板当前以报警聚合为主，未接入真实视频流或定位轨迹。
- 规则引擎和监测点配置页当前优先覆盖读、试运行和基础操作，复杂编辑器能力可继续迭代。

## 后续演进方向

- 将文件型仓储替换为 PostgreSQL / TimescaleDB。
- 将进程内实时通道替换为 Redis / 消息队列。
- 为规则配置和监测点配置补齐更完整的表单编辑体验。
- 扩充端到端验收用例，覆盖前后端联调路径。
