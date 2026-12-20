import { describe, expect, it } from 'bun:test';
import {
  MAX_SESSION_REALTIME_SIGNALS,
  QUICK_SKIP_THRESHOLD_MS,
  buildImpressionDedupeKey,
  chunkEventBatch,
  classifyPreviewWatchOutcome,
  compactSessionSignals,
  createFeedEvent,
  shouldReportFeedEvents,
} from '../recommendation-events';

describe('recommendation events domain rules', () => {
  it('classifies preview watch outcomes accurately', () => {
    expect(
      classifyPreviewWatchOutcome({
        watchMs: QUICK_SKIP_THRESHOLD_MS - 1,
        durationMs: 12_000,
        loopCount: 0,
      }),
    ).toBe('quick_skip');

    // Clicking remake suppresses quick_skip negative signal.
    expect(
      classifyPreviewWatchOutcome({
        watchMs: 600,
        durationMs: 12_000,
        loopCount: 0,
        clickedRemake: true,
      }),
    ).toBeNull();

    expect(
      classifyPreviewWatchOutcome({
        watchMs: 25_000,
        durationMs: 12_000,
        loopCount: 2,
      }),
    ).toBe('preview_loop_ge2');

    expect(
      classifyPreviewWatchOutcome({
        watchMs: 12_000,
        durationMs: 12_000,
        loopCount: 1,
      }),
    ).toBe('preview_complete');

    expect(
      classifyPreviewWatchOutcome({
        watchMs: 10_200,
        durationMs: 12_000,
        loopCount: 0,
      }),
    ).toBe('preview_complete');

    expect(
      classifyPreviewWatchOutcome({
        watchMs: 4_000,
        durationMs: 12_000,
        loopCount: 0,
      }),
    ).toBeNull();
  });

  it('builds stable impression dedupe keys and normalizes created events', () => {
    expect(buildImpressionDedupeKey('sess_1', 'tpl_a', 'recommended')).toBe(
      'sess_1:recommended:tpl_a',
    );
    expect(buildImpressionDedupeKey('  ', 'tpl_a', '')).toBe('default:recommended:tpl_a');

    const ev = createFeedEvent({
      event_type: 'template_open',
      template_id: '  tpl_cn  ',
      rec_trace_id: '  rt_123 ',
      category: ' guofeng ',
      tags: ['Cool_Guofeng', 'cool_guofeng', 'bad tag'],
      position: 2.6,
      watch_ms: 4100.2,
      duration_ms: 12000,
      loop_count: 1.1,
      ts_ms: 1_700_000_000_000,
    });

    expect(ev.event_id).toMatch(/^fev_/);
    expect(ev.template_id).toBe('tpl_cn');
    expect(ev.rec_trace_id).toBe('rt_123');
    expect(ev.category).toBe('guofeng');
    expect(ev.tags).toEqual(['cool_guofeng']);
    expect(ev.position).toBe(3);
    expect(ev.watch_ms).toBe(4100);
    expect(ev.duration_ms).toBe(12000);
    expect(ev.loop_count).toBe(1);
  });

  it('compacts non-impression signals capped at 10 recent entries and chunks batches', () => {
    const events = [
      createFeedEvent({ event_type: 'template_impression', template_id: 'imp_1', ts_ms: 1 }),
      ...Array.from({ length: 14 }, (_, i) =>
        createFeedEvent({
          event_type: 'template_open',
          template_id: `tpl_${i}`,
          tags: ['kpop_idol'],
          ts_ms: 100 + i,
        }),
      ),
      createFeedEvent({ event_type: 'template_impression', template_id: 'imp_2', ts_ms: 200 }),
    ];

    const compacted = compactSessionSignals(events);
    expect(compacted).toHaveLength(MAX_SESSION_REALTIME_SIGNALS);
    expect(compacted[0].template_id).toBe('tpl_4');
    expect(compacted[9].template_id).toBe('tpl_13');

    const batches = chunkEventBatch(events, 5);
    expect(batches.map((b) => b.length)).toEqual([5, 5, 5, 1]);
  });

  it('reports feed events only for signed-in Live sessions when telemetry is enabled', () => {
    expect(
      shouldReportFeedEvents({
        dataMode: 'live',
        isGuest: false,
        token: 'tok_live',
      }),
    ).toBe(true);
    expect(
      shouldReportFeedEvents({
        dataMode: 'live',
        isGuest: false,
        token: 'tok_live',
        telemetryEnabled: false,
      }),
    ).toBe(false);
    expect(
      shouldReportFeedEvents({
        dataMode: 'live',
        isGuest: true,
        token: null,
      }),
    ).toBe(false);
    expect(
      shouldReportFeedEvents({
        dataMode: 'mock',
        isGuest: false,
        token: 'tok_mock',
      }),
    ).toBe(false);
  });
});
