<script setup lang="ts">
import DataManagementPage from '../components/DataManagementPage.vue'
import { businessPages } from '../configs'

const route = useRoute()
const pageKey = computed(() => String(route.name || 'factory'))
const config = computed(() => businessPages[pageKey.value] || businessPages.factory)
</script>

<template>
  <DataManagementPage :config="config" />
</template>
