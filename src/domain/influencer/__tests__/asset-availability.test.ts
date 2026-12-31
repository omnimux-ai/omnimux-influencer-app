import { describe, expect, test } from 'bun:test';
import {
  chunkFileIdsForStatusProbe,
  collectProbeableFileIds,
  parseGatewayFileStatusResponse,
  replaceStyleHistoryItemMedia,
  resolveAssetAvailability,
  resolveAssetFileId,
  resolveStyleHistoryEffectiveMedia,
} from '../asset-availability';
import { extractGatewayFileIdFromUrl, isGatewayStaleReferenceImageError } from '../remote-media-expiry';
import {
  buildStyleExtractRecordFromHistory,
  createEmptyStyleReferenceHistory,
  parseStyleReferenceHistoryPayloadRaw,
  serializeStyleReferenceHistoryPayload,
} from '../style-reference-history';
import type { StyleReferenceHistoryItem } from '../types';

const NOW = Date.parse('2026-12-25T06:00:00Z');
const HOUR = 60 * 60 * 1000;

describe('extractGatewayFileIdFromUrl', () => {
  test('extracts file_id from temp upload and download URLs only', () => {
    expect(
      extractGatewayFileIdFromUrl('https://files.example.test/photos/file_0123456789abcdef_outfit.jpg'),
    ).toBe('file_0123456789abcdef');
    expect(
      extractGatewayFileIdFromUrl('https://api.example.test/api/v1/files/download/file_abcdef0123456789'),
    ).toBe('file_abcdef0123456789');
    expect(
      extractGatewayFileIdFromUrl('https://api.example.test/v1/tasks/t_1/artifacts/out/content'),
    ).toBeUndefined();
    expect(
      extractGatewayFileIdFromUrl('https://files.example.test/influencer/presets/file_0123456789abcdef.jpg'),
    ).toBeUndefined();
  });
});

describe('isGatewayStaleReferenceImageError', () => {
  test('matches archived Chinese error message', () => {
    expect(
      isGatewayStaleReferenceImageError({
        status: 400,
        code: 'invalid_reference_image',
        message: '参考图片已归档，请重新上传后再试',
      }),
    ).toBe(true);
  });
});

describe('resolveAssetAvailability', () => {
  test('returns ready_cloud for durable non-temp URLs without probe', () => {
    expect(
      resolveAssetAvailability({
        remoteUrl: 'https://cdn.example.test/influencer/presets/sample.webp',
        hasLocalFile: false,
        nowMs: NOW,
      }),
    ).toBe('ready_cloud');
  });

  test('returns local_recoverable when cloud archived but local copy exists', () => {
    expect(
      resolveAssetAvailability({
        remoteUrl: 'https://files.example.test/photos/file_0123456789abcdef_a.jpg',
        remoteFileId: 'file_0123456789abcdef',
        hasLocalFile: true,
        cloudProbe: { status: 'archived', checkedAt: NOW },
        nowMs: NOW,
      }),
    ).toBe('local_recoverable');
  });

  test('returns archived_missing when cloud archived and local copy missing', () => {
    expect(
      resolveAssetAvailability({
        remoteUrl: 'https://files.example.test/photos/file_0123456789abcdef_a.jpg',
        remoteFileId: 'file_0123456789abcdef',
        hasLocalFile: false,
        cloudProbe: { status: 'archived', checkedAt: NOW },
        nowMs: NOW,
      }),
    ).toBe('archived_missing');
  });

  test('returns syncing while upload is in flight', () => {
    expect(
      resolveAssetAvailability({
        remoteFileId: 'file_0123456789abcdef',
        hasLocalFile: true,
        isSyncing: true,
        nowMs: NOW,
      }),
    ).toBe('syncing');
  });

  test('returns ready_cloud when probe confirms active outside safety margin', () => {
    expect(
      resolveAssetAvailability({
        remoteUrl: 'https://files.example.test/photos/file_0123456789abcdef_a.jpg',
        remoteFileId: 'file_0123456789abcdef',
        hasLocalFile: false,
        cloudProbe: {
          status: 'active',
          retentionClass: 'reusable_image',
          expiresAt: NOW + 20 * 24 * HOUR,
          checkedAt: NOW,
        },
        nowMs: NOW,
      }),
    ).toBe('ready_cloud');
  });

  test('treats near-expiry active file without local copy as archived_missing', () => {
    expect(
      resolveAssetAvailability({
        remoteUrl: 'https://files.example.test/photos/file_0123456789abcdef_a.jpg',
        remoteFileId: 'file_0123456789abcdef',
        hasLocalFile: false,
        cloudProbe: {
          status: 'active',
          expiresAt: NOW + 30 * 60 * 1000,
          checkedAt: NOW,
        },
        nowMs: NOW,
      }),
    ).toBe('archived_missing');
  });

  test('returns unknown_offline without probe and without known expiry or local copy', () => {
    expect(
      resolveAssetAvailability({
        remoteUrl: 'https://files.example.test/photos/file_0123456789abcdef_a.jpg',
        hasLocalFile: false,
        nowMs: NOW,
      }),
    ).toBe('unknown_offline');
  });
});

describe('probe helpers and style history helpers', () => {
  test('collects unique file_ids and chunks into batches of 50', () => {
    const ids = collectProbeableFileIds([
      { remoteFileId: 'file_0123456789abcdef' },
      { remoteUrl: 'https://files.example.test/photos/file_0123456789abcdef_dup.jpg' },
      { remoteUrl: 'https://files.example.test/photos/file_fedcba9876543210_ok.jpg' },
      { remoteFileId: 'invalid' },
    ]);
    expect(ids).toEqual(['file_0123456789abcdef', 'file_fedcba9876543210']);
    expect(resolveAssetFileId(undefined, 'https://files.example.test/photos/file_1111222233334444_x.jpg')).toBe(
      'file_1111222233334444',
    );
    const big = Array.from({ length: 105 }, (_, i) => `file_${String(i).padStart(16, '0')}`);
    const chunks = chunkFileIdsForStatusProbe(big);
    expect(chunks.map((c) => c.length)).toEqual([50, 50, 5]);
  });

  test('parses gateway status response and drops malformed entries', () => {
    const parsed = parseGatewayFileStatusResponse(
      {
        items: {
          file_0123456789abcdef: {
            status: 'active',
            retention_class: 'reusable_image',
            expires_at: '2027-01-24T06:00:00Z',
          },
          file_fedcba9876543210: {
            status: 'archived',
            archived_at: '2026-12-20T04:00:00Z',
          },
          bad_id: { status: 'active' },
          file_0000111122223333: { status: 'weird' },
        },
      },
      NOW,
    );
    expect(Object.keys(parsed)).toEqual(['file_0123456789abcdef', 'file_fedcba9876543210']);
    expect(parsed.file_0123456789abcdef.status).toBe('active');
    expect(parsed.file_fedcba9876543210.status).toBe('archived');
  });

  test('resolves effective media per viewMode and replaces in-place keeping id/label', () => {
    const item: StyleReferenceHistoryItem = {
      id: 'sref_outfit_1',
      dim: 'outfit',
      label: '酒红丝绒裙',
      sourceKind: 'album',
      uri: 'file:///docs/ext.jpg',
      sourceUri: 'file:///docs/src.jpg',
      sourceRemoteUrl: 'https://files.example.test/photos/file_aaaa1111bbbb2222_src.jpg',
      sourceRemoteFileId: 'file_aaaa1111bbbb2222',
      extractedUri: 'file:///docs/ext.jpg',
      extractedRemoteUrl: 'https://files.example.test/photos/file_cccc3333dddd4444_ext.jpg',
      extractedRemoteFileId: 'file_cccc3333dddd4444',
      viewMode: 'extracted',
      createdAt: 100,
      lastUsedAt: 200,
    };
    const effExt = resolveStyleHistoryEffectiveMedia(item);
    expect(effExt.remoteFileId).toBe('file_cccc3333dddd4444');
    expect(effExt.isExtractedActive).toBe(true);

    const effOrig = resolveStyleHistoryEffectiveMedia({ ...item, viewMode: 'original' });
    expect(effOrig.remoteFileId).toBe('file_aaaa1111bbbb2222');
    expect(effOrig.isExtractedActive).toBe(false);

    const replaced = replaceStyleHistoryItemMedia(item, {
      uri: 'file:///docs/new.jpg',
      mimeType: 'image/jpeg',
      bytes: 2048,
      nowMs: NOW,
    });
    expect(replaced.id).toBe('sref_outfit_1');
    expect(replaced.label).toBe('酒红丝绒裙');
    expect(replaced.createdAt).toBe(100);
    expect(replaced.lastUsedAt).toBe(NOW);
    expect(replaced.viewMode).toBe('original');
    expect(replaced.extractedUri).toBeUndefined();
    expect(replaced.remoteUrl).toBeUndefined();
    expect(replaced.remoteFileId).toBeUndefined();
  });

  test('round-trips remoteFileId fields through serialize/parse and extract record', () => {
    const item: StyleReferenceHistoryItem = {
      id: 'sref_outfit_rt',
      dim: 'outfit',
      label: '米白针织裙',
      sourceKind: 'album',
      uri: 'file:///docs/ext.jpg',
      remoteUrl: 'https://files.example.test/photos/file_cccc3333dddd4444_ext.jpg',
      remoteFileId: 'file_cccc3333dddd4444',
      remoteUrlExpiresAt: NOW + 24 * HOUR,
      sourceUri: 'file:///docs/src.jpg',
      sourceRemoteUrl: 'https://files.example.test/photos/file_aaaa1111bbbb2222_src.jpg',
      sourceRemoteFileId: 'file_aaaa1111bbbb2222',
      sourceRemoteUrlExpiresAt: NOW + 24 * HOUR,
      extractedUri: 'file:///docs/ext.jpg',
      extractedRemoteUrl: 'https://files.example.test/photos/file_cccc3333dddd4444_ext.jpg',
      extractedRemoteFileId: 'file_cccc3333dddd4444',
      extractedRemoteUrlExpiresAt: NOW + 24 * HOUR,
      viewMode: 'extracted',
      createdAt: 100,
      lastUsedAt: 200,
    };
    const history = createEmptyStyleReferenceHistory();
    history.outfit = [item];
    const parsed = parseStyleReferenceHistoryPayloadRaw(
      serializeStyleReferenceHistoryPayload(history),
    );
    const restored = parsed.outfit[0];
    expect(restored.remoteFileId).toBe('file_cccc3333dddd4444');
    expect(restored.sourceRemoteFileId).toBe('file_aaaa1111bbbb2222');
    expect(restored.extractedRemoteFileId).toBe('file_cccc3333dddd4444');

    const rec = buildStyleExtractRecordFromHistory(restored);
    expect(rec.sourceRemoteFileId).toBe('file_aaaa1111bbbb2222');
    expect(rec.extractedRemoteFileId).toBe('file_cccc3333dddd4444');

    const idleRec = buildStyleExtractRecordFromHistory({
      ...restored,
      extractedUri: undefined,
      extractedRemoteUrl: undefined,
      extractedRemoteFileId: undefined,
      extractedRemoteUrlExpiresAt: undefined,
      viewMode: 'original',
    });
    expect(idleRec.sourceRemoteFileId).toBe('file_aaaa1111bbbb2222');
  });

  test('does not treat plain HTTP or localhost URLs as ready_cloud', () => {
    expect(
      resolveAssetAvailability({
        remoteUrl: 'http://localhost:3000/v1/tasks/t1/artifacts/image/content',
        hasLocalFile: true,
        nowMs: NOW,
      }),
    ).toBe('local_recoverable');
    expect(
      resolveAssetAvailability({
        remoteUrl: 'http://localhost:3000/v1/tasks/t1/artifacts/image/content',
        hasLocalFile: false,
        nowMs: NOW,
      }),
    ).toBe('unknown_offline');
  });
});
