<script setup lang="ts">
import type { LatestTelemetryRecord, MonitoringPointRecord } from '@/service'
import { fetchLatestTelemetry, fetchMonitoringPoints } from '@/service'
import MonitoringPageSkeleton from '../../components/MonitoringPageSkeleton.vue'

const loading = ref(false)
const pointStates = ref<Array<MonitoringPointRecord & { latest: LatestTelemetryRecord | null }>>([])

async function loadEnvironmentLedger() {
  loading.value = true
  try {
    const pointsResult = await fetchMonitoringPoints({ page: 1, pageSize: 20, enabled: true })
    if (!pointsResult.isSuccess) {
      return
    }

    const records = await Promise.all(
      pointsResult.data.records.map(async (point) => {
        const latestResult = await fetchLatestTelemetry(point.code)
        return {
          ...point,
          latest: latestResult.isSuccess ? latestResult.data : null,
        }
      }),
    )
    pointStates.value = records
  }
  finally {
    loading.value = false
  }
}

onMounted(loadEnvironmentLedger)
</script>

<template>
  <MonitoringPageSkeleton
    title="环境监测台账"
    category="产线在线监测"
    description="查看监测点的最新采样值、质量状态以及所属区域。"
    :loading="loading"
  >
    <template #actions>
      <n-button secondary @click="loadEnvironmentLedger">
        <template #icon>
          <nova-icon icon="icon-park-outline:refresh" />
        </template>
        刷新
      </n-button>
    </template>

    <n-card title="环境监测明细">
      <n-empty v-if="!pointStates.length" description="暂无监测点数据" />
      <div v-else class="runtime-table">
        <table>
          <thead>
            <tr>
              <th>监测点</th>
              <th>指标</th>
              <th>最新值</th>
              <th>质量</th>
              <th>区域 / 房间</th>
              <th>采样时间</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="point in pointStates" :key="point.id">
              <td>{{ point.name }}<div class="cell-sub">{{ point.code }}</div></td>
              <td>{{ point.metricKey }}</td>
              <td>{{ point.latest?.value ?? '-' }}</td>
              <td>{{ point.latest?.quality ?? '-' }}</td>
              <td>{{ point.areaCode || '-' }} / {{ point.roomCode || '-' }}</td>
              <td>{{ point.latest?.occurredAt ?? '-' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </n-card>
  </MonitoringPageSkeleton>
</template>

<style scoped>
.runtime-table {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  padding: 12px 10px;
  border-bottom: 1px solid var(--n-border-color);
  text-align: left;
}

.cell-sub {
  margin-top: 4px;
  color: var(--n-text-color-3);
  font-size: 12px;
}
</style>
