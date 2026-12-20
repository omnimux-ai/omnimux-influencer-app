import type { DataMode } from '@/config/env';
import {
  MAX_EVENT_QUEUE_SIZE,
  chunkEventBatch,
  shouldReportFeedEvents,
  type FeedEventPayload,
} from '@/domain/influencer/recommendation-events';
import { gatewayApi } from '@/services/api/gateway-client';

export interface FeedEventQueueAuthSnapshot {
  dataMode: DataMode;
  isGuest: boolean;
  token: string | null;
  telemetryEnabled?: boolean;
}

export interface FeedEventQueueConfig {
  sessionId: string;
  getAuth: () => FeedEventQueueAuthSnapshot;
  getHeaders?: () => Record<string, string>;
  flushIntervalMs?: number;
}

interface QueuedBatchItem {
  event: FeedEventPayload;
  retried: boolean;
}

const DEFAULT_FLUSH_INTERVAL_MS = 10_000;

/**
 * Bounded async queue for recommendation feed events.
 * Flushes on a 10s interval or on explicit background flush, retrying failed items once before dropping.
 */
export class FeedEventQueue {
  private buffer: QueuedBatchItem[] = [];
  private config: FeedEventQueueConfig | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private flushing = false;

  configureSession(config: FeedEventQueueConfig): void {
    this.config = config;
  }

  enqueue(event: FeedEventPayload): void {
    this.buffer.push({ event, retried: false });
    if (this.buffer.length > MAX_EVENT_QUEUE_SIZE) {
      this.buffer.splice(0, this.buffer.length - MAX_EVENT_QUEUE_SIZE);
    }
    this.scheduleFlush();
  }

  getPendingCount(): number {
    return this.buffer.length;
  }

  clear(): void {
    this.buffer = [];
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleFlush(): void {
    if (this.timer || !this.config) {
      return;
    }
    const intervalMs = this.config.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, intervalMs);
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.flushing || this.buffer.length === 0 || !this.config) {
      return;
    }

    const auth = this.config.getAuth();
    if (!shouldReportFeedEvents(auth) || !auth.token) {
      // Never retain queued events across guest, mock, or opted-out sessions.
      this.buffer = [];
      return;
    }

    const snapshot = this.buffer.splice(0, this.buffer.length);
    const headers = this.config.getHeaders?.();
    const sessionId = this.config.sessionId.trim() || 'default';
    const eventMetaById = new Map<string, QueuedBatchItem>();
    for (const item of snapshot) {
      eventMetaById.set(item.event.event_id, item);
    }

    this.flushing = true;
    const retryItems: QueuedBatchItem[] = [];
    try {
      const batches = chunkEventBatch(snapshot.map((entry) => entry.event));
      for (const events of batches) {
        try {
          await gatewayApi.reportFeedEvents(
            auth.token,
            { session_id: sessionId, events },
            headers,
          );
        } catch {
          for (const ev of events) {
            const meta = eventMetaById.get(ev.event_id);
            if (meta && !meta.retried) {
              retryItems.push({ event: meta.event, retried: true });
            }
          }
        }
      }
    } finally {
      this.flushing = false;
      if (retryItems.length > 0) {
        const merged = [...retryItems, ...this.buffer];
        this.buffer =
          merged.length > MAX_EVENT_QUEUE_SIZE
            ? merged.slice(merged.length - MAX_EVENT_QUEUE_SIZE)
            : merged;
      }
    }
  }
}

export const feedEventQueue = new FeedEventQueue();
