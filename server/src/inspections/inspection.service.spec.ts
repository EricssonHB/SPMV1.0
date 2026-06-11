import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { RealtimeService } from '../realtime/realtime.service.js';
import { AlarmService } from '../alarms/alarm.service.js';
import { InspectionService } from './inspection.service.js';

const originalEnvironment = { ...process.env };

function restoreEnvironment(): void {
  for (const name of Object.keys(process.env)) {
    if (!(name in originalEnvironment)) {
      delete process.env[name];
    }
  }

  Object.assign(process.env, originalEnvironment);
}

function writeJsonFile(prefix: string, fileName: string, content: unknown): string {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  const file = join(directory, fileName);
  writeFileSync(file, JSON.stringify(content, null, 2), 'utf8');
  return file;
}

describe('InspectionService', () => {
  afterEach(() => {
    restoreEnvironment();
  });

  it('records manual execution as abnormal when latest value exceeds threshold', async () => {
    process.env.INSPECTIONS_DB_FILE = writeJsonFile('psm-inspection-service-', 'inspections.json', {
      tasks: [
        {
          id: 'inspection-task-001',
          code: 'INSP-001',
          name: 'reactor temperature patrol',
          areaCode: 'AREA-01',
          targetType: 'DEVICE',
          targetId: 'point-001',
          targetCode: 'TMP-001',
          scheduleType: 'INTERVAL',
          intervalMinutes: 30,
          latestValueThreshold: {
            comparator: '>=',
            value: 80,
          },
          status: 'ACTIVE',
          lastExecutedAt: null,
          createdAt: '2026-06-11T00:00:00.000Z',
          updatedAt: '2026-06-11T00:00:00.000Z',
        },
      ],
      executions: [],
    });
    process.env.TELEMETRY_DB_FILE = writeJsonFile('psm-inspection-telemetry-', 'telemetry.json', {
      telemetrySamples: [],
      latestValues: {
        'TMP-001': {
          pointCode: 'TMP-001',
          value: 88,
          quality: 'GOOD',
          metricKey: 'temperature',
          occurredAt: '2026-06-11T01:00:00.000Z',
          communicationStatus: 'ONLINE',
        },
      },
      queuedEvaluations: [],
    });
    process.env.ALARMS_DB_FILE = writeJsonFile('psm-inspection-alarms-', 'alarms.json', {
      alarms: [],
      occurrences: [],
      ruleWindows: {},
    });

    const service = new InspectionService(new AlarmService(new RealtimeService()));

    const execution = await service.runTask('inspection-task-001', {
      now: '2026-06-11T01:00:00.000Z',
      triggerType: 'MANUAL',
    });

    expect(execution).toEqual(
      expect.objectContaining({
        taskId: 'inspection-task-001',
        taskCode: 'INSP-001',
        triggerType: 'MANUAL',
        result: 'ABNORMAL',
        observedValue: 88,
      }),
    );
  });
});
