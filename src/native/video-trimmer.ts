import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS } from '@/domain/influencer/pricing';

export interface TrimWindowRequest {
  sourceUri: string;
  startSec: number;
  endSec: number;
}

export interface TrimWindowResult {
  outputUri: string;
  durationSec: number;
}

/**
 * Interface reserved for M2 native AVAssetExportSession / MediaCodec bridge.
 * In M1 Managed/Dev Client mode, clamps duration metadata cleanly inside [4, 30]s.
 */
export function clampTrimDuration(rawSeconds: number): number {
  const rounded = Math.round(rawSeconds);
  return Math.max(MIN_VIDEO_SECONDS, Math.min(MAX_VIDEO_SECONDS, rounded));
}

export async function trimVideoSegment(req: TrimWindowRequest): Promise<TrimWindowResult> {
  const durationSec = clampTrimDuration(req.endSec - req.startSec);
  return {
    outputUri: req.sourceUri,
    durationSec,
  };
}
