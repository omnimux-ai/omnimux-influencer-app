import type { DataMode } from '@/config/env';
import type { InfluencerTask, MediaVideoMeta } from './types';

export interface WorkCardMediaPlan {
  posterSource: string | number | null;
  videoPreviewUri: string | null;
}

export type RemakeFromTaskPlan =
  | { needsLiveVideoPicker: true }
  | { needsLiveVideoPicker: false; video: MediaVideoMeta };

/**
 * Resolves a playable local or remote video URI for completed/active video tasks,
 * rejecting mock placeholders, empty strings, and non-video task kinds.
 */
export function resolvePlayableTaskVideoUri(
  task: Pick<InfluencerTask, 'kind' | 'video_uri'> | null | undefined,
): string | null {
  if (!task || task.kind !== 'video' || typeof task.video_uri !== 'string') {
    return null;
  }
  const trimmed = task.video_uri.trim();
  if (!trimmed) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('file://')) {
    return trimmed;
  }
  return null;
}

/**
 * Resolves thumbnail/poster and video-preview media sources for work cards across Home and Works.
 */
export function resolveWorkCardMedia(
  task: Pick<InfluencerTask, 'kind' | 'image_uri' | 'video_uri'>,
): WorkCardMediaPlan {
  let posterSource: string | number | null = null;
  if (typeof task.image_uri === 'number') {
    posterSource = task.image_uri;
  } else if (typeof task.image_uri === 'string') {
    const trimmed = task.image_uri.trim();
    if (trimmed.length > 0 && !trimmed.toLowerCase().startsWith('mock://')) {
      posterSource = trimmed;
    }
  }

  return {
    posterSource,
    videoPreviewUri: resolvePlayableTaskVideoUri(task),
  };
}

/**
 * Computes the handoff payload when tapping "拍同款" from a generated work card or preview modal.
 */
export function resolveRemakeFromTaskPlan(
  task: InfluencerTask,
  dataMode: DataMode,
  fallbackCover: number,
): RemakeFromTaskPlan {
  const rawVideo = typeof task.video_uri === 'string' ? task.video_uri.trim() : '';
  const rawImage = typeof task.image_uri === 'string' ? task.image_uri.trim() : '';

  const candidateUri =
    rawVideo && !rawVideo.toLowerCase().startsWith('mock://')
      ? rawVideo
      : rawImage && /^https?:\/\//i.test(rawImage) && task.kind === 'video'
        ? rawImage
        : '';

  if (dataMode === 'live' && !candidateUri) {
    return { needsLiveVideoPicker: true };
  }

  const cover =
    typeof task.image_uri === 'number'
      ? task.image_uri
      : rawImage && !rawImage.toLowerCase().startsWith('mock://')
        ? rawImage
        : fallbackCover;

  return {
    needsLiveVideoPicker: false,
    video: {
      uri: candidateUri || `mock://work-${task.task_id}.mp4`,
      fileName: task.title,
      container: 'mp4',
      durationSec: task.duration_sec ?? 10,
      rawDurationSec: task.duration_sec ?? 10,
      width: 1080,
      height: 1920,
      cover,
      sourceKind: candidateUri ? 'work' : 'mock',
    },
  };
}
