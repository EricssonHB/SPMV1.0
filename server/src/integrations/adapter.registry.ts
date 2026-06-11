import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type {
  AdapterHealth,
  AdapterType,
  MonitoringAdapter,
} from './contracts/monitoring-adapter.js';

@Injectable()
export class AdapterRegistry {
  private readonly adapters = new Map<AdapterType, MonitoringAdapter>();

  constructor(adapters: MonitoringAdapter[]) {
    for (const adapter of adapters) {
      this.adapters.set(adapter.type, adapter);
    }
  }

  get(type: AdapterType): MonitoringAdapter {
    const adapter = this.adapters.get(type);
    if (!adapter) {
      throw new NotFoundException(`Adapter not registered: ${type}`);
    }
    return adapter;
  }

  async health(): Promise<Record<AdapterType, AdapterHealth>> {
    const entries = await Promise.all(
      Array.from(this.adapters.entries()).map(async ([type, adapter]) => [
        type,
        await adapter.health(),
      ] as const),
    );

    return Object.fromEntries(entries) as Record<AdapterType, AdapterHealth>;
  }
}
