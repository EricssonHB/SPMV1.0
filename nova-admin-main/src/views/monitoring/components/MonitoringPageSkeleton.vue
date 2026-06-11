<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  category: string
  description: string
  loading?: boolean
}>(), {
  loading: false,
})
</script>

<template>
  <div class="monitoring-page">
    <n-space vertical :size="16">
      <n-card>
        <n-flex justify="space-between" align="start" :wrap="true" :size="[16, 16]">
          <div class="monitoring-page__intro">
            <n-tag type="info" :bordered="false">
              {{ category }}
            </n-tag>
            <div>
              <h1 class="monitoring-page__title">
                {{ title }}
              </h1>
              <p class="monitoring-page__description">
                {{ description }}
              </p>
            </div>
          </div>
          <n-space>
            <slot name="actions" />
          </n-space>
        </n-flex>
      </n-card>

      <n-spin :show="loading">
        <n-space vertical :size="16">
          <slot />
        </n-space>
      </n-spin>
    </n-space>
  </div>
</template>

<style scoped>
.monitoring-page {
  padding: 16px;
}

.monitoring-page__intro {
  display: grid;
  gap: 12px;
}

.monitoring-page__title {
  margin: 0;
  font-size: 24px;
  line-height: 1.4;
}

.monitoring-page__description {
  margin: 8px 0 0;
  color: var(--n-text-color-3);
  line-height: 1.7;
}
</style>
