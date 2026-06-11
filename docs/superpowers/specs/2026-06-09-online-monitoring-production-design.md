# 在线监测报警模块生产级设计

**日期**：2026-06-09  
**需求基线**：《安全生产管控系统需求规格说明书 V1.0》3.3 章节、`2026-06-08-online-monitoring-alarm-design.md`

## 1. 目标与范围

本设计将在线监测报警模块实现为可生产化演进、当前可使用模拟数据端到端运行的完整模块。系统采用 NestJS 模块化单体，支持 PostgreSQL、TimescaleDB、Redis、BullMQ 和 WebSocket。

本轮实现 PRD 详细章节明确列出的 14 个三级功能页面：

1. 产线监测看板
2. 设备实时监测
3. 定时巡检任务
4. 设备运行台账
5. 设备报警台账
6. 环境监测台账
7. 视频监测看板
8. 视频报警台账
9. 人员监测看板
10. 人员报警台账
11. 规则引擎
12. 监测点配置
13. 报警处置清单
14. 处置记录

PRD 功能汇总称“人员定位报警”包含 3 个三级功能，但详细章节仅定义 2 个。本轮以详细章节为准，不虚构第 3 个功能。

真实 MQTT、OPC UA、视频平台、UWB、蓝牙和 RFID 连接参数当前不可用。本轮实现稳定的适配器契约、配置入口与模拟适配器；未来接入真实系统时不得修改监测、规则、报警和处置领域逻辑。

## 2. 架构决策

### 2.1 总体架构

```text
MQTT / OPC UA / 视频平台 / 定位系统 / 模拟数据源
                         |
                    接入适配器
                         |
                 Monitoring Ingestion
                         |
          Redis 实时状态 + TimescaleDB 历史时序
                         |
               BullMQ Rule Evaluation Worker
                         |
                   统一报警事件中心
                    /            \
             WebSocket 推送      统一处置清单
                                      |
             隐患任务 Outbox / 应急响应 / 已知晓不处置
                                      |
                                  处置记录
```

### 2.2 部署单元

- `api`：NestJS HTTP API 与 WebSocket Gateway。
- `worker`：NestJS Application Context，运行 BullMQ 监测处理、规则计算、巡检调度与 Outbox 投递任务。
- `postgres`：业务数据与 TimescaleDB 时序数据。
- `redis`：BullMQ、实时监测点最新值、规则窗口状态、WebSocket 横向扩展预留。
- `web`：现有 Vue 3 管理端。

API 与 Worker 共享领域模块和 Prisma 数据模型，但独立进程部署。当前不拆微服务。

### 2.3 后端模块边界

| 模块 | 职责 |
| --- | --- |
| `AuthModule` | JWT 认证、RBAC 守卫、当前用户上下文 |
| `MonitoringPointModule` | 监测点配置、启停、逻辑删除、调试预览 |
| `IntegrationModule` | MQTT、OPC UA、视频、定位和模拟数据适配器 |
| `TelemetryModule` | 数据标准化、最新值缓存、时序数据写入、运行台账查询 |
| `RuleEngineModule` | 规则配置、版本、发布、复杂规则计算与恢复判断 |
| `AlarmModule` | 统一报警事件、各来源台账查询、去重与抑制 |
| `InspectionModule` | 定时巡检任务、调度、执行记录与异常转报警 |
| `DisposalModule` | 统一报警处置、处置记录、状态回写 |
| `HazardTaskIntegrationModule` | 生成隐患排查任务的端口、Outbox 和模拟实现 |
| `RealtimeModule` | WebSocket 房间、报警和监测数据推送 |
| `DashboardModule` | 产线、视频、人员看板聚合查询 |
| `AuditModule` | 配置与处置操作审计 |

## 3. 数据接入与实时数据流

### 3.1 统一适配器契约

所有接入适配器实现相同生命周期与数据输出契约：

```ts
interface MonitoringAdapter {
  readonly type: 'mock' | 'mqtt' | 'opcua' | 'video' | 'location'
  connect(config: AdapterConfig): Promise<void>
  disconnect(): Promise<void>
  health(): Promise<AdapterHealth>
  subscribe(handler: (message: RawMonitoringMessage) => Promise<void>): Promise<void>
}
```

原始消息统一标准化为：

```ts
interface NormalizedTelemetry {
  pointCode: string
  occurredAt: string
  value: number | string | boolean
  quality: 'good' | 'uncertain' | 'bad'
  sourceType: string
  sourceMessageId: string
  attributes: Record<string, unknown>
}
```

`sourceType + sourceMessageId` 作为接入幂等键。质量为 `bad` 的数据写入历史记录但不参与规则计算。

### 3.2 数据处理流程

1. 适配器接收原始消息并标准化。
2. 接入服务校验监测点映射和数据类型。
3. 写入 TimescaleDB `telemetry_samples` hypertable。
4. 更新 Redis 中监测点最新值与通讯状态。
5. 投递 `telemetry.evaluate` BullMQ 任务。
6. Worker 加载适用规则及窗口状态并进行计算。
7. 命中规则时创建或更新统一报警事件。
8. 通过 WebSocket 推送监测值、设备状态和报警事件。

## 4. 规则引擎

### 4.1 支持能力

- 阈值比较：`>`、`>=`、`<`、`<=`、`=`、`!=`、区间。
- 多条件组合：`AND`、`OR`、`NOT`，支持嵌套条件组。
- 持续时长：条件持续满足指定秒数后触发。
- 频次规则：滑动窗口内满足指定次数后触发。
- 变化率规则：单位时间内变化量或变化百分比。
- 跨监测点关联：同一规则引用多个监测点。
- 事件顺序：事件 A 在指定时间内发生后出现事件 B。
- 恢复阈值：使用独立恢复条件，避免临界值抖动。
- 去重：同一规则、对象、报警指纹在活动期内只保留一个活动报警。
- 抑制：维护窗口、静默时间段、父级报警存在时可抑制。
- 升级：报警持续未处置时按策略提升等级。

### 4.2 规则生命周期

`草稿 → 已发布 → 已停用`

已发布规则不可直接覆盖，编辑时创建新版本。发布操作校验监测点、条件树、输出信息和恢复条件。规则计算只读取已发布版本。

### 4.3 规则表达

规则条件使用受控 JSON AST，不允许执行用户输入脚本：

```json
{
  "type": "group",
  "operator": "AND",
  "children": [
    { "type": "comparison", "pointCode": "TEMP-R102", "operator": ">=", "value": 85 },
    { "type": "duration", "seconds": 30 }
  ]
}
```

## 5. 统一报警事件模型

所有设备、环境、视频和人员报警统一进入 `AlarmEvent`，通过 `sourceCategory` 区分来源。

核心字段：

- 事件码、报警指纹、来源类别、来源对象
- 报警类型、等级、标题、内容
- 首次发生时间、最后发生时间、恢复时间
- 当前状态、处置状态、确认状态
- 规则与规则版本
- 风险源、管控措施
- 位置层级、经纬度或平面坐标
- 快照、视频片段、轨迹等扩展数据
- 重复次数、抑制原因、升级记录

报警状态：

```text
ACTIVE → RECOVERED
ACTIVE / RECOVERED → DISPOSED
```

处置状态：

```text
PENDING → PROCESSING → COMPLETED
```

各类报警台账是统一报警事件的来源过滤视图，不分别保存重复报警主数据。

## 6. 报警处置与隐患任务接口

### 6.1 处置方式

- `CREATE_HAZARD_TASK`：生成隐患排查任务。
- `START_EMERGENCY_RESPONSE`：发起应急预案响应，当前使用集成端口和模拟实现。
- `ACKNOWLEDGE_ONLY`：已知晓不处置，必须填写原因。

每次处置操作在数据库事务中完成：

1. 校验报警状态和操作权限。
2. 创建不可变更的处置记录。
3. 更新报警处置状态、处置人和处置时间。
4. 若需外部集成，写入 Outbox 事件。
5. 提交事务后由 Worker 异步投递。

### 6.2 生成隐患排查任务集成端口

内部端口：

```ts
interface HazardInspectionTaskPort {
  createTask(command: CreateHazardInspectionTaskCommand): Promise<CreatedHazardTask>
}
```

预留 HTTP 契约：

```http
POST /integrations/hazard-inspection/tasks
Idempotency-Key: alarm-disposal:{disposalRecordId}
```

请求体包含报警事件、风险源、管控措施、责任区域、建议责任人、报警快照与整改期限。响应返回隐患任务 ID、任务编号和访问路径。

Outbox 状态为 `PENDING / PROCESSING / SUCCEEDED / FAILED / DEAD_LETTER`。采用指数退避重试；达到最大次数后进入死信状态并在处置记录页面显示。相同 `Idempotency-Key` 不得重复创建任务。

隐患模块未实现前，模拟端口生成稳定的模拟任务编号，并完整保留 Outbox 投递链路。

## 7. 数据模型

Prisma 管理业务表，TimescaleDB hypertable 由 SQL migration 创建。

主要实体：

- `MonitoringPoint`：监测点配置与映射。
- `AdapterConnection`：外部接入连接配置，不保存明文密钥。
- `TelemetrySample`：时序样本 hypertable。
- `DeviceRuntimeSession`：设备启停和运行区间。
- `InspectionTask`、`InspectionExecution`：巡检配置与执行记录。
- `AlarmRule`、`AlarmRuleVersion`：规则主数据与不可变版本。
- `AlarmEvent`、`AlarmOccurrence`：统一报警与重复发生记录。
- `AlarmDisposalRecord`：不可变处置记录。
- `IntegrationOutbox`：外部集成可靠投递。
- `VideoChannel`、`VideoAlarmSnapshot`：视频通道与报警快照。
- `PersonPositionSample`：人员定位时序数据 hypertable。
- `AuditLog`：关键配置和处置审计。

敏感连接配置只保存环境变量引用或密钥管理系统引用。

## 8. API 与实时事件

API 使用 `/api/monitoring` 前缀，统一分页、错误码和 DTO 校验。

主要 API 分组：

- `/dashboards/production-line`
- `/dashboards/video`
- `/dashboards/personnel`
- `/devices/realtime`
- `/device-runtime`
- `/inspection-tasks`
- `/monitoring-points`
- `/rules`
- `/alarms`
- `/alarms/device`
- `/alarms/environment`
- `/alarms/video`
- `/alarms/personnel`
- `/alarm-disposals`
- `/disposal-records`
- `/integrations/outbox`

WebSocket namespace：`/monitoring`

事件：

- `telemetry.updated`
- `device.status.changed`
- `alarm.created`
- `alarm.updated`
- `alarm.recovered`
- `alarm.disposed`
- `person.position.updated`

客户端按厂区、车间、工房、设备或报警来源加入房间，避免全量广播。

## 9. 前端页面设计

路由保留 PRD 二级模块层级，14 个三级页面使用独立组件，不再回退到通用基础数据 CRUD 页面。

### 9.1 产线在线监测

- **产线监测看板**：三级区域筛选、设备状态、工艺趋势、环境概览、报警分布、实时报警流和三维联动占位入口。
- **设备实时监测**：设备卡片列表与详情抽屉；详情含实时参数、趋势、仪表、报警日志和历史查询。
- **定时巡检任务**：任务列表、四段式配置、执行记录和手动执行。
- **设备运行台账**：运行区间列表、明细、趋势统计、报警联动与导出。
- **设备报警台账**：设备报警筛选、详情和统一处置跳转。
- **环境监测台账**：环境参数与报警列表、同区域同时段曲线对比、统一处置跳转。

### 9.2 视频智能分析及报警

- **视频监测看板**：模拟视频墙、实时报警流、类型统计、通道健康状态和回放占位。
- **视频报警台账**：截图缩略图、筛选、详情、模拟回放和三维定位占位。

### 9.3 人员定位报警

- **人员监测看板**：人员 KPI、位置热力图、类型分布、工房定员对比、处置率、到岗率和 SOS 告警条。
- **人员报警台账**：SOS 置顶、轨迹回放、筛选、批量已知晓不处置和统一处置跳转。

### 9.4 报警配置管理

- **规则引擎**：规则列表与四步骤编辑器，支持复杂条件树、测试规则、保存草稿、发布和停用。
- **监测点配置**：列表、映射编辑、启停、逻辑删除、模拟调试预览、批量导入导出入口。

### 9.5 报警信息处置

- **报警处置清单**：待处置/已处置 Tab，统一来源列表，三种处置方式，实时计数和高等级报警提示。
- **处置记录**：历史记录、投递状态、后续任务跳转、详情、统计与导出。

## 10. 权限与安全

角色最小集合：

- `SYSTEM_ADMIN`：接入连接、监测点和所有配置。
- `INTEGRATION_ENGINEER`：监测点、连接健康和调试预览。
- `SAFETY_MANAGER`：规则发布、报警处置和处置记录。
- `DUTY_OPERATOR`：查看监测、确认和按授权处置报警。
- `VIEWER`：只读看板和台账。

所有写操作执行 JWT 认证、RBAC 校验和审计记录。规则发布、批量处置、生成隐患任务和重试 Outbox 属于高风险操作，需要明确权限。API 不返回连接密钥。

## 11. 错误处理与可靠性

- DTO 校验错误返回稳定业务错误码。
- 接入消息使用幂等键防止重复写入。
- 报警创建使用数据库唯一约束防止并发重复。
- WebSocket 只作为实时体验增强，页面重连后通过 REST 补齐状态。
- Worker 任务设置有限重试、退避和死信记录。
- Outbox 保证报警处置事务与外部集成最终一致。
- Redis 不可用时 API 仍可查询历史数据，但实时接入、规则计算和推送进入降级状态。
- TimescaleDB 不可用时停止确认接入消息，避免数据静默丢失。

## 12. 测试策略

### 12.1 单元测试

- 规则 AST 校验和计算。
- 阈值、持续时长、频次、变化率、跨点关联、事件顺序。
- 恢复阈值、去重、抑制和升级。
- 报警状态与处置状态转换。
- 隐患任务命令映射与幂等键生成。

### 12.2 集成测试

- Prisma + PostgreSQL/TimescaleDB 数据写入和查询。
- Redis + BullMQ 任务处理。
- 模拟适配器到报警事件的端到端链路。
- 处置事务与 Outbox 投递。
- JWT、RBAC 与审计日志。

### 12.3 前端测试

- 14 个路由映射到正确页面，不允许回退厂区档案。
- 看板和台账加载、筛选与空状态。
- 规则编辑器构造合法 AST。
- 报警处置三种流程。
- WebSocket 更新与断线重连后的 REST 补偿。

### 12.4 验收场景

模拟源持续发送反应釜温度。温度在 30 秒内持续超过阈值后，规则引擎创建 1 级设备报警；报警出现在设备报警台账、实时报警流和统一处置清单。安全管理员选择“生成隐患排查任务”，系统创建处置记录、写入 Outbox、模拟生成隐患任务编号并回写处置记录。重复数据不得重复创建报警或隐患任务。

## 13. 实施分期

生产级完整模块按可独立验证的阶段实施：

1. 后端平台基础、容器环境、Prisma、TimescaleDB、Redis、BullMQ、认证和审计。
2. 监测点配置、适配器契约、模拟数据源、时序写入与 WebSocket。
3. 完整规则引擎、统一报警事件和各来源报警台账。
4. 统一报警处置、处置记录、隐患任务 Outbox 集成。
5. 巡检任务与设备运行台账。
6. 三类看板、设备实时监测、视频与人员模拟体验。
7. 全链路测试、性能验证、部署与运维文档。

每个阶段必须保留可运行软件和自动化测试，不以仅完成页面或接口占位作为完成标准。
