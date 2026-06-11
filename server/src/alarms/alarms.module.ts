import { Module } from '@nestjs/common';

import { RealtimeModule } from '../realtime/realtime.module.js';
import { AlarmService } from './alarm.service.js';
import { AlarmsController } from './alarms.controller.js';

@Module({
  imports: [RealtimeModule],
  controllers: [AlarmsController],
  providers: [AlarmService],
  exports: [AlarmService],
})
export class AlarmsModule {}
