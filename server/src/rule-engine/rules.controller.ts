import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';

import type { RuleCondition, RuleDefinition } from './domain/rule-ast.js';
import type { RuleEvaluationContext } from './domain/rule-evaluator.js';
import { RulesHttpExceptionFilter } from './rules-http-exception.filter.js';
import { RulesRolesGuard } from './rules.roles.guard.js';
import { RulesRoles } from './rules.roles.js';
import { RulesService } from './rules.service.js';

type ApiResponse<T> = {
  code: number;
  message: string;
  data: T;
};

type RequestContext = {
  headers: Record<string, string | undefined>;
  ip?: string;
};

@Controller('api/monitoring/rules')
@UseGuards(RulesRolesGuard)
@UseFilters(RulesHttpExceptionFilter)
export class RulesController {
  constructor(private readonly rulesService: RulesService) {}

  @Get()
  @RulesRoles('SYSTEM_ADMIN', 'INTEGRATION_ENGINEER', 'SAFETY_MANAGER', 'DUTY_OPERATOR', 'VIEWER')
  async listRules(@Query() query: Record<string, string | undefined>): Promise<ApiResponse<unknown>> {
    return this.ok(await this.rulesService.listRules(query));
  }

  @Post()
  @RulesRoles('SYSTEM_ADMIN', 'SAFETY_MANAGER')
  async createRule(
    @Body() body: Record<string, unknown>,
    @Req() request: RequestContext,
  ): Promise<ApiResponse<unknown>> {
    return this.ok(
      await this.rulesService.createRule(
        {
          code: String(body.code ?? ''),
          name: String(body.name ?? ''),
          sourceType: String(body.sourceType ?? 'DEVICE') as RuleDefinitionSourceType,
          severity: String(body.severity ?? 'HIGH') as RuleDefinitionSeverity,
          monitoringPointIds: Array.isArray(body.monitoringPointIds)
            ? body.monitoringPointIds.map(String)
            : [],
          alarmTitle: String(body.alarmTitle ?? ''),
          alarmMessage: String(body.alarmMessage ?? ''),
          condition: body.condition as RuleCondition,
          recoveryCondition: body.recoveryCondition as RuleCondition | undefined,
        },
        this.requestContext(request),
      ),
    );
  }

  @Put(':id')
  @RulesRoles('SYSTEM_ADMIN', 'SAFETY_MANAGER')
  @HttpCode(200)
  async updateRule(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Req() request: RequestContext,
  ): Promise<ApiResponse<unknown>> {
    return this.ok(
      await this.rulesService.updateRule(
        id,
        {
          code: body.code ? String(body.code) : undefined,
          name: body.name ? String(body.name) : undefined,
          sourceType: body.sourceType
            ? (String(body.sourceType) as RuleDefinitionSourceType)
            : undefined,
          severity: body.severity ? (String(body.severity) as RuleDefinitionSeverity) : undefined,
          monitoringPointIds: Array.isArray(body.monitoringPointIds)
            ? body.monitoringPointIds.map(String)
            : undefined,
          alarmTitle: body.alarmTitle ? String(body.alarmTitle) : undefined,
          alarmMessage: body.alarmMessage ? String(body.alarmMessage) : undefined,
          condition: body.condition as RuleCondition | undefined,
          recoveryCondition: body.recoveryCondition as RuleCondition | undefined,
        },
        this.requestContext(request),
      ),
    );
  }

  @Post(':id/publish')
  @RulesRoles('SYSTEM_ADMIN', 'SAFETY_MANAGER')
  @HttpCode(200)
  async publishRule(
    @Param('id') id: string,
    @Req() request: RequestContext,
  ): Promise<ApiResponse<unknown>> {
    return this.ok(await this.rulesService.publishRule(id, this.requestContext(request)));
  }

  @Post(':id/new-version')
  @RulesRoles('SYSTEM_ADMIN', 'SAFETY_MANAGER')
  async createNewVersion(
    @Param('id') id: string,
    @Req() request: RequestContext,
  ): Promise<ApiResponse<unknown>> {
    return this.ok(await this.rulesService.createNewVersion(id, this.requestContext(request)));
  }

  @Put(':id/status')
  @RulesRoles('SYSTEM_ADMIN', 'SAFETY_MANAGER')
  @HttpCode(200)
  async updateRuleStatus(
    @Param('id') id: string,
    @Body() body: { status: 'DISABLED' },
    @Req() request: RequestContext,
  ): Promise<ApiResponse<unknown>> {
    return this.ok(
      await this.rulesService.updateRuleStatus(
        id,
        { status: String(body.status ?? '') as 'DISABLED' },
        this.requestContext(request),
      ),
    );
  }

  @Post(':id/test-run')
  @RulesRoles('SYSTEM_ADMIN', 'SAFETY_MANAGER')
  @HttpCode(200)
  async testRunRule(
    @Param('id') id: string,
    @Body() body: { context: RuleEvaluationContext },
  ): Promise<ApiResponse<unknown>> {
    return this.ok(await this.rulesService.testRunRule(id, body.context));
  }

  private ok<T>(data: T): ApiResponse<T> {
    return {
      code: 200,
      message: 'success',
      data,
    };
  }

  private requestContext(request: RequestContext) {
    return {
      actorRef: request.headers['x-user-ref'],
      requestId: request.headers['x-request-id'],
      ipAddress: request.ip,
    };
  }
}

type RuleDefinitionSourceType = RuleDefinition['sourceType'];
type RuleDefinitionSeverity = RuleDefinition['severity'];
