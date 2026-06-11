import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';

import { LegacyCompatService } from './legacy-compat.service.js';

@Controller()
export class LegacyCompatController {
  constructor(private readonly legacyCompatService: LegacyCompatService) {}

  @Get('safety/overview')
  getOverview() {
    return this.legacyCompatService.getOverview();
  }

  @Get('getUserRoutes')
  getUserRoutes() {
    return this.legacyCompatService.getUserRoutes();
  }

  @Get('dict/list')
  getDictionaries(@Query('code') code?: string) {
    return this.legacyCompatService.getDictionaries(code);
  }

  @Get('role/list')
  getRoles() {
    return this.legacyCompatService.getRoles();
  }

  @Get('userPage')
  getUserPage() {
    return this.legacyCompatService.getUserPage();
  }

  @Get('master-data/:entity')
  listMasterData(
    @Param('entity') entity: string,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.legacyCompatService.listMasterData(entity, query);
  }

  @Post('master-data/:entity')
  @HttpCode(200)
  createMasterData(
    @Param('entity') entity: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.legacyCompatService.createMasterData(entity, body);
  }

  @Put('master-data/:entity/:id')
  updateMasterData(
    @Param('entity') entity: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.legacyCompatService.updateMasterData(entity, Number(id), body);
  }

  @Put('master-data/:entity/:id/status')
  updateMasterDataStatus(
    @Param('entity') entity: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.legacyCompatService.updateMasterDataStatus(entity, Number(id), body);
  }

  @Delete('master-data/:entity/:id')
  deleteMasterData(@Param('entity') entity: string, @Param('id') id: string) {
    return this.legacyCompatService.deleteMasterData(entity, Number(id));
  }
}
