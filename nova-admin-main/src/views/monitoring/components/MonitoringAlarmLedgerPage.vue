<script setup lang="ts">
import type { AlarmRecord } from '@/service'
import { fetchMonitoringAlarms } from '@/service'
import MonitoringPageSkeleton from './MonitoringPageSkeleton.vue'

const props = defineProps<{
  title: string
  category: string
  description: string
  sourceType: string
}>()

const loading = ref(false)
const alarms = ref<AlarmRecord[]>([])

const summary = computed(() => ({
  total: alarms.value.length,
  active: alarms.value.filter(item => item.status === 'ACTIVE').length,
  recovered: alarms.value.filter(item => item.status === 'RECOVERED').length,
  disposed: alarms.value.filter(item => item.status === 'DISPOSED').length,
}))

async function loadAlarms() {
  loading.value = true
  try {
    const result = await fetchMonitoringAlarms({
      sourceType: props.sourceType,
      page: 1,
      pageSize: 100,
    })
    if (result.isSuccess)
      alarms.value = result.data.records
  }
  finally {
    loading.value = false
  }
}

function objectSummary(alarm: AlarmRecord) {
  if (alarm.sourceType === 'DEVICE')
    return `${alarm.deviceName || alarm.sourceObjectCode} · ${alarm.buildingName || '-'} · ${alarm.deviceType || '-'}`

  return alarm.sourceObjectCode
}

onMounted(loadAlarms)
</script>

<template>
  <MonitoringPageSkeleton
    :title="title"
    :category="category"
    :description="description"
    :loading="loading"
  >
    <template #actions>
      <n-button secondary @click="loadAlarms">
        <template #icon>
          <nova-icon icon="icon-park-outline:refresh" />
        </template>
        刷新
      </n-button>
    </template>

    <n-grid :cols="4" :x-gap="16" item-responsive responsive="screen">
      <n-gi span="2 m:1">
        <n-statistic label="总数" :value="summary.total" />
      </n-gi>
      <n-gi span="2 m:1">
        <n-statistic label="活动" :value="summary.active" />
      </n-gi>
      <n-gi span="2 m:1">
        <n-statistic label="已恢复" :value="summary.recovered" />
      </n-gi>
      <n-gi span="2 m:1">
        <n-statistic label="已处置" :value="summary.disposed" />
      </n-gi>
    </n-grid>

    <n-card title="报警台账">
      <n-empty v-if="!alarms.length" description="暂无报警记录" />
      <div v-else class="ledger-table">
        <table>
          <thead>
            <tr>
              <th>报警标题</th>
              <th>对象</th>
              <th>级别</th>
              <th>状态</th>
              <th>重复次数</th>
              <th>最近发生</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="alarm in alarms" :key="alarm.id">
              <td>
                <div class="ledger-title">{{ alarm.title }}</div>
                <div class="ledger-subtitle">{{ alarm.message }}</div>
              </td>
              <td>
                {{ objectSummary(alarm) }}
                <div class="ledger-subtitle">{{ alarm.sourceObjectCode }}</div>
              </td>
              <td>{{ alarm.severity }}</td>
              <td>{{ alarm.status }}</td>
              <td>{{ alarm.repeatCount }}</td>
              <td>{{ alarm.lastOccurredAt }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </n-card>
  </MonitoringPageSkeleton>
</template>

<style scoped>
.ledger-table {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  padding: 12px 10px;
  text-align: left;
  border-bottom: 1px solid var(--n-border-color);
  vertical-align: top;
}

th {
  color: var(--n-text-color-2);
  font-weight: 600;
}

.ledger-title {
  font-weight: 600;
}

.ledger-subtitle {
  margin-top: 4px;
  color: var(--n-text-color-3);
  font-size: 12px;
}
</style>
