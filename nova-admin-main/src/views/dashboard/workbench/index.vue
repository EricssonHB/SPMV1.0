<script setup lang="ts">
import type { SafetyOverview } from '@/service'
import { fetchSafetyOverview } from '@/service'

const fallbackOverview: SafetyOverview = {
  metrics: [
    { label: '重大风险源', value: 12, unit: '处', status: 'warning', icon: 'icon-park-outline:fire' },
    { label: '今日报警', value: 28, unit: '条', status: 'error', icon: 'icon-park-outline:alarm' },
    { label: '待处置隐患', value: 17, unit: '项', status: 'warning', icon: 'icon-park-outline:list-bottom' },
    { label: '特殊作业中', value: 6, unit: '票', status: 'info', icon: 'icon-park-outline:workbench' },
    { label: '设备在线率', value: 97.6, unit: '%', status: 'success', icon: 'icon-park-outline:heartbeat' },
    { label: '人员在岗', value: 486, unit: '人', status: 'success', icon: 'icon-park-outline:people' },
  ],
  alarmTrend: [
    { time: '08:00', alarms: 3, hazards: 1 },
    { time: '10:00', alarms: 8, hazards: 3 },
    { time: '12:00', alarms: 5, hazards: 2 },
    { time: '14:00', alarms: 9, hazards: 4 },
    { time: '16:00', alarms: 3, hazards: 1 },
  ],
  riskDistribution: [
    { level: '重大风险', count: 4, color: '#d03050' },
    { level: '较大风险', count: 8, color: '#f0a020' },
    { level: '一般风险', count: 21, color: '#2080f0' },
    { level: '低风险', count: 35, color: '#18a058' },
  ],
  activeAlarms: [
    { id: 'ALM20260601001', level: '紧急', source: '硝化车间反应釜 R-102', content: '温度超过一级阈值', time: '2026-06-01 09:18', owner: '中控班组' },
    { id: 'ALM20260601002', level: '预警', source: '甲类仓库气体探头 G-08', content: '可燃气体浓度升高', time: '2026-06-01 09:32', owner: '仓储班组' },
  ],
  todoTasks: [
    { title: '隐患整改验收', module: '双重预防', count: 7 },
    { title: '维保任务确认', module: '设备健康', count: 5 },
    { title: '作业票审批', module: '特殊作业', count: 4 },
  ],
}

const overview = ref<SafetyOverview>(fallbackOverview)
const loading = ref(false)
const maxTrendValue = computed(() => {
  return Math.max(...overview.value.alarmTrend.map(item => Math.max(item.alarms, item.hazards)), 1)
})

async function loadOverview() {
  loading.value = true
  try {
    const result = await fetchSafetyOverview()
    if (result.isSuccess && result.data)
      overview.value = result.data
  }
  finally {
    loading.value = false
  }
}

onMounted(loadOverview)
</script>

<template>
  <n-space vertical :size="16">
    <n-card>
      <n-flex justify="space-between" align="center">
        <div>
          <n-text depth="3">
            安全生产管控系统
          </n-text>
          <n-h2 class="mb-0 mt-2">
            企业安全态势总览
          </n-h2>
          <n-text depth="2">
            汇聚基础数据、在线监测、双重预防、设备健康、特殊作业、定位与培考关键指标。
          </n-text>
        </div>
        <n-button :loading="loading" secondary @click="loadOverview">
          <template #icon>
            <nova-icon icon="icon-park-outline:refresh" />
          </template>
          刷新
        </n-button>
      </n-flex>
    </n-card>

    <n-grid :x-gap="16" :y-gap="16" :cols="6" item-responsive responsive="screen">
      <n-gi
        v-for="metric in overview.metrics"
        :key="metric.label"
        span="3 m:2 xl:1"
      >
        <n-card>
          <n-thing>
            <template #avatar>
              <n-icon-wrapper :size="44" :border-radius="6" :color="`var(--${metric.status}-color)`">
                <nova-icon :size="24" :icon="metric.icon" />
              </n-icon-wrapper>
            </template>
            <template #header>
              <n-statistic :label="metric.label">
                <n-number-animation :from="0" :to="metric.value" show-separator />
                <template #suffix>
                  {{ metric.unit }}
                </template>
              </n-statistic>
            </template>
          </n-thing>
        </n-card>
      </n-gi>
    </n-grid>

    <n-grid :x-gap="16" :y-gap="16" :cols="3" item-responsive responsive="screen">
      <n-gi span="3 l:2">
        <n-card title="报警与隐患趋势">
          <div class="trend-list">
            <div
              v-for="item in overview.alarmTrend"
              :key="item.time"
              class="trend-row"
            >
              <n-text class="trend-time" depth="3">
                {{ item.time }}
              </n-text>
              <div class="trend-bars">
                <div class="trend-track">
                  <div class="trend-bar alarm" :style="{ width: `${item.alarms / maxTrendValue * 100}%` }" />
                </div>
                <div class="trend-track">
                  <div class="trend-bar hazard" :style="{ width: `${item.hazards / maxTrendValue * 100}%` }" />
                </div>
              </div>
              <n-text class="trend-count">
                {{ item.alarms }} / {{ item.hazards }}
              </n-text>
            </div>
          </div>
        </n-card>
      </n-gi>

      <n-gi span="3 l:1">
        <n-card title="风险等级分布">
          <n-space vertical>
            <div
              v-for="item in overview.riskDistribution"
              :key="item.level"
              class="risk-row"
            >
              <span class="risk-dot" :style="{ backgroundColor: item.color }" />
              <n-text>{{ item.level }}</n-text>
              <n-progress
                type="line"
                :percentage="Math.min(item.count * 2, 100)"
                :show-indicator="false"
                class="risk-progress"
              />
              <n-text strong>
                {{ item.count }}
              </n-text>
            </div>
          </n-space>
        </n-card>
      </n-gi>
    </n-grid>

    <n-grid :x-gap="16" :y-gap="16" :cols="3" item-responsive responsive="screen">
      <n-gi span="3 l:2">
        <n-card title="活动报警">
          <n-data-table
            :bordered="false"
            :pagination="false"
            :columns="[
              { title: '报警编号', key: 'id', width: 160 },
              { title: '等级', key: 'level', width: 90 },
              { title: '来源', key: 'source', minWidth: 180 },
              { title: '内容', key: 'content', minWidth: 180 },
              { title: '发生时间', key: 'time', width: 160 },
              { title: '责任班组', key: 'owner', width: 110 },
            ]"
            :data="overview.activeAlarms"
          />
        </n-card>
      </n-gi>

      <n-gi span="3 l:1">
        <n-card title="业务待办">
          <n-list>
            <n-list-item
              v-for="task in overview.todoTasks"
              :key="task.title"
            >
              <n-flex justify="space-between" align="center" class="w-full">
                <div>
                  <n-text strong>
                    {{ task.title }}
                  </n-text>
                  <div>
                    <n-text depth="3">
                      {{ task.module }}
                    </n-text>
                  </div>
                </div>
                <n-tag type="warning" :bordered="false">
                  {{ task.count }}
                </n-tag>
              </n-flex>
            </n-list-item>
          </n-list>
        </n-card>
      </n-gi>
    </n-grid>
  </n-space>
</template>

<style scoped>
.trend-list {
  display: grid;
  gap: 14px;
}

.trend-row {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr) 72px;
  gap: 12px;
  align-items: center;
}

.trend-bars {
  display: grid;
  gap: 6px;
}

.trend-track {
  height: 8px;
  overflow: hidden;
  background: var(--divider-color);
  border-radius: 3px;
}

.trend-bar {
  height: 100%;
  border-radius: 3px;
}

.trend-bar.alarm {
  background: var(--error-color);
}

.trend-bar.hazard {
  background: var(--warning-color);
}

.trend-count {
  text-align: right;
}

.risk-row {
  display: grid;
  grid-template-columns: 10px 82px minmax(0, 1fr) 36px;
  gap: 10px;
  align-items: center;
}

.risk-dot {
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

.risk-progress {
  min-width: 0;
}
</style>
