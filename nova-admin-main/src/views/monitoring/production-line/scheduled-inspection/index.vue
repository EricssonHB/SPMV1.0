<script setup lang="ts">
import type { InspectionExecutionRecord, InspectionTaskRecord } from '@/service'
import {
  fetchInspectionExecutions,
  fetchInspectionTasks,
  runDueInspectionTasks,
  runInspectionTask,
} from '@/service'
import MonitoringPageSkeleton from '../../components/MonitoringPageSkeleton.vue'

const message = useMessage()
const loading = ref(false)
const executionLoading = ref(false)
const tasks = ref<InspectionTaskRecord[]>([])
const selectedTask = ref<InspectionTaskRecord | null>(null)
const executions = ref<InspectionExecutionRecord[]>([])

async function loadTasks() {
  loading.value = true
  try {
    const result = await fetchInspectionTasks({ page: 1, pageSize: 100 })
    if (result.isSuccess)
      tasks.value = result.data.records
  }
  finally {
    loading.value = false
  }
}

async function loadExecutions(task: InspectionTaskRecord) {
  selectedTask.value = task
  executionLoading.value = true
  try {
    const result = await fetchInspectionExecutions(task.id)
    if (result.isSuccess)
      executions.value = result.data.records
  }
  finally {
    executionLoading.value = false
  }
}

async function handleRunDue() {
  const result = await runDueInspectionTasks()
  if (result.isSuccess) {
    message.success(`已触发 ${result.data.triggeredCount} 个任务，异常 ${result.data.abnormalCount} 个`)
    await loadTasks()
    if (selectedTask.value)
      await loadExecutions(selectedTask.value)
  }
}

async function handleRunTask(task: InspectionTaskRecord) {
  const result = await runInspectionTask(task.id)
  if (result.isSuccess) {
    message.success(`任务 ${task.code} 执行完成`)
    await loadTasks()
    await loadExecutions(task)
  }
}

onMounted(loadTasks)
</script>

<template>
  <MonitoringPageSkeleton
    title="定时巡检任务"
    category="产线在线监测"
    description="查看巡检任务配置，手动执行任务并追踪执行结果。"
    :loading="loading"
  >
    <template #actions>
      <n-button secondary @click="loadTasks">
        <template #icon><nova-icon icon="icon-park-outline:refresh" /></template>
        刷新
      </n-button>
      <n-button type="primary" @click="handleRunDue">
        触发到期任务
      </n-button>
    </template>

    <n-card title="任务列表">
      <n-empty v-if="!tasks.length" description="暂无巡检任务" />
      <div v-else class="runtime-table">
        <table>
          <thead>
            <tr>
              <th>任务</th>
              <th>目标点位</th>
              <th>阈值</th>
              <th>周期</th>
              <th>状态</th>
              <th>最近执行</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="task in tasks" :key="task.id">
              <td>{{ task.name }}<div class="cell-sub">{{ task.code }}</div></td>
              <td>{{ task.targetCode }}</td>
              <td>{{ task.latestValueThreshold.comparator }} {{ task.latestValueThreshold.value }}</td>
              <td>{{ task.intervalMinutes }} 分钟</td>
              <td>{{ task.status }}</td>
              <td>{{ task.lastExecutedAt || '-' }}</td>
              <td>
                <n-space>
                  <n-button text type="primary" @click="loadExecutions(task)">记录</n-button>
                  <n-button text type="primary" @click="handleRunTask(task)">执行</n-button>
                </n-space>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </n-card>

    <n-card :title="selectedTask ? `${selectedTask.name} 执行记录` : '执行记录'">
      <n-spin :show="executionLoading">
        <n-empty v-if="!selectedTask" description="请选择任务查看记录" />
        <n-list v-else-if="executions.length">
          <n-list-item v-for="execution in executions" :key="execution.id">
            <div class="row-title">{{ execution.result }} · {{ execution.triggerType }}</div>
            <div class="row-subtitle">
              观察值 {{ execution.observedValue ?? '-' }}，阈值 {{ execution.threshold.comparator }} {{ execution.threshold.value }}，执行于 {{ execution.executedAt }}
            </div>
          </n-list-item>
        </n-list>
        <n-empty v-else description="暂无执行记录" />
      </n-spin>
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

.cell-sub,
.row-subtitle {
  margin-top: 4px;
  color: var(--n-text-color-3);
  font-size: 12px;
}

.row-title {
  font-weight: 600;
}
</style>
