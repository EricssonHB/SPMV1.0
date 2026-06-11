import type {
  AdapterConfig,
  AdapterHealth,
  AdapterType,
  MonitoringAdapter,
} from '../contracts/monitoring-adapter.js';

export abstract class BasePlaceholderAdapter implements MonitoringAdapter {
  private configured = false;
  private config: AdapterConfig | null = null;

  protected constructor(public readonly type: AdapterType) {}

  async connect(config: AdapterConfig): Promise<void> {
    if (typeof config.endpoint !== 'string' || config.endpoint.trim().length === 0) {
      this.configured = false;
      throw new Error('Missing required config: endpoint');
    }

    this.configured = true;
    this.config = config;
  }

  async disconnect(): Promise<void> {
    this.configured = false;
    this.config = null;
  }

  async health(): Promise<AdapterHealth> {
    return {
      state: this.configured ? 'DISCONNECTED' : 'UNCONFIGURED',
      canConnect: false,
      details: this.config
        ? {
            connectionId: this.config.connectionId,
            endpoint: this.config.endpoint,
            placeholder: true,
          }
        : {
            placeholder: true,
            reason: 'Not configured',
          },
    };
  }
}
