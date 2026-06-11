-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- EnableExtension
CREATE EXTENSION IF NOT EXISTS timescaledb;

-- CreateEnum
CREATE TYPE "RecordStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'DELETED');

-- CreateEnum
CREATE TYPE "AdapterType" AS ENUM ('MOCK', 'MQTT', 'OPCUA', 'VIDEO', 'LOCATION');

-- CreateEnum
CREATE TYPE "ConnectionStatus" AS ENUM ('DISCONNECTED', 'CONNECTING', 'CONNECTED', 'DEGRADED', 'FAILED');

-- CreateEnum
CREATE TYPE "DataQuality" AS ENUM ('GOOD', 'UNCERTAIN', 'BAD');

-- CreateEnum
CREATE TYPE "RuntimeSessionStatus" AS ENUM ('RUNNING', 'STOPPED', 'FAULTED');

-- CreateEnum
CREATE TYPE "InspectionTaskStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'CLOSED');

-- CreateEnum
CREATE TYPE "InspectionExecutionStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "AlarmRuleStatus" AS ENUM ('DRAFT', 'ACTIVE', 'DISABLED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AlarmSeverity" AS ENUM ('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "AlarmEventStatus" AS ENUM ('ACTIVE', 'ACKNOWLEDGED', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "AlarmSourceType" AS ENUM ('DEVICE', 'ENVIRONMENT', 'VIDEO', 'PERSONNEL', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AlarmDisposalAction" AS ENUM ('ACKNOWLEDGE', 'COMMENT', 'ASSIGN', 'GENERATE_HAZARD_TASK', 'MARK_FALSE_POSITIVE', 'RESOLVE', 'CLOSE');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'DELIVERED', 'FAILED', 'DEAD_LETTER');

-- CreateEnum
CREATE TYPE "VideoChannelStatus" AS ENUM ('ONLINE', 'OFFLINE', 'DEGRADED', 'DISABLED');

-- CreateTable
CREATE TABLE "AdapterConnection" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "type" "AdapterType" NOT NULL,
    "status" "ConnectionStatus" NOT NULL DEFAULT 'DISCONNECTED',
    "endpoint" VARCHAR(500),
    "secretRef" VARCHAR(500),
    "config" JSONB NOT NULL DEFAULT '{}',
    "lastConnectedAt" TIMESTAMPTZ(3),
    "lastDisconnectedAt" TIMESTAMPTZ(3),
    "lastError" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AdapterConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonitoringPoint" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "areaCode" VARCHAR(80),
    "deviceCode" VARCHAR(80),
    "roomCode" VARCHAR(80),
    "metricKey" VARCHAR(120) NOT NULL,
    "unit" VARCHAR(40),
    "sourceAddress" VARCHAR(500) NOT NULL,
    "adapterConnectionId" UUID NOT NULL,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "MonitoringPoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "telemetry_samples" (
    "id" UUID NOT NULL,
    "sampled_at" TIMESTAMPTZ(3) NOT NULL,
    "monitoringPointId" UUID NOT NULL,
    "value" DECIMAL(24,8),
    "textValue" TEXT,
    "quality" "DataQuality" NOT NULL DEFAULT 'GOOD',
    "sourceTimestamp" TIMESTAMPTZ(3),
    "ingestKey" VARCHAR(200),
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "telemetry_samples_pkey" PRIMARY KEY ("id","sampled_at")
);

-- CreateTable
CREATE TABLE "DeviceRuntimeSession" (
    "id" UUID NOT NULL,
    "monitoringPointId" UUID NOT NULL,
    "status" "RuntimeSessionStatus" NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "durationSeconds" BIGINT,
    "startValue" DECIMAL(24,8),
    "endValue" DECIMAL(24,8),
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DeviceRuntimeSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionTask" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "monitoringPointId" UUID,
    "status" "InspectionTaskStatus" NOT NULL DEFAULT 'DRAFT',
    "cronExpression" VARCHAR(120),
    "checklist" JSONB NOT NULL DEFAULT '[]',
    "assigneeRef" VARCHAR(120),
    "nextRunAt" TIMESTAMPTZ(3),
    "createdBy" VARCHAR(120) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "InspectionTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionExecution" (
    "id" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "scheduledAt" TIMESTAMPTZ(3) NOT NULL,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "status" "InspectionExecutionStatus" NOT NULL DEFAULT 'PENDING',
    "executorRef" VARCHAR(120),
    "result" JSONB NOT NULL DEFAULT '{}',
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "InspectionExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlarmRule" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "monitoringPointId" UUID,
    "sourceType" "AlarmSourceType" NOT NULL,
    "severity" "AlarmSeverity" NOT NULL,
    "status" "AlarmRuleStatus" NOT NULL DEFAULT 'DRAFT',
    "activeVersion" INTEGER,
    "createdBy" VARCHAR(120) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AlarmRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlarmRuleVersion" (
    "id" UUID NOT NULL,
    "alarmRuleId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "checksum" VARCHAR(128) NOT NULL,
    "publishedBy" VARCHAR(120),
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlarmRuleVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlarmEvent" (
    "id" UUID NOT NULL,
    "deduplicationKey" VARCHAR(240) NOT NULL,
    "sourceType" "AlarmSourceType" NOT NULL,
    "sourceRef" VARCHAR(160) NOT NULL,
    "title" VARCHAR(240) NOT NULL,
    "description" TEXT,
    "severity" "AlarmSeverity" NOT NULL,
    "status" "AlarmEventStatus" NOT NULL DEFAULT 'ACTIVE',
    "alarmRuleId" UUID,
    "alarmRuleVersionId" UUID,
    "monitoringPointId" UUID,
    "videoChannelId" UUID,
    "firstOccurredAt" TIMESTAMPTZ(3) NOT NULL,
    "lastOccurredAt" TIMESTAMPTZ(3) NOT NULL,
    "occurrenceCount" INTEGER NOT NULL DEFAULT 1,
    "acknowledgedAt" TIMESTAMPTZ(3),
    "resolvedAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),
    "context" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AlarmEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlarmOccurrence" (
    "id" UUID NOT NULL,
    "alarmEventId" UUID NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "sourceKey" VARCHAR(240),
    "observedValue" DECIMAL(24,8),
    "context" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlarmOccurrence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlarmDisposalRecord" (
    "id" UUID NOT NULL,
    "alarmEventId" UUID NOT NULL,
    "action" "AlarmDisposalAction" NOT NULL,
    "actorRef" VARCHAR(120) NOT NULL,
    "comment" TEXT,
    "hazardTaskRef" VARCHAR(160),
    "idempotencyKey" VARCHAR(240) NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlarmDisposalRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationOutbox" (
    "id" UUID NOT NULL,
    "idempotencyKey" VARCHAR(240) NOT NULL,
    "aggregateType" VARCHAR(120) NOT NULL,
    "aggregateId" VARCHAR(160) NOT NULL,
    "eventType" VARCHAR(160) NOT NULL,
    "destination" VARCHAR(160) NOT NULL,
    "payload" JSONB NOT NULL,
    "headers" JSONB NOT NULL DEFAULT '{}',
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMPTZ(3),
    "deliveredAt" TIMESTAMPTZ(3),
    "lastError" TEXT,
    "alarmEventId" UUID,
    "alarmDisposalRecordId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "IntegrationOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VideoChannel" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "areaCode" VARCHAR(80),
    "streamRef" VARCHAR(500) NOT NULL,
    "adapterConnectionId" UUID NOT NULL,
    "status" "VideoChannelStatus" NOT NULL DEFAULT 'OFFLINE',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "lastOnlineAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "VideoChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VideoAlarmSnapshot" (
    "id" UUID NOT NULL,
    "videoChannelId" UUID NOT NULL,
    "alarmEventId" UUID,
    "capturedAt" TIMESTAMPTZ(3) NOT NULL,
    "objectUri" VARCHAR(1000) NOT NULL,
    "thumbnailUri" VARCHAR(1000),
    "detection" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VideoAlarmSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "person_position_samples" (
    "id" UUID NOT NULL,
    "sampled_at" TIMESTAMPTZ(3) NOT NULL,
    "personRef" VARCHAR(160) NOT NULL,
    "areaCode" VARCHAR(80),
    "x" DECIMAL(16,6),
    "y" DECIMAL(16,6),
    "z" DECIMAL(16,6),
    "longitude" DECIMAL(11,8),
    "latitude" DECIMAL(10,8),
    "accuracy" DECIMAL(12,4),
    "sourceRef" VARCHAR(160),
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "person_position_samples_pkey" PRIMARY KEY ("id","sampled_at")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorRef" VARCHAR(120),
    "action" VARCHAR(160) NOT NULL,
    "resourceType" VARCHAR(120) NOT NULL,
    "resourceId" VARCHAR(160),
    "requestId" VARCHAR(160),
    "ipAddress" VARCHAR(64),
    "before" JSONB,
    "after" JSONB,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdapterConnection_code_key" ON "AdapterConnection"("code");

-- CreateIndex
CREATE INDEX "AdapterConnection_type_enabled_idx" ON "AdapterConnection"("type", "enabled");

-- CreateIndex
CREATE INDEX "AdapterConnection_status_updatedAt_idx" ON "AdapterConnection"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "MonitoringPoint_areaCode_enabled_idx" ON "MonitoringPoint"("areaCode", "enabled");

-- CreateIndex
CREATE INDEX "MonitoringPoint_deviceCode_enabled_idx" ON "MonitoringPoint"("deviceCode", "enabled");

-- CreateIndex
CREATE INDEX "MonitoringPoint_status_updatedAt_idx" ON "MonitoringPoint"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MonitoringPoint_code_key" ON "MonitoringPoint"("code");

-- CreateIndex
CREATE UNIQUE INDEX "MonitoringPoint_adapterConnectionId_sourceAddress_key" ON "MonitoringPoint"("adapterConnectionId", "sourceAddress");

-- CreateIndex
CREATE INDEX "telemetry_samples_monitoringPointId_sampled_at_idx" ON "telemetry_samples"("monitoringPointId", "sampled_at" DESC);

-- CreateIndex
CREATE INDEX "telemetry_samples_quality_sampled_at_idx" ON "telemetry_samples"("quality", "sampled_at" DESC);

-- CreateIndex
CREATE INDEX "DeviceRuntimeSession_status_startedAt_idx" ON "DeviceRuntimeSession"("status", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "DeviceRuntimeSession_monitoringPointId_endedAt_idx" ON "DeviceRuntimeSession"("monitoringPointId", "endedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceRuntimeSession_monitoringPointId_startedAt_key" ON "DeviceRuntimeSession"("monitoringPointId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionTask_code_key" ON "InspectionTask"("code");

-- CreateIndex
CREATE INDEX "InspectionTask_status_nextRunAt_idx" ON "InspectionTask"("status", "nextRunAt");

-- CreateIndex
CREATE INDEX "InspectionTask_monitoringPointId_status_idx" ON "InspectionTask"("monitoringPointId", "status");

-- CreateIndex
CREATE INDEX "InspectionExecution_status_scheduledAt_idx" ON "InspectionExecution"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "InspectionExecution_executorRef_startedAt_idx" ON "InspectionExecution"("executorRef", "startedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "InspectionExecution_taskId_scheduledAt_key" ON "InspectionExecution"("taskId", "scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX "AlarmRule_code_key" ON "AlarmRule"("code");

-- CreateIndex
CREATE INDEX "AlarmRule_status_sourceType_idx" ON "AlarmRule"("status", "sourceType");

-- CreateIndex
CREATE INDEX "AlarmRule_monitoringPointId_status_idx" ON "AlarmRule"("monitoringPointId", "status");

-- CreateIndex
CREATE INDEX "AlarmRuleVersion_publishedAt_idx" ON "AlarmRuleVersion"("publishedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "AlarmRuleVersion_alarmRuleId_version_key" ON "AlarmRuleVersion"("alarmRuleId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "AlarmRuleVersion_alarmRuleId_checksum_key" ON "AlarmRuleVersion"("alarmRuleId", "checksum");

-- CreateIndex
CREATE INDEX "AlarmEvent_status_severity_lastOccurredAt_idx" ON "AlarmEvent"("status", "severity", "lastOccurredAt" DESC);

-- CreateIndex
CREATE INDEX "AlarmEvent_sourceType_firstOccurredAt_idx" ON "AlarmEvent"("sourceType", "firstOccurredAt" DESC);

-- CreateIndex
CREATE INDEX "AlarmEvent_monitoringPointId_status_idx" ON "AlarmEvent"("monitoringPointId", "status");

-- CreateIndex
CREATE INDEX "AlarmEvent_videoChannelId_status_idx" ON "AlarmEvent"("videoChannelId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AlarmEvent_deduplicationKey_key" ON "AlarmEvent"("deduplicationKey");

-- CreateIndex
CREATE INDEX "AlarmOccurrence_alarmEventId_occurredAt_idx" ON "AlarmOccurrence"("alarmEventId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "AlarmOccurrence_occurredAt_idx" ON "AlarmOccurrence"("occurredAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "AlarmOccurrence_alarmEventId_sourceKey_key" ON "AlarmOccurrence"("alarmEventId", "sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "AlarmDisposalRecord_idempotencyKey_key" ON "AlarmDisposalRecord"("idempotencyKey");

-- CreateIndex
CREATE INDEX "AlarmDisposalRecord_alarmEventId_createdAt_idx" ON "AlarmDisposalRecord"("alarmEventId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AlarmDisposalRecord_action_createdAt_idx" ON "AlarmDisposalRecord"("action", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "IntegrationOutbox_status_availableAt_idx" ON "IntegrationOutbox"("status", "availableAt");

-- CreateIndex
CREATE INDEX "IntegrationOutbox_aggregateType_aggregateId_createdAt_idx" ON "IntegrationOutbox"("aggregateType", "aggregateId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationOutbox_idempotencyKey_key" ON "IntegrationOutbox"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "VideoChannel_code_key" ON "VideoChannel"("code");

-- CreateIndex
CREATE INDEX "VideoChannel_areaCode_enabled_idx" ON "VideoChannel"("areaCode", "enabled");

-- CreateIndex
CREATE INDEX "VideoChannel_status_updatedAt_idx" ON "VideoChannel"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "VideoChannel_adapterConnectionId_streamRef_key" ON "VideoChannel"("adapterConnectionId", "streamRef");

-- CreateIndex
CREATE INDEX "VideoAlarmSnapshot_videoChannelId_capturedAt_idx" ON "VideoAlarmSnapshot"("videoChannelId", "capturedAt" DESC);

-- CreateIndex
CREATE INDEX "VideoAlarmSnapshot_alarmEventId_capturedAt_idx" ON "VideoAlarmSnapshot"("alarmEventId", "capturedAt" DESC);

-- CreateIndex
CREATE INDEX "person_position_samples_personRef_sampled_at_idx" ON "person_position_samples"("personRef", "sampled_at" DESC);

-- CreateIndex
CREATE INDEX "person_position_samples_areaCode_sampled_at_idx" ON "person_position_samples"("areaCode", "sampled_at" DESC);

-- CreateIndex
CREATE INDEX "AuditLog_resourceType_resourceId_occurredAt_idx" ON "AuditLog"("resourceType", "resourceId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "AuditLog_actorRef_occurredAt_idx" ON "AuditLog"("actorRef", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "AuditLog_requestId_idx" ON "AuditLog"("requestId");

-- AddForeignKey
ALTER TABLE "MonitoringPoint" ADD CONSTRAINT "MonitoringPoint_adapterConnectionId_fkey" FOREIGN KEY ("adapterConnectionId") REFERENCES "AdapterConnection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "telemetry_samples" ADD CONSTRAINT "telemetry_samples_monitoringPointId_fkey" FOREIGN KEY ("monitoringPointId") REFERENCES "MonitoringPoint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceRuntimeSession" ADD CONSTRAINT "DeviceRuntimeSession_monitoringPointId_fkey" FOREIGN KEY ("monitoringPointId") REFERENCES "MonitoringPoint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionTask" ADD CONSTRAINT "InspectionTask_monitoringPointId_fkey" FOREIGN KEY ("monitoringPointId") REFERENCES "MonitoringPoint"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionExecution" ADD CONSTRAINT "InspectionExecution_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "InspectionTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlarmRule" ADD CONSTRAINT "AlarmRule_monitoringPointId_fkey" FOREIGN KEY ("monitoringPointId") REFERENCES "MonitoringPoint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlarmRuleVersion" ADD CONSTRAINT "AlarmRuleVersion_alarmRuleId_fkey" FOREIGN KEY ("alarmRuleId") REFERENCES "AlarmRule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlarmEvent" ADD CONSTRAINT "AlarmEvent_alarmRuleId_fkey" FOREIGN KEY ("alarmRuleId") REFERENCES "AlarmRule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlarmEvent" ADD CONSTRAINT "AlarmEvent_alarmRuleVersionId_fkey" FOREIGN KEY ("alarmRuleVersionId") REFERENCES "AlarmRuleVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlarmEvent" ADD CONSTRAINT "AlarmEvent_monitoringPointId_fkey" FOREIGN KEY ("monitoringPointId") REFERENCES "MonitoringPoint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlarmEvent" ADD CONSTRAINT "AlarmEvent_videoChannelId_fkey" FOREIGN KEY ("videoChannelId") REFERENCES "VideoChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlarmOccurrence" ADD CONSTRAINT "AlarmOccurrence_alarmEventId_fkey" FOREIGN KEY ("alarmEventId") REFERENCES "AlarmEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlarmDisposalRecord" ADD CONSTRAINT "AlarmDisposalRecord_alarmEventId_fkey" FOREIGN KEY ("alarmEventId") REFERENCES "AlarmEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationOutbox" ADD CONSTRAINT "IntegrationOutbox_alarmEventId_fkey" FOREIGN KEY ("alarmEventId") REFERENCES "AlarmEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationOutbox" ADD CONSTRAINT "IntegrationOutbox_alarmDisposalRecordId_fkey" FOREIGN KEY ("alarmDisposalRecordId") REFERENCES "AlarmDisposalRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoChannel" ADD CONSTRAINT "VideoChannel_adapterConnectionId_fkey" FOREIGN KEY ("adapterConnectionId") REFERENCES "AdapterConnection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoAlarmSnapshot" ADD CONSTRAINT "VideoAlarmSnapshot_videoChannelId_fkey" FOREIGN KEY ("videoChannelId") REFERENCES "VideoChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoAlarmSnapshot" ADD CONSTRAINT "VideoAlarmSnapshot_alarmEventId_fkey" FOREIGN KEY ("alarmEventId") REFERENCES "AlarmEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateHypertables
SELECT create_hypertable('telemetry_samples', by_range('sampled_at'), if_not_exists => TRUE);
SELECT create_hypertable('person_position_samples', by_range('sampled_at'), if_not_exists => TRUE);
