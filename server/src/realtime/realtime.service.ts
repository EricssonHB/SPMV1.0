import { Injectable } from '@nestjs/common';

type PublishedEvent = {
  event: string;
  payload: Record<string, unknown>;
  occurredAt: string;
};

@Injectable()
export class RealtimeService {
  private readonly channels = new Map<string, PublishedEvent[]>();

  publish(channel: string, event: string, payload: Record<string, unknown>): void {
    const events = this.channels.get(channel) ?? [];
    events.push({
      event,
      payload,
      occurredAt: new Date().toISOString(),
    });
    this.channels.set(channel, events);
  }

  readChannel(channel: string): PublishedEvent[] {
    return [...(this.channels.get(channel) ?? [])];
  }
}
