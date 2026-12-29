import { publicStyleReferenceKey, type PublicStyleReference } from './public-style-assets';
import type {
  StylingCapabilityOptions,
  StylingPromptMode,
  StylingRefSlot,
} from './types';
import {
  STYLING_MENU_CATEGORY_BY_SLOT,
  isStylingSlotSupported,
  type StylingMenuCategorySpec,
} from './styling-taxonomy';

export interface RetouchPromptSuggestion {
  id: string;
  label: string;
  prompt: string;
}

export const RETOUCH_PROMPT_SUGGESTIONS: readonly RetouchPromptSuggestion[] = [
  {
    id: 'retouch-window-light',
    label: '自然窗光淡妆',
    prompt: '柔和自然窗光，保留真实肤质与清透日常淡妆，画面更干净',
  },
  {
    id: 'retouch-retro-film',
    label: '复古胶片人像',
    prompt: '35mm 复古胶片质感，温暖柔和侧光与细腻胶片颗粒，保留真实五官',
  },
  {
    id: 'retouch-cafe-scene',
    label: '换午后咖啡馆背景',
    prompt: '保留人物五官、发型与穿搭不变，背景换成午后暖木窗边咖啡馆，光线自然融合',
  },
];

export type RetouchChipsLayoutMode = 'stacked' | 'horizontal' | 'hidden';


export function supportsStylingRetouchMode(
  caps?: Pick<StylingCapabilityOptions, 'modes'>,
): boolean {
  return Boolean(caps?.modes?.includes('retouch'));
}

/**
 * Resolves the mode allowlist for `compileStylingRequestPayload`.
 * Live mode fails closed to `[]` when `/options` omits `styling.modes` so unsupported `mode`
 * fields are omitted instead of triggering HTTP 400.
 */
export function resolveStylingSupportedModes(
  dataMode: 'mock' | 'live',
  caps?: Pick<StylingCapabilityOptions, 'modes'>,
): readonly StylingPromptMode[] | undefined {
  if (dataMode !== 'live') return undefined;
  return caps?.modes ?? [];
}


export interface StylingCustomUploadItem {
  uri: string | number;
  bytes?: number;
  mimeType?: string;
  id?: string;
  title?: string;
  source?: 'album' | 'cloud' | 'template_frame';
  publicAsset?: PublicStyleReference;
  isContain?: boolean;
  isStudioGrey?: boolean;
}

export const RETOUCH_CLOUD_PICK_CATEGORY_ORDER: readonly StylingRefSlot[] = [
  'makeup',
  'costume',
  'scene',
  'furniture',
  'hair',
  'accessory',
  'style',
  'pose',
  'animal',
] as const;

/** Returns the supported image-backed styling categories available when picking cloud assets for AI retouch. */
export function getRetouchCloudPickCategories(
  dataMode: 'mock' | 'live',
  capabilities?: StylingCapabilityOptions,
): StylingMenuCategorySpec[] {
  const result: StylingMenuCategorySpec[] = [];
  for (const slot of RETOUCH_CLOUD_PICK_CATEGORY_ORDER) {
    const spec = STYLING_MENU_CATEGORY_BY_SLOT.get(slot);
    if (!spec) continue;
    if (!isStylingSlotSupported(spec.slot, dataMode, capabilities)) continue;
    result.push(spec);
  }
  return result;
}

/** Computes a stable deduplication key for an AI retouch reference item (cloud or local album). */
export function getRetouchReferenceKey(
  item: Pick<StylingCustomUploadItem, 'uri' | 'id' | 'publicAsset'>,
): string {
  if (item.publicAsset) {
    return `public:${publicStyleReferenceKey(item.publicAsset)}`;
  }
  if (item.id) {
    return `id:${item.id}`;
  }
  return `uri:${String(item.uri)}`;
}

/** Toggles a cloud asset candidate inside the AI retouch reference list while enforcing caps. */
export function toggleRetouchCloudReference(params: {
  current: readonly StylingCustomUploadItem[];
  candidate: StylingCustomUploadItem;
  maxReferences: number;
  supportsMultipleReferences: boolean;
  maxTotalImages: number;
}):
  | { action: 'added' | 'removed'; next: StylingCustomUploadItem[] }
  | { action: 'limit_reached'; reason: string } {
  const targetKey = getRetouchReferenceKey(params.candidate);
  const existingIdx = params.current.findIndex(
    (item) => getRetouchReferenceKey(item) === targetKey,
  );
  if (existingIdx >= 0) {
    return {
      action: 'removed',
      next: params.current.filter((_, idx) => idx !== existingIdx),
    };
  }
  if (params.current.length >= params.maxReferences) {
    return {
      action: 'limit_reached',
      reason: !params.supportsMultipleReferences
        ? '当前服务端暂仅支持 1 张修图参考图'
        : `原片与参考图合计最多 ${params.maxTotalImages} 张，请先移除部分图片`,
    };
  }
  return {
    action: 'added',
    next: [...params.current, params.candidate],
  };
}

export type StylingCustomUploadMap = Partial<Record<StylingRefSlot, StylingCustomUploadItem>>;

function normalizeRetouchPromptText(text: string): string {
  return text
    .replace(/[，,；;]\s*[，,；;]+/g, '，')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s，,；;、。]+/, '')
    .replace(/[\s，,；;、]+$/, '');
}

/** Checks whether the specified quick-fill retouch prompt is already present in the input. */
export function isRetouchPromptSuggestionActive(
  currentPrompt: string,
  suggestionId: string,
): boolean {
  const target = RETOUCH_PROMPT_SUGGESTIONS.find((item) => item.id === suggestionId);
  if (!target) return false;
  return currentPrompt.includes(target.prompt);
}

/** Toggles or switches a quick-fill retouch suggestion while preserving custom user text. */
export function applyRetouchPromptSuggestion(
  currentPrompt: string,
  suggestionId: string,
): string {
  const target = RETOUCH_PROMPT_SUGGESTIONS.find((item) => item.id === suggestionId);
  if (!target) return currentPrompt;

  if (currentPrompt.includes(target.prompt)) {
    return normalizeRetouchPromptText(currentPrompt.split(target.prompt).join(''));
  }

  const matchedOthers = RETOUCH_PROMPT_SUGGESTIONS.filter(
    (item) => item.id !== target.id && currentPrompt.includes(item.prompt),
  );
  if (matchedOthers.length > 0) {
    const [firstMatch, ...extraMatches] = matchedOthers;
    let next = currentPrompt.replace(firstMatch.prompt, target.prompt);
    for (const extra of extraMatches) {
      next = next.split(extra.prompt).join('');
    }
    return normalizeRetouchPromptText(next);
  }

  const trimmed = currentPrompt.trim();
  if (!trimmed) return target.prompt;
  const sep = /[，。,.;；\n]$/.test(trimmed) ? '' : '，';
  return `${trimmed}${sep}${target.prompt}`;
}

/** Returns true when the AI retouch composer has either prompt text or at least one reference image. */
export function hasRetouchDraftInput(params: {
  prompt: string;
  reference?: StylingCustomUploadItem | null;
  references?: readonly StylingCustomUploadItem[];
}): boolean {
  return (
    params.prompt.trim().length > 0 ||
    Boolean(params.reference) ||
    Boolean(params.references && params.references.length > 0)
  );
}

/** Picks the supported reference upload slot for AI retouch tasks (`style` preferred). */
export function resolveRetouchReferenceSlot(
  dataMode: 'mock' | 'live',
  capabilities?: StylingCapabilityOptions,
): StylingRefSlot | undefined {
  if (dataMode === 'mock') return 'style';
  const slots = capabilities?.referenceSlots;
  if (!slots?.length) return 'style';
  if (slots.includes('style')) return 'style';
  return slots[0];
}

/** Derives a compact task title for the `/works` queue from the retouch prompt or reference. */
export function buildRetouchTaskTitle(prompt: string, hasReference: boolean): string {
  const cleaned = prompt.replace(/·/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return hasReference ? 'AI 修图' : 'AI 修图';
  }
  const matched = RETOUCH_PROMPT_SUGGESTIONS.find((item) => cleaned.includes(item.prompt));
  if (matched) {
    return matched.label;
  }
  const chars = Array.from(cleaned);
  return chars.length <= 10 ? cleaned : chars.slice(0, 10).join('');
}

/** Adapts suggestion chip layout above the composer to keep top stage controls unobstructed. */
export function resolveRetouchOverlayLayout(params: {
  stageHeight: number;
  hasSubject: boolean;
  hasSubjectStrip?: boolean;
  keyboardVisible: boolean;
}): RetouchChipsLayoutMode {
  if (!params.hasSubject) {
    return params.keyboardVisible ? 'hidden' : 'horizontal';
  }
  const stripOffset = params.hasSubjectStrip ? 60 : 0;
  if (params.stageHeight > 0 && params.stageHeight < 250 + stripOffset) {
    return 'hidden';
  }
  if (params.hasSubjectStrip) {
    return 'horizontal';
  }
  if (params.stageHeight > 0 && params.stageHeight < 400) {
    return 'horizontal';
  }
  return 'stacked';
}

