import type { AppLocale } from './app-edition';

/**
 * Single source of truth for CN domestic display aliases and bidirectional
 * wire-level model aliases (`om-*-cn`). Keep aligned with the gateway catalog.
 */
export const CN_MODEL_DISPLAY_BY_ID: Readonly<Record<string, string>> = Object.freeze({
  'gpt-image-2.6': 'Om Image 2.6',
  'gpt-image-2.5-sunburst': 'Om Image 2.5 Classic',
  'gpt-image-2.5': 'Om Image 2.5',
  'nano-banana-3': 'Om Banana 3',
  'nano-banana-pro': 'Om Banana Pro',
  'nano-banana-2-1': 'Om Banana 2.1',
  'nano-banana-2': 'Om Banana 2',
  'nano-banana-2-lite': 'Om Banana 2 Lite',
  'mj-v8-2': 'Om Journey V8.2',
  'muse-video-2-0': 'Om Muse Video 2',
  suno: 'Om Sun Music',
  'suno-sounds': 'Om Sun Sounds',
  'whisper-1': 'Om Speech 1',
});

export const CN_MODEL_WIRE_BY_ID: Readonly<Record<string, string>> = Object.freeze({
  'gpt-image-2.6': 'om-image-2.6-cn',
  'gpt-image-2.5-sunburst': 'om-image-2.5-classic-cn',
  'gpt-image-2.5': 'om-image-2.5-cn',
  'nano-banana-3': 'om-banana-3-cn',
  'nano-banana-pro': 'om-banana-pro-cn',
  'nano-banana-2-1': 'om-banana-2.1-cn',
  'nano-banana-2': 'om-banana-2-cn',
  'nano-banana-2-lite': 'om-banana-2-lite-cn',
  'mj-v8-2': 'om-journey-v8.2-cn',
  'muse-video-2-0': 'om-muse-video-2-cn',
  suno: 'om-sun-cn',
  'suno-sounds': 'om-sun-sounds-cn',
  'whisper-1': 'om-speech-1-cn',
});

const _wireToCanonical: Record<string, string> = {};
for (const [canonicalId, wireId] of Object.entries(CN_MODEL_WIRE_BY_ID)) {
  _wireToCanonical[wireId.toLowerCase()] = canonicalId;
}

export const CN_WIRE_TO_CANONICAL_ID: Readonly<Record<string, string>> =
  Object.freeze(_wireToCanonical);

export const CN_FORBIDDEN_OVERSEAS_MODEL_TERMS: readonly string[] = Object.freeze([
  'openai',
  'gpt',
  'chatgpt',
  'google',
  'nano banana',
  'nano-banana',
  'gemini',
  'anthropic',
  'claude',
  'midjourney',
  'grok',
  'xai',
  'flux',
  'suno',
  'elevenlabs',
  'whisper',
  'topaz',
  'lyria',
  'sora',
  'veo',
  'sunburst',
]);

export const CN_RETIRED_DISPLAY_TERMS: readonly string[] = Object.freeze([
  '全能生图',
  '香蕉生图',
]);

function splitModelGroupSuffix(raw: string): { base: string; suffix: string } {
  const trimmed = raw.trim();
  const idx = trimmed.lastIndexOf('@');
  if (idx > 0 && idx < trimmed.length - 1) {
    return {
      base: trimmed.slice(0, idx).trim(),
      suffix: trimmed.slice(idx + 1).trim(),
    };
  }
  return { base: trimmed, suffix: '' };
}

/** Reports whether a model identifier uses the CN `om-*-cn` wire format. */
export function isCnWireModelId(modelId?: string | null): boolean {
  if (typeof modelId !== 'string') return false;
  const { base } = splitModelGroupSuffix(modelId);
  if (!base) return false;
  return Object.hasOwn(CN_WIRE_TO_CANONICAL_ID, base.toLowerCase());
}

/** Encodes a canonical overseas model ID to its `om-*-cn` wire alias, preserving `@group`. */
export function toCnWireModelId(modelId: string): string {
  const { base, suffix } = splitModelGroupSuffix(modelId);
  if (!base) return modelId;
  const key = base.toLowerCase();
  if (!Object.hasOwn(CN_MODEL_WIRE_BY_ID, key)) return modelId;
  const wire = CN_MODEL_WIRE_BY_ID[key];
  return suffix ? `${wire}@${suffix}` : wire;
}

/** Decodes an inbound `om-*-cn` wire alias back to its canonical ID, preserving `@group`. */
export function fromCnWireModelId(modelId: string): string {
  const { base, suffix } = splitModelGroupSuffix(modelId);
  if (!base) return modelId;
  const key = base.toLowerCase();
  if (!Object.hasOwn(CN_WIRE_TO_CANONICAL_ID, key)) return modelId;
  const canonical = CN_WIRE_TO_CANONICAL_ID[key];
  return suffix ? `${canonical}@${suffix}` : canonical;
}

/**
 * Detects whether a `/api/pricing` response supports `om-*-cn` wire aliases.
 * Handles both full response envelopes and unwrapped `body.data` row arrays.
 */
export function detectCnWireAliasesSupport(pricingPayload: unknown): boolean {
  if (!pricingPayload || typeof pricingPayload !== 'object') {
    return false;
  }
  if (!Array.isArray(pricingPayload)) {
    const obj = pricingPayload as Record<string, unknown>;
    if (obj.cn_wire_aliases_supported === true) {
      return true;
    }
  }
  const rows = Array.isArray(pricingPayload)
    ? pricingPayload
    : Array.isArray((pricingPayload as Record<string, unknown>).data)
      ? ((pricingPayload as Record<string, unknown>).data as unknown[])
      : Array.isArray((pricingPayload as Record<string, unknown>).models)
        ? ((pricingPayload as Record<string, unknown>).models as unknown[])
        : [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    if (
      typeof item.wire_model_name === 'string' &&
      isCnWireModelId(item.wire_model_name)
    ) {
      return true;
    }
    const candidateId = String(item.model_name ?? item.id ?? item.name ?? '').trim();
    if (isCnWireModelId(candidateId)) {
      return true;
    }
  }
  return false;
}

/** Resolves a model display label using CN `Om` aliases for `zh-CN` and optional Global EN override. */
export function resolveModelDisplayLabel(
  modelId: string | undefined,
  opts?: { locale?: AppLocale; globalLabel?: string },
): string {
  const locale = opts?.locale ?? 'zh-CN';
  const raw = modelId?.trim() ?? '';
  const canonical = raw ? fromCnWireModelId(raw) : '';
  const { base } = splitModelGroupSuffix(canonical);
  const key = base.toLowerCase();
  if (locale === 'en' && opts?.globalLabel) {
    return opts.globalLabel;
  }
  if (locale !== 'en' && key && Object.hasOwn(CN_MODEL_DISPLAY_BY_ID, key)) {
    return CN_MODEL_DISPLAY_BY_ID[key];
  }
  return base || (locale === 'en' ? (opts?.globalLabel ?? 'Studio Image 2.6') : 'Om Image 2.6');
}
