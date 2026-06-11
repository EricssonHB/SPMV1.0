import type {
  AdapterConfig,
  AdapterHealth,
  MonitoredPointBinding,
  MonitoringAdapter,
  NormalizedTelemetry,
  PullContext,
} from '../../contracts/monitoring-adapter.js';

export class MockAdapter implements MonitoringAdapter {
  readonly type = 'mock' as const;

  private config: AdapterConfig | null = null;
  private connected = false;

  async connect(config: AdapterConfig): Promise<void> {
    this.config = config;
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  async health(): Promise<AdapterHealth> {
    return {
      state: this.connected ? 'CONNECTED' : 'DISCONNECTED',
      canConnect: true,
      details: this.config
        ? {
            connectionId: this.config.connectionId,
            seed: this.config.seed ?? 'default',
            intervalMs: this.config.intervalMs ?? 1000,
          }
        : {
            reason: 'Not connected',
          },
    };
  }

  async pullNormalized(
    points: readonly MonitoredPointBinding[],
    context: PullContext,
  ): Promise<NormalizedTelemetry[]> {
    if (!this.config) {
      throw new Error('Mock adapter is not connected');
    }

    return points.map((point, index) => {
      const base = this.seededNumber(
        `${this.config?.seed ?? 'default'}:${point.pointCode}:${context.tick}:${index}`,
      );
      const value = this.normalizeValue(point.dataType, base);
      const messageId = `mock:${this.config?.connectionId}:${point.pointCode}:${context.tick}`;

      return {
        adapterType: 'mock',
        messageId,
        idempotencyKey: messageId,
        pointCode: point.pointCode,
        metricKey: point.metricKey,
        occurredAt: new Date(Date.UTC(2026, 0, 1, 0, 0, context.tick)).toISOString(),
        quality: 'GOOD',
        sourceAddress: point.sourceAddress,
        unit: point.unit,
        value,
        attributes: {
          tick: context.tick,
          sequence: index,
        },
      };
    });
  }

  private seededNumber(seed: string): number {
    let hash = 0;
    for (let index = 0; index < seed.length; index += 1) {
      hash = (hash * 31 + seed.charCodeAt(index)) % 100000;
    }
    return hash / 100;
  }

  private normalizeValue(
    dataType: MonitoredPointBinding['dataType'],
    base: number,
  ): number | string | boolean {
    if (dataType === 'boolean') {
      return Math.round(base) % 2 === 0;
    }
    if (dataType === 'string') {
      return `mock-${base.toFixed(2)}`;
    }
    return Number((base % 500).toFixed(2));
  }
}
