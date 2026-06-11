# 在线监测测试数据与设备档案关联设计

**日期**：2026-06-11

**目标**

在现有在线监测报警模块中补齐一套可联调的测试数据能力，使前端可以：
- 一键初始化设备监测联调底座
- 按设备或按场景持续推送实时数据与报警
- 在设备实时监测、运行台账、设备报警台账中直接看到基础数据 `equipment` 设备档案信息

本次设计明确以基础数据中的 `equipment` 作为唯一设备主数据来源，不新增第二份设备主档。

---

## 1. 范围与非目标

### 1.1 范围

- 新增在线监测测试数据接口，统一挂载在 `/api/monitoring/testing/*`
- 复用现有 `telemetry -> rule-engine -> alarms -> realtime` 主链路
- 为设备档案自动生成监测点绑定与测试遥测快照
- 为设备实时监测、运行台账、设备报警台账补齐设备档案字段
- 支持一键初始化和按场景增量推送两类联调入口

### 1.2 非目标

- 不改造基础数据 `equipment` 的原始数据结构
- 不引入独立的 mock 设备主数据存储
- 不为正式业务接口混入测试专用参数
- 不新增复杂的前端联调后台页面；优先让现有页面直接受益

---

## 2. 现状

当前后端已经具备以下能力：

- `telemetry`：接收遥测、保存最新值、驱动规则计算
- `rule-engine`：按监测点执行已发布规则
- `alarms`：统一报警去重、重复计数、恢复、升级
- `realtime`：实时推送监测值与报警事件
- `dashboards`：对设备运行与报警进行聚合查询

当前缺口：

- 设备实时监测查询尚未稳定回填基础数据 `equipment` 信息
- 缺少一套面向前端联调的初始化和增量推送接口
- 前端虽然已有设备实时监测和设备报警台账页面，但数据仍偏“监测侧记录”，设备身份信息不完整

---

## 3. 核心决策

1. 以基础数据 `equipment` 作为唯一设备事实源
2. 在线监测只保存设备关联信息和监测状态，不复制设备主档
3. 测试数据入口同时提供：
   - 一键初始化接口
   - 按设备/按场景增量推送接口
4. 所有测试推送必须经过现有遥测、规则、报警、实时推送主链路
5. 所有测试接口集中在 `/api/monitoring/testing/*`，与正式业务接口隔离

---

## 4. 总体方案

新增一个“在线监测测试数据服务”，承担以下职责：

- 从基础数据 `equipment` 读取设备档案
- 为设备自动建立监测点绑定
- 生成初始遥测快照
- 触发默认测试规则或命中已有规则
- 按设备或按场景推送实时值
- 通过现有报警中心和实时推送将结果暴露给前端

数据流如下：

1. 前端调用 `/api/monitoring/testing/bootstrap`
2. 服务读取 `equipment` 档案并为设备补齐监测点绑定
3. 服务生成初始遥测状态并可选创建默认规则与初始报警
4. 前端调用 `/api/monitoring/testing/push-telemetry` 或 `/push-scenario`
5. 推送数据进入 `telemetry.service`
6. `telemetry.service` 触发 `rule-engine` 与 `alarm.service`
7. `realtime` 推送最新监测值与报警事件
8. 设备实时监测、运行台账、设备报警台账通过查询接口读取并回填设备档案信息

---

## 5. 后端设计

### 5.1 新增模块

建议新增：

- `server/src/monitoring-testing/monitoring-testing.module.ts`
- `server/src/monitoring-testing/monitoring-testing.controller.ts`
- `server/src/monitoring-testing/monitoring-testing.service.ts`

依赖：

- `TelemetryModule`
- `MonitoringPointsModule`
- `RuleEngineModule`
- `AlarmsModule`
- 基础数据 `equipment` 读取能力

### 5.2 设备档案读取

设备档案统一从现有基础数据 `equipment` 读取，至少使用以下字段：

- `code`
- `name`
- `deviceType`
- `modelName`
- `buildingName`
- `manager`
- `status`

在线监测侧通过 `deviceCode === equipment.code` 进行关联。

### 5.3 自动生成监测点

`bootstrap` 时，系统为每台设备按标准模板生成 1-N 个监测点。默认模板建议包含：

- 温度
- 压力
- 电流
- 振动
- 运行状态

每个监测点都写入：

- `deviceCode`
- 监测点编码
- 指标类型
- 默认单位
- 默认阈值语义说明

原则：

- 已存在绑定监测点时，默认不覆盖
- 仅当 `overwrite=true` 时重建当前设备对应的测试监测点

### 5.4 查询结果回填设备档案

以下查询需要补齐设备档案字段：

- `GET /api/monitoring/device-runtime`
- `GET /api/monitoring/alarms?sourceType=DEVICE`
- 设备看板聚合接口中的设备维度统计

返回结构应在原有基础上附加：

- `deviceName`
- `deviceType`
- `modelName`
- `buildingName`
- `manager`
- `deviceArchiveStatus`

如果设备档案缺失：

- 不中断整页查询
- 保留原始 `deviceCode`
- 同时返回空的补充字段，并可附带 `deviceArchiveMissing: true`

---

## 6. 测试接口设计

### 6.1 `POST /api/monitoring/testing/bootstrap`

用途：

- 一键初始化联调底座

请求体建议：

```json
{
  "deviceCodes": ["EQ-001", "EQ-002"],
  "overwrite": false,
  "createRules": true,
  "seedAlarms": true
}
```

行为：

- 读取指定设备；未传则按默认范围读取可联调设备
- 为设备生成标准测试监测点
- 为每个监测点生成最新遥测快照
- 可选生成默认测试规则
- 可选打入初始报警

响应示例：

```json
{
  "initializedDeviceCount": 2,
  "createdPointCount": 10,
  "createdRuleCount": 3,
  "seededTelemetryCount": 10,
  "seededAlarmCount": 2
}
```

### 6.2 `POST /api/monitoring/testing/push-telemetry`

用途：

- 按设备推送一批实时监测值

请求体建议：

```json
{
  "deviceCode": "EQ-001",
  "mode": "WARNING",
  "metrics": [
    { "metricType": "temperature", "value": 126.5 },
    { "metricType": "pressure", "value": 1.82 }
  ]
}
```

行为：

- 将 `metricType` 或 `pointCode` 解析为已绑定监测点
- 写入最新遥测
- 触发规则计算
- 命中规则时自动创建或更新报警
- 通过现有实时推送广播结果

### 6.3 `POST /api/monitoring/testing/push-scenario`

用途：

- 通过预置场景快速触发联调效果

请求体建议：

```json
{
  "deviceCode": "EQ-001",
  "scenarioCode": "device-overheat"
}
```

预置场景建议：

- `device-normal`
- `device-overheat`
- `device-overpressure`
- `device-vibration-high`
- `device-offline`
- `multi-device-mixed`

行为：

- 一次性推送该场景对应的多条遥测
- 可命中创警、重复计数或恢复逻辑
- 用于快速验证前端页面状态变化

### 6.4 `GET /api/monitoring/testing/devices`

用途：

- 返回可用于联调推送的设备列表

返回内容建议：

- 设备档案信息
- 是否已初始化监测点
- 当前监测点数量
- 当前活动报警数
- 最近一次遥测时间

---

## 7. 默认规则与场景语义

如果 `bootstrap` 选择 `createRules=true`，系统应仅创建最小可用规则集，例如：

- 温度超上限触发高优先级设备报警
- 压力超上限触发中优先级设备报警
- 振动持续过高触发高优先级设备报警

规则必须：

- 显式标识为测试规则
- 仅绑定本次生成的测试监测点
- 可被重复执行而不无界扩张

场景语义要求：

- `device-normal`：写入正常值，可用于恢复报警
- `device-overheat`：温度越限
- `device-overpressure`：压力越限
- `device-vibration-high`：振动越限
- `device-offline`：运行状态异常或无心跳
- `multi-device-mixed`：多设备混合正常、报警、恢复状态

---

## 8. 前端影响

本次不要求新建复杂联调页面，但现有页面需要直接收益。

### 8.1 设备实时监测

页面需要显示并使用以下设备档案字段：

- 设备编号
- 设备名称
- 设备类型
- 所属机型
- 安装工房
- 责任人
- 档案状态

### 8.2 设备运行台账

设备列表展示应优先显示设备名称与工房信息，而非只显示编码。

### 8.3 设备报警台账

报警列表在保留 `sourceObjectCode` 的同时，应补显示：

- 设备名称
- 工房
- 设备类型

### 8.4 产线在线监测看板

以下统计应能随测试推送变化：

- 设备总数
- 在线设备数
- 活动报警数

如果后续增加轻量联调按钮区，可在现有监测页顶部提供：

- 初始化数据
- 推送正常
- 推送超温
- 推送恢复

本次设计不强制要求首轮实现该前端操作区。

---

## 9. 错误处理与幂等

### 9.1 错误处理

以下情况返回显式错误：

- `deviceCode` 不存在于 `equipment`
- 设备尚未初始化监测点
- `scenarioCode` 不存在
- 请求中的指标与设备已绑定监测点不匹配

### 9.2 幂等与重复推送

- `bootstrap` 默认不覆盖已有测试监测点
- `overwrite=true` 时仅重建目标设备的测试监测点和测试状态
- 同一设备同一报警场景重复推送时，应优先更新已有活动报警的 `repeatCount`
- 不得为同一活动期内的同一规则对象重复开新报警

### 9.3 测试数据标记

所有由本模块生成的数据都应带测试标记，至少体现在以下之一：

- 监测点编码前缀或来源字段
- 规则编码前缀
- 报警 `payload.seedSource`
- 遥测附加元信息

目的是便于筛选、排查与后续清理。

---

## 10. 测试策略

本次实现必须先写测试再写生产代码。

### 10.1 单元/服务测试

- `bootstrap` 能基于 `equipment` 生成监测点和初始快照
- `device-runtime` 查询能回填设备档案字段
- `push-telemetry` 能更新最新值并触发规则计算
- `push-scenario` 能触发创警、重复计数和恢复

### 10.2 集成测试

- 重复初始化在 `overwrite=false` 与 `overwrite=true` 下行为正确
- 同一设备同一场景连续推送只更新已有活动报警
- 缺失设备档案时查询回填逻辑可降级
- 设备报警台账返回设备档案补充字段

### 10.3 前端验证

- 初始化后设备实时监测页有可展示设备数据
- 推送超温后设备报警台账出现对应报警
- 推送恢复后报警状态更新
- 产线看板统计和列表与后台数据一致

---

## 11. 实施顺序建议

1. 先补设备档案读取与运行查询回填测试
2. 再实现 `bootstrap` 测试与最小生产代码
3. 再实现 `push-telemetry` 和 `push-scenario`
4. 最后补前端 API 类型与展示字段调整

这样可以先打通“设备档案关联”和“联调初始化”，再补增量推送与页面细化。

---

## 12. 验收标准

满足以下条件即视为完成：

- 可通过一个接口基于 `equipment` 批量初始化联调数据
- 可通过设备级或场景级接口推送实时值与报警
- 设备实时监测、运行台账、设备报警台账能显示设备档案信息
- 报警由现有规则与统一报警链路生成，不绕开主流程
- 连续推送同类异常只更新活动报警，不重复创建
- 推送恢复场景后可看到报警恢复结果

