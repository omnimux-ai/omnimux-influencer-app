import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_FALLBACK_TEMP_UPLOAD_TTL_MS,
  GATEWAY_TEMP_UPLOAD_SAFETY_MARGIN_MS,
  isGatewayStaleReferenceImageError,
  isHttpSchemeUrl,
  isPublicHttpsMediaUrl,
  isTemporaryGatewayUploadUrl,
  parseGatewayUploadExpiresAt,
  resolveReusableRemoteUrl,
} from '../remote-media-expiry';
import { parsePersistedIdentityPayloadRaw } from '../identity-scope';
import { buildMotionReferencePlan } from '../remake-recipe';
import {
  parseStyleReferenceHistoryPayloadRaw,
  serializeStyleReferenceHistoryPayload,
  createEmptyStyleReferenceHistory,
} from '../style-reference-history';

const BASE_NOW = 1_800_000_000_000;
const TEMP_OUTFIT_URL = 'https://files.omnimux.ai/photos/file_abc123_style_outfit-1.jpg';
const TEMP_CN_VIDEO_URL = 'https://media.example.cn/videos/file_def456_clip.mp4';
const DURABLE_ARTIFACT_URL =
  'https://omnimux.ai/v1/tasks/task_123/artifacts/image/content?access=sig';

describe('remote-media-expiry', () => {
  it('distinguishes temporary gateway upload URLs from durable assets', () => {
    expect(isTemporaryGatewayUploadUrl(TEMP_OUTFIT_URL)).toBe(true);
    expect(isTemporaryGatewayUploadUrl(TEMP_CN_VIDEO_URL)).toBe(true);
    expect(
      isTemporaryGatewayUploadUrl('https://files.omnimux.ai/influencer-reference/frozen/clip.mp4'),
    ).toBe(true);
    expect(
      isTemporaryGatewayUploadUrl('https://files.omnimux.ai/influencer-reference/depth/clip.mp4'),
    ).toBe(true);
    expect(
      isTemporaryGatewayUploadUrl('https://files.omnimux.ai/influencer-image/frozen/img.png'),
    ).toBe(true);
    expect(
      isTemporaryGatewayUploadUrl('https://omnimux.ai/api/v1/files/download/file_abc123'),
    ).toBe(true);

    expect(isTemporaryGatewayUploadUrl(DURABLE_ARTIFACT_URL)).toBe(false);
    expect(
      isTemporaryGatewayUploadUrl('https://omnimux.ai/api/influencer/explore/media/tpl_1.mp4'),
    ).toBe(false);
    expect(
      isTemporaryGatewayUploadUrl('https://files.omnimux.ai/reference-templates/v1/outfit.webp'),
    ).toBe(false);
    expect(
      isTemporaryGatewayUploadUrl('https://assets.omnimux.ai/asset-catalog/v1/style.webp'),
    ).toBe(false);
    expect(
      isTemporaryGatewayUploadUrl('https://files.omnimux.ai/influencer/presets/sample.webp'),
    ).toBe(false);
    expect(
      isTemporaryGatewayUploadUrl('https://files.omnimux.ai/influencer/motion/clip.mp4'),
    ).toBe(false);
    expect(
      isTemporaryGatewayUploadUrl('https://files.omnimux.ai/influencer/catalog/item.webp'),
    ).toBe(false);
    expect(isTemporaryGatewayUploadUrl('https://cdn.example.com/static/outfit.jpg')).toBe(false);
  });

  it('parses upload expires_at values and falls back conservatively for temporary uploads', () => {
    const iso = '2026-12-28T04:00:00Z';
    expect(parseGatewayUploadExpiresAt(iso, TEMP_OUTFIT_URL, BASE_NOW)).toBe(Date.parse(iso));
    expect(parseGatewayUploadExpiresAt(BASE_NOW + 5000, TEMP_OUTFIT_URL, BASE_NOW)).toBe(
      BASE_NOW + 5000,
    );
    expect(parseGatewayUploadExpiresAt(undefined, TEMP_OUTFIT_URL, BASE_NOW)).toBe(
      BASE_NOW + DEFAULT_FALLBACK_TEMP_UPLOAD_TTL_MS,
    );
    expect(parseGatewayUploadExpiresAt('not-a-date', TEMP_OUTFIT_URL, BASE_NOW)).toBe(
      BASE_NOW + DEFAULT_FALLBACK_TEMP_UPLOAD_TTL_MS,
    );
    expect(parseGatewayUploadExpiresAt(undefined, DURABLE_ARTIFACT_URL, BASE_NOW)).toBeUndefined();
  });

  it('invalidates expired, near-expiry, and legacy un-timestamped temp URLs when local copy exists', () => {
    expect(
      resolveReusableRemoteUrl({
        remoteUrl: TEMP_OUTFIT_URL,
        expiresAt: BASE_NOW + GATEWAY_TEMP_UPLOAD_SAFETY_MARGIN_MS + 60_000,
        hasLocalFallback: true,
        nowMs: BASE_NOW,
      }),
    ).toBe(TEMP_OUTFIT_URL);

    expect(
      resolveReusableRemoteUrl({
        remoteUrl: TEMP_OUTFIT_URL,
        expiresAt: BASE_NOW + GATEWAY_TEMP_UPLOAD_SAFETY_MARGIN_MS,
        hasLocalFallback: true,
        nowMs: BASE_NOW,
      }),
    ).toBeUndefined();

    expect(
      resolveReusableRemoteUrl({
        remoteUrl: TEMP_OUTFIT_URL,
        expiresAt: BASE_NOW - 1,
        hasLocalFallback: false,
        nowMs: BASE_NOW,
      }),
    ).toBeUndefined();

    expect(
      resolveReusableRemoteUrl({
        remoteUrl: TEMP_OUTFIT_URL,
        expiresAt: undefined,
        hasLocalFallback: true,
        nowMs: BASE_NOW,
      }),
    ).toBeUndefined();

    expect(
      resolveReusableRemoteUrl({
        remoteUrl: TEMP_OUTFIT_URL,
        expiresAt: undefined,
        hasLocalFallback: false,
        nowMs: BASE_NOW,
      }),
    ).toBe(TEMP_OUTFIT_URL);

    expect(
      resolveReusableRemoteUrl({
        remoteUrl: DURABLE_ARTIFACT_URL,
        expiresAt: undefined,
        hasLocalFallback: true,
        nowMs: BASE_NOW,
      }),
    ).toBe(DURABLE_ARTIFACT_URL);
  });

  it('matches only retryable stale/expired reference image errors', () => {
    expect(
      isGatewayStaleReferenceImageError({
        status: 400,
        code: 'invalid_reference_image',
        message: '参考图片已过期或不可用，请重新上传后再试',
      }),
    ).toBe(true);
    expect(
      isGatewayStaleReferenceImageError({
        status: 400,
        code: 'reference_image_expired',
        message: 'expired',
      }),
    ).toBe(true);
    expect(
      isGatewayStaleReferenceImageError({
        status: 400,
        code: 'invalid_reference_image',
        message: 'reference image returned HTTP 404',
      }),
    ).toBe(true);

    expect(
      isGatewayStaleReferenceImageError({
        status: 400,
        code: 'invalid_reference_image',
        message: 'reference image exceeds 5 MiB',
      }),
    ).toBe(false);
    expect(
      isGatewayStaleReferenceImageError({
        status: 400,
        code: 'invalid_reference_image',
        message: 'reference image must be JPEG, PNG or WebP',
      }),
    ).toBe(false);
    expect(
      isGatewayStaleReferenceImageError({
        status: 400,
        code: 'invalid_reference_image',
        message: 'reference image could not be decoded',
      }),
    ).toBe(false);
    expect(
      isGatewayStaleReferenceImageError({
        status: 500,
        code: 'invalid_reference_image',
        message: '参考图片已过期或不可用',
      }),
    ).toBe(false);
  });

  it('forces re-upload in buildMotionReferencePlan for expired or legacy temp URLs while preserving fresh localUri', () => {
    const expiredIdentityUrl = 'https://files.omnimux.ai/photos/file_id1_identity_front.jpg';
    const freshOutfitUrl = 'https://files.omnimux.ai/photos/file_out2_style_outfit.jpg';
    const freshExpiry = BASE_NOW + 24 * 60 * 60 * 1000;

    const plan = buildMotionReferencePlan({
      nowMs: BASE_NOW,
      identity: {
        id: 'id_1',
        sourceType: 'photo',
        shots: {
          front: 'file:///docs/id_1-front.jpg',
          half: 'file:///docs/id_1-half.jpg',
        },
        remoteShots: {
          front: expiredIdentityUrl,
          half: 'https://files.omnimux.ai/photos/file_id1_identity_half.jpg',
        },
        remoteShotExpiresAt: {
          front: BASE_NOW - 1000,
        },
        previewAsset: 'file:///docs/id_1-front.jpg',
      },
      styleRefs: [
        {
          dim: 'outfit',
          label: '自选服装',
          localUri: 'file:///docs/style-ref-history/outfit-1-src.jpg',
          remoteUrl: TEMP_OUTFIT_URL,
        },
        {
          dim: 'hair',
          label: '自选发型',
          localUri: 'file:///docs/style-ref-history/hair-1-src.jpg',
          remoteUrl: freshOutfitUrl,
          remoteUrlExpiresAt: freshExpiry,
        },
      ],
      customRefs: [
        {
          id: 'custom_1',
          label: '补充参考',
          uri: DURABLE_ARTIFACT_URL,
        },
      ],
    });

    expect(plan).toHaveLength(5);
    expect(plan[0]).toMatchObject({
      kind: 'identity',
      slot: 'front',
      remoteUrl: undefined,
      localUri: 'file:///docs/id_1-front.jpg',
    });
    expect(plan[1]).toMatchObject({
      kind: 'identity',
      slot: 'half',
      remoteUrl: undefined,
      localUri: 'file:///docs/id_1-half.jpg',
    });
    expect(plan[2]).toMatchObject({
      kind: 'style',
      dim: 'outfit',
      remoteUrl: undefined,
      localUri: 'file:///docs/style-ref-history/outfit-1-src.jpg',
    });
    expect(plan[3]).toMatchObject({
      kind: 'style',
      dim: 'hair',
      remoteUrl: freshOutfitUrl,
      remoteUrlExpiresAt: freshExpiry,
      localUri: 'file:///docs/style-ref-history/hair-1-src.jpg',
    });
    expect(plan[4]).toMatchObject({
      kind: 'custom',
      remoteUrl: DURABLE_ARTIFACT_URL,
      localUri: undefined,
    });
  });

  it('round-trips expiry timestamps through style history and identity persistence', () => {
    const expiry = BASE_NOW + 48 * 60 * 60 * 1000;
    const history = createEmptyStyleReferenceHistory();
    history.outfit.push({
      id: 'srh_outfit_1',
      dim: 'outfit',
      label: '自选服装',
      sourceKind: 'album',
      uri: 'file:///docs/style-ref-history/srh_outfit_1-src.jpg',
      remoteUrl: TEMP_OUTFIT_URL,
      remoteUrlExpiresAt: expiry,
      sourceUri: 'file:///docs/style-ref-history/srh_outfit_1-src.jpg',
      sourceRemoteUrl: TEMP_OUTFIT_URL,
      sourceRemoteUrlExpiresAt: expiry,
      viewMode: 'original',
      createdAt: BASE_NOW,
      lastUsedAt: BASE_NOW,
    });
    const serializedHistory = serializeStyleReferenceHistoryPayload(history);
    const parsedHistory = parseStyleReferenceHistoryPayloadRaw(serializedHistory);
    expect(parsedHistory.outfit[0]?.remoteUrlExpiresAt).toBe(expiry);
    expect(parsedHistory.outfit[0]?.sourceRemoteUrlExpiresAt).toBe(expiry);

    const parsedIdentities = parsePersistedIdentityPayloadRaw(
      JSON.stringify({
        defaultIdentityId: 'id_1',
        identities: [
          {
            id: 'id_1',
            name: '主播A',
            shots: { front: 'file:///docs/front.jpg' },
            remoteShots: { front: TEMP_OUTFIT_URL },
            remoteShotExpiresAt: { front: expiry, half: expiry },
          },
        ],
      }),
    );
    expect(parsedIdentities.identities[0]?.remoteShotExpiresAt).toEqual({ front: expiry });
  });

  it('validates public HTTPS media URLs and rejects loopback, private IPs, credentials, and plain HTTP', () => {
    expect(isHttpSchemeUrl('http://localhost:3000/a.png')).toBe(true);
    expect(isHttpSchemeUrl('HTTPS://cdn.example.com/a.png')).toBe(true);
    expect(isHttpSchemeUrl('file:///docs/a.png')).toBe(false);
    expect(isHttpSchemeUrl('blob:http://localhost/temp-1')).toBe(false);

    expect(isPublicHttpsMediaUrl('https://api.example.cn/media/portrait.png')).toBe(true);
    expect(isPublicHttpsMediaUrl('https://cdn.example.com/path?sig=1')).toBe(true);
    expect(isPublicHttpsMediaUrl('https://[2606:4700::1]/media/a.png')).toBe(true);

    const rejected = [
      '',
      'file:///docs/front.jpg',
      'http://example.com/a.jpg',
      'http://localhost:3000/v1/tasks/t1/artifacts/image/content',
      'https://localhost/a.jpg',
      'https://sub.localhost/a.jpg',
      'https://printer.local/a.jpg',
      'https://service.internal/a.jpg',
      'https://intranet/a.jpg',
      'https://0.0.0.0/a.jpg',
      'https://10.0.0.1/a.jpg',
      'https://100.64.0.1/a.jpg',
      'https://100.127.255.254/a.jpg',
      'https://127.0.0.1:8443/a.jpg',
      'https://169.254.169.254/latest/meta-data',
      'https://172.16.0.1/a.jpg',
      'https://172.31.255.255/a.jpg',
      'https://192.168.1.10/a.jpg',
      'https://224.0.0.1/a.jpg',
      'https://[::]/a.jpg',
      'https://[::1]/a.jpg',
      'https://[::ffff:127.0.0.1]/a.jpg',
      'https://[::ffff:7f00:1]/a.jpg',
      'https://[::ffff:192.168.1.5]/a.jpg',
      'https://[fe80::1]/a.jpg',
      'https://[fc00::1]/a.jpg',
      'https://[fd12::1]/a.jpg',
      'https://[ff02::1]/a.jpg',
      'https://user:pass@cdn.example.com/a.jpg',
      `https://cdn.example.com/${'a'.repeat(2040)}`,
    ];
    for (const candidate of rejected) {
      expect(isPublicHttpsMediaUrl(candidate)).toBe(false);
    }

    expect(
      resolveReusableRemoteUrl({
        remoteUrl: 'http://localhost:3000/v1/tasks/t1/artifacts/image/content',
        expiresAt: BASE_NOW + 60_000,
        hasLocalFallback: false,
        nowMs: BASE_NOW,
      }),
    ).toBeUndefined();
    expect(
      resolveReusableRemoteUrl({
        remoteUrl: 'http://example.com/a.jpg',
        expiresAt: undefined,
        hasLocalFallback: false,
        nowMs: BASE_NOW,
      }),
    ).toBeUndefined();
  });

  it('self-heals stale localhost identity shots on persistence parse and strips them from motion plan and style history', () => {
    const publicPreview = 'https://api.example.cn/v1/tasks/task_1/artifacts/image/content';
    const staleLocalhost = 'http://localhost:3000/v1/tasks/task_1/artifacts/image/content';
    const expiry = BASE_NOW + 24 * 60 * 60 * 1000;

    const healed = parsePersistedIdentityPayloadRaw(
      JSON.stringify({
        defaultIdentityId: 'gw_task_1',
        identities: [
          {
            id: 'gw_task_1',
            name: '角色形象',
            sourceType: 'generated',
            previewAsset: publicPreview,
            shots: { front: staleLocalhost },
            remoteShots: { front: staleLocalhost },
            remoteShotExpiresAt: { front: expiry },
            remoteShotFileIds: { front: 'file_stale12345678' },
          },
          {
            id: 'id_2',
            name: '无有效预览',
            shots: { front: staleLocalhost },
            remoteShots: { front: staleLocalhost },
            remoteShotExpiresAt: { front: expiry },
            remoteShotFileIds: { front: 'file_stale99999999' },
          },
        ],
      }),
    );

    expect(healed.identities[0]?.shots.front).toBe(publicPreview);
    expect(healed.identities[0]?.remoteShots?.front).toBe(publicPreview);
    expect(healed.identities[0]?.remoteShotExpiresAt).toBeUndefined();
    expect(healed.identities[0]?.remoteShotFileIds).toBeUndefined();

    expect(healed.identities[1]?.shots.front).toBeUndefined();
    expect(healed.identities[1]?.remoteShots).toBeUndefined();
    expect(healed.identities[1]?.remoteShotExpiresAt).toBeUndefined();
    expect(healed.identities[1]?.remoteShotFileIds).toBeUndefined();

    const plan = buildMotionReferencePlan({
      nowMs: BASE_NOW,
      identity: {
        id: 'gw_task_1',
        sourceType: 'generated',
        previewAsset: publicPreview,
        shots: { front: staleLocalhost },
        remoteShots: { front: staleLocalhost },
      },
      styleRefs: [
        {
          dim: 'outfit',
          label: '自选服装',
          localUri: 'file:///docs/style-ref-history/outfit-local.jpg',
          remoteUrl: staleLocalhost,
        },
      ],
      customRefs: [
        {
          id: 'c1',
          label: '补充参考',
          uri: staleLocalhost,
        },
      ],
    });

    expect(plan).toHaveLength(2);
    expect(plan[0]).toMatchObject({
      kind: 'identity',
      slot: 'front',
      remoteUrl: publicPreview,
    });
    expect(plan[0]?.localUri).toBeUndefined();
    expect(plan[1]).toMatchObject({
      kind: 'style',
      dim: 'outfit',
      remoteUrl: undefined,
      localUri: 'file:///docs/style-ref-history/outfit-local.jpg',
    });

    const history = createEmptyStyleReferenceHistory();
    history.outfit.push({
      id: 'srh_outfit_stale',
      dim: 'outfit',
      label: '自选服装',
      sourceKind: 'album',
      uri: 'file:///docs/style-ref-history/srh_outfit_stale.jpg',
      remoteUrl: staleLocalhost,
      sourceUri: 'file:///docs/style-ref-history/srh_outfit_stale.jpg',
      sourceRemoteUrl: staleLocalhost,
      viewMode: 'original',
      createdAt: BASE_NOW,
      lastUsedAt: BASE_NOW,
    });
    const parsedHistory = parseStyleReferenceHistoryPayloadRaw(
      serializeStyleReferenceHistoryPayload(history),
    );
    expect(parsedHistory.outfit[0]?.uri).toBe('file:///docs/style-ref-history/srh_outfit_stale.jpg');
    expect(parsedHistory.outfit[0]?.remoteUrl).toBeUndefined();
    expect(parsedHistory.outfit[0]?.sourceRemoteUrl).toBeUndefined();
  });
});
