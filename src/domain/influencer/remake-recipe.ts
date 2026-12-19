import { FEMALE_HAIRSTYLES } from './hairstyles';
import { ALBUM_IMPORT_POLISH_LABEL } from './identity-import';
import {
  isIdentityModule,
  resolveModuleVideoHumanCards,
} from './identity-module';
import {
  countCapturedShots,
  isMultiPanelViewMode,
  SHOT_SLOT_ORDER,
} from './identity-design';
import { MAX_REFERENCE_IMAGES } from './media-validation';
import {
  APP_PUBLIC_ASSET_MARKET,
  PUBLIC_STYLE_USAGE,
  publicStyleReferenceKey,
  type PublicStyleAsset,
  type PublicStyleSelection,
} from './public-style-assets';
import {
  RESEARCH_PLATFORM_META,
  classifyExtractUrl,
  type ExtractPresetCoverKey,
} from './research-video';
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
export const FOLLOW_STYLE_OVERRIDE_LABEL = '原视频';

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
 * Compiles a prompt-only preset label for remake styling options.
 * Preview thumbnails in the dock/catalog never enter image_urls.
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
      const hairSpec = FEMALE_HAIRSTYLES.find((h) => h.assetId === asset.id);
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
 * so it replaces the default "原视频" option.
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
 * Removes a category's custom reference image and restores "原视频" when `custom` was active.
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
 * Updates a category's active style override; explicitly returning to "原视频" clears any
 * custom image on that category so "原视频" stays visible and consistent.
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
  assetModule?: number | string;
  styleOrder?: number;
  bytes?: number;
  mimeType?: string;
  fileName: string;
}

export interface MotionStyleRefInput {
  dim: StyleDimensionId;
  label: string;
  localUri?: string;
  remoteUrl?: string;
  bytes?: number;
  mimeType?: string;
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
      continue;
    }

    const item = params.mockPresets?.[dim]?.find((preset) => preset.id === selectedId);
    if (item) {
      presetLabels[dim] = buildRemakePresetPromptText({
        title: item.name,
        prompt: item.prompt,
      });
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
    | 'shotMeta'
    | 'previewAsset'
    | 'sourceType'
    | 'viewMode'
    | 'assetKind'
    | 'module'
  >;
  styleRefs?: MotionStyleRefInput[];
  customRefs?: Pick<
    RefImageItem,
    'id' | 'dim' | 'label' | 'uri' | 'remoteUrl' | 'bytes' | 'mimeType'
  >[];
  maxImages?: number;
}): MotionImageRefPlanItem[] {
  const maxImages = params.maxImages ?? MAX_REFERENCE_IMAGES;
  const plan: MotionImageRefPlanItem[] = [];
  const seenRemoteUrls = new Set<string>();
  const seenLocalUris = new Set<string>();
  const seenAssetModules = new Set<number | string>();

  const pushIfRoom = (item: Omit<MotionImageRefPlanItem, 'imageIndex'>) => {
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

  if (isIdentityModule(params.identity)) {
    const humanCards = resolveModuleVideoHumanCards(params.identity as StreamerIdentity);
    for (const card of humanCards) {
      const remoteUrl =
        card.remoteUrl && card.remoteUrl.startsWith('http')
          ? card.remoteUrl
          : typeof card.uri === 'string' && card.uri.startsWith('http')
            ? card.uri
            : undefined;
      const localUri =
        !remoteUrl && typeof card.uri === 'string' && !card.uri.startsWith('mock://')
          ? card.uri
          : undefined;
      const assetModule = !remoteUrl && !localUri && typeof card.uri === 'number' ? card.uri : undefined;
      if (!remoteUrl && !localUri && assetModule === undefined) continue;
      pushIfRoom({
        kind: 'identity',
        roleLabel: card.roleLabel,
        slot: card.mappedShotSlot,
        remoteUrl,
        localUri,
        assetModule,
        fileName: `${params.identity.id}-${card.slot}`,
      });
    }
  } else if (params.identity.sourceType === 'generated') {
    const preview = params.identity.previewAsset;
    if (typeof preview === 'string' && preview) {
      if (preview.startsWith('http')) {
        pushIfRoom({
          kind: 'identity',
          roleLabel: '主出镜形象',
          slot: 'front',
          remoteUrl: preview,
          fileName: `${params.identity.id}-generated`,
        });
      } else if (!preview.startsWith('mock://')) {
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

  if (!isIdentityModule(params.identity)) {
    for (const slot of SHOT_SLOT_ORDER) {
      const cachedRemote = params.identity.remoteShots?.[slot];
      const rawShot = params.identity.shots[slot];
      const remoteUrl =
        cachedRemote && cachedRemote.startsWith('http')
          ? cachedRemote
          : typeof rawShot === 'string' && rawShot.startsWith('http')
            ? rawShot
            : undefined;
      const localUri =
        !remoteUrl && typeof rawShot === 'string' && !rawShot.startsWith('mock://')
          ? rawShot
          : undefined;
      if (!remoteUrl && !localUri) continue;

      const isPrimary = plan.length === 0;
      pushIfRoom({
        kind: 'identity',
        roleLabel: isPrimary ? '主出镜形象' : '人物多视角参考',
        ...(!isPrimary ? { detail: IDENTITY_SHOT_DETAIL_LABELS[slot] } : {}),
        slot,
        remoteUrl,
        localUri,
        bytes: params.identity.shotMeta?.[slot]?.bytes,
        mimeType: params.identity.shotMeta?.[slot]?.mimeType,
        fileName: `${params.identity.id}-${slot}`,
      });
    }
  }

  if (plan.length === 0 && typeof params.identity.previewAsset === 'string') {
    const preview = params.identity.previewAsset;
    if (preview.startsWith('http')) {
      pushIfRoom({
        kind: 'identity',
        roleLabel: '主出镜形象',
        slot: 'front',
        remoteUrl: preview,
        fileName: `${params.identity.id}-front`,
      });
    } else if (!preview.startsWith('mock://')) {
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
    const remoteUrl =
      styleRef.remoteUrl && styleRef.remoteUrl.startsWith('http')
        ? styleRef.remoteUrl
        : styleRef.localUri && styleRef.localUri.startsWith('http')
          ? styleRef.localUri
          : undefined;
    const localUri =
      !remoteUrl && styleRef.localUri && !styleRef.localUri.startsWith('mock://')
        ? styleRef.localUri
        : undefined;
    if (!remoteUrl && !localUri) continue;
    pushIfRoom({
      kind: 'style',
      roleLabel: STYLE_ROLE_LABELS[styleRef.dim],
      detail: styleRef.label,
      dim: styleRef.dim,
      styleOrder,
      remoteUrl,
      localUri,
      bytes: styleRef.bytes,
      mimeType: styleRef.mimeType,
      fileName: `style-${styleRef.dim}-custom`,
    });
  }

  for (const custom of params.customRefs ?? []) {
    const remoteUrl =
      custom.remoteUrl && custom.remoteUrl.startsWith('http')
        ? custom.remoteUrl
        : custom.uri.startsWith('http')
          ? custom.uri
          : undefined;
    const localUri =
      !remoteUrl && !custom.uri.startsWith('mock://') ? custom.uri : undefined;
    if (!remoteUrl && !localUri) continue;
    pushIfRoom({
      kind: 'custom',
      roleLabel: custom.dim ? STYLE_ROLE_LABELS[custom.dim] : '自定义参考图',
      detail: custom.label,
      customId: custom.id,
      ...(custom.dim ? { dim: custom.dim } : {}),
      remoteUrl,
      localUri,
      bytes: custom.bytes,
      mimeType: custom.mimeType,
      fileName: custom.dim ? `style-${custom.dim}-${custom.id}` : `custom-${custom.id}`,
    });
  }

  return plan;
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
    if (item.kind === 'style') {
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

/**
 * Lists styling dimensions still set to follow the original video and not explicitly
 * bound to a secondary reference image (`@图片2..N`).
 */
export function getFollowStyleDimensions(
  overrides: StyleOverrides,
  imageRefs?: readonly Pick<MotionImageRefPlanItem, 'imageIndex' | 'dim'>[],
): StyleDimensionId[] {
  return STYLE_REFERENCE_ORDER.filter((dim) => {
    const overrideId = overrides[dim];
    if (overrideId && overrideId !== FOLLOW_STYLE_OVERRIDE_ID) {
      return false;
    }
    return !(imageRefs ?? []).some((ref) => ref.dim === dim && ref.imageIndex > 1);
  });
}

const IDENTITY_SHOT_DETAIL_LABELS: Record<ShotSlotId, string> = {
  front: '正脸',
  half: '半身',
  full: '全身',
  side_full: '侧全身',
};

export const VIDEO_REALISM_FIDELITY_ANCHOR =
  '呈现未磨皮真实年轻女性皮肤肌理与自然微毛孔，脸、颈与手保持统一自然肤色底色与真实阴影过渡，保持 1x 正常实拍速度与自然眨眼微呼吸，发丝碎发与衣物褶皱随动作呈现真实物理惯性与自然垂坠，保持单一自然实拍镜头质感与稳定曝光，避免过度磨皮、假白塑料感、大眼瘦脸、HDR 过度锐化、机械循环动作、慢动作、换脸漂移、多余手指、画面闪烁与文字水印';

export const REMAKE_CUSTOM_REFERENCE_SLOT_DIRECTIVES: Record<StyleDimensionId, string> = {
  outfit: '仅迁移服装参考图的款式版型、配色纹理与面料垂坠感，忽略参考图人物五官、发型、姿势与背景',
  hair: '仅迁移发型参考图的轮廓长度、层次卷度与刘海细节并保留发际线自然碎发，忽略参考图五官、肤色、穿搭与背景',
  accessory: '仅迁移配饰参考图的饰品造型、材质质感与佩戴位置，忽略参考图人物五官、穿搭与背景',
  scene: '仅迁移场景参考图的空间陈设、环境景深与光线氛围，忽略参考图内可能出现的人物与无关前景',
};

export const REMAKE_RELIGHTING_FUSION_DIRECTIVE =
  '人物面部与衣着受光方向、明暗衰减与冷暖色温随目标环境自然融合统一，避免抠图贴片感与影楼假补光';

const NON_VISUAL_IDENTITY_META_LABELS = new Set([
  '双图',
  '写真',
  '三视图',
  '四格',
  '360°',
  '真人妆造',
  '实拍采集',
  '云端形象',
  '全景定妆',
  '已建档',
  '相册导入',
  '原图妆容',
]);

const MODEL_OR_SHOT_LABEL_RE = /^(?:GPT Image|Nano Banana|Seedream|Sunburst|\d+\s*视角)/i;
const BEAUTY_FILTER_POLISH_LABELS = new Set(['网感精修', '冷白通透']);

export function resolveRemakePolishDirective(polishLabel: string | undefined): string {
  const clean = (polishLabel ?? '').replace(/·/g, ' ').trim();
  if (
    !clean ||
    clean === ALBUM_IMPORT_POLISH_LABEL ||
    clean === '自然保真' ||
    NON_VISUAL_IDENTITY_META_LABELS.has(clean) ||
    MODEL_OR_SHOT_LABEL_RE.test(clean)
  ) {
    return '画面质感保持 原图自然保真';
  }
  if (BEAUTY_FILTER_POLISH_LABELS.has(clean)) {
    return '画面质感保持 自然写实清透';
  }
  return `画面质感保持 ${clean}`;
}

export function resolveRemakeMakeupDirective(makeupLabel: string | undefined): string {
  const clean = (makeupLabel ?? '').replace(/·/g, ' ').trim();
  if (
    !clean ||
    NON_VISUAL_IDENTITY_META_LABELS.has(clean) ||
    MODEL_OR_SHOT_LABEL_RE.test(clean)
  ) {
    return '妆容严格延续 @图片1 原有妆面与自然质感';
  }
  return `妆容风格采用 ${clean}`;
}

export const REMAKE_CUSTOM_MAX_IMAGES = 3;
export const REMAKE_CUSTOM_PROMPT_MAX_LENGTH = 500;
export const REMAKE_CUSTOM_REFERENCE_GENERIC_DIRECTIVE =
  '自定义参考图仅用于补充对应视觉元素、光影或画面氛围，严格保持 @图片1 人物面部五官与身份一致';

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
    let styleCount = 0;
    for (const ref of params.styleRefs ?? []) {
      const remoteUrl =
        ref.remoteUrl && ref.remoteUrl.startsWith('http')
          ? ref.remoteUrl
          : ref.localUri && ref.localUri.startsWith('http')
            ? ref.localUri
            : undefined;
      const localUri =
        !remoteUrl && ref.localUri && !ref.localUri.startsWith('mock://')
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
      custom.remoteUrl && custom.remoteUrl.startsWith('http')
        ? custom.remoteUrl
        : custom.uri.startsWith('http')
          ? custom.uri
          : undefined;
    const localUri =
      !remoteUrl && custom.uri && !custom.uri.startsWith('mock://') ? custom.uri : undefined;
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

export function compileRemakePrompt(
  identity: Pick<StreamerIdentity, 'name' | 'polishLabel' | 'makeupLabel' | 'has360' | 'viewMode'>,
  overrides: StyleOverrides,
  presetLabels: Partial<Record<StyleDimensionId, string>>,
  imageRefs?: MotionPromptReference[],
  customPrompt?: string,
): string {
  const safeName = sanitizeMotionPrompt(identity.name) || '主播形象';
  const followDims = getFollowStyleDimensions(overrides, imageRefs);
  const parts: string[] = [
    `主出镜形象严格参考 @图片1（${safeName}）`,
    '@图片1 仅用于锁定人物面部五官、骨相与体型特征',
    resolveRemakePolishDirective(identity.polishLabel),
    resolveRemakeMakeupDirective(identity.makeupLabel),
  ];
  const hasModuleFullbodyRef = (imageRefs ?? []).some(
    (ref) => ref.kind === 'identity' && ref.roleLabel === '素衣全身卡' && ref.imageIndex > 1,
  );
  if (hasModuleFullbodyRef) {
    parts.push('人物面部五官与肤质严格以 @图片1 为准，全身身高比例与体态参考素衣全身卡，保持真人实拍质感');
  }
  if (identity.has360) {
    parts.push('人物面部与骨相保持 360° 一致性');
  }
  if (isMultiPanelViewMode(identity.viewMode)) {
    parts.push('仅提取 @图片1 中人物的面部外貌与身份特征，输出单一连续实拍镜头，禁止分屏或白底拼接布局');
  }

  for (const ref of imageRefs ?? []) {
    if (ref.imageIndex <= 1) continue;
    const role = ref.roleLabel.includes('参考') ? ref.roleLabel : `${ref.roleLabel}参考`;
    const detail = ref.detail && ref.detail !== ref.roleLabel ? `（${ref.detail}）` : '';
    parts.push(`${role} @图片${ref.imageIndex}${detail}`);
  }

  (Object.keys(DIM_LABELS) as StyleDimensionId[]).forEach((dim) => {
    const val = overrides[dim];
    if (!val || val === FOLLOW_STYLE_OVERRIDE_ID) return;
    if (val === CUSTOM_STYLE_OVERRIDE_ID) {
      const matched = (imageRefs ?? []).find((r) => r.dim === dim && r.imageIndex > 1);
      if (matched) {
        parts.push(`${DIM_LABELS[dim]}以 @图片${matched.imageIndex} 为准`);
        parts.push(REMAKE_CUSTOM_REFERENCE_SLOT_DIRECTIVES[dim]);
      } else {
        parts.push(`${DIM_LABELS[dim]}采用 自选${DIM_LABELS[dim]}`);
      }
      return;
    }
    const label = presetLabels[dim] || val;
    parts.push(`${DIM_LABELS[dim]}采用 ${label}`);
  });

  const cleanCustomPrompt = customPrompt
    ? sanitizeMotionPrompt(customPrompt).slice(0, REMAKE_CUSTOM_PROMPT_MAX_LENGTH).trim()
    : '';
  const customImageRefs = (imageRefs ?? []).filter(
    (ref) => ref.kind === 'custom' && !ref.dim && ref.imageIndex > 1,
  );
  const hasCustomSupplement = Boolean(cleanCustomPrompt) || customImageRefs.length > 0;
  if (customImageRefs.length > 0) {
    const customTags = customImageRefs.map((ref) => `@图片${ref.imageIndex}`).join('、');
    parts.push(`自定义参考图 ${customTags} 仅用于补充对应视觉元素、光影或画面氛围，严格保持 @图片1 人物面部五官与身份一致`);
  }
  if (cleanCustomPrompt) {
    parts.push(`补充画面与造型要求：${cleanCustomPrompt}`);
  }

  if (followDims.length > 0) {
    const followLabels = followDims.map((dim) => DIM_LABELS[dim]).join('、');
    if (hasCustomSupplement) {
      parts.push(`除上述补充要求与自定义参考图外，${followLabels}参考原视频实际画面自然还原`);
    } else {
      parts.push(`${followLabels}严格参考原视频并按原视频实际画面完整还原`);
    }
  }

  const hasSecondaryOverride =
    hasCustomStyleOverrides(overrides) ||
    hasCustomSupplement ||
    (imageRefs ?? []).some((ref) => Boolean(ref.dim) && ref.imageIndex > 1);
  if (hasSecondaryOverride) {
    parts.push(REMAKE_RELIGHTING_FUSION_DIRECTIVE);
  }

  parts.push(VIDEO_REALISM_FIDELITY_ANCHOR);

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
