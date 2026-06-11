import { request } from '../http'

export interface SafetyOverview {
  metrics: Array<{
    label: string
    value: number
    unit: string
    status: NaiveUI.ThemeColor
    icon: string
  }>
  alarmTrend: Array<{
    time: string
    alarms: number
    hazards: number
  }>
  riskDistribution: Array<{
    level: string
    count: number
    color: string
  }>
  activeAlarms: Array<{
    id: string
    level: string
    source: string
    content: string
    time: string
    owner: string
  }>
  todoTasks: Array<{
    title: string
    module: string
    count: number
  }>
}

export function fetchSafetyOverview() {
  return request.Get<Service.ResponseResult<SafetyOverview>>('/safety/overview')
}

export interface MasterDataRecord {
  id: number
  [key: string]: string | number | boolean | string[] | null
}

export interface MasterDataListResult {
  page: number
  pageSize: number
  total: number
  records: MasterDataRecord[]
  summary: {
    enabled: number
    disabled: number
    warning: number
  }
}

export interface MasterDataQuery {
  page?: number
  pageSize?: number
  keyword?: string
  [key: string]: string | number | undefined
}

export function fetchMasterDataList(entity: string, params: MasterDataQuery) {
  return request.Get<Service.ResponseResult<MasterDataListResult>>(`/master-data/${entity}`, { params })
}

export function createMasterData(entity: string, data: Record<string, unknown>) {
  return request.Post<Service.ResponseResult<MasterDataRecord>>(`/master-data/${entity}`, data)
}

export function updateMasterData(entity: string, id: number, data: Record<string, unknown>) {
  return request.Put<Service.ResponseResult<MasterDataRecord>>(`/master-data/${entity}/${id}`, data)
}

export function deleteMasterData(entity: string, id: number) {
  return request.Delete<Service.ResponseResult<null>>(`/master-data/${entity}/${id}`)
}

export function toggleMasterDataStatus(entity: string, id: number, status: string) {
  return request.Put<Service.ResponseResult<MasterDataRecord>>(`/master-data/${entity}/${id}/status`, { status })
}
