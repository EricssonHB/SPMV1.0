import { Module } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { MonitoringPointsController } from './monitoring-points.controller.js';
import { MonitoringPointRolesGuard } from './monitoring-points.roles.guard.js';
import { MonitoringPointsService } from './monitoring-points.service.js';

@Module({
  controllers: [MonitoringPointsController],
  providers: [MonitoringPointsService, MonitoringPointRolesGuard, Reflector],
  exports: [MonitoringPointsService],
})
export class MonitoringPointsModule {}
