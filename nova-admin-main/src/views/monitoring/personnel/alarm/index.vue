<script setup lang="ts">
import MonitoringAlarmLedgerPage from '../../components/MonitoringAlarmLedgerPage.vue'
</script>

<template>
  <MonitoringAlarmLedgerPage
    title="人员报警台账"
    category="人员定位报警"
    description="查看人员类报警的当前状态、重复次数和最新发生时间。"
    source-type="PERSONNEL"
  />
</template>
