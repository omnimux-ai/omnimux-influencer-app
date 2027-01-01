import {
  Calendar,
  Droplet,
  Eye,
  Gem,
  Globe,
  Layers,
  LayoutGrid,
  Palette,
  PawPrint,
  Ruler,
  Scissors,
  Shirt,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Star,
  User,
  UserCheck,
  Users,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { resolveCnCharacterLocalOptionAsset } from '@/assets/character-design-cn-media';
import { resolveCharacterDesignMediaSource, type BundledCharacterAsset } from '@/assets/character-design-media';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import type { AppLocale } from '@/domain/influencer/app-edition';
import {
  getCnCharacterCategoryThumbRatio,
  isCnCharacterCloudSlot,
  isCnCloudPlaceholderOptionId,
} from '@/domain/influencer/character-design-cn';
import type { CharacterDesignDraftState } from '@/domain/influencer/character-design-state';
import {
  getCharacterOptionLabel,
  type CharacterDesignCategory,
  type CharacterDesignPresetPreviewKey,
} from '@/domain/influencer/character-design-taxonomy';
import { resolveStylingBodyTypeAssetKey } from '@/domain/influencer/styling';

export const CHARACTER_DESIGN_TIER_TAB_ID = 'tier' as const;

export function renderCharacterCategoryIcon(catId: string, color: string, strokeWidth: number): ReactNode {
  const size = 18;
  switch (catId) {
    case CHARACTER_DESIGN_TIER_TAB_ID:
      return <LayoutGrid size={size} color={color} strokeWidth={strokeWidth} />;
    case 'gender':
      return <Users size={size} color={color} strokeWidth={strokeWidth} />;
    case 'body_type':
      return <User size={size} color={color} strokeWidth={strokeWidth} />;
    case 'hair':
      return <Scissors size={size} color={color} strokeWidth={strokeWidth} />;
    case 'makeup':
      return <Sparkles size={size} color={color} strokeWidth={strokeWidth} />;
    case 'hair_colour':
    case 'coat_color':
      return <Palette size={size} color={color} strokeWidth={strokeWidth} />;
    case 'aesthetic':
    case 'costume':
      return <Shirt size={size} color={color} strokeWidth={strokeWidth} />;
    case 'ethnicity_origin_base':
      return <Globe size={size} color={color} strokeWidth={strokeWidth} />;
    case 'age':
      return <Calendar size={size} color={color} strokeWidth={strokeWidth} />;
    case 'skin_tone':
    case 'eye_color':
      return <Droplet size={size} color={color} strokeWidth={strokeWidth} />;
    case 'height':
      return <Ruler size={size} color={color} strokeWidth={strokeWidth} />;
    case 'proportions':
      return <SlidersHorizontal size={size} color={color} strokeWidth={strokeWidth} />;
    case 'freak_head':
    case 'face_shape':
      return <User size={size} color={color} strokeWidth={strokeWidth} />;
    case 'freak_neck':
    case 'coat_pattern':
      return <Layers size={size} color={color} strokeWidth={strokeWidth} />;
    case 'eye_shape':
      return <Eye size={size} color={color} strokeWidth={strokeWidth} />;
    case 'freak_face':
    case 'face_details':
      return <Smile size={size} color={color} strokeWidth={strokeWidth} />;
    case 'facial_hair':
      return <UserCheck size={size} color={color} strokeWidth={strokeWidth} />;
    case 'distinctive':
      return <Star size={size} color={color} strokeWidth={strokeWidth} />;
    case 'accessory':
      return <Gem size={size} color={color} strokeWidth={strokeWidth} />;
    case 'animal_breed':
      return <PawPrint size={size} color={color} strokeWidth={strokeWidth} />;
    default:
      return <LayoutGrid size={size} color={color} strokeWidth={strokeWidth} />;
  }
}

export function getPresetPreviewAsset(key: CharacterDesignPresetPreviewKey): number {
  return MEDIA_ASSETS[key] as number;
}

export function resolveCnLocalCharacterOptionImage(
  catId: string,
  optId: string,
): BundledCharacterAsset | undefined {
  if (catId === 'body_type') {
    const assetKey = resolveStylingBodyTypeAssetKey(optId);
    return assetKey ? (MEDIA_ASSETS[assetKey] as number) : undefined;
  }
  return resolveCnCharacterLocalOptionAsset(catId, optId);
}

export function formatCharacterCredits(credits: number): string {
  if (!Number.isFinite(credits) || credits <= 0) return '0';
  return Number.isInteger(credits) ? String(credits) : credits.toFixed(2).replace(/\.?0+$/, '');
}

export function isLightHexSwatch(hex?: string): boolean {
  if (!hex) return false;
  const cleaned = hex.trim();
  const match = /^#([0-9a-fA-F]{6})$/.exec(cleaned);
  if (!match) return false;
  const value = parseInt(match[1], 16);
  const r = (value >> 16) & 0xff;
  const g = (value >> 8) & 0xff;
  const b = value & 0xff;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.68;
}

export interface SelectedTraitEntry {
  key: string;
  cat: CharacterDesignCategory;
  label: string;
  swatch?: string;
  source?: BundledCharacterAsset;
  isContain: boolean;
  isSquare: boolean;
  contentPosition: 'top' | 'center';
}

/** The tray, editable summary and confirmation use the same order even for cloud selections. */
export function getSelectedTraitEntries(
  categories: readonly CharacterDesignCategory[],
  draft: CharacterDesignDraftState,
  isCnDomestic: boolean,
  locale: AppLocale,
): SelectedTraitEntry[] {
  const entries: SelectedTraitEntry[] = [];
  for (const cat of categories) {
    if (isCnDomestic && isCnCharacterCloudSlot(cat.id)) {
      const ref = draft.cloudRefs?.[cat.id];
      if (!ref) continue;
      const isContain = cat.id === 'costume' || cat.id === 'accessory';
      entries.push({
        cat,
        key: `cloud:${cat.id}:${ref.assetId}`,
        label: ref.title,
        source: ref.thumbUrl ?? ref.imageUrl,
        isContain,
        isSquare: false,
        contentPosition: isContain ? 'center' : 'top',
      });
      continue;
    }
    for (const id of draft.selection[cat.id] ?? []) {
      if (isCnCloudPlaceholderOptionId(id)) continue;
      const opt = cat.options.find((o) => o.id === id);
      if (!opt) continue;
      const local = isCnDomestic ? resolveCnLocalCharacterOptionImage(cat.id, id) : undefined;
      entries.push({
        cat,
        key: `${cat.id}:${id}`,
        label: getCharacterOptionLabel(opt, locale),
        source: local ?? resolveCharacterDesignMediaSource(opt.imageUrl),
        swatch: opt.swatch,
        isContain: false,
        isSquare: isCnDomestic && getCnCharacterCategoryThumbRatio(cat.id) === 'square',
        contentPosition: local ? 'center' : 'top',
      });
    }
  }
  return entries;
}
