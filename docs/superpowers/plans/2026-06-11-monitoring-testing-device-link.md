# 在线监测测试数据与设备档案关联 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为在线监测模块补齐基于基础数据 `equipment` 的设备档案关联、一键初始化联调数据、按设备/按场景推送测试遥测与报警能力，并让现有前端页面直接消费这些结果。

**Architecture:** 新增 `monitoring-testing` 后端模块作为测试数据入口，复用现有 `telemetry -> rule-engine -> alarms -> realtime` 链路，不新建第二份设备主档。查询侧通过 `deviceCode === equipment.code` 回填设备档案字段，前端在设备实时监测与设备报警页面展示补充后的设备身份信息。

**Tech Stack:** NestJS 11, TypeScript, file-backed JSON stores, Jest, Vue 3, Vite, Naive UI

---

## File Structure

### Backend files

- Create: `server/src/monitoring-testing/monitoring-testing.module.ts`
- Create: `server/src/monitoring-testing/monitoring-testing.controller.ts`
- Create: `server/src/monitoring-testing/monitoring-testing.service.ts`
- Create: `server/src/monitoring-testing/monitoring-testing.service.spec.ts`
- Modify: `server/src/app.module.ts`
- Modify: `server/src/telemetry/telemetry.service.ts`
- Modify: `server/src/telemetry/telemetry.service.spec.ts`
- Modify: `server/src/dashboards/dashboards.service.ts`
- Modify: `server/src/alarms/alarm.service.ts`
- Modify: `server/src/alarms/alarm.service.spec.ts`

### Possible backend support files

- Modify: `server/src/monitoring-points/monitoring-points.service.ts`
- Modify: `server/src/data/monitoring-points-db.json`
- Modify: `server/src/data/telemetry-db.json`
- Modify: `server/src/data/rules-db.json`

### Frontend files

- Modify: `nova-admin-main/src/service/api/monitoring.ts`
- Modify: `nova-admin-main/src/views/monitoring/production-line/equipment-realtime/index.vue`
- Modify: `nova-admin-main/src/views/monitoring/components/MonitoringAlarmLedgerPage.vue`
- Possibly modify: `nova-admin-main/src/views/monitoring/production-line/dashboard/index.vue`
- Possibly modify: `nova-admin-main/src/views/monitoring/production-line/equipment-operation/index.vue`

### Verification files

- Test: `server/src/monitoring-testing/monitoring-testing.service.spec.ts`
- Test: `server/src/telemetry/telemetry.service.spec.ts`
- Test: `server/src/alarms/alarm.service.spec.ts`
- Test: `nova-admin-main/src/router/routes.static.spec.ts`

---

### Task 1: Add failing backend tests for equipment archive enrichment

**Files:**
- Modify: `server/src/telemetry/telemetry.service.spec.ts`
- Modify: `server/src/alarms/alarm.service.spec.ts`

- [ ] **Step 1: Write the failing runtime enrichment test**

```ts
it('enriches device runtime records with equipment archive fields', async () => {
  const realtime = new RealtimeService()
  const service = new TelemetryService(realtime)

  await service.ingest(sample({
    pointCode: 'TMP-EQ-001-TEMP',
    metricKey: 'temperature',
    sourceAddress: 'mock://equipment/EQ-001/temperature',
    idempotencyKey: 'runtime-eq-001',
    messageId: 'runtime-eq-001',
  }))

  const result = await service.listDeviceRuntime({ page: '1', pageSize: '10' })

  expect(result.records[0]).toEqual(expect.objectContaining({
    deviceCode: 'EQ-001',
    deviceName: '1#反应釜',
    deviceType: '反应设备',
    modelName: 'RX-9000',
    buildingName: 'A1反应工房',
    manager: '张三',
    deviceArchiveStatus: '运行',
  }))
})
```

- [ ] **Step 2: Write the failing alarm enrichment test**

```ts
it('returns equipment archive fields for device alarms', async () => {
  const realtime = new RealtimeService()
  const service = new AlarmService(realtime)

  await service.processRuleEvaluation({
    fingerprint: 'rule-1:point-1',
    sourceType: 'DEVICE',
    sourceObjectId: 'point-001',
    sourceObjectCode: 'EQ-001',
    ruleId: 'rule-001',
    ruleCode: 'RULE-001',
    ruleVersionId: 'ver-001',
    severity: 'HIGH',
    title: '设备超温',
    message: '温度超限',
    occurredAt: '2026-06-11T08:00:00.000Z',
    payload: { seedSource: 'TEST' },
    evaluation: { matched: true, triggered: true, recovered: false, suppressed: false, windowState: {} },
    escalation: null,
  })

  const result = await service.listAlarms({ sourceType: 'DEVICE', page: '1', pageSize: '10' })

  expect(result.records[0]).toEqual(expect.objectContaining({
    sourceObjectCode: 'EQ-001',
    deviceName: '1#反应釜',
    buildingName: 'A1反应工房',
    deviceType: '反应设备',
  }))
})
```

- [ ] **Step 3: Run tests to verify they fail**

Run:

```bash
npm test -- telemetry.service.spec.ts
npm test -- alarm.service.spec.ts
```

Expected:
- `FAIL`
- Failure due to missing `deviceName`, `deviceType`, `buildingName`, `manager`, `deviceArchiveStatus`

- [ ] **Step 4: Commit the failing tests**

```bash
git add server/src/telemetry/telemetry.service.spec.ts server/src/alarms/alarm.service.spec.ts
git commit -m "test: cover monitoring equipment archive enrichment"
```

---

### Task 2: Implement shared equipment archive reading in monitoring queries

**Files:**
- Modify: `server/src/telemetry/telemetry.service.ts`
- Modify: `server/src/alarms/alarm.service.ts`

- [ ] **Step 1: Add minimal runtime record fields**

```ts
type DeviceRuntimeRecord = {
  pointCode: string;
  pointName: string;
  metricKey: string;
  areaCode: string | null;
  roomCode: string | null;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  sampleCount: number;
  latestValue: number | string | boolean | null;
  deviceCode: string | null;
  deviceName: string | null;
  deviceType: string | null;
  modelName: string | null;
  buildingName: string | null;
  manager: string | null;
  deviceArchiveStatus: string | null;
  deviceArchiveMissing?: boolean;
};
```

- [ ] **Step 2: Add equipment archive reader**

```ts
private async readEquipmentArchive(): Promise<Array<{
  code: string;
  name?: string;
  deviceType?: string;
  modelName?: string;
  buildingName?: string;
  manager?: string;
  status?: string;
}>> {
  const file = process.env.MASTER_DATA_DB_FILE
    ? resolve(process.env.MASTER_DATA_DB_FILE)
    : resolve(process.cwd(), 'src', 'data', 'master-data.json')

  const database = JSON.parse(await readFile(file, 'utf8')) as {
    equipment?: Array<Record<string, unknown>>
  }

  return (database.equipment ?? []).map(item => ({
    code: String(item.code ?? ''),
    name: item.name ? String(item.name) : undefined,
    deviceType: item.deviceType ? String(item.deviceType) : undefined,
    modelName: item.modelName ? String(item.modelName) : undefined,
    buildingName: item.buildingName ? String(item.buildingName) : undefined,
    manager: item.manager ? String(item.manager) : undefined,
    status: item.status ? String(item.status) : undefined,
  }))
}
```

- [ ] **Step 3: Enrich runtime records and alarms**

```ts
const equipmentByCode = new Map((await this.readEquipmentArchive()).map(item => [item.code, item]))
const equipment = point.deviceCode ? equipmentByCode.get(point.deviceCode) : undefined

deviceCode: point.deviceCode ?? null,
deviceName: equipment?.name ?? null,
deviceType: equipment?.deviceType ?? null,
modelName: equipment?.modelName ?? null,
buildingName: equipment?.buildingName ?? null,
manager: equipment?.manager ?? null,
deviceArchiveStatus: equipment?.status ?? null,
deviceArchiveMissing: Boolean(point.deviceCode && !equipment),
```

- [ ] **Step 4: Run tests to verify they pass**

Run:

```bash
npm test -- telemetry.service.spec.ts
npm test -- alarm.service.spec.ts
```

Expected:
- `PASS`

- [ ] **Step 5: Commit**

```bash
git add server/src/telemetry/telemetry.service.ts server/src/alarms/alarm.service.ts
git commit -m "feat: enrich monitoring records with equipment archive data"
```

---

### Task 3: Add failing tests for monitoring testing bootstrap behavior

**Files:**
- Create: `server/src/monitoring-testing/monitoring-testing.service.spec.ts`

- [ ] **Step 1: Write the failing bootstrap test**

```ts
it('bootstraps monitoring points, telemetry snapshots, and optional test alarms from equipment archive', async () => {
  const service = new MonitoringTestingService(
    monitoringPointsService,
    telemetryService,
    rulesService,
    alarmService,
  )

  const result = await service.bootstrap({
    deviceCodes: ['EQ-001'],
    overwrite: false,
    createRules: true,
    seedAlarms: true,
  })

  expect(result).toEqual(expect.objectContaining({
    initializedDeviceCount: 1,
    createdPointCount: 5,
  }))

  const points = await monitoringPointsService.listPoints({ page: '1', pageSize: '20' })
  expect(points.records.filter(point => point.deviceCode === 'EQ-001')).toHaveLength(5)
})
```

- [ ] **Step 2: Write the failing overwrite semantics test**

```ts
it('does not duplicate test points when overwrite is false and rebuilds when overwrite is true', async () => {
  await service.bootstrap({ deviceCodes: ['EQ-001'], overwrite: false })
  await service.bootstrap({ deviceCodes: ['EQ-001'], overwrite: false })

  let points = await monitoringPointsService.listPoints({ page: '1', pageSize: '50' })
  expect(points.records.filter(point => point.deviceCode === 'EQ-001')).toHaveLength(5)

  await service.bootstrap({ deviceCodes: ['EQ-001'], overwrite: true })
  points = await monitoringPointsService.listPoints({ page: '1', pageSize: '50' })
  expect(points.records.filter(point => point.deviceCode === 'EQ-001')).toHaveLength(5)
})
```

- [ ] **Step 3: Run test to verify it fails**

Run:

```bash
npm test -- monitoring-testing.service.spec.ts
```

Expected:
- `FAIL`
- Service/module missing

- [ ] **Step 4: Commit the failing tests**

```bash
git add server/src/monitoring-testing/monitoring-testing.service.spec.ts
git commit -m "test: cover monitoring testing bootstrap flow"
```

---

### Task 4: Implement monitoring testing bootstrap module

**Files:**
- Create: `server/src/monitoring-testing/monitoring-testing.module.ts`
- Create: `server/src/monitoring-testing/monitoring-testing.controller.ts`
- Create: `server/src/monitoring-testing/monitoring-testing.service.ts`
- Modify: `server/src/app.module.ts`

- [ ] **Step 1: Create the module and controller skeleton**

```ts
@Controller('api/monitoring/testing')
export class MonitoringTestingController {
  constructor(private readonly monitoringTestingService: MonitoringTestingService) {}

  @Post('bootstrap')
  async bootstrap(@Body() body: Record<string, unknown>) {
    return {
      code: 0,
      message: 'ok',
      data: await this.monitoringTestingService.bootstrap({
        deviceCodes: Array.isArray(body.deviceCodes) ? body.deviceCodes.map(String) : undefined,
        overwrite: Boolean(body.overwrite),
        createRules: body.createRules !== false,
        seedAlarms: Boolean(body.seedAlarms),
      }),
    }
  }
}
```

- [ ] **Step 2: Implement minimal bootstrap logic**

```ts
async bootstrap(input: {
  deviceCodes?: string[];
  overwrite?: boolean;
  createRules?: boolean;
  seedAlarms?: boolean;
}) {
  const equipment = await this.readEquipmentArchive(input.deviceCodes)
  let createdPointCount = 0

  for (const device of equipment) {
    if (input.overwrite) {
      await this.deleteExistingTestPoints(device.code)
    }

    const existing = await this.findTestPointsByDeviceCode(device.code)
    if (existing.length > 0 && !input.overwrite) {
      continue
    }

    for (const template of DEFAULT_POINT_TEMPLATES) {
      await this.monitoringPointsService.createPoint({
        code: `TEST-${device.code}-${template.code}`,
        name: `${device.name}-${template.name}`,
        deviceCode: device.code,
        metricKey: template.metricKey,
        unit: template.unit,
        sourceAddress: `mock://equipment/${device.code}/${template.metricKey}`,
        adapterConnectionId: TEST_ADAPTER_CONNECTION_ID,
        metadata: { seedSource: 'TEST', template: template.code },
      }, {})
      createdPointCount += 1
    }
  }

  return {
    initializedDeviceCount: equipment.length,
    createdPointCount,
    createdRuleCount: 0,
    seededTelemetryCount: 0,
    seededAlarmCount: 0,
  }
}
```

- [ ] **Step 3: Register the module in `AppModule`**

```ts
imports: [
  // ...
  MonitoringTestingModule,
]
```

- [ ] **Step 4: Run tests to verify bootstrap passes**

Run:

```bash
npm test -- monitoring-testing.service.spec.ts
```

Expected:
- `PASS`

- [ ] **Step 5: Commit**

```bash
git add server/src/monitoring-testing server/src/app.module.ts
git commit -m "feat: add monitoring testing bootstrap module"
```

---

### Task 5: Add failing tests for telemetry push and scenario push

**Files:**
- Modify: `server/src/monitoring-testing/monitoring-testing.service.spec.ts`

- [ ] **Step 1: Write the failing push telemetry test**

```ts
it('pushes telemetry by device metric and updates latest values', async () => {
  await service.bootstrap({ deviceCodes: ['EQ-001'] })

  const result = await service.pushTelemetry({
    deviceCode: 'EQ-001',
    mode: 'WARNING',
    metrics: [
      { metricType: 'temperature', value: 128.6 },
      { metricType: 'pressure', value: 1.92 },
    ],
  })

  expect(result.ingestedCount).toBe(2)
  expect(await telemetryService.getLatestByPointCode('TEST-EQ-001-TEMP')).toEqual(
    expect.objectContaining({ value: 128.6 }),
  )
})
```

- [ ] **Step 2: Write the failing scenario push test**

```ts
it('pushes a scenario that creates and then recovers a device alarm', async () => {
  await service.bootstrap({ deviceCodes: ['EQ-001'], createRules: true })

  await service.pushScenario({ deviceCode: 'EQ-001', scenarioCode: 'device-overheat' })
  let alarms = await alarmService.listAlarms({ sourceType: 'DEVICE', page: '1', pageSize: '20' })
  expect(alarms.records[0].status).toBe('ACTIVE')

  await service.pushScenario({ deviceCode: 'EQ-001', scenarioCode: 'device-normal' })
  alarms = await alarmService.listAlarms({ sourceType: 'DEVICE', page: '1', pageSize: '20' })
  expect(alarms.records[0].status).toBe('RECOVERED')
})
```

- [ ] **Step 3: Run test to verify it fails**

Run:

```bash
npm test -- monitoring-testing.service.spec.ts
```

Expected:
- `FAIL`
- Missing `pushTelemetry` / `pushScenario`

- [ ] **Step 4: Commit**

```bash
git add server/src/monitoring-testing/monitoring-testing.service.spec.ts
git commit -m "test: cover monitoring testing push flows"
```

---

### Task 6: Implement telemetry push, scenario push, and testing list APIs

**Files:**
- Modify: `server/src/monitoring-testing/monitoring-testing.controller.ts`
- Modify: `server/src/monitoring-testing/monitoring-testing.service.ts`

- [ ] **Step 1: Add push endpoints**

```ts
@Post('push-telemetry')
async pushTelemetry(@Body() body: Record<string, unknown>) {
  return {
    code: 0,
    message: 'ok',
    data: await this.monitoringTestingService.pushTelemetry({
      deviceCode: String(body.deviceCode ?? ''),
      mode: body.mode ? String(body.mode) : undefined,
      metrics: Array.isArray(body.metrics) ? body.metrics.map(metric => ({
        metricType: metric.metricType ? String(metric.metricType) : undefined,
        pointCode: metric.pointCode ? String(metric.pointCode) : undefined,
        value: metric.value as number | string | boolean,
      })) : [],
    }),
  }
}

@Post('push-scenario')
async pushScenario(@Body() body: Record<string, unknown>) {
  return {
    code: 0,
    message: 'ok',
    data: await this.monitoringTestingService.pushScenario({
      deviceCode: String(body.deviceCode ?? ''),
      scenarioCode: String(body.scenarioCode ?? ''),
    }),
  }
}

@Get('devices')
async listDevices() {
  return {
    code: 0,
    message: 'ok',
    data: await this.monitoringTestingService.listTestingDevices(),
  }
}
```

- [ ] **Step 2: Implement telemetry message conversion**

```ts
const message: NormalizedTelemetry = {
  adapterType: 'mock',
  messageId: `test:${deviceCode}:${point.code}:${Date.now()}`,
  idempotencyKey: `test:${deviceCode}:${point.code}:${occurredAt}`,
  pointCode: point.code,
  metricKey: point.metricKey,
  occurredAt,
  quality: 'GOOD',
  sourceAddress: point.sourceAddress,
  unit: point.unit ?? undefined,
  value,
  attributes: {
    seedSource: 'TEST',
    mode: input.mode ?? 'CUSTOM',
  },
}
```

- [ ] **Step 3: Implement scenario presets**

```ts
const scenario = SCENARIOS[input.scenarioCode]
if (!scenario) {
  throw new NotFoundException(`Testing scenario not found: ${input.scenarioCode}`)
}

return this.pushTelemetry({
  deviceCode: input.deviceCode,
  mode: scenario.mode,
  metrics: scenario.metrics,
})
```

- [ ] **Step 4: Run tests to verify push flow passes**

Run:

```bash
npm test -- monitoring-testing.service.spec.ts
```

Expected:
- `PASS`

- [ ] **Step 5: Commit**

```bash
git add server/src/monitoring-testing
git commit -m "feat: add monitoring testing push endpoints"
```

---

### Task 7: Add default test rule creation with failing test first

**Files:**
- Modify: `server/src/monitoring-testing/monitoring-testing.service.spec.ts`
- Modify: `server/src/monitoring-testing/monitoring-testing.service.ts`

- [ ] **Step 1: Write the failing rule creation test**

```ts
it('creates minimal default published rules bound to generated test monitoring points', async () => {
  const result = await service.bootstrap({
    deviceCodes: ['EQ-001'],
    createRules: true,
  })

  expect(result.createdRuleCount).toBeGreaterThan(0)

  const published = await rulesService.listPublishedRules()
  expect(published.some(rule => rule.code.startsWith('TEST-RULE-EQ-001'))).toBe(true)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
npm test -- monitoring-testing.service.spec.ts
```

Expected:
- `FAIL`

- [ ] **Step 3: Implement minimal rule creation**

```ts
if (input.createRules) {
  for (const definition of buildDefaultRules(device, createdPoints)) {
    await this.rulesService.createRule(definition, {})
    await this.rulesService.publishRule(definition.id)
    createdRuleCount += 1
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:

```bash
npm test -- monitoring-testing.service.spec.ts
```

Expected:
- `PASS`

- [ ] **Step 5: Commit**

```bash
git add server/src/monitoring-testing/monitoring-testing.service.ts server/src/monitoring-testing/monitoring-testing.service.spec.ts
git commit -m "feat: create default monitoring testing rules"
```

---

### Task 8: Extend frontend monitoring API types for device archive and testing endpoints

**Files:**
- Modify: `nova-admin-main/src/service/api/monitoring.ts`

- [ ] **Step 1: Write the type additions**

```ts
export interface DeviceRuntimeRecord {
  pointCode: string
  pointName: string
  metricKey: string
  areaCode: string | null
  roomCode: string | null
  startedAt: string
  endedAt: string
  durationMinutes: number
  sampleCount: number
  latestValue: number | string | boolean | null
  deviceCode: string | null
  deviceName: string | null
  deviceType: string | null
  modelName: string | null
  buildingName: string | null
  manager: string | null
  deviceArchiveStatus: string | null
  deviceArchiveMissing?: boolean
}

export interface MonitoringTestingBootstrapResult {
  initializedDeviceCount: number
  createdPointCount: number
  createdRuleCount: number
  seededTelemetryCount: number
  seededAlarmCount: number
}
```

- [ ] **Step 2: Add testing endpoint functions**

```ts
export function bootstrapMonitoringTesting(data: {
  deviceCodes?: string[]
  overwrite?: boolean
  createRules?: boolean
  seedAlarms?: boolean
}) {
  return request.Post<Service.ResponseResult<MonitoringTestingBootstrapResult>>('/api/monitoring/testing/bootstrap', data)
}

export function pushMonitoringTestingScenario(data: {
  deviceCode: string
  scenarioCode: string
}) {
  return request.Post<Service.ResponseResult<{ ingestedCount: number }>>('/api/monitoring/testing/push-scenario', data)
}
```

- [ ] **Step 3: Run frontend type check**

Run:

```bash
npm test -- --runInBand
```

Expected:
- No TypeScript usage errors from monitoring API changes

- [ ] **Step 4: Commit**

```bash
git add nova-admin-main/src/service/api/monitoring.ts
git commit -m "feat: extend monitoring api types for testing flows"
```

---

### Task 9: Show enriched device archive fields in realtime and alarm UI

**Files:**
- Modify: `nova-admin-main/src/views/monitoring/production-line/equipment-realtime/index.vue`
- Modify: `nova-admin-main/src/views/monitoring/components/MonitoringAlarmLedgerPage.vue`

- [ ] **Step 1: Update realtime table fields**

```vue
<th>设备</th>
<th>类型 / 机型</th>
<th>工房 / 责任人</th>

<td>
  {{ record.deviceName || record.pointName }}
  <div class="cell-sub">{{ record.deviceCode || record.pointCode }}</div>
</td>
<td>{{ record.deviceType || '-' }} / {{ record.modelName || '-' }}</td>
<td>{{ record.buildingName || '-' }} / {{ record.manager || '-' }}</td>
```

- [ ] **Step 2: Update alarm ledger display**

```vue
<div class="row-title">{{ alarm.title }}</div>
<div class="row-subtitle">
  {{ alarm.deviceName || alarm.sourceObjectCode }}
  · {{ alarm.buildingName || '-' }}
  · {{ alarm.deviceType || '-' }}
</div>
```

- [ ] **Step 3: Run frontend tests/build checks**

Run:

```bash
npm test
npm run build
```

Expected:
- Page compiles successfully

- [ ] **Step 4: Commit**

```bash
git add nova-admin-main/src/views/monitoring/production-line/equipment-realtime/index.vue nova-admin-main/src/views/monitoring/components/MonitoringAlarmLedgerPage.vue
git commit -m "feat: show equipment archive fields in monitoring pages"
```

---

### Task 10: Full verification and repository handoff

**Files:**
- Verify all changed files above

- [ ] **Step 1: Run backend targeted tests**

Run:

```bash
npm test -- monitoring-testing.service.spec.ts
npm test -- telemetry.service.spec.ts
npm test -- alarm.service.spec.ts
```

Expected:
- All pass

- [ ] **Step 2: Run frontend verification**

Run:

```bash
cd nova-admin-main
npm test
npm run build
```

Expected:
- Tests and build pass

- [ ] **Step 3: Run manual service verification**

Run:

```bash
curl -X POST http://localhost:3000/api/monitoring/testing/bootstrap -H "Content-Type: application/json" -d "{\"deviceCodes\":[\"EQ-001\"],\"createRules\":true}"
curl -X POST http://localhost:3000/api/monitoring/testing/push-scenario -H "Content-Type: application/json" -d "{\"deviceCode\":\"EQ-001\",\"scenarioCode\":\"device-overheat\"}"
```

Expected:
- Bootstrap returns created points/rules counts
- Scenario push returns positive `ingestedCount`
- Frontend pages show device archive data and alarm changes after refresh

- [ ] **Step 4: Commit final verification-safe state**

```bash
git add server nova-admin-main docs/superpowers/specs/2026-06-11-monitoring-testing-device-link-design.md docs/superpowers/plans/2026-06-11-monitoring-testing-device-link.md
git commit -m "feat: add monitoring testing data flows and equipment archive linkage"
```

- [ ] **Step 5: Prepare remote push to user-specified repository**

Run:

```bash
git remote add origin https://github.com/EricssonHB/SPMV1.0.git
git push -u origin <branch-name>
```

Expected:
- Local branch pushed to `https://github.com/EricssonHB/SPMV1.0.git`

Note:
- If current workspace is not a git repository root, first initialize or switch to the correct repository root before adding the remote.
- If network or authentication blocks push, request approval and report the exact blocking condition.

