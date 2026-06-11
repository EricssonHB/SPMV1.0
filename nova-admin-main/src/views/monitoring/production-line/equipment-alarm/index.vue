<script setup lang="ts">
import MonitoringAlarmLedgerPage from '../../components/MonitoringAlarmLedgerPage.vue'
</script>

<template>
  <MonitoringAlarmLedgerPage
    title="设备报警台账"
    category="产线在线监测"
    description="查看设备类报警的当前状态、重复次数和最新发生时间。"
    source-type="DEVICE"
  />
</template>
