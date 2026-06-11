<script setup lang="ts">
import type { DeviceRuntimeRecord } from '@/service'
import { fetchDeviceRuntime } from '@/service'
import MonitoringPageSkeleton from '../../components/MonitoringPageSkeleton.vue'

const loading = ref(false)
const filters = reactive({
  areaCode: '',
  roomCode: '',
})
const records = ref<DeviceRuntimeRecord[]>([])

async function loadRecords() {
  loading.value = true
  try {
    const result = await fetchDeviceRuntime({
      areaCode: filters.areaCode || undefined,
      roomCode: filters.roomCode || undefined,
      page: 1,
      pageSize: 100,
    })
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
    title="设备实时监测"
    category="产线在线监测"
    description="按区域和房间查看设备实时数据，并联动展示设备档案中的类型、机型、工房和责任人。"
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

    <n-card title="筛选">
      <n-flex :wrap="true">
        <n-input v-model:value="filters.areaCode" placeholder="区域编码 AREA-01" clearable />
        <n-input v-model:value="filters.roomCode" placeholder="房间编码 ROOM-01" clearable />
        <n-button type="primary" @click="loadRecords">查询</n-button>
      </n-flex>
    </n-card>

    <n-card title="实时台账">
      <n-empty v-if="!records.length" description="暂无实时台账" />
      <div v-else class="runtime-table">
        <table>
          <thead>
            <tr>
              <th>设备</th>
              <th>类型 / 机型</th>
              <th>监测点 / 指标</th>
              <th>工房 / 责任人</th>
              <th>区域 / 房间</th>
              <th>最新值</th>
              <th>持续时长</th>
              <th>样本数</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="record in records" :key="record.pointCode">
              <td>
                {{ record.deviceName || record.pointName }}
                <div class="cell-sub">{{ record.deviceCode || record.pointCode }}</div>
              </td>
              <td>{{ record.deviceType || '-' }} / {{ record.modelName || '-' }}</td>
              <td>
                {{ record.pointName }}
                <div class="cell-sub">{{ record.metricKey }}</div>
              </td>
              <td>{{ record.buildingName || '-' }} / {{ record.manager || '-' }}</td>
              <td>{{ record.areaCode || '-' }} / {{ record.roomCode || '-' }}</td>
              <td>{{ record.latestValue ?? '-' }}</td>
              <td>{{ record.durationMinutes }} 分钟</td>
              <td>{{ record.sampleCount }}</td>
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
  vertical-align: top;
}

.cell-sub {
  margin-top: 4px;
  color: var(--n-text-color-3);
  font-size: 12px;
}
</style>
