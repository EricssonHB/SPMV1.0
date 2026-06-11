import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { staticRoutes } from './routes.static'

const expectedMonitoringDirectories = [
  { name: 'monitoringProductionLine', path: '/monitoring/production-line' },
  { name: 'monitoringVideo', path: '/monitoring/video' },
  { name: 'monitoringPersonnel', path: '/monitoring/personnel' },
  { name: 'monitoringConfiguration', path: '/monitoring/configuration' },
  { name: 'monitoringDisposal', path: '/monitoring/disposal' },
]

const expectedMonitoringPages = [
  {
    name: 'productionLineDashboard',
    path: '/monitoring/production-line/dashboard',
    componentPath: '/monitoring/production-line/dashboard/index.vue',
    pid: 301,
    directoryName: 'monitoringProductionLine',
  },
  {
    name: 'equipmentRealtimeMonitoring',
    path: '/monitoring/production-line/equipment-realtime',
    componentPath: '/monitoring/production-line/equipment-realtime/index.vue',
    pid: 301,
    directoryName: 'monitoringProductionLine',
  },
  {
    name: 'scheduledInspectionTask',
    path: '/monitoring/production-line/scheduled-inspection',
    componentPath: '/monitoring/production-line/scheduled-inspection/index.vue',
    pid: 301,
    directoryName: 'monitoringProductionLine',
  },
  {
    name: 'equipmentOperationLedger',
    path: '/monitoring/production-line/equipment-operation',
    componentPath: '/monitoring/production-line/equipment-operation/index.vue',
    pid: 301,
    directoryName: 'monitoringProductionLine',
  },
  {
    name: 'equipmentAlarmLedger',
    path: '/monitoring/production-line/equipment-alarm',
    componentPath: '/monitoring/production-line/equipment-alarm/index.vue',
    pid: 301,
    directoryName: 'monitoringProductionLine',
  },
  {
    name: 'environmentMonitoringLedger',
    path: '/monitoring/production-line/environment',
    componentPath: '/monitoring/production-line/environment/index.vue',
    pid: 301,
    directoryName: 'monitoringProductionLine',
  },
  {
    name: 'videoMonitoringDashboard',
    path: '/monitoring/video/dashboard',
    componentPath: '/monitoring/video/dashboard/index.vue',
    pid: 302,
    directoryName: 'monitoringVideo',
  },
  {
    name: 'videoAlarmLedger',
    path: '/monitoring/video/alarm',
    componentPath: '/monitoring/video/alarm/index.vue',
    pid: 302,
    directoryName: 'monitoringVideo',
  },
  {
    name: 'personnelSituationDashboard',
    path: '/monitoring/personnel/dashboard',
    componentPath: '/monitoring/personnel/dashboard/index.vue',
    pid: 303,
    directoryName: 'monitoringPersonnel',
  },
  {
    name: 'personnelAlarmLedger',
    path: '/monitoring/personnel/alarm',
    componentPath: '/monitoring/personnel/alarm/index.vue',
    pid: 303,
    directoryName: 'monitoringPersonnel',
  },
  {
    name: 'alarmRuleEngine',
    path: '/monitoring/configuration/rule-engine',
    componentPath: '/monitoring/configuration/rule-engine/index.vue',
    pid: 304,
    directoryName: 'monitoringConfiguration',
  },
  {
    name: 'monitoringPointConfiguration',
    path: '/monitoring/configuration/monitoring-point',
    componentPath: '/monitoring/configuration/monitoring-point/index.vue',
    pid: 304,
    directoryName: 'monitoringConfiguration',
  },
  {
    name: 'alarmDisposalList',
    path: '/monitoring/disposal/list',
    componentPath: '/monitoring/disposal/list/index.vue',
    pid: 305,
    directoryName: 'monitoringDisposal',
  },
  {
    name: 'alarmDisposalRecord',
    path: '/monitoring/disposal/record',
    componentPath: '/monitoring/disposal/record/index.vue',
    pid: 305,
    directoryName: 'monitoringDisposal',
  },
]

describe('online monitoring static routes', () => {
  const monitoringRoot = staticRoutes.find(route => route.name === 'monitoring')
  const monitoringDirectories = staticRoutes.filter(route => route.pid === monitoringRoot?.id)
  const directoryIds = new Set(monitoringDirectories.map(route => route.id))
  const monitoringPages = staticRoutes.filter(route => route.pid !== null && directoryIds.has(route.pid))

  it('maps the PRD-aligned five second-level directories', () => {
    expect(monitoringDirectories.map(({ name, path }) => ({ name, path }))).toEqual(expectedMonitoringDirectories)
    expect(monitoringDirectories.every(route => route.menuType === 'dir' && route.componentPath === null)).toBe(true)
  })

  it('maps all 14 third-level pages to their exact directories and real unique components', () => {
    expect(
      monitoringPages.map(({ name, path, componentPath, pid }) => ({
        name,
        path,
        componentPath,
        pid,
        directoryName: monitoringDirectories.find(directory => directory.id === pid)?.name,
      })),
    ).toEqual(expectedMonitoringPages)
    expect(new Set(monitoringPages.map(route => route.componentPath)).size).toBe(14)
    expect(
      monitoringPages.every(route =>
        existsSync(fileURLToPath(new URL(`../views${route.componentPath}`, import.meta.url))),
      ),
    ).toBe(true)
  })

  it('never falls back to the shared business page', () => {
    expect(monitoringPages).toHaveLength(14)
    expect(monitoringPages.some(route => route.componentPath === '/business/page/index.vue')).toBe(false)
  })
})
