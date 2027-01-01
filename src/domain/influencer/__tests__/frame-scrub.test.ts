import { describe, expect, it } from 'bun:test';
import {
  beginFrameDrag,
  frameTimeAtX,
  frameXAtTime,
  moveFrameDrag,
} from '../frame-scrub';
import { formatFrameTimeSec } from '../style-extract';

describe('frame selection', () => {
  it('keeps the grab offset inside the playhead hit area and jumps when dragging elsewhere', () => {
    const grabbed = beginFrameDrag(111, 30, 100);
    expect(moveFrameDrag(grabbed, 115, 31, 320).x).toBe(104);
    const jumped = beginFrameDrag(200, 30, 100);
    expect(moveFrameDrag(jumped, 205, 30, 320).x).toBe(205);
  });

  it('anchors fine scrubbing at the current position, including on direction and speed changes', () => {
    const start = beginFrameDrag(120, 25, 120);
    const lifted = moveFrameDrag(start, 160, -45, 320);
    expect(lifted.x).toBe(160);
    expect(lifted.drag.rate).toBe(0.1);
    expect(moveFrameDrag(lifted.drag, 210, -43, 320).x).toBeCloseTo(165);
    expect(moveFrameDrag(lifted.drag, 110, -43, 320).x).toBeCloseTo(155);
    const lowered = moveFrameDrag(lifted.drag, 210, 25, 320);
    expect(lowered.x).toBeCloseTo(165);
    expect(lowered.drag.rate).toBe(1);
    expect(moveFrameDrag(lowered.drag, 190, 25, 320).x).toBeCloseTo(145);
  });

  it('does not chatter at the precision threshold or move on vertical travel alone', () => {
    const start = beginFrameDrag(150, 20, 150);
    const slowed = moveFrameDrag(start, 150, -40, 320);
    const jitter = moveFrameDrag(slowed.drag, 150, -30, 320);
    expect(jitter.drag).toBe(slowed.drag);
    expect(jitter.x).toBe(150);
    expect(moveFrameDrag(jitter.drag, 150, 20, 320).x).toBe(150);
  });

  it('uses the final touch even if no move arrived there, clamping both ends to capturable times', () => {
    const start = beginFrameDrag(110, 30, 110);
    const moved = moveFrameDrag(start, 160, 29, 320);
    const released = moveFrameDrag(moved.drag, 240, 28, 320);
    expect(frameTimeAtX(moved.x, 320, 8.2)).toBe(4.06);
    expect(frameTimeAtX(released.x, 320, 8.2)).toBe(6.09);
    expect(frameTimeAtX(-90, 320, 8.2)).toBe(0);
    expect(frameTimeAtX(380, 320, 8.2)).toBe(8.12);
    expect(frameXAtTime(8.12, 320, 8.2)).toBe(320);
    expect(frameXAtTime(4.06, 360, 8.2)).toBe(180);
    expect(frameTimeAtX(100, 0, 8.2)).toBe(0);
    expect(frameXAtTime(0, 320, 0.05)).toBe(0);
  });

  it('supports fine time feedback and carries rounded seconds into the next minute', () => {
    expect(formatFrameTimeSec(4.06, 2)).toBe('00:04.06');
    expect(formatFrameTimeSec(59.98)).toBe('01:00.0');
    expect(formatFrameTimeSec(60.03, 2)).toBe('01:00.03');
  });
});
