import { Module } from '@nestjs/common';

import { LegacyCompatController } from './legacy-compat.controller.js';
import { LegacyCompatService } from './legacy-compat.service.js';

@Module({
  controllers: [LegacyCompatController],
  providers: [LegacyCompatService],
  exports: [LegacyCompatService],
})
export class LegacyCompatModule {}
