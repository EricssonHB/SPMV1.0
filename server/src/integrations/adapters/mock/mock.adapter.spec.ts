import { AdapterRegistry } from '../../adapter.registry.js';
import { LocationAdapter } from '../location/location.adapter.js';
import { MockAdapter } from './mock.adapter.js';
import { MqttAdapter } from '../mqtt/mqtt.adapter.js';
import { OpcuaAdapter } from '../opcua/opcua.adapter.js';
import { VideoAdapter } from '../video/video.adapter.js';

const monitoredPoints = [
  {
    pointCode: 'TMP-001',
    metricKey: 'temperature',
    sourceAddress: 'mock://reactor/r102/temperature',
    dataType: 'number',
    unit: 'C',
  },
  {
    pointCode: 'PRS-001',
    metricKey: 'pressure',
    sourceAddress: 'mock://tank/t201/pressure',
    dataType: 'number',
    unit: 'kPa',
  },
] as const;

describe('MockAdapter', () => {
  it('generates deterministic normalized telemetry with idempotent message ids', async () => {
    const adapter = new MockAdapter();

    await adapter.connect({
      connectionId: 'adapter-mock-01',
      type: 'mock',
      seed: 'reactor-demo',
      intervalMs: 1000,
    });

    const firstBatch = await adapter.pullNormalized(monitoredPoints, { tick: 0 });
    const secondBatch = await adapter.pullNormalized(monitoredPoints, { tick: 0 });
    const laterBatch = await adapter.pullNormalized(monitoredPoints, { tick: 1 });

    expect(firstBatch).toEqual(secondBatch);
    expect(firstBatch).toHaveLength(2);
    expect(firstBatch[0]).toEqual(
      expect.objectContaining({
        adapterType: 'mock',
        pointCode: 'TMP-001',
        metricKey: 'temperature',
        messageId: 'mock:adapter-mock-01:TMP-001:0',
        idempotencyKey: 'mock:adapter-mock-01:TMP-001:0',
        quality: 'GOOD',
        unit: 'C',
        value: expect.any(Number),
      }),
    );
    expect(laterBatch[0].messageId).toBe('mock:adapter-mock-01:TMP-001:1');
    expect(laterBatch[0].value).not.toBe(firstBatch[0].value);
  });

  it('reports connected health after configuration and disconnected after shutdown', async () => {
    const adapter = new MockAdapter();

    expect(await adapter.health()).toEqual(
      expect.objectContaining({
        state: 'DISCONNECTED',
        canConnect: true,
      }),
    );

    await adapter.connect({
      connectionId: 'adapter-mock-01',
      type: 'mock',
      seed: 'reactor-demo',
    });

    expect(await adapter.health()).toEqual(
      expect.objectContaining({
        state: 'CONNECTED',
        canConnect: true,
        details: expect.objectContaining({
          connectionId: 'adapter-mock-01',
        }),
      }),
    );

    await adapter.disconnect();

    expect(await adapter.health()).toEqual(
      expect.objectContaining({
        state: 'DISCONNECTED',
      }),
    );
  });

  it('keeps real protocol adapters swappable by exposing the same registry contract and unconfigured health state', async () => {
    const registry = new AdapterRegistry([
      new MockAdapter(),
      new MqttAdapter(),
      new OpcuaAdapter(),
      new VideoAdapter(),
      new LocationAdapter(),
    ]);

    expect(registry.get('mock')).toBeInstanceOf(MockAdapter);
    expect(registry.get('mqtt')).toBeInstanceOf(MqttAdapter);
    expect(registry.get('opcua')).toBeInstanceOf(OpcuaAdapter);
    expect(registry.get('video')).toBeInstanceOf(VideoAdapter);
    expect(registry.get('location')).toBeInstanceOf(LocationAdapter);

    await expect(
      registry.get('mqtt').connect({
        connectionId: 'adapter-mqtt-01',
        type: 'mqtt',
      }),
    ).rejects.toThrow('Missing required config: endpoint');

    expect(await registry.get('mqtt').health()).toEqual(
      expect.objectContaining({
        state: 'UNCONFIGURED',
        canConnect: false,
      }),
    );
    expect(await registry.get('opcua').health()).toEqual(
      expect.objectContaining({
        state: 'UNCONFIGURED',
      }),
    );
    expect(await registry.get('video').health()).toEqual(
      expect.objectContaining({
        state: 'UNCONFIGURED',
      }),
    );
    expect(await registry.get('location').health()).toEqual(
      expect.objectContaining({
        state: 'UNCONFIGURED',
      }),
    );
  });
});
