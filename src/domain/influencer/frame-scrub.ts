import { clampFrameTimeSec } from './style-extract';
import { resolveScrubTimeFromPosition, resolveVideoProgressRatio } from './video-viewer';

// Use the capturable interval in both directions so the last safe frame sits at the far edge.
export function frameTimeAtX(x: number, trackWidth: number, durationSec: number): number {
  const duration = clampFrameTimeSec(durationSec, durationSec);
  return clampFrameTimeSec(resolveScrubTimeFromPosition({ x, trackWidth, duration }), durationSec);
}

export function frameXAtTime(timeSec: number, trackWidth: number, durationSec: number): number {
  return resolveVideoProgressRatio(timeSec, clampFrameTimeSec(durationSec, durationSec)) * trackWidth;
}

export interface FrameDrag {
  startY: number;
  rate: number;
  offset: number;
}

export function beginFrameDrag(x: number, y: number, playheadX: number): FrameDrag {
  const offset = playheadX - x;
  return { startY: y, rate: 1, offset: Math.abs(offset) <= 22 ? offset : 0 };
}

// Match the native transform (finger X * rate + offset). Re-anchor only when
// switching speeds so reversing direction never accumulates timestamp rounding.
export function moveFrameDrag(drag: FrameDrag, fingerX: number, y: number, width: number) {
  const x = Math.max(0, Math.min(width, fingerX * drag.rate + drag.offset));
  const lift = drag.startY - y;
  const rate = lift >= (drag.rate === 1 ? 56 : 40) ? 0.1 : 1;
  if (rate === drag.rate) return { x, drag };
  return { x, drag: { startY: drag.startY, rate, offset: x - fingerX * rate } };
}
