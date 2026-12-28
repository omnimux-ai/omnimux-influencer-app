import { resolveLocale, type AppLocale } from '@/domain/i18n';
import type { FemaleBodyPresetId } from './types';

export interface FemaleBodyPresetMeta {
  id: FemaleBodyPresetId;
  label: string;
  labelEn: string;
  heightCm: number;
  bodyDesc: string;
}

export const DEFAULT_FEMALE_BODY_PRESET_ID: FemaleBodyPresetId = 'female_164_standard';

export const FEMALE_BODY_PRESETS: readonly FemaleBodyPresetMeta[] = [
  {
    id: 'female_158_petite',
    label: '158 娇小',
    labelEn: '158 Petite',
    heightCm: 158,
    bodyDesc: '158cm 娇小纤巧成年女性体型',
  },
  {
    id: 'female_164_standard',
    label: '164 匀称',
    labelEn: '164 Balanced',
    heightCm: 164,
    bodyDesc: '164cm 成年女性自然匀称体型',
  },
  {
    id: 'female_164_curvy',
    label: '164 丰润',
    labelEn: '164 Curvy',
    heightCm: 164,
    bodyDesc: '164cm 丰润曲线成年女性体型',
  },
  {
    id: 'female_168_balanced',
    label: '168 舒展',
    labelEn: '168 Slender',
    heightCm: 168,
    bodyDesc: '168cm 舒展修长成年女性体型',
  },
  {
    id: 'female_175_tall',
    label: '175 高挑',
    labelEn: '175 Tall',
    heightCm: 175,
    bodyDesc: '175cm 高挑纤细成年女性体型',
  },
];

export function getFemaleBodyPresetLabel(
  preset: Pick<FemaleBodyPresetMeta, 'label' | 'labelEn'>,
  locale?: AppLocale,
): string {
  return resolveLocale(locale) === 'en' ? preset.labelEn : preset.label;
}

const BODY_PRESET_ID_SET = new Set<string>(FEMALE_BODY_PRESETS.map((item) => item.id));

/** Checks whether a value matches one of the 5 supported female body preset identifiers. */
export function isFemaleBodyPresetId(value: unknown): value is FemaleBodyPresetId {
  return typeof value === 'string' && BODY_PRESET_ID_SET.has(value.trim());
}

/** Returns metadata for the requested female body preset, falling back to the 164 standard baseline. */
export function getFemaleBodyPreset(id?: FemaleBodyPresetId | null): FemaleBodyPresetMeta {
  return (
    FEMALE_BODY_PRESETS.find((item) => item.id === id) ??
    FEMALE_BODY_PRESETS.find((item) => item.id === DEFAULT_FEMALE_BODY_PRESET_ID) ??
    FEMALE_BODY_PRESETS[0]
  );
}

/** Normalizes a user-edited identity display name (strips middle dots, collapses spaces, max 24 chars). */
export function normalizeIdentityName(raw: string): string {
  const cleaned = raw.replace(/·/g, ' ').replace(/\s+/g, ' ').trim();
  const chars = Array.from(cleaned);
  return chars.length <= 24 ? chars.join('') : chars.slice(0, 24).join('');
}
