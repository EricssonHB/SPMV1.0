/// <reference path="../global.d.ts"/>

namespace Entity {
  interface MonitoringPoint {
    id: string
    code: string
    name: string
    metricKey: string
    status: string
    enabled: boolean
    areaCode?: string | null
    roomCode?: string | null
  }

  interface MonitoringAlarm {
    id: string
    sourceType: string
    sourceObjectCode: string
    severity: string
    title: string
    status: string
    repeatCount: number
    lastOccurredAt: string
  }

  interface InspectionTask {
    id: string
    code: string
    name: string
    status: 'ACTIVE' | 'INACTIVE'
    intervalMinutes: number
    lastExecutedAt: string | null
  }
}
