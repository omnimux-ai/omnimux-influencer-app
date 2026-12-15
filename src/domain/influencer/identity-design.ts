import { quoteCharacterCredits } from './pricing';
import type {
  IdentityAspectRatio,
  IdentityFraming,
  IdentityImageModelId,
  IdentityModelOption,
  IdentityModelVersion,
  IdentityResolution,
  IdentityShots,
  IdentityViewMode,
  ShotSlotId,
} from './types';

export const SHOT_SLOT_ORDER: readonly ShotSlotId[] = [
  'front',
  'half',
  'full',
  'side_full',
];

export const SHOT_SLOT_LABELS: Record<ShotSlotId, string> = {
  front: '正脸',
  half: '半身',
  full: '全身',
  side_full: '侧全身',
};

export interface IdentityViewModeSpec {
  id: IdentityViewMode;
  label: string;
  badge: string;
  ratioTag: IdentityAspectRatio;
  allowedRatios: IdentityAspectRatio[];
  defaultRatio: IdentityAspectRatio;
  defaultResolution: IdentityResolution;
  supportsFraming: boolean;
}

export const DEFAULT_IDENTITY_VIEW_MODE: IdentityViewMode = 'dual_sheet';

export const IDENTITY_VIEW_MODES: readonly IdentityViewModeSpec[] = [
  {
    id: 'dual_sheet',
    label: '双图建档',
    badge: '双图',
    ratioTag: '16:9',
    allowedRatios: ['16:9'],
    defaultRatio: '16:9',
    defaultResolution: '1K',
    supportsFraming: false,
  },
  {
    id: 'portrait',
    label: '单人写真',
    badge: '写真',
    ratioTag: '3:4',
    allowedRatios: ['3:4', '9:16', '1:1'],
    defaultRatio: '3:4',
    defaultResolution: '1K',
    supportsFraming: true,
  },
  {
    id: 'turnaround_3',
    label: '标准三视',
    badge: '三视图',
    ratioTag: '16:9',
    allowedRatios: ['16:9'],
    defaultRatio: '16:9',
    defaultResolution: '2K',
    supportsFraming: false,
  },
  {
    id: 'expression_4',
    label: '表情四格',
    badge: '四格',
    ratioTag: '1:1',
    allowedRatios: ['1:1'],
    defaultRatio: '1:1',
    defaultResolution: '2K',
    supportsFraming: false,
  },
  {
    id: 'multiview_8',
    label: '全景定妆',
    badge: '360°',
    ratioTag: '16:9',
    allowedRatios: ['16:9'],
    defaultRatio: '16:9',
    defaultResolution: '2K',
    supportsFraming: false,
  },
];

export const IDENTITY_FRAMINGS: readonly { value: IdentityFraming; label: string }[] = [
  { value: 'closeup', label: '特写' },
  { value: 'half_body', label: '半身' },
  { value: 'full_body', label: '全身' },
];

export const IDENTITY_PORTRAIT_RATIOS: readonly {
  value: IdentityAspectRatio;
  label: string;
}[] = [
  { value: '3:4', label: '3:4' },
  { value: '9:16', label: '9:16' },
  { value: '1:1', label: '1:1' },
];

export const IDENTITY_RESOLUTION_LABELS: Record<IdentityResolution, string> = {
  '1K': '1K',
  '1.5K': '1.5K',
  '2K': '2K',
};

export type IdentityPromptPresetAssetKey =
  | 'starmiroHomeKnit'
  | 'starmiroVirtualCool'
  | 'starmiroGalaVelvet'
  | 'starmiroChineseStyle'
  | 'starmiroKpopStage'
  | 'starmiroPetCat'
  | 'starmiroModelBase'
  | 'starmiroSunsetBeach'
  | 'starmiroStreetOotd';

export interface IdentityPromptPreset {
  id: string;
  label: string;
  kind: 'persona' | 'scene';
  previewAssetKey: IdentityPromptPresetAssetKey;
  snippet: string;
}

export const IDENTITY_PROMPT_PRESETS: readonly IdentityPromptPreset[] = [
  {
    id: 'sweet_knit',
    label: '纯欲甜妹',
    kind: 'persona',
    previewAssetKey: 'starmiroHomeKnit',
    snippet: '东亚甜妹主播，冷白通透肤质，碎钻卧蚕与水光裸粉唇，黑长直发丝蓬松，奶油柔雾针织露肩上衣',
  },
  {
    id: 'cool_queen',
    label: '清冷御姐',
    kind: 'persona',
    previewAssetKey: 'starmiroVirtualCool',
    snippet: '高颅顶清冷御姐，锋利骨相与低饱和清透妆，法式慵懒波浪卷发，剪裁利落的深色廓形西装',
  },
  {
    id: 'gala_velvet',
    label: '晚宴千金',
    kind: 'persona',
    previewAssetKey: 'starmiroGalaVelvet',
    snippet: '富家千金气质，立体骨相修容与微光缎面红唇，高盘发配细闪耳饰，黑色丝绒修身长裙',
  },
  {
    id: 'new_cn',
    label: '清冷国风',
    kind: 'persona',
    previewAssetKey: 'starmiroChineseStyle',
    snippet: '新中式清冷美人，微醺古典柳叶眉与柔雾豆沙唇，低挽发髻点缀玉簪，宋锦提花立领盘扣上衣',
  },
  {
    id: 'kpop_idol',
    label: '女团打歌',
    kind: 'persona',
    previewAssetKey: 'starmiroKpopStage',
    snippet: '韩系女团舞台质感，水光透亮底妆与清透眼妆，高马尾挑染发束，甜辣高腰打歌服配短靴',
  },
  {
    id: 'cute_cat',
    label: '萌宠替身',
    kind: 'persona',
    previewAssetKey: 'starmiroPetCat',
    snippet: '双足站立拟人化软萌布偶猫角色，毛绒质感细腻自然，佩戴针织小礼帽与蝴蝶结领饰，神态灵动',
  },
  {
    id: 'studio_soft',
    label: '柔光影棚',
    kind: 'scene',
    previewAssetKey: 'starmiroModelBase',
    snippet: '极简建筑感自然光摄影棚，干净浅灰墙面与柔和主光轮廓',
  },
  {
    id: 'sunset_coast',
    label: '落日海岛',
    kind: 'scene',
    previewAssetKey: 'starmiroSunsetBeach',
    snippet: '落日黄金时刻海岸线背景，暖金逆光打亮发丝与自然海风动感',
  },
  {
    id: 'dusk_street',
    label: '都市街拍',
    kind: 'scene',
    previewAssetKey: 'starmiroStreetOotd',
    snippet: '蓝调黄昏都市石板街景，柔和店铺暖光散景与松弛街拍氛围',
  },
];

const MODEL_META_BY_ID: Record<
  IdentityImageModelId,
  { label: string; tag: string; fallbackUsd: Partial<Record<IdentityResolution, number>> & { default: number } }
> = {
  'nano-banana-3': {
    label: 'Nano Banana 3',
    tag: '旗舰均衡',
    fallbackUsd: { default: 0.04, '1K': 0.04, '2K': 0.08 },
  },
  'gpt-image-2.6': {
    label: 'GPT Image 2.6',
    tag: '强排版',
    fallbackUsd: { default: 0.04, '1K': 0.04, '2K': 0.08 },
  },
  'nano-banana-2-lite': {
    label: 'Nano Banana 2 Lite',
    tag: '轻量锁脸',
    fallbackUsd: { default: 0.0336, '1K': 0.0336 },
  },
  'nano-banana-2-1': {
    label: 'Nano Banana 2.1',
    tag: '高清文生',
    fallbackUsd: { default: 0.034, '1K': 0.034, '2K': 0.051 },
  },
  'nano-banana-2': {
    label: 'Nano Banana 2',
    tag: '快速试妆',
    fallbackUsd: { default: 0.04, '1K': 0.04, '2K': 0.04 },
  },
  'nano-banana-pro': {
    label: 'Nano Banana Pro',
    tag: '高清写实',
    fallbackUsd: { default: 0.06, '1K': 0.06, '2K': 0.06 },
  },
  'seedream-5-5': {
    label: 'Seedream 5.5',
    tag: '东亚审美',
    fallbackUsd: { default: 0.02, '1K': 0.02, '1.5K': 0.02, '2K': 0.035 },
  },
  'gpt-image-2.5-sunburst': {
    label: 'Sunburst 经典',
    tag: '双图标准',
    fallbackUsd: { default: 0.4, '1K': 0.4 },
  },
};

export const DEFAULT_IDENTITY_MODEL_ID: IdentityImageModelId = 'gpt-image-2.6';

export const DEFAULT_IDENTITY_MODELS: readonly IdentityModelOption[] = [
  {
    id: 'gpt-image-2.6',
    label: 'GPT Image 2.6',
    tag: '强排版',
    available: true,
    versions: ['flare', 'sunburst'],
    defaultVersion: 'flare',
    supportsReference: true,
    maxReferenceImages: 4,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
  },
  {
    id: 'nano-banana-3',
    label: 'Nano Banana 3',
    tag: '旗舰均衡',
    available: true,
    supportsReference: true,
    maxReferenceImages: 4,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
  },
  {
    id: 'nano-banana-2-lite',
    label: 'Nano Banana 2 Lite',
    tag: '轻量锁脸',
    available: true,
    supportsReference: true,
    maxReferenceImages: 4,
    resolutions: ['1K'],
    defaultResolution: '1K',
    aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
  },
  {
    id: 'nano-banana-2-1',
    label: 'Nano Banana 2.1',
    tag: '高清文生',
    available: true,
    supportsReference: false,
    maxReferenceImages: 0,
    resolutions: ['1K', '2K'],
    defaultResolution: '2K',
    aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
  },
  {
    id: 'nano-banana-2',
    label: 'Nano Banana 2',
    tag: '快速试妆',
    available: true,
    supportsReference: true,
    maxReferenceImages: 4,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
  },
  {
    id: 'nano-banana-pro',
    label: 'Nano Banana Pro',
    tag: '高清写实',
    available: true,
    supportsReference: true,
    maxReferenceImages: 4,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
  },
  {
    id: 'seedream-5-5',
    label: 'Seedream 5.5',
    tag: '东亚审美',
    available: true,
    supportsReference: false,
    maxReferenceImages: 0,
    resolutions: ['1K', '1.5K', '2K'],
    defaultResolution: '2K',
    aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
  },
];

export interface ImageModelPriceEntry {
  defaultUsd: number;
  byResolution?: Partial<Record<IdentityResolution, number>>;
}

export interface SelectableIdentityModel extends IdentityModelOption {
  eligible: boolean;
  disabledReason?: string;
}

export function getViewModeSpec(mode?: IdentityViewMode): IdentityViewModeSpec {
  return (
    IDENTITY_VIEW_MODES.find((item) => item.id === mode) ??
    IDENTITY_VIEW_MODES[0]
  );
}

export function isMultiPanelViewMode(mode?: IdentityViewMode): boolean {
  return Boolean(mode && mode !== 'portrait');
}

export function getIdentityModelMeta(modelId?: string): {
  label: string;
  tag: string;
  fallbackUsd: Partial<Record<IdentityResolution, number>> & { default: number };
} {
  if (modelId && modelId in MODEL_META_BY_ID) {
    return MODEL_META_BY_ID[modelId as IdentityImageModelId];
  }
  return {
    label: modelId || 'GPT Image 2.6',
    tag: '生图模型',
    fallbackUsd: { default: 0.04, '1K': 0.04, '2K': 0.08 },
  };
}

export function resolveSelectableIdentityModels(params: {
  gatewayModels?: IdentityModelOption[];
  refCount: number;
  viewMode: IdentityViewMode;
}): SelectableIdentityModel[] {
  const source =
    params.gatewayModels && params.gatewayModels.length > 0
      ? params.gatewayModels
      : [...DEFAULT_IDENTITY_MODELS];

  const hasAnyAvailable = source.some((m) => m.available);
  const filtered = hasAnyAvailable ? source.filter((m) => m.available) : source;

  return filtered.map((model) => {
    if (!model.available) {
      return { ...model, eligible: false, disabledReason: '当前不可用' };
    }
    if (params.refCount > 0 && (!model.supportsReference || params.refCount > model.maxReferenceImages)) {
      return {
        ...model,
        eligible: false,
        disabledReason:
          !model.supportsReference || model.maxReferenceImages === 0
            ? '仅纯描述生图'
            : `最多 ${model.maxReferenceImages} 张参考`,
      };
    }
    if (model.id === 'gpt-image-2.5-sunburst' && params.viewMode !== 'dual_sheet') {
      return { ...model, eligible: false, disabledReason: '仅双图建档' };
    }
    return { ...model, eligible: true };
  });
}

export function pickDefaultIdentityModel(
  models: SelectableIdentityModel[],
  currentModelId?: string,
): SelectableIdentityModel | null {
  if (currentModelId) {
    const current = models.find((m) => m.id === currentModelId && m.eligible);
    if (current) return current;
  }
  const preferred = models.find(
    (m) => m.id === DEFAULT_IDENTITY_MODEL_ID && m.eligible,
  );
  if (preferred) return preferred;
  return models.find((m) => m.eligible) ?? models[0] ?? null;
}

export function resolveDefaultResolutionForSelection(
  viewMode: IdentityViewMode,
  model: Pick<IdentityModelOption, 'resolutions' | 'defaultResolution'> | null,
): IdentityResolution {
  const modeDefault = getViewModeSpec(viewMode).defaultResolution;
  if (!model || model.resolutions.length === 0) {
    return modeDefault;
  }
  if (model.resolutions.includes(modeDefault)) {
    return modeDefault;
  }
  return model.defaultResolution;
}

export function quoteIdentityGenerationCredits(params: {
  modelId: string;
  modelVersion?: IdentityModelVersion;
  resolution: IdentityResolution;
  groupRatio?: number;
  imageModelPricesUsd?: Record<string, ImageModelPriceEntry>;
  imageModelVersionPricesUsd?: Record<string, Partial<Record<string, Partial<Record<IdentityResolution, number>>>>>;
  characterUnitPriceUsd?: number;
}): number {
  const ratio =
    params.groupRatio && Number.isFinite(params.groupRatio) && params.groupRatio > 0
      ? params.groupRatio
      : 1;
  const liveEntry = params.imageModelPricesUsd?.[params.modelId];
  const versionEntry =
    params.modelVersion
      ? params.imageModelVersionPricesUsd?.[params.modelId]?.[params.modelVersion]
      : undefined;
  const meta = getIdentityModelMeta(params.modelId);
  const unitUsd =
    versionEntry?.[params.resolution] ??
    liveEntry?.byResolution?.[params.resolution] ??
    liveEntry?.defaultUsd ??
    (params.modelId === 'gpt-image-2.5-sunburst' &&
    params.characterUnitPriceUsd &&
    params.characterUnitPriceUsd > 0
      ? params.characterUnitPriceUsd
      : meta.fallbackUsd[params.resolution] ?? meta.fallbackUsd.default);

  const quoted = quoteCharacterCredits(unitUsd, ratio);
  return quoted ? Math.round(quoted.credits * 100) / 100 : 0.4;
}

export function appendPromptChip(currentPrompt: string, snippet: string): string {
  const trimmedSnippet = snippet.trim();
  if (!trimmedSnippet) return currentPrompt;
  const trimmed = currentPrompt.trim();
  if (!trimmed) return trimmedSnippet;
  if (trimmed.includes(trimmedSnippet)) return currentPrompt;
  const sep = /[，。,.;；\n]$/.test(trimmed) ? ' ' : '，';
  return `${trimmed}${sep}${trimmedSnippet}`;
}

function normalizePromptText(text: string): string {
  return text
    .replace(/[，,；;]\s*[，,；;]+/g, '，')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s，,；;、]+/, '')
    .replace(/[\s，,；;、]+$/, '');
}

function removePromptSnippet(text: string, snippet: string): string {
  const trimmedSnippet = snippet.trim();
  if (!trimmedSnippet || !text.includes(trimmedSnippet)) {
    return normalizePromptText(text);
  }
  return normalizePromptText(text.split(trimmedSnippet).join(''));
}

/**
 * Toggles or switches an identity prompt preset within its kind (`persona` or `scene`).
 * Selecting a preset replaces any active preset of the same kind while preserving user text
 * and presets of the opposite kind; tapping the active preset deselects it cleanly.
 */
export function applyIdentityPromptPreset(currentPrompt: string, presetId: string): string {
  const target = IDENTITY_PROMPT_PRESETS.find((preset) => preset.id === presetId);
  if (!target) return currentPrompt;

  if (currentPrompt.includes(target.snippet)) {
    return removePromptSnippet(currentPrompt, target.snippet);
  }

  const sameKindPresets = IDENTITY_PROMPT_PRESETS.filter(
    (preset) => preset.kind === target.kind && preset.id !== target.id,
  );
  const matchedSameKind = sameKindPresets.filter((preset) =>
    currentPrompt.includes(preset.snippet),
  );

  if (matchedSameKind.length === 0) {
    return appendPromptChip(currentPrompt, target.snippet);
  }

  const [firstMatch, ...extraMatches] = matchedSameKind;
  let nextPrompt = currentPrompt.replace(firstMatch.snippet, target.snippet);
  for (const extra of extraMatches) {
    nextPrompt = removePromptSnippet(nextPrompt, extra.snippet);
  }
  return normalizePromptText(nextPrompt);
}

export function countCapturedShots(shots: IdentityShots): number {
  let count = 0;
  for (const slot of SHOT_SLOT_ORDER) {
    if (shots[slot]) count += 1;
  }
  return count;
}

export function isIdentityDesignReady(params: {
  prompt: string;
  shots: IdentityShots;
}): boolean {
  return params.prompt.trim().length > 0 || countCapturedShots(params.shots) > 0;
}

export function suggestIdentityName(params: {
  viewMode: IdentityViewMode;
  prompt: string;
  identityLock: boolean;
  hasRefs: boolean;
}): string {
  const matchedPreset = IDENTITY_PROMPT_PRESETS.find((preset) =>
    params.prompt.includes(preset.label) || params.prompt.includes(preset.snippet),
  );
  if (matchedPreset && matchedPreset.kind === 'persona') {
    return matchedPreset.label;
  }
  const spec = getViewModeSpec(params.viewMode);
  if (params.hasRefs && params.identityLock) {
    return `锁脸${spec.badge}`;
  }
  return `专属${spec.badge}`;
}
