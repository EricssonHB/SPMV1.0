import { createHash } from 'node:crypto';

export class MockHazardInspectionTaskPort {
  async createTask(command: {
    disposalRecordId: string;
    alarmId: string;
    simulateFailure?: boolean;
  }) {
    if (command.simulateFailure) {
      throw new Error('simulateFailure: mock hazard task port failure');
    }

    const digest = createHash('sha1')
      .update(`hazard:${command.disposalRecordId}:${command.alarmId}`)
      .digest('hex')
      .slice(0, 8)
      .toUpperCase();

    return {
      taskId: `hazard-task-${digest}`,
      taskCode: `HZ-${digest}`,
      taskUrl: `/hazards/tasks/hazard-task-${digest}`,
    };
  }
}
