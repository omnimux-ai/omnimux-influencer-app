import { getFemaleHairstyleByAssetId } from './hairstyles';
import {
  countCapturedShots,
  SHOT_SLOT_ORDER,
} from './identity-design';
import { MAX_REFERENCE_IMAGES, MIN_REFERENCE_IMAGE_DIM } from './media-validation';
import {
  APP_PUBLIC_ASSET_MARKET,
  PUBLIC_STYLE_USAGE,
  PublicStyleCatalogError,
  publicStyleReferenceKey,
  type PublicStyleAsset,
  type PublicStyleReference,
  type PublicStyleSelection,
} from './public-style-assets';
import {
  RESEARCH_PLATFORM_META,
  classifyExtractUrl,
  type ExtractPresetCoverKey,
} from './research-video';
import {
  isHttpSchemeUrl,
  isPublicHttpsMediaUrl,
  resolveReusableRemoteUrl,
} from './remote-media-expiry';
import type {
  ExtractSourceKind,
  IdentityShots,
  MotionMode,
  RefImageItem,
  ShotSlotId,
  StreamerIdentity,
  StyleCustomImages,
  StyleDimensionId,
  StyleOverrides,
} from './types';

export const CUSTOM_STYLE_OVERRIDE_ID = 'custom';
export const FOLLOW_STYLE_OVERRIDE_ID = 'follow';

export const DEFAULT_STYLE_OVERRIDES: StyleOverrides = {
  outfit: FOLLOW_STYLE_OVERRIDE_ID,
  hair: FOLLOW_STYLE_OVERRIDE_ID,
  accessory: FOLLOW_STYLE_OVERRIDE_ID,
  scene: FOLLOW_STYLE_OVERRIDE_ID,
};

const DIM_LABELS: Record<StyleDimensionId, string> = {
  outfit: '服装',
  hair: '发型',
  accessory: '配饰',
  scene: '场景',
};

const STYLE_ROLE_LABELS: Record<StyleDimensionId, string> = {
  outfit: '服装参考',
  hair: '发型参考',
  accessory: '配饰参考',
  scene: '场景参考',
};

const STYLE_REFERENCE_ORDER: readonly StyleDimensionId[] = [
  'outfit',
  'hair',
  'accessory',
  'scene',
];

const REMAKE_PRESET_NOISE_TAGS = new Set([
  'shisei',
  'costume',
  'outfit',
  'hair',
  'accessory',
  'scene',
  'style',
  'pose',
  'prop',
  'furniture',
  'animal',
  'male',
  'female',
  'unisex',
  'preview',
  'all season',
]);

const HAIRSTYLE_REF_PREFIX_RE =
  /^(?:female\s+hairstyle\s+reference|hairstyle\s+reference|reference)\s*[:：]\s*/i;

function normalizePresetTokenKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

/**
 * Compiles fallback prompt text for a remake preset when no reference image is attached.
 */
export function buildRemakePresetPromptText(params: {
  title: string;
  prompt?: string;
  asset?: Pick<PublicStyleAsset, 'id' | 'title' | 'titleEn' | 'description' | 'tags'>;
}): string {
  const baseTitle = params.title.trim();
  const explicitPrompt = params.prompt?.trim();
  if (explicitPrompt) {
    return baseTitle ? `${baseTitle}（${explicitPrompt}）` : explicitPrompt;
  }

  const asset = params.asset;
  if (asset) {
    const rawDesc = asset.description?.trim();
    if (rawDesc) {
      const cleanedDesc = rawDesc.replace(HAIRSTYLE_REF_PREFIX_RE, '').trim();
      if (cleanedDesc && cleanedDesc !== baseTitle) {
        return baseTitle ? `${baseTitle}（${cleanedDesc}）` : cleanedDesc;
      }
    }

    if (asset.id) {
      const hairSpec = getFemaleHairstyleByAssetId(asset.id);
      const fragment = hairSpec?.stylingFragment?.trim();
      if (fragment) {
        return baseTitle ? `${baseTitle}（${fragment}）` : fragment;
      }
    }

    const details: string[] = [];
    const baseNorm = normalizePresetTokenKey(baseTitle);
    const titleEn = asset.titleEn?.trim();
    const enNorm = titleEn ? normalizePresetTokenKey(titleEn) : '';
    if (titleEn && enNorm && enNorm !== baseNorm) {
      details.push(titleEn);
    }

    const seenTagNorms = new Set<string>();
    let addedTags = 0;
    for (const rawTag of asset.tags ?? []) {
      if (addedTags >= 5) break;
      const cleanTag = rawTag.trim().replace(/_/g, ' ').replace(/\s+/g, ' ');
      const tagNorm = normalizePresetTokenKey(cleanTag);
      if (
        !tagNorm ||
        REMAKE_PRESET_NOISE_TAGS.has(tagNorm) ||
        tagNorm === baseNorm ||
        (tagNorm.length >= 2 && baseNorm.includes(tagNorm)) ||
        (enNorm && enNorm.includes(tagNorm)) ||
        seenTagNorms.has(tagNorm)
      ) {
        continue;
      }
      seenTagNorms.add(tagNorm);
      details.push(cleanTag);
      addedTags += 1;
    }

    if (details.length > 0) {
      const joined = details.join('，');
      return baseTitle ? `${baseTitle}（${joined}）` : joined;
    }
  }

  return baseTitle;
}

export const FORBIDDEN_MOTION_EDIT_WORDS = [
  '替换',
  '换成',
  '改成',
  '修改',
  '删除',
  '去掉',
  '编辑',
  '原来的',
] as const;

const EDIT_WORD_SAFE_MAP: Record<(typeof FORBIDDEN_MOTION_EDIT_WORDS)[number], string> = {
  替换: '采用',
  换成: '采用',
  改成: '采用',
  修改: '调整',
  删除: '忽略',
  去掉: '忽略',
  编辑: '参考',
  原来的: '原有的',
};

export function sanitizeMotionPrompt(raw: string): string {
  let out = raw.replace(/·/g, ' ');
  for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
    if (out.includes(word)) {
      out = out.split(word).join(EDIT_WORD_SAFE_MAP[word]);
    }
  }
  out = out.replace(/\s+/g, ' ').trim();
  if (out.length > 3800) {
    out = out.slice(0, 3800).trim();
  }
  return out;
}

/**
 * Converges remake intent onto gateway `motion` (depth-video + multi-image reference).
 */
export function resolveRemakeMotionMode(_overrides: StyleOverrides): MotionMode {
  return 'motion';
}

export function hasCustomStyleOverrides(overrides: StyleOverrides): boolean {
  return (
    overrides.outfit !== FOLLOW_STYLE_OVERRIDE_ID ||
    overrides.hair !== FOLLOW_STYLE_OVERRIDE_ID ||
    overrides.accessory !== FOLLOW_STYLE_OVERRIDE_ID ||
    overrides.scene !== FOLLOW_STYLE_OVERRIDE_ID
  );
}

/**
 * Sets a per-category custom reference image and activates `custom` override for that category
 * so it replaces the unselected default state.
 */
export function applyStyleCustomImage(
  overrides: StyleOverrides,
  customImages: StyleCustomImages,
  dim: StyleDimensionId,
  item: RefImageItem,
): { styleOverrides: StyleOverrides; styleCustomImages: StyleCustomImages } {
  return {
    styleOverrides: {
      ...overrides,
      [dim]: CUSTOM_STYLE_OVERRIDE_ID,
    },
    styleCustomImages: {
      ...customImages,
      [dim]: { ...item, dim },
    },
  };
}

/**
 * Removes a category's custom reference image and restores unselected default when `custom` was active.
 */
export function removeStyleCustomImageState(
  overrides: StyleOverrides,
  customImages: StyleCustomImages,
  dim: StyleDimensionId,
): { styleOverrides: StyleOverrides; styleCustomImages: StyleCustomImages } {
  const nextCustomImages = { ...customImages };
  delete nextCustomImages[dim];
  const nextOverrides =
    overrides[dim] === CUSTOM_STYLE_OVERRIDE_ID
      ? { ...overrides, [dim]: FOLLOW_STYLE_OVERRIDE_ID }
      : overrides;
  return {
    styleOverrides: nextOverrides,
    styleCustomImages: nextCustomImages,
  };
}

/**
 * Updates a category's active style override; explicitly returning to unselected default clears any
 * custom image on that category so state stays consistent.
 */
export function applyStyleOverrideState(
  overrides: StyleOverrides,
  customImages: StyleCustomImages,
  dim: StyleDimensionId,
  presetId: string,
): { styleOverrides: StyleOverrides; styleCustomImages: StyleCustomImages } {
  const nextOverrides = {
    ...overrides,
    [dim]: presetId,
  };
  if (presetId === FOLLOW_STYLE_OVERRIDE_ID && customImages[dim]) {
    const nextCustomImages = { ...customImages };
    delete nextCustomImages[dim];
    return {
      styleOverrides: nextOverrides,
      styleCustomImages: nextCustomImages,
    };
  }
  return {
    styleOverrides: nextOverrides,
    styleCustomImages: customImages,
  };
}

export function countIdentityShots(shots: IdentityShots): number {
  return countCapturedShots(shots);
}

/**
 * Resolves the active remake identity while honoring explicit user removal (`null`).
 */
export function resolveActiveRemakeIdentity<T extends { id: string }>(
  identities: readonly T[],
  selectedIdentityId: string | null,
  defaultIdentityId: string,
): T | null {
  if (selectedIdentityId === null) {
    return null;
  }
  return (
    identities.find((x) => x.id === selectedIdentityId) ??
    identities.find((x) => x.id === defaultIdentityId) ??
    identities[0] ??
    null
  );
}

/**
 * Preserves explicit removal (`null`) across background syncs and re-validates stale IDs.
 */
export function resolveNextSelectedIdentityId<T extends { id: string }>(
  identities: readonly T[],
  currentSelectedId: string | null,
  defaultIdentityId: string,
): string | null {
  if (currentSelectedId === null) {
    return null;
  }
  return identities.some((x) => x.id === currentSelectedId)
    ? currentSelectedId
    : defaultIdentityId;
}

/**
 * Places the default identity first while preserving relative order of all other items.
 * Never mutates the input array.
 */
export function pinDefaultIdentityFirst<T extends { id: string }>(
  identities: readonly T[],
  defaultIdentityId: string | null | undefined,
): T[] {
  if (!defaultIdentityId || identities.length <= 1) {
    return [...identities];
  }
  const idx = identities.findIndex((x) => x.id === defaultIdentityId);
  if (idx <= 0) {
    return [...identities];
  }
  return [
    identities[idx],
    ...identities.slice(0, idx),
    ...identities.slice(idx + 1),
  ];
}

export interface MotionImageRefPlanItem {
  imageIndex: number;
  kind: 'identity' | 'style' | 'custom';
  roleLabel: string;
  detail?: string;
  customId?: string;
  slot?: ShotSlotId;
  dim?: StyleDimensionId;
  localUri?: string;
  remoteUrl?: string;
  remoteUrlExpiresAt?: number;
  assetModule?: number | string;
  catalogUses?: MotionCatalogUse[];
  styleOrder?: number;
  bytes?: number;
  mimeType?: string;
  fileName: string;
}

interface MotionCatalogUse {
  ref: PublicStyleReference;
  order: number;
  dim: StyleDimensionId;
  label: string;
}

export interface MotionStyleRefInput {
  dim: StyleDimensionId;
  label: string;
  asset?: number | string;
  catalogRef?: PublicStyleReference;
  localUri?: string;
  remoteUrl?: string;
  remoteUrlExpiresAt?: number;
  bytes?: number;
  mimeType?: string;
}

const FAIL_SAFE_TEXT_ONLY_WHEN_DIMS_UNKNOWN = new Set<StyleDimensionId>(['hair', 'accessory']);

/**
 * Checks whether a Live public style catalog variant meets the minimum reference-image
 * dimensions required for motion generation; fails safe to prompt-text fallback for
 * hair/accessory selections when dimensions are absent (e.g. legacy persisted defaults).
 */
export function isPublicStyleCatalogImageEligibleForMotion(
  dim: StyleDimensionId,
  selection: PublicStyleSelection,
  asset?: PublicStyleAsset,
): boolean {
  const matchedVariant = asset?.variants.find((v) => v.key === selection.ref.variant);
  const width = selection.width ?? matchedVariant?.width;
  const height = selection.height ?? matchedVariant?.height;
  if (typeof width === 'number' && typeof height === 'number') {
    return width >= MIN_REFERENCE_IMAGE_DIM && height >= MIN_REFERENCE_IMAGE_DIM;
  }
  return !FAIL_SAFE_TEXT_ONLY_WHEN_DIMS_UNKNOWN.has(dim);
}

/**
 * Collects active remake style reference images for slot counting without building prompt text.
 */
export function collectRemakeStyleReferenceImages(params: {
  mode: 'mock' | 'live';
  overrides: StyleOverrides;
  customImages: StyleCustomImages;
  publicSelections?: Partial<Record<StyleDimensionId, PublicStyleSelection>>;
  publicAssets?: Partial<Record<StyleDimensionId, PublicStyleAsset>>;
  mockPresets?: Readonly<
    Partial<
      Record<
        StyleDimensionId,
        readonly { id: string; name: string; prompt?: string; asset?: number | string }[]
      >
    >
  >;
}): MotionStyleRefInput[] {
  const styleRefs: MotionStyleRefInput[] = [];
  for (const dim of STYLE_REFERENCE_ORDER) {
    const selectedId = params.overrides[dim];
    if (!selectedId || selectedId === FOLLOW_STYLE_OVERRIDE_ID) continue;

    if (selectedId === CUSTOM_STYLE_OVERRIDE_ID) {
      const item = params.customImages[dim];
      if (item) {
        styleRefs.push({
          dim,
          label: item.label,
          localUri: item.uri,
          remoteUrl: item.remoteUrl,
          ...(item.remoteUrl && item.remoteUrlExpiresAt !== undefined
            ? { remoteUrlExpiresAt: item.remoteUrlExpiresAt }
            : {}),
          bytes: item.bytes,
          mimeType: item.mimeType,
        });
      }
      continue;
    }

    if (params.mode === 'live') {
      const selected = params.publicSelections?.[dim];
      if (
        selected?.market !== APP_PUBLIC_ASSET_MARKET ||
        selected.ref.usage !== PUBLIC_STYLE_USAGE[dim] ||
        selectedId !== publicStyleReferenceKey(selected.ref)
      ) {
        continue;
      }
      if (isPublicStyleCatalogImageEligibleForMotion(dim, selected, params.publicAssets?.[dim])) {
        styleRefs.push({ dim, label: selected.title, catalogRef: selected.ref });
      }
      continue;
    }

    const item = params.mockPresets?.[dim]?.find((preset) => preset.id === selectedId);
    if (
      item &&
      (typeof item.asset === 'number' || (typeof item.asset === 'string' && item.asset.length > 0))
    ) {
      styleRefs.push({ dim, label: item.name, asset: item.asset });
    }
  }
  return styleRefs;
}

export function prepareRemakeStyleReferences(params: {
  mode: 'mock' | 'live';
  overrides: StyleOverrides;
  customImages: StyleCustomImages;
  publicSelections?: Partial<Record<StyleDimensionId, PublicStyleSelection>>;
  publicAssets?: Partial<Record<StyleDimensionId, PublicStyleAsset>>;
  mockPresets?: Readonly<
    Partial<
      Record<
        StyleDimensionId,
        readonly { id: string; name: string; prompt?: string; asset?: number | string }[]
      >
    >
  >;
}) {
  const presetLabels: Partial<Record<StyleDimensionId, string>> = {};
  const styleRefs: MotionStyleRefInput[] = [];
  const unavailableDims: StyleDimensionId[] = [];

  for (const dim of STYLE_REFERENCE_ORDER) {
    const selectedId = params.overrides[dim];
    if (!selectedId || selectedId === FOLLOW_STYLE_OVERRIDE_ID) continue;

    if (selectedId === CUSTOM_STYLE_OVERRIDE_ID) {
      const item = params.customImages[dim];
      if (item) {
        presetLabels[dim] = item.label;
        styleRefs.push({
          dim,
          label: item.label,
          localUri: item.uri,
          remoteUrl: item.remoteUrl,
          ...(item.remoteUrl && item.remoteUrlExpiresAt !== undefined
            ? { remoteUrlExpiresAt: item.remoteUrlExpiresAt }
            : {}),
          bytes: item.bytes,
          mimeType: item.mimeType,
        });
      }
      continue;
    }

    if (params.mode === 'live') {
      const selected = params.publicSelections?.[dim];
      if (
        selected?.market !== APP_PUBLIC_ASSET_MARKET ||
        selected.ref.usage !== PUBLIC_STYLE_USAGE[dim] ||
        selectedId !== publicStyleReferenceKey(selected.ref)
      ) {
        unavailableDims.push(dim);
        continue;
      }
      presetLabels[dim] = buildRemakePresetPromptText({
        title: selected.title,
        asset: params.publicAssets?.[dim],
      });
      if (isPublicStyleCatalogImageEligibleForMotion(dim, selected, params.publicAssets?.[dim])) {
        styleRefs.push({ dim, label: selected.title, catalogRef: selected.ref });
      }
      continue;
    }

    const item = params.mockPresets?.[dim]?.find((preset) => preset.id === selectedId);
    if (item) {
      presetLabels[dim] = buildRemakePresetPromptText({
        title: item.name,
        prompt: item.prompt,
      });
      if (typeof item.asset === 'number' || (typeof item.asset === 'string' && item.asset.length > 0)) {
        styleRefs.push({ dim, label: item.name, asset: item.asset });
      }
    }
  }
  return { presetLabels, styleRefs, unavailableDims };
}

export function buildMotionReferencePlan(params: {
  identity: Pick<
    StreamerIdentity,
    | 'id'
    | 'shots'
    | 'remoteShots'
    | 'remoteShotExpiresAt'
    | 'shotMeta'
    | 'previewAsset'
    | 'sourceType'
    | 'viewMode'
  >;
  styleRefs?: MotionStyleRefInput[];
  customRefs?: Pick<
    RefImageItem,
    'id' | 'dim' | 'label' | 'uri' | 'remoteUrl' | 'remoteUrlExpiresAt' | 'bytes' | 'mimeType'
  >[];
  maxImages?: number;
  nowMs?: number;
}): MotionImageRefPlanItem[] {
  const maxImages = params.maxImages ?? MAX_REFERENCE_IMAGES;
  const plan: MotionImageRefPlanItem[] = [];
  const seenRemoteUrls = new Set<string>();
  const seenLocalUris = new Set<string>();
  const seenAssetModules = new Set<number | string>();
  const catalogImages = new Map<string, MotionImageRefPlanItem>();

  const pushIfRoom = (item: Omit<MotionImageRefPlanItem, 'imageIndex'>) => {
    const catalogUse = item.catalogUses?.[0];
    if (catalogUse) {
      const catalogKey = publicStyleReferenceKey(catalogUse.ref);
      const existing = catalogImages.get(catalogKey);
      if (existing?.catalogUses) {
        existing.catalogUses.push(catalogUse);
        return;
      }
      if (plan.length >= maxImages) return;
      const planned = {
        ...item,
        imageIndex: plan.length + 1,
      };
      catalogImages.set(catalogKey, planned);
      plan.push(planned);
      return;
    }
    if (plan.length >= maxImages) return;
    if (item.remoteUrl) {
      if (seenRemoteUrls.has(item.remoteUrl)) return;
      seenRemoteUrls.add(item.remoteUrl);
    } else if (item.localUri) {
      if (seenLocalUris.has(item.localUri)) return;
      seenLocalUris.add(item.localUri);
    } else if (item.assetModule !== undefined) {
      if (seenAssetModules.has(item.assetModule)) return;
      seenAssetModules.add(item.assetModule);
    } else {
      return;
    }
    plan.push({
      ...item,
      imageIndex: plan.length + 1,
    });
  };

  if (params.identity.sourceType === 'generated') {
    const preview = params.identity.previewAsset;
    if (typeof preview === 'string' && preview) {
      if (isPublicHttpsMediaUrl(preview)) {
        pushIfRoom({
          kind: 'identity',
          roleLabel: '主出镜形象',
          slot: 'front',
          remoteUrl: preview.trim(),
          fileName: `${params.identity.id}-generated`,
        });
      } else if (!isHttpSchemeUrl(preview) && !preview.startsWith('mock://')) {
        pushIfRoom({
          kind: 'identity',
          roleLabel: '主出镜形象',
          slot: 'front',
          localUri: preview,
          fileName: `${params.identity.id}-generated`,
        });
      }
    } else if (typeof preview === 'number') {
      pushIfRoom({
        kind: 'identity',
        roleLabel: '主出镜形象',
        slot: 'front',
        assetModule: preview,
        fileName: `${params.identity.id}-generated`,
      });
    }
  }

  for (const slot of SHOT_SLOT_ORDER) {
    const cachedRemote = params.identity.remoteShots?.[slot];
    const cachedExpiresAt = params.identity.remoteShotExpiresAt?.[slot];
    const rawShot = params.identity.shots[slot];
    const rawRemote =
      typeof cachedRemote === 'string' && isPublicHttpsMediaUrl(cachedRemote)
        ? cachedRemote.trim()
        : typeof rawShot === 'string' && isPublicHttpsMediaUrl(rawShot)
          ? rawShot.trim()
          : undefined;
    const localUri =
      typeof rawShot === 'string' &&
      !isHttpSchemeUrl(rawShot) &&
      !rawShot.startsWith('mock://')
        ? rawShot
        : undefined;
    const cachedMatchesRawRemote = Boolean(
      cachedRemote && rawRemote && cachedRemote.trim() === rawRemote,
    );
    const remoteUrl = resolveReusableRemoteUrl({
      remoteUrl: rawRemote,
      expiresAt: cachedMatchesRawRemote ? cachedExpiresAt : undefined,
      hasLocalFallback: Boolean(localUri),
      nowMs: params.nowMs,
    });
    if (!remoteUrl && !localUri) continue;

    const isPrimary = plan.length === 0;
    pushIfRoom({
      kind: 'identity',
      roleLabel: isPrimary ? '主出镜形象' : '人物多视角参考',
      ...(!isPrimary ? { detail: IDENTITY_SHOT_DETAIL_LABELS[slot] } : {}),
      slot,
      remoteUrl,
      ...(remoteUrl && cachedMatchesRawRemote && cachedExpiresAt !== undefined
        ? { remoteUrlExpiresAt: cachedExpiresAt }
        : {}),
      localUri,
      bytes: params.identity.shotMeta?.[slot]?.bytes,
      mimeType: params.identity.shotMeta?.[slot]?.mimeType,
      fileName: `${params.identity.id}-${slot}`,
    });
  }

  if (plan.length === 0 && typeof params.identity.previewAsset === 'string') {
    const preview = params.identity.previewAsset;
    if (isPublicHttpsMediaUrl(preview)) {
      pushIfRoom({
        kind: 'identity',
        roleLabel: '主出镜形象',
        slot: 'front',
        remoteUrl: preview.trim(),
        fileName: `${params.identity.id}-front`,
      });
    } else if (!isHttpSchemeUrl(preview) && !preview.startsWith('mock://')) {
      pushIfRoom({
        kind: 'identity',
        roleLabel: '主出镜形象',
        slot: 'front',
        localUri: preview,
        fileName: `${params.identity.id}-front`,
      });
    }
  }

  for (const [styleOrder, styleRef] of (params.styleRefs ?? []).entries()) {
    if (styleRef.catalogRef) {
      if (styleRef.catalogRef.usage !== PUBLIC_STYLE_USAGE[styleRef.dim]) {
        throw new PublicStyleCatalogError();
      }
      pushIfRoom({
        kind: 'style',
        roleLabel: STYLE_ROLE_LABELS[styleRef.dim],
        detail: styleRef.label,
        dim: styleRef.dim,
        styleOrder,
        catalogUses: [{ ref: styleRef.catalogRef, order: styleOrder, dim: styleRef.dim, label: styleRef.label }],
        fileName: `style-${styleRef.dim}`,
      });
      continue;
    }
    const rawRemote =
      typeof styleRef.remoteUrl === 'string' && isPublicHttpsMediaUrl(styleRef.remoteUrl)
        ? styleRef.remoteUrl.trim()
        : typeof styleRef.localUri === 'string' && isPublicHttpsMediaUrl(styleRef.localUri)
          ? styleRef.localUri.trim()
          : undefined;
    const localUri =
      styleRef.localUri &&
      !isHttpSchemeUrl(styleRef.localUri) &&
      !styleRef.localUri.startsWith('mock://')
        ? styleRef.localUri
        : undefined;
    const remoteExpiresAt =
      styleRef.remoteUrl && rawRemote && styleRef.remoteUrl.trim() === rawRemote
        ? styleRef.remoteUrlExpiresAt
        : undefined;
    const remoteUrl = resolveReusableRemoteUrl({
      remoteUrl: rawRemote,
      expiresAt: remoteExpiresAt,
      hasLocalFallback: Boolean(localUri),
      nowMs: params.nowMs,
    });
    const isCustom = Boolean(remoteUrl || localUri);
    if (!isCustom && styleRef.asset === undefined) continue;
    pushIfRoom({
      kind: 'style',
      roleLabel: STYLE_ROLE_LABELS[styleRef.dim],
      detail: styleRef.label,
      dim: styleRef.dim,
      styleOrder,
      ...(isCustom ? {} : { assetModule: styleRef.asset }),
      remoteUrl,
      ...(remoteUrl && remoteExpiresAt !== undefined
        ? { remoteUrlExpiresAt: remoteExpiresAt }
        : {}),
      localUri,
      bytes: styleRef.bytes,
      mimeType: styleRef.mimeType,
      fileName: isCustom ? `style-${styleRef.dim}-custom` : `style-${styleRef.dim}`,
    });
  }

  for (const custom of params.customRefs ?? []) {
    const rawRemote =
      typeof custom.remoteUrl === 'string' && isPublicHttpsMediaUrl(custom.remoteUrl)
        ? custom.remoteUrl.trim()
        : isPublicHttpsMediaUrl(custom.uri)
          ? custom.uri.trim()
          : undefined;
    const localUri =
      !isHttpSchemeUrl(custom.uri) && !custom.uri.startsWith('mock://') ? custom.uri : undefined;
    const remoteExpiresAt =
      custom.remoteUrl && rawRemote && custom.remoteUrl.trim() === rawRemote
        ? custom.remoteUrlExpiresAt
        : undefined;
    const remoteUrl = resolveReusableRemoteUrl({
      remoteUrl: rawRemote,
      expiresAt: remoteExpiresAt,
      hasLocalFallback: Boolean(localUri),
      nowMs: params.nowMs,
    });
    if (!remoteUrl && !localUri) continue;
    pushIfRoom({
      kind: 'custom',
      roleLabel: custom.dim ? STYLE_ROLE_LABELS[custom.dim] : '自定义参考图',
      detail: custom.label,
      customId: custom.id,
      ...(custom.dim ? { dim: custom.dim } : {}),
      remoteUrl,
      ...(remoteUrl && remoteExpiresAt !== undefined
        ? { remoteUrlExpiresAt: remoteExpiresAt }
        : {}),
      localUri,
      bytes: custom.bytes,
      mimeType: custom.mimeType,
      fileName: custom.dim ? `style-${custom.dim}-${custom.id}` : `custom-${custom.id}`,
    });
  }

  return plan;
}

export function motionCatalogRequests(plan: readonly MotionImageRefPlanItem[]): PublicStyleReference[] {
  return plan
    .flatMap((item) => item.catalogUses ?? [])
    .sort((left, right) => left.order - right.order)
    .map((use) => use.ref);
}

type MotionPromptReference =
  Pick<MotionImageRefPlanItem, 'imageIndex' | 'kind' | 'roleLabel' | 'detail' | 'dim'>;

export function motionPromptReferences(
  submitted: readonly { item: MotionImageRefPlanItem; imageIndex: number }[],
): MotionPromptReference[] {
  const identityRefs: MotionPromptReference[] = [];
  const styleRefs: { order: number; reference: MotionPromptReference }[] = [];
  const customRefs: MotionPromptReference[] = [];

  for (const { item, imageIndex } of submitted) {
    const reference = { imageIndex, kind: item.kind, roleLabel: item.roleLabel, detail: item.detail, dim: item.dim };
    if (item.catalogUses) {
      for (const use of item.catalogUses) {
        styleRefs.push({
          order: use.order,
          reference: {
            ...reference,
            roleLabel: STYLE_ROLE_LABELS[use.dim],
            detail: use.label,
            dim: use.dim,
          },
        });
      }
    } else if (item.kind === 'style') {
      styleRefs.push({ order: item.styleOrder ?? 0, reference });
    } else if (item.kind === 'identity') {
      identityRefs.push(reference);
    } else {
      customRefs.push(reference);
    }
  }
  return [
    ...identityRefs,
    ...styleRefs.sort((left, right) => left.order - right.order).map((ref) => ref.reference),
    ...customRefs,
  ];
}

export const DEFAULT_MOTION_IMAGE_TAG_MAX_CHARS = 20;

const IDENTITY_SHOT_DETAIL_LABELS: Record<ShotSlotId, string> = {
  front: '正脸',
  half: '半身',
  full: '全身',
  side_full: '侧全身',
};

/**
 * Builds short structured `image_tags` aligned 1:1 with deduplicated `image_urls` (`1..imageCount`).
 * First assigned role wins when multiple references deduplicate onto the same image index.
 */
export function buildMotionImageTags(
  submitted: readonly { item: MotionImageRefPlanItem; imageIndex: number }[],
  imageCount: number,
  maxTagChars = DEFAULT_MOTION_IMAGE_TAG_MAX_CHARS,
): string[] {
  const safeCount = Math.max(0, imageCount);
  const limit = Math.max(1, Math.floor(maxTagChars));
  const tags: (string | undefined)[] = Array.from({ length: safeCount }, () => undefined);

  for (const { item, imageIndex } of submitted) {
    const idx = imageIndex - 1;
    if (idx < 0 || idx >= tags.length || tags[idx] !== undefined) continue;
    let rawTag: string;
    if (item.kind === 'identity') {
      if (item.roleLabel === '人脸标准卡') {
        rawTag = '人脸标准卡';
      } else if (item.roleLabel === '素衣全身卡') {
        rawTag = '素衣全身卡';
      } else if (item.roleLabel === '人脸参考照') {
        rawTag = '人脸参考';
      } else if (item.roleLabel === '人物多视角参考') {
        rawTag = item.detail ? `角色${item.detail}` : '角色多视角';
      } else {
        rawTag = '角色';
      }
    } else if (item.kind === 'style') {
      rawTag = item.dim ? STYLE_ROLE_LABELS[item.dim] : '造型参考';
    } else {
      rawTag = item.dim ? STYLE_ROLE_LABELS[item.dim] : '自定义参考';
    }
    tags[idx] = Array.from(rawTag.trim()).slice(0, limit).join('');
  }

  return tags.map((tag, idx) => (tag && tag.length > 0 ? tag : idx === 0 ? '角色' : '参考图'));
}

export const REMAKE_CUSTOM_MAX_IMAGES = 3;
export const REMAKE_CUSTOM_PROMPT_MAX_LENGTH = 500;

export function hasRemakeCustomDraft(params: {
  prompt?: string;
  images?: readonly Pick<RefImageItem, 'uri'>[];
}): boolean {
  return Boolean(params.prompt?.trim() || (params.images && params.images.length > 0));
}

export function computeRemainingRemakeCustomImageSlots(params: {
  identity: Parameters<typeof buildMotionReferencePlan>[0]['identity'] | null;
  styleRefs?: MotionStyleRefInput[];
  maxImages?: number;
}): { remainingTotal: number; allowedCustomMax: number } {
  const maxImages = params.maxImages ?? MAX_REFERENCE_IMAGES;
  let baseCount: number;
  if (params.identity) {
    baseCount = buildMotionReferencePlan({
      identity: params.identity,
      styleRefs: params.styleRefs,
      maxImages,
    }).length;
  } else {
    const seenRemote = new Set<string>();
    const seenLocal = new Set<string>();
    const seenCatalogKeys = new Set<string>();
    const seenAssetModules = new Set<number | string>();
    let styleCount = 0;
    for (const ref of params.styleRefs ?? []) {
      if (ref.catalogRef) {
        const catalogKey = publicStyleReferenceKey(ref.catalogRef);
        if (seenCatalogKeys.has(catalogKey)) continue;
        seenCatalogKeys.add(catalogKey);
        styleCount += 1;
        continue;
      }
      const remoteUrl =
        typeof ref.remoteUrl === 'string' && isPublicHttpsMediaUrl(ref.remoteUrl)
          ? ref.remoteUrl.trim()
          : typeof ref.localUri === 'string' && isPublicHttpsMediaUrl(ref.localUri)
            ? ref.localUri.trim()
            : undefined;
      const localUri =
        !remoteUrl && ref.localUri && !isHttpSchemeUrl(ref.localUri) && !ref.localUri.startsWith('mock://')
          ? ref.localUri
          : undefined;
      if (remoteUrl) {
        if (seenRemote.has(remoteUrl)) continue;
        seenRemote.add(remoteUrl);
        styleCount += 1;
      } else if (localUri) {
        if (seenLocal.has(localUri)) continue;
        seenLocal.add(localUri);
        styleCount += 1;
      } else if (ref.asset !== undefined) {
        if (seenAssetModules.has(ref.asset)) continue;
        seenAssetModules.add(ref.asset);
        styleCount += 1;
      }
    }
    baseCount = 1 + styleCount;
  }
  const remainingTotal = Math.max(0, maxImages - baseCount);
  return {
    remainingTotal,
    allowedCustomMax: Math.min(REMAKE_CUSTOM_MAX_IMAGES, remainingTotal),
  };
}

export function countOmittedCustomRefImages(params: {
  plan: readonly Pick<MotionImageRefPlanItem, 'remoteUrl' | 'localUri'>[];
  customRefs?: readonly Pick<RefImageItem, 'uri' | 'remoteUrl'>[];
}): number {
  const includedRemote = new Set<string>();
  const includedLocal = new Set<string>();
  for (const item of params.plan) {
    if (item.remoteUrl) includedRemote.add(item.remoteUrl);
    if (item.localUri) includedLocal.add(item.localUri);
  }
  const seenMissingRemote = new Set<string>();
  const seenMissingLocal = new Set<string>();
  let omitted = 0;
  for (const custom of params.customRefs ?? []) {
    const remoteUrl =
      typeof custom.remoteUrl === 'string' && isPublicHttpsMediaUrl(custom.remoteUrl)
        ? custom.remoteUrl.trim()
        : isPublicHttpsMediaUrl(custom.uri)
          ? custom.uri.trim()
          : undefined;
    const localUri =
      !remoteUrl && custom.uri && !isHttpSchemeUrl(custom.uri) && !custom.uri.startsWith('mock://')
        ? custom.uri
        : undefined;
    if (remoteUrl) {
      if (includedRemote.has(remoteUrl) || seenMissingRemote.has(remoteUrl)) continue;
      seenMissingRemote.add(remoteUrl);
      omitted += 1;
    } else if (localUri) {
      if (includedLocal.has(localUri) || seenMissingLocal.has(localUri)) continue;
      seenMissingLocal.add(localUri);
      omitted += 1;
    }
  }
  return omitted;
}

/**
 * Compiles only explicit user delta intent for gateway motion planning.
 * Unselected defaults intentionally emit `""` so cloud planner rules handle completion.
 */
export function compileRemakePrompt(
  overrides: StyleOverrides,
  presetLabels: Partial<Record<StyleDimensionId, string>>,
  imageRefs?: MotionPromptReference[],
  customPrompt?: string,
): string {
  let refIndexByDim: Partial<Record<StyleDimensionId, number>> | null = null;
  let customTags = '';
  if (imageRefs && imageRefs.length > 0) {
    for (let i = 0; i < imageRefs.length; i += 1) {
      const ref = imageRefs[i];
      if (ref.imageIndex <= 1) continue;
      if (ref.dim) {
        if (!refIndexByDim) refIndexByDim = {};
        if (refIndexByDim[ref.dim] === undefined) {
          refIndexByDim[ref.dim] = ref.imageIndex;
        }
      } else if (ref.kind === 'custom') {
        const tag = `@图片${ref.imageIndex}`;
        customTags = customTags ? `${customTags}、${tag}` : tag;
      }
    }
  }

  const parts: string[] = [];
  for (let i = 0; i < STYLE_REFERENCE_ORDER.length; i += 1) {
    const dim = STYLE_REFERENCE_ORDER[i];
    const val = overrides[dim];
    if (!val || val === FOLLOW_STYLE_OVERRIDE_ID) continue;
    const matchedIndex = refIndexByDim ? refIndexByDim[dim] : undefined;
    if (matchedIndex !== undefined) {
      parts.push(`${DIM_LABELS[dim]}参考 @图片${matchedIndex}`);
      continue;
    }
    if (val === CUSTOM_STYLE_OVERRIDE_ID) {
      parts.push(`${DIM_LABELS[dim]}采用 自选${DIM_LABELS[dim]}`);
      continue;
    }
    const label = presetLabels[dim] || val;
    parts.push(`${DIM_LABELS[dim]}采用 ${label}`);
  }

  if (customTags) {
    parts.push(`补充参考图 ${customTags}`);
  }

  if (customPrompt) {
    const cleanCustomPrompt = sanitizeMotionPrompt(customPrompt)
      .slice(0, REMAKE_CUSTOM_PROMPT_MAX_LENGTH)
      .trim();
    if (cleanCustomPrompt) {
      parts.push(cleanCustomPrompt);
    }
  }

  if (parts.length === 0) {
    return '';
  }

  return sanitizeMotionPrompt(parts.join('，'));
}

export interface ParsedExtractResult {
  ok: true;
  platform: string;
  platformKey: ExtractSourceKind;
  url: string;
  title: string;
  durationSec: number;
  presetKey: ExtractPresetCoverKey;
}

export interface ParsedExtractError {
  ok: false;
  reason: string;
}

export function parseExtractLink(rawUrl: string): ParsedExtractResult | ParsedExtractError {
  const classified = classifyExtractUrl(rawUrl);
  if (!classified.ok) {
    return { ok: false, reason: classified.reason };
  }
  const meta = RESEARCH_PLATFORM_META[classified.platform];
  return {
    ok: true,
    platform: meta.label,
    platformKey: classified.platform,
    url: classified.url,
    title: meta.mockTitle,
    durationSec: meta.mockDurationSec,
    presetKey: meta.presetKey,
  };
}

export type MediaSlotVisualSource =
  | { kind: 'image'; source: string | number; key: string; isRemote: boolean }
  | { kind: 'video_thumbnail'; uri: string; key: string }
  | { kind: 'fallback_image'; source: string | number; key: string; isRemote: boolean }
  | { kind: 'empty' };

const THUMBNAIL_URI_SCHEME_RE = /^(file|ph|assets-library|content|https?):\/\//i;
const REMOTE_HTTP_URI_RE = /^https?:\/\//i;

/**
 * Checks whether a video URI can be fed into native first-frame thumbnail extraction.
 */
export function isPlayableVideoThumbnailUri(uri: string | null | undefined): uri is string {
  if (typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  return trimmed.length > 0 && THUMBNAIL_URI_SCHEME_RE.test(trimmed);
}

function normalizeImageSource(value: string | number | null | undefined): string | number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

function isRemoteHttpSource(value: string | number): boolean {
  return typeof value === 'string' && REMOTE_HTTP_URI_RE.test(value);
}

/**
 * Resolves the prioritized visual source for single-select media slots:
 * primary cover image -> native video first-frame thumbnail -> fallback image -> empty.
 */
export function resolveMediaSlotSource(params: {
  imageSource?: string | number | null;
  imageFailed?: boolean;
  videoUri?: string | null;
  videoThumbFailed?: boolean;
  fallbackImageSource?: string | number | null;
}): MediaSlotVisualSource {
  const imageSource = normalizeImageSource(params.imageSource);
  if (imageSource !== null && !params.imageFailed) {
    return {
      kind: 'image',
      source: imageSource,
      key: `img:${String(imageSource)}`,
      isRemote: isRemoteHttpSource(imageSource),
    };
  }

  if (isPlayableVideoThumbnailUri(params.videoUri) && !params.videoThumbFailed) {
    const uri = params.videoUri.trim();
    return {
      kind: 'video_thumbnail',
      uri,
      key: `vid:${uri}`,
    };
  }

  const fallback = normalizeImageSource(params.fallbackImageSource);
  if (fallback !== null) {
    return {
      kind: 'fallback_image',
      source: fallback,
      key: `fb:${String(fallback)}`,
      isRemote: isRemoteHttpSource(fallback),
    };
  }

  return { kind: 'empty' };
}
