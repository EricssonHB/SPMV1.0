<script setup lang="ts">
import type { DeviceRuntimeRecord } from '@/service'
import { fetchDeviceRuntime } from '@/service'
import MonitoringPageSkeleton from '../../components/MonitoringPageSkeleton.vue'

const loading = ref(false)
const records = ref<DeviceRuntimeRecord[]>([])

const totals = computed(() => ({
  runtimeMinutes: records.value.reduce((total, item) => total + item.durationMinutes, 0),
  sampleCount: records.value.reduce((total, item) => total + item.sampleCount, 0),
}))

async function loadRecords() {
  loading.value = true
  try {
    const result = await fetchDeviceRuntime({ page: 1, pageSize: 100 })
    if (result.isSuccess)
      records.value = result.data.records
  }
  finally {
    loading.value = false
  }
}

onMounted(loadRecords)
</script>

<template>
  <MonitoringPageSkeleton
    title="设备运行台账"
    category="产线在线监测"
    description="聚合展示设备运行时长、采样数量和关键最新值。"
    :loading="loading"
  >
    <template #actions>
      <n-button secondary @click="loadRecords">
        <template #icon>
          <nova-icon icon="icon-park-outline:refresh" />
        </template>
        刷新
      </n-button>
    </template>

    <n-grid :cols="2" :x-gap="16">
      <n-gi>
        <n-card><n-statistic label="累计运行时长（分钟）" :value="totals.runtimeMinutes" /></n-card>
      </n-gi>
      <n-gi>
        <n-card><n-statistic label="累计采样数量" :value="totals.sampleCount" /></n-card>
      </n-gi>
    </n-grid>

    <n-card title="运行明细">
      <n-list v-if="records.length">
        <n-list-item v-for="record in records" :key="record.pointCode">
          <n-flex justify="space-between" align="center">
            <div>
              <div class="row-title">{{ record.pointName }}</div>
              <div class="row-subtitle">{{ record.pointCode }} · {{ record.startedAt }} ~ {{ record.endedAt }}</div>
            </div>
            <div class="row-metric">{{ record.durationMinutes }} 分钟 / {{ record.sampleCount }} 条</div>
          </n-flex>
        </n-list-item>
      </n-list>
      <n-empty v-else description="暂无设备运行台账" />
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

.row-metric {
  text-align: right;
}
</style>
