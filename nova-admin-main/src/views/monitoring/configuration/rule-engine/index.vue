<script setup lang="ts">
import type { RuleSummaryRecord } from '@/service'
import { createRuleNewVersion, disableRule, fetchRules, publishRule, testRunRule } from '@/service'
import MonitoringPageSkeleton from '../../components/MonitoringPageSkeleton.vue'

const message = useMessage()
const loading = ref(false)
const rules = ref<RuleSummaryRecord[]>([])
const testResult = ref<string>('')

async function loadRules() {
  loading.value = true
  try {
    const result = await fetchRules({ page: 1, pageSize: 100 })
    if (result.isSuccess)
      rules.value = result.data.records
  }
  finally {
    loading.value = false
  }
}

async function handlePublish(rule: RuleSummaryRecord) {
  const result = await publishRule(rule.id)
  if (result.isSuccess) {
    message.success(`规则 ${rule.code} 已发布`)
    await loadRules()
  }
}

async function handleNewVersion(rule: RuleSummaryRecord) {
  const result = await createRuleNewVersion(rule.id)
  if (result.isSuccess) {
    message.success(`规则 ${rule.code} 已创建新草稿`)
    await loadRules()
  }
}

async function handleDisable(rule: RuleSummaryRecord) {
  const result = await disableRule(rule.id)
  if (result.isSuccess) {
    message.success(`规则 ${rule.code} 已停用`)
    await loadRules()
  }
}

async function handleTestRun(rule: RuleSummaryRecord) {
  const result = await testRunRule(rule.id, {
    now: new Date().toISOString(),
    latestValues: {},
    telemetryHistory: {},
    eventHistory: [],
    windowState: {},
    activeAlarm: false,
    maintenanceWindows: [],
  })
  if (result.isSuccess)
    testResult.value = JSON.stringify(result.data, null, 2)
}

onMounted(loadRules)
</script>

<template>
  <MonitoringPageSkeleton
    title="规则引擎"
    category="报警配置管理"
    description="查看规则生命周期状态，并执行发布、新建版本和试运行。"
    :loading="loading"
  >
    <template #actions>
      <n-button secondary @click="loadRules">
        <template #icon><nova-icon icon="icon-park-outline:refresh" /></template>
        刷新
      </n-button>
    </template>

    <n-card title="规则列表">
      <n-empty v-if="!rules.length" description="暂无规则" />
      <div v-else class="runtime-table">
        <table>
          <thead>
            <tr>
              <th>规则</th>
              <th>来源</th>
              <th>级别</th>
              <th>状态</th>
              <th>版本</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="rule in rules" :key="rule.id">
              <td>{{ rule.name }}<div class="cell-sub">{{ rule.code }}</div></td>
              <td>{{ rule.sourceType }}</td>
              <td>{{ rule.severity }}</td>
              <td>{{ rule.status }}</td>
              <td>草稿 {{ rule.draftVersionNumber ?? '-' }} / 发布 {{ rule.publishedVersionNumber ?? '-' }}</td>
              <td>
                <n-space>
                  <n-button text type="primary" @click="handleTestRun(rule)">试运行</n-button>
                  <n-button v-if="rule.currentDraftVersionId" text type="primary" @click="handlePublish(rule)">发布</n-button>
                  <n-button v-if="!rule.currentDraftVersionId && rule.publishedVersionId" text type="primary" @click="handleNewVersion(rule)">新版本</n-button>
                  <n-button v-if="rule.status === 'PUBLISHED'" text type="warning" @click="handleDisable(rule)">停用</n-button>
                </n-space>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </n-card>

    <n-card title="试运行结果">
      <n-empty v-if="!testResult" description="点击规则行中的试运行查看结果" />
      <pre v-else class="result-block">{{ testResult }}</pre>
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

.result-block {
  margin: 0;
  white-space: pre-wrap;
}
</style>
