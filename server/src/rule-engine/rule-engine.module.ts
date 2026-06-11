import { Module } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { RulesController } from './rules.controller.js';
import { RulesRolesGuard } from './rules.roles.guard.js';
import { RulesService } from './rules.service.js';

@Module({
  controllers: [RulesController],
  providers: [RulesService, RulesRolesGuard, Reflector],
  exports: [RulesService],
})
export class RuleEngineModule {}
