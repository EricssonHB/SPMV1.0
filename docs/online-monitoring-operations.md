# 在线监测模块运维说明

## 范围

本文覆盖在线监测报警模块当前已落地的运行面：

- 监测点配置、规则列表与试运行
- 设备运行台账、环境监测台账、视频与人员报警看板
- 定时巡检任务与执行记录
- 报警处置、隐患任务 Outbox 投递

## 启动顺序

1. 在 `server` 目录执行 `npm run dev` 启动 API。
2. 在 `nova-admin-main` 目录执行 `npm run dev` 启动前端。
3. 如需模拟数据，可调用 `POST /api/monitoring/telemetry/ingest/mock`。
4. 如需处理隐患任务投递，可调用 `POST /api/monitoring/integrations/outbox/process-next`。

## 日常检查

- 巡检任务页：查看任务状态、阈值和最近执行时间，必要时手动执行。
- 处置记录页：查看 `Outbox` 状态、重试次数和最后错误，必要时处理下一条。
- 报警台账页：优先核对 `ACTIVE` 告警、重复次数和最近发生时间。

## 故障定位

### 页面无数据

- 检查数据文件路径环境变量是否正确。
- 检查当前角色是否具备读取权限。
- 检查监测点是否启用且未被删除。

### 巡检任务无法触发

- 检查任务状态是否为 `ACTIVE`。
- 检查目标监测点是否有最新遥测值。
- 检查阈值配置是否符合预期。

### Outbox 一直失败

- 在处置记录页查看 `lastError`。
- 重新执行 `process-next` 观察状态是否转为 `SUCCEEDED` 或 `DEAD_LETTER`。

## 验证命令

```powershell
cd server
npm test -- inspection-flow.e2e-spec.ts hazard-task-outbox.e2e-spec.ts dashboards.e2e-spec.ts
npm run build

cd ..\nova-admin-main
npm run test
npm run lint
npm run build
```
