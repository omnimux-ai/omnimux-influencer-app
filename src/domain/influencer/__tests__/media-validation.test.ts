import { describe, expect, it } from 'bun:test';
import {
  validateImageCandidate,
  validatePresignUploadTarget,
  validateVideoCandidate,
} from '../media-validation';

describe('media validation and R2 presign guard', () => {
  it('flags videos over 30s as needs_trim and rejects <4s or unsupported containers', () => {
    expect(
      validateVideoCandidate({ container: 'mp4', durationSec: 12, width: 1080, height: 1920, fps: 30 }),
    ).toEqual({ status: 'valid' });

    const longClip = validateVideoCandidate({
      container: 'mov',
      durationSec: 45,
      width: 1080,
      height: 1920,
      fps: 30,
    });
    expect(longClip.status).toBe('needs_trim');

    const tooShort = validateVideoCandidate({
      container: 'mp4',
      durationSec: 3,
      width: 1080,
      height: 1920,
      fps: 30,
    });
    expect(tooShort.status).toBe('invalid');
  });

  it('rejects oversized or unsupported images', () => {
    expect(validateImageCandidate({ bytes: 1024, mimeType: 'image/webp' }).ok).toBe(true);
    expect(validateImageCandidate({ bytes: 6 * 1024 * 1024, mimeType: 'image/png' }).ok).toBe(false);
    expect(validateImageCandidate({ bytes: 1024, mimeType: 'image/gif' }).ok).toBe(false);
  });

  it('enforces R2 hostname allowlist and strips/rejects dangerous headers', () => {
    const valid = validatePresignUploadTarget(
      'https://bucket.account.r2.cloudflarestorage.com/object-key?X-Amz-Signature=abc',
      { Host: 'evil.com', 'Content-Type': 'video/mp4' },
    );
    expect(valid.ok).toBe(true);
    expect(valid.cleanHeaders).toEqual({ 'Content-Type': 'video/mp4' });

    expect(validatePresignUploadTarget('https://evil.example.com/upload').ok).toBe(false);
    expect(
      validatePresignUploadTarget('https://bucket.r2.cloudflarestorage.com/x', {
        Authorization: 'Bearer secret',
      }).ok,
    ).toBe(false);
  });
});
