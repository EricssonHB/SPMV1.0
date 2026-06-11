<script setup lang="ts">
import type { AlarmRecord, DisposalRecord } from '@/service'
import {
  disposeAlarm,
  fetchMonitoringAlarms,
  fetchPendingDisposals,
} from '@/service'
import MonitoringPageSkeleton from '../../components/MonitoringPageSkeleton.vue'

const message = useMessage()
const loading = ref(false)
const alarms = ref<AlarmRecord[]>([])
const pendingRecords = ref<DisposalRecord[]>([])
const actionForm = reactive({
  alarmId: '',
  action: 'ACKNOWLEDGE_ONLY' as DisposalRecord['action'],
  reason: '',
})

async function loadPage() {
  loading.value = true
  try {
    const [alarmsResult, pendingResult] = await Promise.all([
      fetchMonitoringAlarms({ status: 'ACTIVE', page: 1, pageSize: 100 }),
      fetchPendingDisposals(),
    ])
    if (alarmsResult.isSuccess)
      alarms.value = alarmsResult.data.records
    if (pendingResult.isSuccess)
      pendingRecords.value = pendingResult.data.records
  }
  finally {
    loading.value = false
  }
}

function fillAction(alarm: AlarmRecord) {
  actionForm.alarmId = alarm.id
  actionForm.reason = alarm.title
}

async function submitDisposal() {
  if (!actionForm.alarmId) {
    message.warning('请先选择一条报警')
    return
  }
  const result = await disposeAlarm(actionForm.alarmId, {
    action: actionForm.action,
    reason: actionForm.reason || undefined,
  })
  if (result.isSuccess) {
    message.success('报警已提交处置')
    await loadPage()
  }
}

onMounted(loadPage)
</script>

<template>
  <MonitoringPageSkeleton
    title="报警处置清单"
    category="报警信息处置"
    description="选择活动报警，按不同动作提交处置，并查看待完成的处置记录。"
    :loading="loading"
  >
    <template #actions>
      <n-button secondary @click="loadPage">
        <template #icon><nova-icon icon="icon-park-outline:refresh" /></template>
        刷新
      </n-button>
    </template>

    <n-card title="提交处置">
      <n-space vertical>
        <n-select
          v-model:value="actionForm.alarmId"
          :options="alarms.map(alarm => ({ label: `${alarm.title} (${alarm.sourceObjectCode})`, value: alarm.id }))"
          placeholder="选择报警"
          clearable
        />
        <n-select
          v-model:value="actionForm.action"
          :options="[
            { label: '仅确认', value: 'ACKNOWLEDGE_ONLY' },
            { label: '启动应急', value: 'START_EMERGENCY_RESPONSE' },
            { label: '生成隐患任务', value: 'CREATE_HAZARD_TASK' },
          ]"
        />
        <n-input v-model:value="actionForm.reason" type="textarea" placeholder="处置原因" />
        <n-flex justify="end">
          <n-button type="primary" @click="submitDisposal">提交处置</n-button>
        </n-flex>
      </n-space>
    </n-card>

    <n-card title="活动报警">
      <n-empty v-if="!alarms.length" description="暂无活动报警" />
      <n-list v-else>
        <n-list-item v-for="alarm in alarms" :key="alarm.id">
          <n-flex justify="space-between" align="center">
            <div>
              <div class="row-title">{{ alarm.title }}</div>
              <div class="row-subtitle">{{ alarm.sourceType }} · {{ alarm.sourceObjectCode }} · {{ alarm.lastOccurredAt }}</div>
            </div>
            <n-button text type="primary" @click="fillAction(alarm)">选择</n-button>
          </n-flex>
        </n-list-item>
      </n-list>
    </n-card>

    <n-card title="待完成处置">
      <n-empty v-if="!pendingRecords.length" description="暂无待完成记录" />
      <n-list v-else>
        <n-list-item v-for="record in pendingRecords" :key="record.id">
          <div class="row-title">{{ record.action }} · {{ record.status }}</div>
          <div class="row-subtitle">{{ record.alarmId }} · {{ record.createdAt }}</div>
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
