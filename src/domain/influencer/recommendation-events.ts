import type { DataMode } from '@/config/env';
import { normalizeExploreTags } from './recommendation-taxonomy';

export type FeedEventType =
  | 'template_impression'
  | 'template_open'
  | 'template_favorite'
  | 'template_unfavorite'
  | 'preview_complete'
  | 'preview_loop_ge2'
  | 'quick_skip'
  | 'remake_click'
  | 'category_select'
  | 'dislike_template'
  | 'dislike_tag'
  | 'work_save'
  | 'upscale';

export interface FeedEventPayload {
  event_id: string;
  event_type: FeedEventType;
  ts_ms: number;
  template_id?: string;
  rec_trace_id?: string;
  category?: string;
  tags?: string[];
  position?: number;
  watch_ms?: number;
  duration_ms?: number;
  loop_count?: number;
}

export interface FeedEventsBatchRequest {
  session_id: string;
  events: FeedEventPayload[];
}

export interface SessionRealtimeSignal {
  event_type: Exclude<FeedEventType, 'template_impression'>;
  ts_ms: number;
  template_id?: string;
  category?: string;
  tags?: string[];
}

export const QUICK_SKIP_THRESHOLD_MS = 1500;
export const PREVIEW_COMPLETE_RATIO = 0.85;
export const MAX_SESSION_REALTIME_SIGNALS = 10;
export const MAX_EVENT_BATCH_SIZE = 30;
export const MAX_EVENT_QUEUE_SIZE = 200;

let fallbackEventSeq = 0;

function generateFeedEventId(tsMs: number): string {
  fallbackEventSeq = (fallbackEventSeq + 1) % 0xfffff;
  const rand = Math.floor(Math.random() * 0xffffff)
    .toString(16)
    .padStart(6, '0');
  const seq = fallbackEventSeq.toString(36);
  return `fev_${Math.max(0, Math.floor(tsMs)).toString(36)}_${seq}${rand}`;
}

export function createFeedEvent(
  input: Omit<FeedEventPayload, 'event_id' | 'ts_ms'> & {
    event_id?: string;
    ts_ms?: number;
  },
): FeedEventPayload {
  const tsMs =
    typeof input.ts_ms === 'number' && Number.isFinite(input.ts_ms) && input.ts_ms > 0
      ? Math.round(input.ts_ms)
      : Date.now();
  const eventId =
    typeof input.event_id === 'string' && input.event_id.trim()
      ? input.event_id.trim()
      : generateFeedEventId(tsMs);
  const templateId = input.template_id?.trim() || undefined;
  const recTraceId = input.rec_trace_id?.trim() || undefined;
  const category = input.category?.trim() || undefined;
  const tags = input.tags ? normalizeExploreTags(input.tags) : [];

  return {
    event_id: eventId,
    event_type: input.event_type,
    ts_ms: tsMs,
    ...(templateId ? { template_id: templateId } : {}),
    ...(recTraceId ? { rec_trace_id: recTraceId } : {}),
    ...(category ? { category } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(typeof input.position === 'number' && Number.isFinite(input.position) && input.position >= 0
      ? { position: Math.round(input.position) }
      : {}),
    ...(typeof input.watch_ms === 'number' && Number.isFinite(input.watch_ms) && input.watch_ms >= 0
      ? { watch_ms: Math.round(input.watch_ms) }
      : {}),
    ...(typeof input.duration_ms === 'number' &&
    Number.isFinite(input.duration_ms) &&
    input.duration_ms > 0
      ? { duration_ms: Math.round(input.duration_ms) }
      : {}),
    ...(typeof input.loop_count === 'number' &&
    Number.isFinite(input.loop_count) &&
    input.loop_count >= 0
      ? { loop_count: Math.round(input.loop_count) }
      : {}),
  };
}

/**
 * Classifies a fullscreen template preview dwell into quick skip, loop, complete, or neutral.
 */
export function classifyPreviewWatchOutcome(input: {
  watchMs: number;
  durationMs: number;
  loopCount: number;
  clickedRemake?: boolean;
}): 'quick_skip' | 'preview_loop_ge2' | 'preview_complete' | null {
  const watchMs = Number.isFinite(input.watchMs) ? Math.max(0, input.watchMs) : 0;
  const durationMs = Number.isFinite(input.durationMs) ? Math.max(0, input.durationMs) : 0;
  const loopCount = Number.isFinite(input.loopCount) ? Math.max(0, Math.floor(input.loopCount)) : 0;

  if (!input.clickedRemake && watchMs < QUICK_SKIP_THRESHOLD_MS && loopCount === 0) {
    return 'quick_skip';
  }
  if (loopCount >= 2) {
    return 'preview_loop_ge2';
  }
  if (loopCount >= 1 || (durationMs > 0 && watchMs >= durationMs * PREVIEW_COMPLETE_RATIO)) {
    return 'preview_complete';
  }
  return null;
}

export function buildImpressionDedupeKey(
  sessionId: string,
  templateId: string,
  category: string,
): string {
  const cleanSession = sessionId.trim() || 'default';
  const cleanTpl = templateId.trim();
  const cleanCat = category.trim() || 'recommended';
  return `${cleanSession}:${cleanCat}:${cleanTpl}`;
}

/**
 * Extracts the most recent non-impression signals for real-time in-session reranking.
 */
export function compactSessionSignals(
  events: readonly FeedEventPayload[],
  maxCount: number = MAX_SESSION_REALTIME_SIGNALS,
): SessionRealtimeSignal[] {
  const limit = Number.isFinite(maxCount) ? Math.max(0, Math.floor(maxCount)) : 0;
  if (limit === 0) {
    return [];
  }
  const filtered: SessionRealtimeSignal[] = [];
  for (const ev of events) {
    if (!ev || ev.event_type === 'template_impression') continue;
    filtered.push({
      event_type: ev.event_type,
      ts_ms: ev.ts_ms,
      ...(ev.template_id ? { template_id: ev.template_id } : {}),
      ...(ev.category ? { category: ev.category } : {}),
      ...(ev.tags && ev.tags.length > 0 ? { tags: [...ev.tags] } : {}),
    });
  }
  return filtered.length > limit ? filtered.slice(filtered.length - limit) : filtered;
}

export function chunkEventBatch(
  events: readonly FeedEventPayload[],
  maxBatch: number = MAX_EVENT_BATCH_SIZE,
): FeedEventPayload[][] {
  const size = Number.isFinite(maxBatch) ? Math.max(1, Math.floor(maxBatch)) : MAX_EVENT_BATCH_SIZE;
  const batches: FeedEventPayload[][] = [];
  for (let i = 0; i < events.length; i += size) {
    batches.push(events.slice(i, i + size));
  }
  return batches;
}

/**
 * Mirrors link telemetry privacy gates: only report for signed-in Live sessions when opted in.
 */
export function shouldReportFeedEvents(input: {
  dataMode: DataMode;
  isGuest: boolean;
  token: string | null;
  telemetryEnabled?: boolean;
}): boolean {
  return (
    input.dataMode === 'live' &&
    !input.isGuest &&
    Boolean(input.token && input.token.trim().length > 0) &&
    input.telemetryEnabled !== false
  );
}
