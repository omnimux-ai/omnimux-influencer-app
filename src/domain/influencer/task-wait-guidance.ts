import type { AppLocale } from './locale';
import type { InfluencerTask } from './types';

export interface TaskExpectedDurationRange {
  minSec: number;
  maxSec: number;
  label: string;
}

const MAX_ASYMPTOTIC_PROGRESS = 0.94;
const MIN_VISIBLE_PROGRESS = 0.06;

const COARSE_PLACEHOLDER_PROGRESS_VALUES = new Set<number>([0, 10, 24, 38, 68]);

/**
 * Normalizes a numeric `created_at` timestamp (epoch seconds or milliseconds) to epoch milliseconds.
 * Returns `null` when missing or invalid.
 */
export function parseTaskCreatedAtMs(createdAt: number | undefined): number | null {
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt) || createdAt <= 0) {
    return null;
  }
  return createdAt < 1e12 ? createdAt * 1000 : createdAt;
}

/**
 * Computes elapsed whole seconds since task creation, clamped to `>= 0`.
 */
export function computeTaskElapsedSec(
  createdAt: number | undefined,
  nowMs: number = Date.now(),
): number | null {
  const startMs = parseTaskCreatedAtMs(createdAt);
  if (startMs === null || !Number.isFinite(nowMs)) return null;
  return Math.max(0, Math.floor((nowMs - startMs) / 1000));
}

/**
 * Formats an elapsed duration in concise plain text without middle dots.
 */
export function formatElapsedDuration(elapsedSec: number, locale: AppLocale = 'zh-CN'): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(elapsedSec) ? elapsedSec : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (locale === 'en') {
    if (mins === 0) return `${secs}s`;
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  if (mins === 0) return `${secs} 秒`;
  return `${mins} 分 ${String(secs).padStart(2, '0')} 秒`;
}

/**
 * Returns honest expected duration guidance for each task kind.
 */
export function getTaskExpectedDurationRange(
  task: Pick<InfluencerTask, 'kind' | 'mode'>,
  locale: AppLocale = 'zh-CN',
): TaskExpectedDurationRange {
  const isEn = locale === 'en';
  if (task.kind === 'image_upscale') {
    return {
      minSec: 10,
      maxSec: 30,
      label: isEn ? '10 to 30s' : '10 到 30 秒',
    };
  }
  if (task.kind === 'styling') {
    return {
      minSec: 20,
      maxSec: 60,
      label: isEn ? '20 to 60s' : '20 到 60 秒',
    };
  }
  if (task.kind === 'character' || task.kind === 'multiview') {
    return {
      minSec: 30,
      maxSec: 90,
      label: isEn ? '30 to 90s' : '30 到 90 秒',
    };
  }
  if (task.kind === 'video_upscale') {
    return {
      minSec: 45,
      maxSec: 150,
      label: isEn ? '45s to 2.5 min' : '45 秒到 2.5 分钟',
    };
  }
  return {
    minSec: 60,
    maxSec: 180,
    label: isEn ? '1 to 3 min' : '1 到 3 分钟',
  };
}

/**
 * Computes a smooth asymptotic visual progress ratio capped strictly below `0.95`
 * when upstream only provides coarse status placeholders.
 */
export function computeAsymptoticTaskProgress(params: {
  status: string;
  rawProgress?: number;
  createdAt?: number;
  nowMs?: number;
  kind?: InfluencerTask['kind'];
  mode?: InfluencerTask['mode'];
  submissionPhase?: InfluencerTask['submission_phase'];
}): number {
  const raw =
    typeof params.rawProgress === 'number' && Number.isFinite(params.rawProgress)
      ? Math.max(0, Math.min(100, Math.round(params.rawProgress)))
      : undefined;

  if (params.status === 'succeeded') {
    return 1;
  }

  // Keep granular provider or normalizer progress values verbatim.
  if (
    raw !== undefined &&
    raw > 0 &&
    !COARSE_PLACEHOLDER_PROGRESS_VALUES.has(raw) &&
    params.submissionPhase !== 'creating'
  ) {
    return Math.min(MAX_ASYMPTOTIC_PROGRESS, Math.max(MIN_VISIBLE_PROGRESS, raw / 100));
  }

  const elapsedSec = computeTaskElapsedSec(params.createdAt, params.nowMs);
  if (elapsedSec === null) {
    const fallback = raw !== undefined && raw > 0 ? raw / 100 : params.status === 'queued' ? 0.25 : 0.45;
    return Math.min(MAX_ASYMPTOTIC_PROGRESS, Math.max(MIN_VISIBLE_PROGRESS, fallback));
  }

  const range = getTaskExpectedDurationRange(
    { kind: params.kind ?? 'video', mode: params.mode },
    'zh-CN',
  );
  const startFloor =
    params.submissionPhase === 'uploading'
      ? 0.08
      : params.status === 'queued' || params.status === 'waiting'
        ? 0.16
        : 0.24;
  const span = MAX_ASYMPTOTIC_PROGRESS - startFloor;
  const tau = Math.max(20, (range.minSec + range.maxSec) / 2.2);
  const curve = 1 - Math.exp(-elapsedSec / tau);
  const ratio = startFloor + span * curve;
  return Math.min(MAX_ASYMPTOTIC_PROGRESS, Math.max(startFloor, ratio));
}
