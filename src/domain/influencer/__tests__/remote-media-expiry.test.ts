import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_FALLBACK_TEMP_UPLOAD_TTL_MS,
  GATEWAY_TEMP_UPLOAD_SAFETY_MARGIN_MS,
  isGatewayStaleReferenceImageError,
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
});
