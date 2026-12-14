import { describe, expect, it } from 'bun:test';
import { createIdempotentRequestId, isValidRequestId } from '../request-id';

describe('idempotent request_id contract', () => {
  it('generates gateway-compatible ASCII request_id values within [8, 128]', () => {
    const id = createIdempotentRequestId('vid', 'a1b2c3d4e5f6', 1734150000);
    expect(isValidRequestId(id)).toBe(true);
    expect(id).toBe('app_vid_1734150000_a1b2c3d4e5f6');
  });

  it('rejects too short or invalid characters', () => {
    expect(isValidRequestId('short')).toBe(false);
    expect(isValidRequestId('bad id with spaces')).toBe(false);
  });
});
