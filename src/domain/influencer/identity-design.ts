import { resolveLocale, type AppLocale } from '@/domain/i18n';
import {
  getIdentityModelMeta,
  quoteIdentityGenerationCredits,
  type ImageModelPriceEntry,
} from './pricing';
import {
  IDENTITY_MULTIVIEW_REALISM_ANCHOR,
  STYLING_BACKGROUND_FUSION_ANCHOR,
  STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR,
  STYLING_IDENTITY_FIDELITY_ANCHOR,
  STYLING_PRESETS,
  isNonPhotorealStylePrompt,
  type StylingPresetAssetKey,
  type StylingPresetCategoryId,
  type StylingPresetFilterId,
  type StylingRecipePromptSlots,
} from './styling';
import type {
  IdentityAspectRatio,
  IdentityFraming,
  IdentityImageModelId,
  IdentityModelOption,
  IdentityResolution,
  IdentityShots,
  IdentityViewMode,
  ShotSlotId,
} from './types';

export { getIdentityModelMeta, quoteIdentityGenerationCredits, type ImageModelPriceEntry };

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

const SHOT_SLOT_LABELS_EN: Record<ShotSlotId, string> = {
  front: 'Front',
  half: 'Half Body',
  full: 'Full Body',
  side_full: 'Side Full',
};

export function getShotSlotLabel(slot: ShotSlotId, locale?: AppLocale): string {
  return resolveLocale(locale) === 'en' ? SHOT_SLOT_LABELS_EN[slot] : SHOT_SLOT_LABELS[slot];
}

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

export type IdentityPromptPresetAssetKey = StylingPresetAssetKey;

export interface IdentityPromptPreset {
  id: string;
  label: string;
  kind: 'persona' | 'scene';
  category: StylingPresetCategoryId;
  previewAssetKey: IdentityPromptPresetAssetKey;
  snippet: string;
  promptSlots: StylingRecipePromptSlots;
}

export const IDENTITY_PROMPT_PRESETS: readonly IdentityPromptPreset[] = STYLING_PRESETS.map(
  (preset) => ({
    id: preset.id,
    label: preset.label,
    kind: 'persona' as const,
    category: preset.category,
    previewAssetKey: preset.previewAssetKey,
    snippet: preset.summaryZh,
    promptSlots: preset.promptSlots,
  }),
);

export const DEFAULT_IDENTITY_MODEL_ID: IdentityImageModelId = 'gpt-image-2.6';

export const DEFAULT_IDENTITY_MODELS: readonly IdentityModelOption[] = [
  {
    id: 'gpt-image-2.6',
    label: '全能生图 2.6',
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
    label: '香蕉生图 3',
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
    label: '香蕉生图 2 Lite',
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
    label: '香蕉生图 2.1',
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
    label: '香蕉生图 2',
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
    label: '香蕉生图 Pro',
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

export interface SelectableIdentityModel extends IdentityModelOption {
  eligible: boolean;
  disabledReason?: string;
}

const IDENTITY_VIEW_MODE_LABELS_EN: Record<IdentityViewMode, { label: string; badge: string }> = {
  dual_sheet: { label: 'Dual Card', badge: 'Dual' },
  portrait: { label: 'Portrait', badge: 'Portrait' },
  turnaround_3: { label: '3-View', badge: '3-View' },
  expression_4: { label: '4 Expressions', badge: '4-Grid' },
  multiview_8: { label: '360° Sheet', badge: '360°' },
};

const IDENTITY_FRAMING_LABELS_EN: Record<IdentityFraming, string> = {
  closeup: 'Close-Up',
  half_body: 'Half Body',
  full_body: 'Full Body',
};

export function getIdentityFramingLabel(framing: IdentityFraming, locale?: AppLocale): string {
  if (resolveLocale(locale) === 'en') {
    return IDENTITY_FRAMING_LABELS_EN[framing] ?? framing;
  }
  return IDENTITY_FRAMINGS.find((item) => item.value === framing)?.label ?? framing;
}

export function getViewModeSpec(mode?: IdentityViewMode, locale?: AppLocale): IdentityViewModeSpec {
  const base =
    IDENTITY_VIEW_MODES.find((item) => item.id === mode) ??
    IDENTITY_VIEW_MODES[0];
  if (resolveLocale(locale) !== 'en') return base;
  const en = IDENTITY_VIEW_MODE_LABELS_EN[base.id];
  return en ? { ...base, label: en.label, badge: en.badge } : base;
}

export function isMultiPanelViewMode(mode?: IdentityViewMode): boolean {
  return Boolean(mode && mode !== 'portrait');
}

export function resolveSelectableIdentityModels(params: {
  gatewayModels?: IdentityModelOption[];
  refCount: number;
  viewMode: IdentityViewMode;
  locale?: AppLocale;
}): SelectableIdentityModel[] {
  const isEn = resolveLocale(params.locale) === 'en';
  const source =
    params.gatewayModels && params.gatewayModels.length > 0
      ? params.gatewayModels
      : [...DEFAULT_IDENTITY_MODELS];

  const hasAnyAvailable = source.some((m) => m.available);
  const filtered = hasAnyAvailable ? source.filter((m) => m.available) : source;

  return filtered.map((model) => {
    const meta = getIdentityModelMeta(model.id, params.locale);
    const localizedModel = isEn
      ? { ...model, label: meta.label, tag: meta.tag }
      : model;
    if (!model.available) {
      return { ...localizedModel, eligible: false, disabledReason: isEn ? 'Unavailable' : '当前不可用' };
    }
    if (params.refCount > 0 && (!model.supportsReference || params.refCount > model.maxReferenceImages)) {
      return {
        ...localizedModel,
        eligible: false,
        disabledReason:
          !model.supportsReference || model.maxReferenceImages === 0
            ? (isEn ? 'Text only' : '仅纯描述生图')
            : (isEn ? `Max ${model.maxReferenceImages} refs` : `最多 ${model.maxReferenceImages} 张参考`),
      };
    }
    if (model.id === 'gpt-image-2.5-sunburst' && params.viewMode !== 'dual_sheet') {
      return { ...localizedModel, eligible: false, disabledReason: isEn ? 'Dual Card only' : '仅双图建档' };
    }
    return { ...localizedModel, eligible: true };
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

/** Filters synced female identity prompt recipes by scenario category. */
export function filterIdentityPromptPresetsByCategory(
  filter: StylingPresetFilterId,
): IdentityPromptPreset[] {
  if (filter === 'all') return [...IDENTITY_PROMPT_PRESETS];
  return IDENTITY_PROMPT_PRESETS.filter((preset) => preset.category === filter);
}

function truncateIdentityPromptRunes(input: string, maxRunes: number): string {
  const chars = Array.from(input.trim());
  return chars.length <= maxRunes ? chars.join('') : chars.slice(0, maxRunes).join('');
}

/**
 * Expands a selected identity prompt preset into full structured 6-slot instructions on submit,
 * omitting outdoor pose/scene clutter for multi-panel turnaround and expression sheets, while
 * guaranteeing photorealistic skin/lighting anchors when reference photos lock identity.
 */
export function compileIdentitySubmissionPrompt(params: {
  prompt: string;
  viewMode: IdentityViewMode;
  hasRefs: boolean;
  identityLock: boolean;
  maxRunes?: number;
}): string {
  const maxRunes = params.maxRunes ?? 4000;
  const trimmed = params.prompt.trim();
  const modeRealismAnchor = isMultiPanelViewMode(params.viewMode)
    ? IDENTITY_MULTIVIEW_REALISM_ANCHOR
    : STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR;
  const lockedAnchor = [STYLING_IDENTITY_FIDELITY_ANCHOR, modeRealismAnchor].join('。');

  if (!trimmed) {
    if (params.hasRefs && params.identityLock) {
      return truncateIdentityPromptRunes(lockedAnchor, maxRunes);
    }
    return '';
  }

  const matched = IDENTITY_PROMPT_PRESETS.find((preset) =>
    trimmed.includes(preset.snippet),
  );
  if (!matched) {
    if (params.hasRefs && params.identityLock && !isNonPhotorealStylePrompt(trimmed)) {
      const userRunes = Array.from(trimmed);
      if (userRunes.length >= maxRunes) {
        return userRunes.slice(0, maxRunes).join('');
      }
      const anchorBudget = maxRunes - userRunes.length - 1;
      const trimmedAnchor = truncateIdentityPromptRunes(lockedAnchor, Math.max(0, anchorBudget));
      return trimmedAnchor ? `${trimmedAnchor}。${trimmed}` : trimmed;
    }
    return truncateIdentityPromptRunes(trimmed, maxRunes);
  }

  const extraText = removePromptSnippet(trimmed, matched.snippet);
  const parts: string[] = [];
  if (params.hasRefs && params.identityLock) {
    parts.push(STYLING_IDENTITY_FIDELITY_ANCHOR);
  }
  parts.push(
    matched.promptSlots.makeup,
    matched.promptSlots.hair,
    matched.promptSlots.costume,
  );
  if (params.viewMode === 'portrait') {
    parts.push(
      matched.promptSlots.pose,
      matched.promptSlots.scene,
      matched.promptSlots.style,
    );
    if (!isNonPhotorealStylePrompt(extraText)) {
      parts.push(STYLING_BACKGROUND_FUSION_ANCHOR);
    }
  } else {
    parts.push(
      matched.promptSlots.style,
      '干净纯色影棚中性背景，清晰展示人物妆发与服饰剪裁细节，各视角严格保持同一位女性的五官比例、脸颈手统一肤色与真实皮肤肌理',
    );
  }
  if (extraText) {
    parts.push(extraText);
  }
  return truncateIdentityPromptRunes(parts.join('。'), maxRunes);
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
