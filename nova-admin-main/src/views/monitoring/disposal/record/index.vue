<script setup lang="ts">
import type { DisposalRecord, OutboxRecord } from '@/service'
import {
  fetchCompletedDisposals,
  fetchOutboxRecords,
  processNextOutboxRecord,
} from '@/service'
import MonitoringPageSkeleton from '../../components/MonitoringPageSkeleton.vue'

const message = useMessage()
const loading = ref(false)
const completed = ref<DisposalRecord[]>([])
const outbox = ref<OutboxRecord[]>([])

async function loadPage() {
  loading.value = true
  try {
    const [completedResult, outboxResult] = await Promise.all([
      fetchCompletedDisposals(),
      fetchOutboxRecords({ page: 1, pageSize: 100 }),
    ])
    if (completedResult.isSuccess)
      completed.value = completedResult.data.records
    if (outboxResult.isSuccess)
      outbox.value = outboxResult.data.records
  }
  finally {
    loading.value = false
  }
}

async function handleProcessNext() {
  const result = await processNextOutboxRecord()
  if (result.isSuccess) {
    message.success(result.data.processed ? `已处理，状态 ${result.data.status}` : '没有可处理的 Outbox 记录')
    await loadPage()
  }
}

onMounted(loadPage)
</script>

<template>
  <MonitoringPageSkeleton
    title="处置记录"
    category="报警信息处置"
    description="查看已完成的处置记录以及隐患任务 Outbox 的投递状态。"
    :loading="loading"
  >
    <template #actions>
      <n-button secondary @click="loadPage">
        <template #icon><nova-icon icon="icon-park-outline:refresh" /></template>
        刷新
      </n-button>
      <n-button type="primary" @click="handleProcessNext">处理下一条 Outbox</n-button>
    </template>

    <n-card title="已完成处置">
      <n-empty v-if="!completed.length" description="暂无已完成处置" />
      <n-list v-else>
        <n-list-item v-for="record in completed" :key="record.id">
          <div class="row-title">{{ record.action }} · {{ record.status }}</div>
          <div class="row-subtitle">
            报警 {{ record.alarmId }}，隐患任务 {{ record.hazardTaskCode || '-' }}，{{ record.createdAt }}
          </div>
        </n-list-item>
      </n-list>
    </n-card>

    <n-card title="Outbox 状态">
      <n-empty v-if="!outbox.length" description="暂无 Outbox 记录" />
      <div v-else class="runtime-table">
        <table>
          <thead>
            <tr>
              <th>聚合 ID</th>
              <th>状态</th>
              <th>尝试次数</th>
              <th>下一次重试</th>
              <th>错误</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="record in outbox" :key="record.id">
              <td>{{ record.aggregateId }}</td>
              <td>{{ record.status }}</td>
              <td>{{ record.attempts }} / {{ record.maxAttempts }}</td>
              <td>{{ record.nextAttemptAt }}</td>
              <td>{{ record.lastError || '-' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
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
</style>
