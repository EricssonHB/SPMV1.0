import { request } from '../http'

type QueryParamValue = string | number | boolean | undefined

export interface MonitoringListResult<T> {
  total: number
  records: T[]
  page?: number
  pageSize?: number
}

export interface MonitoringDashboardSummary {
  deviceCount?: number
  onlineDeviceCount?: number
  activeAlarmCount: number
}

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

export interface AlarmRecord {
  id: string
  sourceType: string
  sourceObjectId: string
  sourceObjectCode: string
  ruleId: string
  ruleCode: string
  ruleVersionId: string
  severity: string
  title: string
  message: string
  status: string
  repeatCount: number
  firstOccurredAt: string
  lastOccurredAt: string
  recoveredAt: string | null
  disposedAt?: string | null
  disposedBy?: string | null
  disposalStatus?: 'PENDING' | 'PROCESSING' | 'COMPLETED'
  payload: Record<string, unknown>
  deviceName?: string | null
  deviceType?: string | null
  modelName?: string | null
  buildingName?: string | null
  manager?: string | null
  deviceArchiveStatus?: string | null
  deviceArchiveMissing?: boolean
}

export interface MonitoringTestingBootstrapResult {
  initializedDeviceCount: number
  createdPointCount: number
  createdRuleCount: number
  seededTelemetryCount: number
  seededAlarmCount: number
}

export interface MonitoringTestingDeviceRecord {
  deviceCode: string
  deviceName: string
  deviceType: string | null
  modelName: string | null
  buildingName: string | null
  manager: string | null
  deviceArchiveStatus: string | null
  initialized: boolean
  pointCount: number
  activeAlarmCount: number
}

export interface MonitoringPointRecord {
  id: string
  code: string
  name: string
  description?: string | null
  areaCode?: string | null
  deviceCode?: string | null
  roomCode?: string | null
  metricKey: string
  unit?: string | null
  sourceAddress: string
  adapterConnectionId: string
  status: string
  enabled: boolean
  metadata: Record<string, unknown>
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface MonitoringPointPreview {
  pointId: string
  pointCode: string
  adapterConnectionId: string
  sample: {
    messageId: string
    metricKey: string
    sourceAddress: string
    value: number | string | boolean
    quality: string
    sampledAt: string
  }
  status: string
}

export interface RuleSummaryRecord {
  id: string
  code: string
  name: string
  sourceType: string
  severity: string
  status: 'DRAFT' | 'PUBLISHED' | 'DISABLED'
  monitoringPointIds: string[]
  alarmTitle: string
  alarmMessage: string
  draftVersionNumber: number | null
  publishedVersionNumber: number | null
  currentDraftVersionId: string | null
  publishedVersionId: string | null
  createdAt: string
  updatedAt: string
  disabledAt: string | null
}

export interface RuleEvaluationResult {
  matched: boolean
  triggered: boolean
  recovered: boolean
  suppressed: boolean
  suppressionReason?: string
  windowState: Record<string, unknown>
}

export interface InspectionTaskRecord {
  id: string
  code: string
  name: string
  areaCode: string | null
  targetType: string
  targetId: string
  targetCode: string
  scheduleType: string
  intervalMinutes: number
  latestValueThreshold: {
    comparator: string
    value: number
  }
  status: 'ACTIVE' | 'INACTIVE'
  lastExecutedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface InspectionExecutionRecord {
  id: string
  taskId: string
  taskCode: string
  triggerType: 'MANUAL' | 'SCHEDULED'
  result: 'NORMAL' | 'ABNORMAL'
  observedValue: number | string | boolean | null
  threshold: {
    comparator: string
    value: number
  }
  executedAt: string
}

export interface DisposalRecord {
  id: string
  alarmId: string
  action: 'CREATE_HAZARD_TASK' | 'START_EMERGENCY_RESPONSE' | 'ACKNOWLEDGE_ONLY'
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED'
  reason: string | null
  actorRef: string | null
  hazardTaskId: string | null
  hazardTaskCode: string | null
  hazardTaskUrl: string | null
  createdAt: string
}

export interface OutboxRecord {
  id: string
  type: 'CREATE_HAZARD_TASK'
  status: 'PENDING' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'DEAD_LETTER'
  aggregateId: string
  idempotencyKey: string
  payload: Record<string, unknown>
  attempts: number
  maxAttempts: number
  lastError: string | null
  nextAttemptAt: string
  createdAt: string
  updatedAt: string
}

export interface LatestTelemetryRecord {
  pointCode: string
  value: number | string | boolean
  quality: string
  metricKey: string
  occurredAt: string
  communicationStatus: 'ONLINE'
  areaCode?: string | null
  roomCode?: string | null
}

export function fetchProductionLineDashboard(params?: Record<string, QueryParamValue>) {
  return request.Get<Service.ResponseResult<Required<MonitoringDashboardSummary>>>(
    '/api/monitoring/dashboards/production-line',
    { params },
  )
}

export function fetchVideoDashboard() {
  return request.Get<Service.ResponseResult<MonitoringDashboardSummary>>('/api/monitoring/dashboards/video')
}

export function fetchPersonnelDashboard() {
  return request.Get<Service.ResponseResult<MonitoringDashboardSummary>>('/api/monitoring/dashboards/personnel')
}

export function fetchDeviceRuntime(params?: Record<string, QueryParamValue>) {
  return request.Get<Service.ResponseResult<MonitoringListResult<DeviceRuntimeRecord>>>(
    '/api/monitoring/device-runtime',
    { params },
  )
}

export function fetchMonitoringAlarms(params?: Record<string, QueryParamValue>) {
  return request.Get<Service.ResponseResult<MonitoringListResult<AlarmRecord>>>('/api/monitoring/alarms', {
    params,
  })
}

export function fetchMonitoringPoints(params?: Record<string, QueryParamValue>) {
  return request.Get<Service.ResponseResult<MonitoringListResult<MonitoringPointRecord>>>(
    '/api/monitoring/points',
    { params },
  )
}

export function createMonitoringPoint(data: Partial<MonitoringPointRecord>) {
  return request.Post<Service.ResponseResult<MonitoringPointRecord>>('/api/monitoring/points', data)
}

export function updateMonitoringPoint(id: string, data: Partial<MonitoringPointRecord>) {
  return request.Put<Service.ResponseResult<MonitoringPointRecord>>(`/api/monitoring/points/${id}`, data)
}

export function updateMonitoringPointStatus(id: string, enabled: boolean) {
  return request.Put<Service.ResponseResult<MonitoringPointRecord>>(`/api/monitoring/points/${id}/status`, { enabled })
}

export function deleteMonitoringPoint(id: string) {
  return request.Delete<Service.ResponseResult<MonitoringPointRecord>>(`/api/monitoring/points/${id}`)
}

export function previewMonitoringPoint(id: string) {
  return request.Get<Service.ResponseResult<MonitoringPointPreview>>(`/api/monitoring/points/${id}/preview`)
}

export function fetchRules(params?: Record<string, QueryParamValue>) {
  return request.Get<Service.ResponseResult<MonitoringListResult<RuleSummaryRecord>>>('/api/monitoring/rules', {
    params,
  })
}

export function publishRule(id: string) {
  return request.Post<Service.ResponseResult<RuleSummaryRecord>>(`/api/monitoring/rules/${id}/publish`)
}

export function createRuleNewVersion(id: string) {
  return request.Post<Service.ResponseResult<RuleSummaryRecord>>(`/api/monitoring/rules/${id}/new-version`)
}

export function disableRule(id: string) {
  return request.Put<Service.ResponseResult<RuleSummaryRecord>>(`/api/monitoring/rules/${id}/status`, {
    status: 'DISABLED',
  })
}

export function testRunRule(id: string, context: Record<string, unknown>) {
  return request.Post<Service.ResponseResult<RuleEvaluationResult>>(`/api/monitoring/rules/${id}/test-run`, {
    context,
  })
}

export function fetchInspectionTasks(params?: Record<string, QueryParamValue>) {
  return request.Get<Service.ResponseResult<MonitoringListResult<InspectionTaskRecord>>>(
    '/api/monitoring/inspection-tasks',
    { params },
  )
}

export function runDueInspectionTasks(now?: string) {
  return request.Post<Service.ResponseResult<{
    triggeredCount: number
    abnormalCount: number
  }>>(
    `/api/monitoring/inspection-tasks/run-due${now ? `?now=${encodeURIComponent(now)}` : ''}`,
  )
}

export function runInspectionTask(taskId: string, now?: string) {
  return request.Post<Service.ResponseResult<InspectionExecutionRecord>>(
    `/api/monitoring/inspection-tasks/${taskId}/run${now ? `?now=${encodeURIComponent(now)}` : ''}`,
  )
}

export function fetchInspectionExecutions(taskId: string) {
  return request.Get<Service.ResponseResult<MonitoringListResult<InspectionExecutionRecord>>>(
    `/api/monitoring/inspection-tasks/${taskId}/executions`,
  )
}

export function fetchPendingDisposals() {
  return request.Get<Service.ResponseResult<MonitoringListResult<DisposalRecord>>>('/api/monitoring/disposals/pending')
}

export function fetchCompletedDisposals() {
  return request.Get<Service.ResponseResult<MonitoringListResult<DisposalRecord>>>('/api/monitoring/disposals/completed')
}

export function disposeAlarm(
  alarmId: string,
  data: {
    action: DisposalRecord['action']
    reason?: string
  },
) {
  return request.Post<Service.ResponseResult<DisposalRecord>>(`/api/monitoring/disposals/${alarmId}`, data)
}

export function fetchOutboxRecords(params?: Record<string, QueryParamValue>) {
  return request.Get<Service.ResponseResult<MonitoringListResult<OutboxRecord>>>(
    '/api/monitoring/integrations/outbox',
    { params },
  )
}

export function processNextOutboxRecord() {
  return request.Post<Service.ResponseResult<{
    processed: boolean
    status?: string
  }>>(
    '/api/monitoring/integrations/outbox/process-next',
  )
}

export function fetchLatestTelemetry(pointCode: string) {
  return request.Get<Service.ResponseResult<LatestTelemetryRecord>>(`/api/monitoring/telemetry/latest/${pointCode}`)
}

export function bootstrapMonitoringTesting(data: {
  deviceCodes?: string[]
  overwrite?: boolean
  createRules?: boolean
  seedAlarms?: boolean
}) {
  return request.Post<Service.ResponseResult<MonitoringTestingBootstrapResult>>('/api/monitoring/testing/bootstrap', data)
}

export function pushMonitoringTestingTelemetry(data: {
  deviceCode: string
  mode?: string
  metrics: Array<{
    metricType?: string
    pointCode?: string
    value: number | string | boolean
    occurredAt?: string
  }>
}) {
  return request.Post<Service.ResponseResult<{ ingestedCount: number, queuedCount: number }>>(
    '/api/monitoring/testing/push-telemetry',
    data,
  )
}

export function pushMonitoringTestingScenario(data: {
  deviceCode: string
  scenarioCode: string
}) {
  return request.Post<Service.ResponseResult<{ ingestedCount: number, queuedCount: number }>>(
    '/api/monitoring/testing/push-scenario',
    data,
  )
}

export function fetchMonitoringTestingDevices() {
  return request.Get<Service.ResponseResult<MonitoringTestingDeviceRecord[]>>('/api/monitoring/testing/devices')
}
