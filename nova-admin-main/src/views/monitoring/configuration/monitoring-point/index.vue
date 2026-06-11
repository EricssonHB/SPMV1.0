<script setup lang="ts">
import type { MonitoringPointRecord } from '@/service'
import {
  createMonitoringPoint,
  deleteMonitoringPoint,
  fetchMonitoringPoints,
  previewMonitoringPoint,
  updateMonitoringPointStatus,
} from '@/service'
import MonitoringPageSkeleton from '../../components/MonitoringPageSkeleton.vue'

const message = useMessage()
const loading = ref(false)
const points = ref<MonitoringPointRecord[]>([])
const previewText = ref('')
const showCreateModal = ref(false)
const createForm = reactive({
  code: '',
  name: '',
  metricKey: '',
  sourceAddress: '',
  adapterConnectionId: '',
  areaCode: '',
  roomCode: '',
})

async function loadPoints() {
  loading.value = true
  try {
    const result = await fetchMonitoringPoints({ page: 1, pageSize: 100 })
    if (result.isSuccess)
      points.value = result.data.records
  }
  finally {
    loading.value = false
  }
}

async function handlePreview(point: MonitoringPointRecord) {
  const result = await previewMonitoringPoint(point.id)
  if (result.isSuccess)
    previewText.value = JSON.stringify(result.data, null, 2)
}

async function handleToggle(point: MonitoringPointRecord) {
  const result = await updateMonitoringPointStatus(point.id, !point.enabled)
  if (result.isSuccess) {
    message.success(`监测点 ${point.code} 已${point.enabled ? '停用' : '启用'}`)
    await loadPoints()
  }
}

async function handleDelete(point: MonitoringPointRecord) {
  const result = await deleteMonitoringPoint(point.id)
  if (result.isSuccess) {
    message.success(`监测点 ${point.code} 已删除`)
    await loadPoints()
  }
}

async function handleCreate() {
  const result = await createMonitoringPoint({
    ...createForm,
    areaCode: createForm.areaCode || undefined,
    roomCode: createForm.roomCode || undefined,
  })
  if (result.isSuccess) {
    message.success(`监测点 ${createForm.code} 已创建`)
    showCreateModal.value = false
    createForm.code = ''
    createForm.name = ''
    createForm.metricKey = ''
    createForm.sourceAddress = ''
    createForm.adapterConnectionId = ''
    createForm.areaCode = ''
    createForm.roomCode = ''
    await loadPoints()
  }
}

onMounted(loadPoints)
</script>

<template>
  <MonitoringPageSkeleton
    title="监测点配置"
    category="报警配置管理"
    description="查看监测点台账，执行预览、启停和基础新增。"
    :loading="loading"
  >
    <template #actions>
      <n-button secondary @click="loadPoints">
        <template #icon><nova-icon icon="icon-park-outline:refresh" /></template>
        刷新
      </n-button>
      <n-button type="primary" @click="showCreateModal = true">新增监测点</n-button>
    </template>

    <n-card title="监测点列表">
      <n-empty v-if="!points.length" description="暂无监测点" />
      <div v-else class="runtime-table">
        <table>
          <thead>
            <tr>
              <th>监测点</th>
              <th>指标</th>
              <th>区域 / 房间</th>
              <th>状态</th>
              <th>连接</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="point in points" :key="point.id">
              <td>{{ point.name }}<div class="cell-sub">{{ point.code }}</div></td>
              <td>{{ point.metricKey }}</td>
              <td>{{ point.areaCode || '-' }} / {{ point.roomCode || '-' }}</td>
              <td>{{ point.status }} / {{ point.enabled ? '启用' : '停用' }}</td>
              <td>{{ point.adapterConnectionId }}</td>
              <td>
                <n-space>
                  <n-button text type="primary" @click="handlePreview(point)">预览</n-button>
                  <n-button text type="primary" @click="handleToggle(point)">{{ point.enabled ? '停用' : '启用' }}</n-button>
                  <n-button text type="error" @click="handleDelete(point)">删除</n-button>
                </n-space>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </n-card>

    <n-card title="数据预览">
      <n-empty v-if="!previewText" description="点击预览查看样例报文" />
      <pre v-else class="result-block">{{ previewText }}</pre>
    </n-card>

    <n-modal v-model:show="showCreateModal" preset="card" title="新增监测点" style="width: 680px">
      <n-space vertical>
        <n-input v-model:value="createForm.code" placeholder="编码" />
        <n-input v-model:value="createForm.name" placeholder="名称" />
        <n-input v-model:value="createForm.metricKey" placeholder="指标 key" />
        <n-input v-model:value="createForm.sourceAddress" placeholder="数据源地址" />
        <n-input v-model:value="createForm.adapterConnectionId" placeholder="连接 ID" />
        <n-input v-model:value="createForm.areaCode" placeholder="区域编码" />
        <n-input v-model:value="createForm.roomCode" placeholder="房间编码" />
        <n-flex justify="end">
          <n-button @click="showCreateModal = false">取消</n-button>
          <n-button type="primary" @click="handleCreate">保存</n-button>
        </n-flex>
      </n-space>
    </n-modal>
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

.result-block {
  margin: 0;
  white-space: pre-wrap;
}
</style>
