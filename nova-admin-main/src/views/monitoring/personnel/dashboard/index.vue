<script setup lang="ts">
import type { AlarmRecord } from '@/service'
import { fetchMonitoringAlarms, fetchPersonnelDashboard } from '@/service'
import MonitoringPageSkeleton from '../../components/MonitoringPageSkeleton.vue'

const loading = ref(false)
const activeAlarmCount = ref(0)
const alarms = ref<AlarmRecord[]>([])

async function loadPage() {
  loading.value = true
  try {
    const [dashboardResult, alarmsResult] = await Promise.all([
      fetchPersonnelDashboard(),
      fetchMonitoringAlarms({ sourceType: 'PERSONNEL', page: 1, pageSize: 10 }),
    ])
    if (dashboardResult.isSuccess)
      activeAlarmCount.value = dashboardResult.data.activeAlarmCount
    if (alarmsResult.isSuccess)
      alarms.value = alarmsResult.data.records
  }
  finally {
    loading.value = false
  }
}

onMounted(loadPage)
</script>

<template>
  <MonitoringPageSkeleton
    title="人员态势监测看板"
    category="人员定位报警"
    description="汇总人员类活动报警并展示当前告警明细。"
    :loading="loading"
  >
    <template #actions>
      <n-button secondary @click="loadPage">
        <template #icon><nova-icon icon="icon-park-outline:refresh" /></template>
        刷新
      </n-button>
    </template>

    <n-card>
      <n-statistic label="人员活动报警" :value="activeAlarmCount" />
    </n-card>

    <n-card title="告警明细">
      <n-empty v-if="!alarms.length" description="暂无人员报警" />
      <n-list v-else>
        <n-list-item v-for="alarm in alarms" :key="alarm.id">
          <div class="row-title">{{ alarm.title }}</div>
          <div class="row-subtitle">{{ alarm.sourceObjectCode }} · {{ alarm.lastOccurredAt }}</div>
        </n-list-item>
      </n-list>
    </n-card>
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
</style>
