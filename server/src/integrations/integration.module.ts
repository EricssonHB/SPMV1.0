import { Module } from '@nestjs/common';

import { AdapterRegistry } from './adapter.registry.js';
import { LocationAdapter } from './adapters/location/location.adapter.js';
import { MockAdapter } from './adapters/mock/mock.adapter.js';
import { MqttAdapter } from './adapters/mqtt/mqtt.adapter.js';
import { OpcuaAdapter } from './adapters/opcua/opcua.adapter.js';
import { VideoAdapter } from './adapters/video/video.adapter.js';

@Module({
  providers: [
    MockAdapter,
    MqttAdapter,
    OpcuaAdapter,
    VideoAdapter,
    LocationAdapter,
    {
      provide: AdapterRegistry,
      inject: [MockAdapter, MqttAdapter, OpcuaAdapter, VideoAdapter, LocationAdapter],
      useFactory: (
        mock: MockAdapter,
        mqtt: MqttAdapter,
        opcua: OpcuaAdapter,
        video: VideoAdapter,
        location: LocationAdapter,
      ) => new AdapterRegistry([mock, mqtt, opcua, video, location]),
    },
  ],
  exports: [AdapterRegistry, MockAdapter, MqttAdapter, OpcuaAdapter, VideoAdapter, LocationAdapter],
})
export class IntegrationModule {}
