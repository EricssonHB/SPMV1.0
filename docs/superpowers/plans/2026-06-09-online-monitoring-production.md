# 在线监测报警模块生产级实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有安全生产管控平台中交付可使用模拟源端到端运行、可接入真实工业数据源的在线监测报警模块，覆盖 PRD 明确定义的 14 个页面和统一报警处置闭环。

**Architecture:** 后端采用 NestJS 模块化单体，API 与 BullMQ Worker 独立进程；Prisma 管理 PostgreSQL 业务数据，SQL migration 创建 TimescaleDB hypertable，Redis 保存实时状态并承载 BullMQ。前端保留 Vue 3 + Naive UI 技术栈，为 14 个三级功能建立独立路由与页面。

**Tech Stack:** NestJS、Prisma、PostgreSQL、TimescaleDB、Redis、BullMQ、Socket.IO、Vitest/Jest、Vue 3、TypeScript、Naive UI、Alova、ECharts

---

## 文件结构

### 后端

```text
server/
├── docker-compose.yml
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── src/
│   ├── main.ts
│   ├── worker.ts
│   ├── app.module.ts
│   ├── common/
│   ├── auth/
│   ├── monitoring-points/
│   ├── integrations/
│   ├── telemetry/
│   ├── rule-engine/
│   ├── alarms/
│   ├── inspections/
│   ├── disposals/
│   ├── hazard-task-integration/
│   ├── realtime/
│   ├── dashboards/
│   └── audit/
└── test/
```

### 前端

```text
nova-admin-main/src/
├── service/api/monitoring.ts
├── typings/entities/monitoring.d.ts
└── views/monitoring/
    ├── components/
    ├── production-line/
    ├── video/
    ├── personnel/
    ├── configuration/
    └── disposal/
```

## 里程碑 1：平台基础与兼容迁移

### Task 1：建立 NestJS 应用与测试基线

**Files:**
- Modify: `server/package.json`
- Create: `server/tsconfig.json`
- Create: `server/tsconfig.build.json`
- Create: `server/jest.config.ts`
- Create: `server/src/main.ts`
- Create: `server/src/worker.ts`
- Create: `server/src/app.module.ts`
- Test: `server/src/app.module.spec.ts`

- [ ] 安装 NestJS、Prisma、BullMQ、Redis、Socket.IO、验证和测试依赖。
- [ ] 先编写应用模块装配测试，并运行确认因模块不存在而失败。
- [ ] 创建最小 NestJS API 与 Worker 启动入口，使测试通过。
- [ ] 增加 `/health` 健康检查并验证 API 可启动。
- [ ] 运行 `npm test`、`npm run build`。

### Task 2：建立本地基础设施与配置校验

**Files:**
- Create: `server/docker-compose.yml`
- Create: `server/.env.example`
- Create: `server/src/common/config/env.validation.ts`
- Create: `server/src/common/config/config.module.ts`
- Test: `server/src/common/config/env.validation.spec.ts`

- [ ] 编写环境变量校验失败测试，覆盖数据库、Redis、JWT 和模拟源开关。
- [ ] 使用 TimescaleDB PostgreSQL 镜像与 Redis 创建本地 Compose。
- [ ] 实现配置校验并使测试通过。
- [ ] 启动容器并验证 PostgreSQL、TimescaleDB、Redis 健康状态。

### Task 3：建立 Prisma 数据模型与 TimescaleDB migration

**Files:**
- Create: `server/prisma/schema.prisma`
- Create: `server/prisma/migrations/*/migration.sql`
- Create: `server/src/common/prisma/prisma.module.ts`
- Create: `server/src/common/prisma/prisma.service.ts`
- Test: `server/test/prisma-schema.e2e-spec.ts`

- [ ] 编写数据模型集成测试，验证监测点、规则版本、报警、处置和 Outbox 关系。
- [ ] 定义设计规格第 7 章全部实体、枚举、唯一约束和索引。
- [ ] 在 SQL migration 中启用 TimescaleDB，并创建 `telemetry_samples`、`person_position_samples` hypertable。
- [ ] 运行 migration、seed 和集成测试。

### Task 4：迁移现有登录与基础数据兼容接口

**Files:**
- Create: `server/src/auth/*`
- Create: `server/src/legacy-compat/*`
- Test: `server/test/legacy-compat.e2e-spec.ts`

- [ ] 编写现有 `/login`、`/updateToken`、`/safety/overview`、`/master-data/:entity` 契约测试。
- [ ] 实现 JWT 登录与开发种子用户，保持现有前端响应结构。
- [ ] 将现有基础数据接口封装为兼容模块，迁移期间保留 JSON 数据读写。
- [ ] 验证现有前端登录和基础数据页面不回归。

## 里程碑 2：监测点、接入适配器与实时数据

### Task 5：实现监测点配置领域

**Files:**
- Create: `server/src/monitoring-points/*`
- Test: `server/src/monitoring-points/monitoring-points.service.spec.ts`
- Test: `server/test/monitoring-points.e2e-spec.ts`

- [ ] 测试监测点编号唯一、启停、逻辑删除和删除后不可参与规则。
- [ ] 实现监测点 CRUD、分页筛选、批量导入导出接口占位与调试预览。
- [ ] 增加 RBAC 和审计日志。
- [ ] 验证接口和权限测试。

### Task 6：实现统一适配器契约与模拟源

**Files:**
- Create: `server/src/integrations/contracts/*`
- Create: `server/src/integrations/adapters/mock/*`
- Create: `server/src/integrations/adapters/mqtt/*`
- Create: `server/src/integrations/adapters/opcua/*`
- Create: `server/src/integrations/adapters/video/*`
- Create: `server/src/integrations/adapters/location/*`
- Test: `server/src/integrations/adapters/mock/mock.adapter.spec.ts`

- [ ] 测试模拟适配器产生可重复、带幂等消息 ID 的标准化数据。
- [ ] 实现适配器接口、注册表、健康检查和模拟源。
- [ ] 为真实适配器实现配置校验和未配置状态，不建立现场连接。
- [ ] 验证适配器可替换且领域模块不依赖具体协议。

### Task 7：实现时序写入、最新值缓存与 WebSocket

**Files:**
- Create: `server/src/telemetry/*`
- Create: `server/src/realtime/*`
- Test: `server/src/telemetry/telemetry.service.spec.ts`
- Test: `server/test/telemetry-flow.e2e-spec.ts`

- [ ] 测试重复源消息只写入一次，坏质量数据不进入规则队列。
- [ ] 实现标准化、TimescaleDB 写入、Redis 最新值和通讯状态。
- [ ] 实现按区域和设备房间推送 `telemetry.updated`。
- [ ] 验证模拟源到 REST 查询与 WebSocket 推送的端到端链路。

## 里程碑 3：复杂规则引擎与统一报警

### Task 8：实现受控规则 AST 与验证器

**Files:**
- Create: `server/src/rule-engine/domain/rule-ast.ts`
- Create: `server/src/rule-engine/domain/rule-validator.ts`
- Test: `server/src/rule-engine/domain/rule-validator.spec.ts`

- [ ] 为比较、嵌套逻辑、持续时间、频次、变化率、跨点关联和事件顺序编写失败测试。
- [ ] 实现 AST 类型和递归验证器，拒绝脚本与未知操作符。
- [ ] 验证所有规则类型和非法输入。

### Task 9：实现规则计算与窗口状态

**Files:**
- Create: `server/src/rule-engine/domain/rule-evaluator.ts`
- Create: `server/src/rule-engine/rule-evaluation.processor.ts`
- Test: `server/src/rule-engine/domain/rule-evaluator.spec.ts`

- [ ] 分别为阈值、多条件、持续时间、频次、变化率、跨点和事件顺序编写测试。
- [ ] 实现纯函数规则计算器。
- [ ] 使用 Redis 保存窗口和事件顺序状态。
- [ ] 实现恢复阈值和维护窗口抑制。
- [ ] 运行完整规则单元测试。

### Task 10：实现规则版本与发布流程

**Files:**
- Create: `server/src/rule-engine/rules.controller.ts`
- Create: `server/src/rule-engine/rules.service.ts`
- Test: `server/test/rules.e2e-spec.ts`

- [ ] 测试草稿、发布、新版本和停用状态转换。
- [ ] 实现规则 CRUD、测试运行、发布与停用。
- [ ] 确保已发布版本不可修改。
- [ ] 验证 RBAC、审计和接口测试。

### Task 11：实现统一报警事件中心

**Files:**
- Create: `server/src/alarms/*`
- Test: `server/src/alarms/alarm.service.spec.ts`
- Test: `server/test/alarm-flow.e2e-spec.ts`

- [ ] 测试报警指纹去重、重复计数、恢复、升级和抑制。
- [ ] 实现统一 `AlarmEvent` 创建与状态机。
- [ ] 实现设备、环境、视频、人员来源过滤查询。
- [ ] 推送 `alarm.created/updated/recovered`。
- [ ] 验证模拟源触发规则后只生成一个活动报警。

## 里程碑 4：报警处置与隐患任务集成

### Task 12：实现统一报警处置

**Files:**
- Create: `server/src/disposals/*`
- Test: `server/src/disposals/disposal.service.spec.ts`
- Test: `server/test/disposal.e2e-spec.ts`

- [ ] 测试三种处置方式、权限、必填原因和重复处置冲突。
- [ ] 在单一数据库事务中创建不可变处置记录并回写报警状态。
- [ ] 实现待处置/已处置列表与处置记录查询。
- [ ] 推送 `alarm.disposed` 并验证审计日志。

### Task 13：实现隐患任务 Port 与 Outbox

**Files:**
- Create: `server/src/hazard-task-integration/*`
- Test: `server/src/hazard-task-integration/hazard-task-outbox.processor.spec.ts`
- Test: `server/test/hazard-task-outbox.e2e-spec.ts`

- [ ] 测试 `CREATE_HAZARD_TASK` 处置与 Outbox 在同一事务创建。
- [ ] 定义 `HazardInspectionTaskPort` 和稳定 HTTP 契约。
- [ ] 实现模拟端口、幂等键、指数退避、最大重试和死信状态。
- [ ] 回写隐患任务 ID、编号和访问路径。
- [ ] 验证重复投递不重复创建任务。

## 里程碑 5：巡检、运行台账与聚合看板

### Task 14：实现定时巡检与异常报警

**Files:**
- Create: `server/src/inspections/*`
- Test: `server/src/inspections/inspection.processor.spec.ts`
- Test: `server/test/inspection-flow.e2e-spec.ts`

- [ ] 测试周期调度、手动执行、记录生成和异常转报警。
- [ ] 实现四段式巡检任务配置和 BullMQ 调度。
- [ ] 实现执行记录与异常报告。
- [ ] 验证异常进入统一报警中心。

### Task 15：实现设备运行台账与看板聚合 API

**Files:**
- Create: `server/src/dashboards/*`
- Create: `server/src/telemetry/device-runtime.service.ts`
- Test: `server/test/dashboards.e2e-spec.ts`

- [ ] 测试设备运行区间、参数统计和三级区域筛选。
- [ ] 实现设备运行台账与趋势查询。
- [ ] 实现产线、视频和人员看板聚合 API。
- [ ] 验证统计口径与报警处置数据一致。

## 里程碑 6：前端 14 页面

### Task 16：建立前端监测类型、服务与正确路由树

**Files:**
- Modify: `nova-admin-main/src/router/routes.static.ts`
- Create: `nova-admin-main/src/service/api/monitoring.ts`
- Create: `nova-admin-main/src/typings/entities/monitoring.d.ts`
- Create: `nova-admin-main/src/views/monitoring/components/*`
- Test: `nova-admin-main/src/router/routes.static.spec.ts`

- [ ] 增加前端 Vitest 配置并编写路由映射测试。
- [ ] 将在线监测菜单替换为 5 个二级目录、14 个三级页面。
- [ ] 建立统一 API、状态标签、筛选、台账和实时连接组件。
- [ ] 验证任何监测路由都不会回退到厂区档案。

### Task 17：实现产线在线监测 6 页面

**Files:**
- Create: `nova-admin-main/src/views/monitoring/production-line/*`
- Test: `nova-admin-main/src/views/monitoring/production-line/*.spec.ts`

- [ ] 实现产线看板、设备实时监测、巡检任务、运行台账、设备报警和环境台账。
- [ ] 覆盖三级区域筛选、趋势、详情、导出入口和统一处置跳转。
- [ ] 验证实时更新、空状态、加载失败和权限状态。

### Task 18：实现视频与人员报警 4 页面

**Files:**
- Create: `nova-admin-main/src/views/monitoring/video/*`
- Create: `nova-admin-main/src/views/monitoring/personnel/*`
- Test: `nova-admin-main/src/views/monitoring/video/*.spec.ts`
- Test: `nova-admin-main/src/views/monitoring/personnel/*.spec.ts`

- [ ] 实现模拟视频墙、视频报警台账、人员看板和人员报警台账。
- [ ] 实现截图、模拟回放、热力图、轨迹、SOS 置顶和批量已知晓。
- [ ] 验证报警处置跳转和筛选参数。

### Task 19：实现规则引擎与监测点配置 2 页面

**Files:**
- Create: `nova-admin-main/src/views/monitoring/configuration/*`
- Test: `nova-admin-main/src/views/monitoring/configuration/*.spec.ts`

- [ ] 实现规则列表、四步骤编辑器和嵌套条件构造器。
- [ ] 实现监测点 CRUD、启停、逻辑删除和调试预览。
- [ ] 验证前端生成的 AST 可通过后端校验。

### Task 20：实现报警处置与处置记录 2 页面

**Files:**
- Create: `nova-admin-main/src/views/monitoring/disposal/*`
- Test: `nova-admin-main/src/views/monitoring/disposal/*.spec.ts`

- [ ] 实现待处置/已处置清单和三种处置弹窗。
- [ ] 实现处置记录、Outbox 状态、重试入口和后续任务跳转。
- [ ] 验证生成隐患任务成功、重试和死信展示。

## 里程碑 7：验证与交付

### Task 21：全链路验收、性能与运维文档

**Files:**
- Create: `server/test/online-monitoring-acceptance.e2e-spec.ts`
- Create: `docs/online-monitoring-operations.md`
- Modify: `docs/architecture.md`

- [ ] 编写规格第 12.4 节完整验收场景并先确认失败。
- [ ] 启动基础设施、API、Worker、模拟源和前端。
- [ ] 验证温度持续超限只产生一个报警，处置后只产生一个隐患任务。
- [ ] 执行后端测试、前端测试、Lint、类型检查和构建。
- [ ] 进行监测写入、规则计算和报警查询基础性能验证。
- [ ] 更新架构、环境变量、启动、故障恢复和真实适配器接入文档。

## 每阶段验证命令

```powershell
cd server
npm test
npm run test:e2e
npm run build

cd ..\nova-admin-main
npm run test
npm run lint
npm run build
```

## 完成标准

- 14 个页面均对应独立路由与页面职责。
- 模拟数据源可持续产生设备、环境、视频和人员数据。
- 复杂规则可触发、恢复、去重、抑制和升级报警。
- 四类报警统一进入处置清单。
- 生成隐患排查任务通过 Outbox 幂等投递并可追踪。
- API、Worker 和前端均有自动化测试并通过构建。
- 真实适配器只需补充连接参数和协议实现，不改领域代码。
