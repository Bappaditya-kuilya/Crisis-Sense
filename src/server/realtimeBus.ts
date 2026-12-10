import crypto from "crypto";
import type { Response } from "express";
import type { RealtimeEventPayload, RealtimeEventType } from "../types/incident.ts";

const MAX_RECENT_EVENTS = 40;
export const MAX_SSE_CLIENTS = 100;

export class RealtimeEventBus {
  private clients = new Set<Response>();
  private heartbeats = new Map<Response, ReturnType<typeof setInterval>>();
  private recent: RealtimeEventPayload[] = [];
  private maxClients: number;

  constructor(maxClients: number = MAX_SSE_CLIENTS) {
    this.maxClients = maxClients;
  }

  public subscribe(res: Response): (() => void) | null {
    // Prune closed sockets before checking capacity
    for (const client of this.clients) {
      if (client.writableEnded || client.destroyed) {
        this.removeClient(client);
      }
    }

    if (this.clients.size >= this.maxClients) {
      return null;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    this.clients.add(res);

    // Send initial snapshot of recent notifications on connect
    this.sendRaw(res, "init", {
      connected_clients: this.clients.size,
      events: this.recent,
    });

    const heartbeat = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        this.removeClient(res);
        return;
      }
      try {
        res.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        this.removeClient(res);
      }
    }, 25_000);
    heartbeat.unref?.();
    this.heartbeats.set(res, heartbeat);

    return () => {
      this.removeClient(res);
    };
  }

  public publish(params: {
    type: RealtimeEventType;
    severity: "critical" | "high" | "info";
    title: string;
    detail: string;
    incident_id?: string;
  }): RealtimeEventPayload {
    const event: RealtimeEventPayload = {
      id: `evt-${crypto.randomUUID().slice(0, 10)}`,
      type: params.type,
      severity: params.severity,
      title: params.title,
      detail: params.detail,
      incident_id: params.incident_id,
      created_at: new Date().toISOString(),
    };

    this.recent = [event, ...this.recent].slice(0, MAX_RECENT_EVENTS);

    for (const client of this.clients) {
      if (client.writableEnded || client.destroyed) {
        this.removeClient(client);
        continue;
      }
      this.sendRaw(client, "alert", event);
    }

    return event;
  }

  public getRecentEvents(): RealtimeEventPayload[] {
    return [...this.recent];
  }

  public getClientCount(): number {
    return this.clients.size;
  }

  public closeAll(): void {
    for (const client of Array.from(this.clients)) {
      this.removeClient(client);
      if (!client.writableEnded && !client.destroyed) {
        try {
          client.end();
        } catch {
          // Ignore socket errors during shutdown
        }
      }
    }
  }

  private removeClient(res: Response): void {
    const timer = this.heartbeats.get(res);
    if (timer) {
      clearInterval(timer);
      this.heartbeats.delete(res);
    }
    this.clients.delete(res);
  }

  private sendRaw(res: Response, eventName: string, data: unknown): void {
    try {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      this.removeClient(res);
    }
  }
}

export const realtimeBus = new RealtimeEventBus();
