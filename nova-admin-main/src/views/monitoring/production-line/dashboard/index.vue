<script setup lang="ts">
import type { AlarmRecord, DeviceRuntimeRecord } from '@/service'
import { fetchDeviceRuntime, fetchMonitoringAlarms, fetchProductionLineDashboard } from '@/service'
import MonitoringPageSkeleton from '../../components/MonitoringPageSkeleton.vue'

const loading = ref(false)
const dashboard = ref({
  deviceCount: 0,
  onlineDeviceCount: 0,
  activeAlarmCount: 0,
})
const runtimeRecords = ref<DeviceRuntimeRecord[]>([])
const alarms = ref<AlarmRecord[]>([])

async function loadPage() {
  loading.value = true
  try {
    const [dashboardResult, runtimeResult, alarmResult] = await Promise.all([
      fetchProductionLineDashboard(),
      fetchDeviceRuntime({ page: 1, pageSize: 8 }),
      fetchMonitoringAlarms({ sourceType: 'DEVICE', page: 1, pageSize: 8 }),
    ])
    if (dashboardResult.isSuccess)
      dashboard.value = dashboardResult.data
    if (runtimeResult.isSuccess)
      runtimeRecords.value = runtimeResult.data.records
    if (alarmResult.isSuccess)
      alarms.value = alarmResult.data.records
  }
  finally {
    loading.value = false
  }
}

onMounted(loadPage)
</script>

<template>
  <MonitoringPageSkeleton
    title="产线监测看板"
    category="产线在线监测"
    description="汇总产线设备在线情况、关键运行台账和当前设备报警。"
    :loading="loading"
  >
    <template #actions>
      <n-button secondary @click="loadPage">
        <template #icon>
          <nova-icon icon="icon-park-outline:refresh" />
        </template>
        刷新
      </n-button>
    </template>

    <n-grid :cols="3" :x-gap="16" item-responsive responsive="screen">
      <n-gi span="3 m:1">
        <n-card><n-statistic label="设备总数" :value="dashboard.deviceCount" /></n-card>
      </n-gi>
      <n-gi span="3 m:1">
        <n-card><n-statistic label="在线设备" :value="dashboard.onlineDeviceCount" /></n-card>
      </n-gi>
      <n-gi span="3 m:1">
        <n-card><n-statistic label="活动报警" :value="dashboard.activeAlarmCount" /></n-card>
      </n-gi>
    </n-grid>

    <n-grid :cols="2" :x-gap="16" item-responsive responsive="screen">
      <n-gi span="2 l:1">
        <n-card title="设备运行概览">
          <n-empty v-if="!runtimeRecords.length" description="暂无运行数据" />
          <n-list v-else>
            <n-list-item v-for="record in runtimeRecords" :key="record.pointCode">
              <n-flex justify="space-between" align="center">
                <div>
                  <div class="row-title">{{ record.pointName }}</div>
                  <div class="row-subtitle">{{ record.pointCode }} · {{ record.metricKey }}</div>
                </div>
                <div class="row-metric">
                  <div>{{ record.latestValue ?? '-' }}</div>
                  <n-text depth="3">{{ record.durationMinutes }} 分钟</n-text>
                </div>
              </n-flex>
            </n-list-item>
          </n-list>
        </n-card>
      </n-gi>

      <n-gi span="2 l:1">
        <n-card title="当前设备报警">
          <n-empty v-if="!alarms.length" description="暂无设备报警" />
          <n-list v-else>
            <n-list-item v-for="alarm in alarms" :key="alarm.id">
              <div class="row-title">{{ alarm.title }}</div>
              <div class="row-subtitle">{{ alarm.sourceObjectCode }} · {{ alarm.severity }}</div>
            </n-list-item>
          </n-list>
        </n-card>
      </n-gi>
    </n-grid>
  </MonitoringPageSkeleton>
</template>

<style scoped>
.row-title {
  font-weight: 600;
}

.row-subtitle {
  margin-top: 4px;
  color: var(--n-text-color-3);
  font-size: 12px;
}

.row-metric {
  text-align: right;
}
</style>
