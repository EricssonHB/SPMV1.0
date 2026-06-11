export type AdapterType = 'mock' | 'mqtt' | 'opcua' | 'video' | 'location';

export type AdapterConnectionState =
  | 'UNCONFIGURED'
  | 'DISCONNECTED'
  | 'CONNECTED';

export type AdapterConfig = {
  connectionId: string;
  type: AdapterType;
  endpoint?: string;
  seed?: string;
  intervalMs?: number;
  [key: string]: unknown;
};

export type AdapterHealth = {
  state: AdapterConnectionState;
  canConnect: boolean;
  details: Record<string, unknown>;
};

export type MonitoredPointBinding = {
  pointCode: string;
  metricKey: string;
  sourceAddress: string;
  dataType: 'number' | 'string' | 'boolean';
  unit?: string;
};

export type NormalizedTelemetry = {
  adapterType: AdapterType;
  messageId: string;
  idempotencyKey: string;
  pointCode: string;
  metricKey: string;
  occurredAt: string;
  quality: 'GOOD' | 'UNCERTAIN' | 'BAD';
  sourceAddress: string;
  unit?: string;
  value: number | string | boolean;
  attributes: Record<string, unknown>;
};

export type PullContext = {
  tick: number;
};

export interface MonitoringAdapter {
  readonly type: AdapterType;
  connect(config: AdapterConfig): Promise<void>;
  disconnect(): Promise<void>;
  health(): Promise<AdapterHealth>;
}
