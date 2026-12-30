import {
  Accessibility,
  Armchair,
  Camera,
  Gem,
  LayoutGrid,
  Palette,
  PawPrint,
  Scissors,
  Shirt,
  Sparkles,
  Sun,
  User,
  WandSparkles,
} from 'lucide-react-native';
import type { ReactNode, Ref } from 'react';
import {
  STYLING_RETOUCH_CATEGORY_ID,
  isSlotAllowedInThreeView,
  resolveStylingBodyTypeAssetKey,
  resolveStylingPresetPreview,
  type StylingCloudArtStyle,
  type StylingCustomUploadMap,
  type StylingGuideMode,
  type StylingOutputViewMode,
  type OnboardingStudioGuideStep,
} from '@/domain/influencer/styling';
import {
  getStylingPresetLabelLocalized,
} from '@/domain/influencer/styling-labels-en';
import {
  publicStyleReferenceKey,
  resolveCloudStylePreviewSelection,
  type PublicStyleCard,
} from '@/domain/influencer/public-style-assets';
import type { AppLocale } from '@/domain/influencer/app-edition';
import type {
  StylingRefSlot,
  StylingReferenceInput,
} from '@/domain/influencer/types';
import { COLORS } from '@/theme/tokens';
import { getFemalePropMediaAsset } from '@/assets/female-prop-media';
import { MEDIA_ASSETS } from '@/assets/influencer-media';

export interface StylingWorkbenchHandle {
  handleHeaderAction: () => void;
  handleBackPress?: () => boolean;
}

export interface StylingWorkbenchProps {
  active: boolean;
  initialOutputViewMode?: StylingOutputViewMode;
  guideMode?: StylingGuideMode;
  workbenchRef?: Ref<StylingWorkbenchHandle>;
  onResultModeChange?: (isResultMode: boolean) => void;
  onRetouchModeChange?: (isRetouchMode: boolean) => void;
  onGuideStepChange?: (step: OnboardingStudioGuideStep | null) => void;
}

export interface PreviewTargetState {
  catId: string;
  itemId: string;
  title: string;
  imageSource: string | number;
  placeholderSource?: string | number;
  isContain: boolean;
  isStudioGrey?: boolean;
  isCustomUpload?: boolean;
  slot?: StylingRefSlot;
  cloudRef?: StylingReferenceInput;
  artStyle?: StylingCloudArtStyle;
}

export const CLOUD_CONTAIN_SLOTS = new Set<StylingRefSlot>([
  'costume',
  'accessory',
  'pose',
  'furniture',
  'animal',
]);

export function countDistinctActiveVisualRefs(
  customUploads: StylingCustomUploadMap,
  cloudReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>,
  isStudioSheet: boolean,
): number {
  const slots = new Set<StylingRefSlot>();
  for (const [k, v] of Object.entries(customUploads)) {
    const slot = k as StylingRefSlot;
    if (!v || (isStudioSheet && !isSlotAllowedInThreeView(slot))) continue;
    slots.add(slot);
  }
  for (const [k, v] of Object.entries(cloudReferences)) {
    const slot = k as StylingRefSlot;
    if (!v || (isStudioSheet && !isSlotAllowedInThreeView(slot))) continue;
    slots.add(slot);
  }
  return slots.size;
}

export function buildCloudPreviewTarget(
  card: PublicStyleCard,
  slot: StylingRefSlot,
  catId: string = slot,
): PreviewTargetState | null {
  const resolved = resolveCloudStylePreviewSelection(card, slot);
  if (!resolved.ok) {
    console.warn('[StylingWorkbench] build cloud preview target failed', {
      slot,
      catId,
      assetId: card.asset.id,
      variant: card.variant ?? card.asset.defaultVariant,
      ...resolved.diagnostic,
    });
    return null;
  }
  return {
    catId,
    itemId: resolved.itemId,
    title: resolved.selection.title,
    imageSource: resolved.selection.imageUrl,
    ...(resolved.placeholderSource ? { placeholderSource: resolved.placeholderSource } : {}),
    isContain: CLOUD_CONTAIN_SLOTS.has(slot),
    slot,
    cloudRef: resolved.cloudRef,
  };
}

export function buildArtStylePreviewTarget(card: PublicStyleCard): PreviewTargetState | null {
  const variantKey = card.variant ?? card.asset.defaultVariant;
  const imageUrl =
    card.asset.variants.find((v) => v.key === variantKey)?.imageUrl ??
    card.asset.variants[0]?.imageUrl ??
    card.asset.imageUrl;
  if (!imageUrl) return null;
  const cardKey = publicStyleReferenceKey({
    asset_id: card.asset.id,
    revision: card.asset.revision,
    variant: variantKey,
    usage: 'style',
  });
  return {
    catId: 'style',
    itemId: cardKey,
    title: card.title,
    imageSource: imageUrl,
    ...(card.asset.imageUrl && card.asset.imageUrl !== imageUrl
      ? { placeholderSource: card.asset.imageUrl }
      : {}),
    isContain: false,
    artStyle: {
      key: cardKey,
      assetId: card.asset.id,
      title: card.title,
      description: card.asset.description ?? card.title,
      imageUrl,
      subCategory: card.asset.subCategory,
    },
  };
}

export interface StylingSubjectDraft {
  id: string;
  uri: string | number;
  remoteUrl?: string;
  meta?: { bytes?: number; mimeType?: string };
}

export function makeSubjectDraftId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function subjectKey(uri: string | number): string {
  return String(uri);
}

export function resolveBuiltInOptionImage(category: string, optionId: string): string | number | undefined {
  if (category === 'body_type') {
    const assetKey = resolveStylingBodyTypeAssetKey(optionId);
    return assetKey ? (MEDIA_ASSETS[assetKey] as string | number) : undefined;
  }
  if (category === 'furniture') {
    return getFemalePropMediaAsset(optionId) as string | number | undefined;
  }
  return undefined;
}

export function formatCredits(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

export function buildPresetPreviewTarget(
  presetId: string | undefined,
  locale: AppLocale = 'zh-CN',
): PreviewTargetState | null {
  const desc = resolveStylingPresetPreview(presetId);
  if (!desc) return null;
  return {
    catId: desc.catId,
    itemId: desc.itemId,
    title: getStylingPresetLabelLocalized(desc.itemId, desc.title, locale),
    imageSource: MEDIA_ASSETS[desc.previewAssetKey] as number,
    isContain: desc.isContain,
  };
}

export function renderCategoryIcon(catId: string, active: boolean): ReactNode {
  const color = active ? COLORS.textPrimary : COLORS.textMuted;
  const size = 18;
  switch (catId) {
    case STYLING_RETOUCH_CATEGORY_ID:
      return <WandSparkles size={size} color={color} />;
    case 'preset':
      return <Sparkles size={size} color={color} />;
    case 'makeup':
      return <Palette size={size} color={color} />;
    case 'hair':
      return <Scissors size={size} color={color} />;
    case 'costume':
      return <Shirt size={size} color={color} />;
    case 'accessory':
      return <Gem size={size} color={color} />;
    case 'scene':
      return <Camera size={size} color={color} />;
    case 'lighting':
      return <Sun size={size} color={color} />;
    case 'style':
      return <LayoutGrid size={size} color={color} />;
    case 'pose':
      return <User size={size} color={color} />;
    case 'body_type':
      return <Accessibility size={size} color={color} />;
    case 'furniture':
      return <Armchair size={size} color={color} />;
    case 'animal':
      return <PawPrint size={size} color={color} />;
    default:
      return <Sparkles size={size} color={color} />;
  }
}
