import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import {
  Check,
  Lock,
  RefreshCw,
  RotateCcw,
  Unlock,
  Upload,
} from 'lucide-react-native';
import type { ComponentRef, Dispatch, RefObject, SetStateAction } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import {
  FEMALE_PROP_CATEGORIES,
  type FemalePropCategoryId,
} from '@/domain/influencer/female-props';
import {
  FEMALE_HAIRSTYLE_CATEGORIES,
  type FemaleHairstyleCategoryId,
} from '@/domain/influencer/hairstyles';
import {
  FEMALE_MAKEUP_CATEGORIES,
  MAKEUP_INTENSITY_OPTIONS,
  shouldShowMakeupIntensityControl,
  type FemaleMakeupCategoryId,
  type MakeupIntensityId,
} from '@/domain/influencer/makeups';
import {
  publicStyleReferenceKey,
  type PublicStyleCard,
} from '@/domain/influencer/public-style-assets';
import {
  STYLING_ART_STYLE_SUBCATEGORY_FILTERS,
  STYLING_CLOUD_SUBCATEGORY_FILTERS,
  STYLING_MENU_CATEGORIES,
  STYLING_RETOUCH_CATEGORY_ID,
  applyCloudReferenceToDraft,
  getStylingOptionLabel,
  hasAnyStylingDraftSelection,
  hasStylingCategorySelection,
  isCategoryAllowedInThreeView,
  resolveStylingImageBudget,
  resolveStylingRailMode,
  type StylingCloudArtStyle,
  type StylingCustomUploadItem,
  type StylingCustomUploadMap,
  type StylingMenuCategorySpec,
  type StylingPresetCategorySpec,
  type StylingPresetFilterId,
  type StylingPresetSpec,
} from '@/domain/influencer/styling';
import {
  getArtStyleSubcategoryLabelLocalized,
  getCloudSubcategoryLabelLocalized,
  getMakeupIntensityLabelLocalized,
  getStylingCategoryLabelLocalized,
  getStylingOptionLabelLocalized,
  getStylingPresetCategoryLabelLocalized,
  getStylingPresetLabelLocalized,
} from '@/domain/influencer/styling-labels-en';
import type { AppLocale } from '@/domain/influencer/app-edition';
import type {
  Selection,
  StylingRefSlot,
  StylingReferenceInput,
  StylingTaxonomyCategory,
  StylingTaxonomyOption,
} from '@/domain/influencer/types';
import {
  createPublicStyleBrowseSeed,
  type usePublicStyleCatalog,
} from '@/services/api/use-public-style-catalog';
import type { useT } from '@/i18n';
import { COLORS } from '@/theme/tokens';
import type { useThemeAccent } from '@/theme/use-theme-accent';
import { stylingWorkbenchStyles as styles } from './styles';
import {
  CLOUD_CONTAIN_SLOTS,
  buildArtStylePreviewTarget,
  buildCloudPreviewTarget,
  buildPresetPreviewTarget,
  countDistinctActiveVisualRefs,
  renderCategoryIcon,
  resolveBuiltInOptionImage,
  type PreviewTargetState,
  type StylingSubjectDraft,
} from './StylingWorkbenchHelpers';

export interface StylingOptionRailsProps {
  accent: ReturnType<typeof useThemeAccent>;
  t: ReturnType<typeof useT>;
  locale: AppLocale;
  activeCat: string | null;
  activeCatLocked: boolean;
  activeCloudSubcategory: string;
  activeImportedUpload: StylingCustomUploadItem | undefined;
  activeMenuSpec: StylingMenuCategorySpec | null;
  activeSlot: StylingRefSlot | undefined;
  activeSlotSupported: boolean;
  activeSubCategoryData: StylingTaxonomyCategory | undefined;
  applyPresetSelection: (presetId: string) => void;
  artStyleCardsRailRef: RefObject<FlatList<PublicStyleCard> | null>;
  artStyleCatalog: ReturnType<typeof usePublicStyleCatalog>;
  artStyleSubcategoryFilter: string;
  availablePresets: readonly StylingPresetSpec[];
  baseRecipeId: string | undefined;
  canClearActiveCat: boolean;
  cardsRailScrollRef: RefObject<ComponentRef<typeof ScrollView> | null>;
  cloudArtStyle: StylingCloudArtStyle | null;
  cloudCardsRailRef: RefObject<FlatList<PublicStyleCard> | null>;
  cloudCatalog: ReturnType<typeof usePublicStyleCatalog>;
  cloudReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
  effectiveCategoryFilter: StylingPresetFilterId;
  hairCategoryFilter: FemaleHairstyleCategoryId;
  handleClearActiveCategory: () => void;
  handlePickCustomReference: (slot: StylingRefSlot) => Promise<void>;
  hasCustomSlotUpload: boolean;
  hasGuideStrip?: boolean;
  hasRetouchInput: boolean;
  isLiveArtStyleCat: boolean;
  isLiveCloudSlot: boolean;
  isStudioSheet: boolean;
  makeupCategoryFilter: FemaleMakeupCategoryId;
  makeupIntensity: MakeupIntensityId;
  presetCategories: readonly StylingPresetCategorySpec[];
  previewTarget: PreviewTargetState | null;
  propCardsRailRef: RefObject<FlatList<StylingTaxonomyOption> | null>;
  propCategoryFilter: FemalePropCategoryId;
  railMode: ReturnType<typeof resolveStylingRailMode>;
  selectedPresetId: string | undefined;
  selection: Selection;
  setActiveCat: Dispatch<SetStateAction<string | null>>;
  setArtStyleBrowseSeed: Dispatch<SetStateAction<string>>;
  setArtStyleSubcategoryFilter: Dispatch<SetStateAction<string>>;
  setBaseRecipeId: Dispatch<SetStateAction<string | undefined>>;
  setCloudArtStyle: Dispatch<SetStateAction<StylingCloudArtStyle | null>>;
  setCloudBrowseSeeds: Dispatch<SetStateAction<Partial<Record<StylingRefSlot, string>>>>;
  setCloudReferences: Dispatch<SetStateAction<Partial<Record<StylingRefSlot, StylingReferenceInput>>>>;
  setCloudSubcategoryFilters: Dispatch<SetStateAction<Partial<Record<StylingRefSlot, string>>>>;
  setCustomUploads: Dispatch<SetStateAction<StylingCustomUploadMap>>;
  setHairCategoryFilter: Dispatch<SetStateAction<FemaleHairstyleCategoryId>>;
  setLocks: Dispatch<SetStateAction<Record<string, boolean>>>;
  setMakeupCategoryFilter: Dispatch<SetStateAction<FemaleMakeupCategoryId>>;
  setMakeupIntensity: Dispatch<SetStateAction<MakeupIntensityId>>;
  setPresetCategoryFilter: Dispatch<SetStateAction<StylingPresetFilterId>>;
  setPreviewTarget: Dispatch<SetStateAction<PreviewTargetState | null>>;
  setPropCategoryFilter: Dispatch<SetStateAction<FemalePropCategoryId>>;
  setSelectedPresetId: Dispatch<SetStateAction<string | undefined>>;
  setSelection: Dispatch<SetStateAction<Selection>>;
  showToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  stylingBudget: ReturnType<typeof resolveStylingImageBudget>;
  subjects: StylingSubjectDraft[];
  toggleTaxonomyOption: (catId: string, optionId: string, slot?: StylingRefSlot) => void;
  visibleCategoryOptions: readonly StylingTaxonomyOption[];
  visibleCloudCards: readonly PublicStyleCard[];
}

export function StylingOptionRails(p: StylingOptionRailsProps) {
  const {
    accent,
    activeCat,
    activeCatLocked,
    activeCloudSubcategory,
    activeImportedUpload,
    activeMenuSpec,
    activeSlot,
    activeSlotSupported,
    activeSubCategoryData,
    applyPresetSelection,
    artStyleCardsRailRef,
    artStyleCatalog,
    artStyleSubcategoryFilter,
    availablePresets,
    baseRecipeId,
    canClearActiveCat,
    cardsRailScrollRef,
    cloudArtStyle,
    cloudCardsRailRef,
    cloudCatalog,
    cloudReferences,
    customUploads,
    effectiveCategoryFilter,
    hairCategoryFilter,
    handleClearActiveCategory,
    handlePickCustomReference,
    hasCustomSlotUpload,
    hasGuideStrip = false,
    hasRetouchInput,
    isLiveArtStyleCat,
    isLiveCloudSlot,
    isStudioSheet,
    locale,
    makeupCategoryFilter,
    makeupIntensity,
    presetCategories,
    previewTarget,
    propCardsRailRef,
    propCategoryFilter,
    railMode,
    selectedPresetId,
    selection,
    setActiveCat,
    setArtStyleBrowseSeed,
    setArtStyleSubcategoryFilter,
    setBaseRecipeId,
    setCloudArtStyle,
    setCloudBrowseSeeds,
    setCloudReferences,
    setCloudSubcategoryFilters,
    setCustomUploads,
    setHairCategoryFilter,
    setLocks,
    setMakeupCategoryFilter,
    setMakeupIntensity,
    setPresetCategoryFilter,
    setPreviewTarget,
    setPropCategoryFilter,
    setSelectedPresetId,
    setSelection,
    showToast,
    stylingBudget,
    subjects,
    t,
    toggleTaxonomyOption,
    visibleCategoryOptions,
    visibleCloudCards,
  } = p;

  const customUploadRailCard =
    activeMenuSpec && activeSlot && activeSlotSupported && activeImportedUpload
      ? (() => {
          const picked =
            Boolean(customUploads[activeSlot]) &&
            customUploads[activeSlot]?.uri === activeImportedUpload.uri;
          const itemId = String(activeImportedUpload.uri);
          const previewing = Boolean(
            previewTarget?.isCustomUpload &&
              previewTarget.slot === activeSlot &&
              previewTarget.itemId === itemId,
          );
          const activeMenuLabel = getStylingCategoryLabelLocalized(
            activeMenuSpec.id,
            activeMenuSpec.label,
            locale,
          );
          return (
            <Pressable
              key={`custom-upload-${activeSlot}`}
              accessibilityRole="button"
              accessibilityLabel={t('styling.importRefA11y', { label: activeMenuLabel })}
              accessibilityState={{ selected: picked }}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => undefined);
                setPreviewTarget({
                  catId: activeMenuSpec.id,
                  itemId,
                  title: t('styleDock.customLabel', { dim: activeMenuLabel }),
                  imageSource: activeImportedUpload.uri,
                  isContain: true,
                  isCustomUpload: true,
                  slot: activeSlot,
                });
              }}
              style={styles.tplCard}
            >
              <View
                style={[
                  styles.tplThumb,
                  activeSlot === 'makeup' && styles.tplThumbSquare,
                  styles.tplThumbMedia,
                  previewing && styles.tplThumbPreview,
                  picked && { borderColor: accent.primary },
                ]}
              >
                <AmbientMediaImage
                  source={activeImportedUpload.uri}
                  accessibilityLabel=""
                  fit="ambient-contain"
                  contentPosition="center"
                  allowSlightHorizontalCover
                  blurRadius={10}
                />
                {picked ? (
                  <View style={[styles.checkBadge, { backgroundColor: accent.primary }]}>
                    <Check size={12} color={accent.onPrimary} />
                  </View>
                ) : null}
              </View>
              <Text
                style={[styles.tplName, (picked || previewing) && { color: accent.light, fontWeight: '600' }]}
                numberOfLines={1}
              >
                {t('common.importFromAlbum')}
              </Text>
            </Pressable>
          );
        })()
      : null;

  const showOptionTray =
    activeCat !== null &&
    activeMenuSpec !== null &&
    activeMenuSpec.id !== STYLING_RETOUCH_CATEGORY_ID;

  return (
    <>
            {showOptionTray ? (
              <>
                <View style={styles.templateTray}>
                  <View
                    style={[
                      styles.panelHead,
                      activeMenuSpec.id === 'preset' &&
                        presetCategories.length >= 2 &&
                        styles.panelHeadFlushRight,
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('styling.clearDimA11y', {
                        label: getStylingCategoryLabelLocalized(
                          activeMenuSpec.id,
                          activeMenuSpec.label,
                          locale,
                        ),
                      })}
                      accessibilityState={{ disabled: !canClearActiveCat }}
                      disabled={!canClearActiveCat}
                      hitSlop={{ left: 4, right: 4 }}
                      onPress={handleClearActiveCategory}
                      style={({ pressed }) => [
                        styles.clearCatBtn,
                        pressed && canClearActiveCat && styles.miniToolBtnPressed,
                      ]}
                    >
                      <View
                        style={[
                          styles.clearCatPill,
                          !canClearActiveCat && styles.clearCatBtnDisabled,
                        ]}
                      >
                        <RotateCcw
                          size={15}
                          color={canClearActiveCat ? COLORS.textPrimary : COLORS.textSecondary}
                          strokeWidth={2}
                        />
                      </View>
                    </Pressable>

                    {activeMenuSpec.id === 'preset' && presetCategories.length >= 2 ? (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.presetFilterScroll}
                        contentContainerStyle={styles.presetFilterContent}
                      >
                        {presetCategories.map((cat) => {
                          const picked = effectiveCategoryFilter === cat.id;
                          return (
                            <Pressable
                              key={cat.id}
                              accessibilityRole="button"
                              accessibilityState={{ selected: picked }}
                              onPress={() => {
                                void Haptics.selectionAsync().catch(() => undefined);
                                setPresetCategoryFilter(cat.id);
                              }}
                              style={styles.subChip}
                            >
                              <View
                                style={[
                                  styles.subChipPill,
                                  picked && { backgroundColor: accent.container },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.subChipText,
                                    picked && { color: accent.onContainer, fontWeight: '600' },
                                  ]}
                                >
                                  {getStylingPresetCategoryLabelLocalized(cat.id, cat.label, locale)}
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    ) : (
                      <View style={styles.panelTools}>
                        {(isLiveCloudSlot && activeSlot) || isLiveArtStyleCat ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('styling.shuffleBatchA11y')}
                            hitSlop={{ left: 4, right: 4 }}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => undefined);
                              if (isLiveArtStyleCat) {
                                setArtStyleBrowseSeed(createPublicStyleBrowseSeed());
                                artStyleCardsRailRef.current?.scrollToOffset({
                                  offset: 0,
                                  animated: false,
                                });
                                return;
                              }
                              if (activeSlot) {
                                setCloudBrowseSeeds((prev) => ({
                                  ...prev,
                                  [activeSlot]: createPublicStyleBrowseSeed(),
                                }));
                                cloudCardsRailRef.current?.scrollToOffset({
                                  offset: 0,
                                  animated: false,
                                });
                              }
                            }}
                            style={({ pressed }) => [
                              styles.miniToolBtn,
                              pressed && styles.miniToolBtnPressed,
                            ]}
                          >
                            <View style={styles.miniToolPill}>
                              <RefreshCw size={15} color={COLORS.textSecondary} />
                            </View>
                          </Pressable>
                        ) : null}
                        {activeMenuSpec.id !== 'preset' ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={
                              activeCatLocked
                                ? t('styling.unlockItemA11y')
                                : t('styling.lockItemA11y')
                            }
                            accessibilityState={{ selected: activeCatLocked }}
                            hitSlop={{ left: 4, right: 4 }}
                            onPress={() => {
                              const targetCatId = activeMenuSpec.id;
                              setLocks((prev) => ({ ...prev, [targetCatId]: !prev[targetCatId] }));
                            }}
                            style={({ pressed }) => [
                              styles.miniToolBtn,
                              pressed && styles.miniToolBtnPressed,
                            ]}
                          >
                            <View
                              style={[
                                styles.miniToolPill,
                                activeCatLocked && { backgroundColor: accent.container },
                              ]}
                            >
                              {activeCatLocked ? (
                                <Lock size={15} color={accent.primary} />
                              ) : (
                                <Unlock size={15} color={COLORS.textSecondary} />
                              )}
                            </View>
                          </Pressable>
                        ) : null}
                        {activeSlot && activeSlotSupported ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={
                              hasCustomSlotUpload
                                ? t('styling.reuploadRefA11y')
                                : t('styling.uploadRefA11y')
                            }
                            accessibilityState={{ selected: hasCustomSlotUpload }}
                            hitSlop={{ left: 4, right: 4 }}
                            onPress={() => void handlePickCustomReference(activeSlot)}
                            style={({ pressed }) => [
                              styles.miniToolBtn,
                              pressed && styles.miniToolBtnPressed,
                            ]}
                          >
                            <View
                              style={[
                                styles.miniToolPill,
                                hasCustomSlotUpload && { backgroundColor: accent.container },
                              ]}
                            >
                              <Upload
                                size={15}
                                color={hasCustomSlotUpload ? accent.primary : COLORS.textSecondary}
                              />
                            </View>
                          </Pressable>
                        ) : null}
                      </View>
                    )}
                  </View>

                  {activeMenuSpec.id === 'hair' ||
                  (activeMenuSpec.id === 'makeup' && !isLiveCloudSlot) ||
                  (activeMenuSpec.id === 'furniture' && !isLiveCloudSlot) ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.subStrip}
                    >
                      {(activeMenuSpec.id === 'hair'
                        ? FEMALE_HAIRSTYLE_CATEGORIES
                        : activeMenuSpec.id === 'makeup'
                          ? FEMALE_MAKEUP_CATEGORIES
                          : FEMALE_PROP_CATEGORIES
                      ).map((cat) => {
                        const picked =
                          activeMenuSpec.id === 'hair'
                            ? hairCategoryFilter === cat.id
                            : activeMenuSpec.id === 'makeup'
                              ? makeupCategoryFilter === cat.id
                              : propCategoryFilter === cat.id;
                        return (
                          <Pressable
                            key={cat.id}
                            accessibilityRole="button"
                            accessibilityState={{ selected: picked }}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => undefined);
                              if (activeMenuSpec.id === 'hair') {
                                setHairCategoryFilter(cat.id as FemaleHairstyleCategoryId);
                              } else if (activeMenuSpec.id === 'makeup') {
                                setMakeupCategoryFilter(cat.id as FemaleMakeupCategoryId);
                              } else {
                                setPropCategoryFilter(cat.id as FemalePropCategoryId);
                              }
                            }}
                            style={styles.subChip}
                          >
                            <View
                              style={[
                                styles.subChipPill,
                                picked && { backgroundColor: accent.container },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.subChipText,
                                  picked && { color: accent.onContainer, fontWeight: '600' },
                                ]}
                              >
                                {getCloudSubcategoryLabelLocalized(cat.id, cat.labelZh, locale)}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : isLiveArtStyleCat ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.subStrip}
                    >
                      {STYLING_ART_STYLE_SUBCATEGORY_FILTERS.map((cat) => {
                        const picked = artStyleSubcategoryFilter === cat.id;
                        return (
                          <Pressable
                            key={cat.id}
                            accessibilityRole="button"
                            accessibilityState={{ selected: picked }}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => undefined);
                              setArtStyleSubcategoryFilter(cat.id);
                            }}
                            style={styles.subChip}
                          >
                            <View
                              style={[
                                styles.subChipPill,
                                picked && { backgroundColor: accent.container },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.subChipText,
                                  picked && { color: accent.onContainer, fontWeight: '600' },
                                ]}
                              >
                                {getArtStyleSubcategoryLabelLocalized(cat.id, cat.label, locale)}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : isLiveCloudSlot &&
                    activeSlot &&
                    activeSlot !== 'hair' &&
                    STYLING_CLOUD_SUBCATEGORY_FILTERS[activeSlot]?.length ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.subStrip}
                    >
                      {STYLING_CLOUD_SUBCATEGORY_FILTERS[activeSlot]!.map((cat) => {
                        const picked = activeCloudSubcategory === cat.id;
                        return (
                          <Pressable
                            key={cat.id}
                            accessibilityRole="button"
                            accessibilityState={{ selected: picked }}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => undefined);
                              setCloudSubcategoryFilters((prev) => ({
                                ...prev,
                                [activeSlot]: cat.id,
                              }));
                            }}
                            style={styles.subChip}
                          >
                            <View
                              style={[
                                styles.subChipPill,
                                picked && { backgroundColor: accent.container },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.subChipText,
                                  picked && { color: accent.onContainer, fontWeight: '600' },
                                ]}
                              >
                                {getCloudSubcategoryLabelLocalized(cat.id, cat.label, locale)}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : null}

                  {activeMenuSpec.id === 'makeup' &&
                  shouldShowMakeupIntensityControl({
                    hasMakeupSelectionOrRef: Boolean(
                      customUploads.makeup ||
                        cloudReferences.makeup ||
                        selection.makeup?.[0] ||
                        (previewTarget?.catId === 'makeup' && previewTarget.itemId),
                    ),
                    selectedMakeupId:
                      previewTarget?.catId === 'makeup' &&
                      !previewTarget.cloudRef &&
                      !previewTarget.isCustomUpload
                        ? previewTarget.itemId
                        : selection.makeup?.[0],
                    makeupRefAssetId:
                      previewTarget?.catId === 'makeup'
                        ? previewTarget.cloudRef?.template_id
                        : cloudReferences.makeup?.template_id,
                  }) ? (
                    <View
                      style={styles.makeupIntensityBar}
                      accessibilityLabel={t('styling.makeupIntensityA11y')}
                    >
                      <Text style={styles.makeupIntensityLabel}>
                        {t('styling.makeupIntensityLabel')}
                      </Text>
                      <View style={styles.makeupIntensityTrack}>
                        {MAKEUP_INTENSITY_OPTIONS.map((opt) => {
                          const active = makeupIntensity === opt.id;
                          const intensityLabel = getMakeupIntensityLabelLocalized(
                            opt.id,
                            opt.labelZh,
                            locale,
                          );
                          return (
                            <Pressable
                              key={opt.id}
                              accessibilityRole="button"
                              accessibilityLabel={t('styling.makeupIntensityItemA11y', {
                                label: intensityLabel,
                              })}
                              accessibilityState={{ selected: active }}
                              hitSlop={4}
                              onPress={() => {
                                void Haptics.selectionAsync().catch(() => undefined);
                                setMakeupIntensity(opt.id);
                              }}
                              style={styles.makeupIntensityChip}
                            >
                              <View
                                style={[
                                  styles.makeupIntensityPill,
                                  active && { backgroundColor: accent.container },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.makeupIntensityChipText,
                                    active && { color: accent.onContainer, fontWeight: '600' },
                                  ]}
                                >
                                  {intensityLabel}
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ) : null}

                  {activeSubCategoryData ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.subStrip}
                    >
                      {activeSubCategoryData.options.map((opt) => {
                        const picked = selection[activeSubCategoryData.id]?.[0] === opt.id;
                        return (
                          <Pressable
                            key={opt.id}
                            accessibilityRole="button"
                            onPress={() => toggleTaxonomyOption(activeSubCategoryData.id, opt.id)}
                            style={styles.subChip}
                          >
                            <View
                              style={[
                                styles.subChipPill,
                                picked && { backgroundColor: accent.container },
                              ]}
                            >
                              {opt.swatch ? (
                                <View style={[styles.swatchDot, { backgroundColor: opt.swatch }]} />
                              ) : null}
                              <Text
                                style={[
                                  styles.subChipText,
                                  picked && { color: accent.onContainer, fontWeight: '600' },
                                ]}
                              >
                                {getStylingOptionLabelLocalized(
                                  opt.id,
                                  getStylingOptionLabel(opt.id, opt.label_en),
                                  locale,
                                )}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : null}

                  {(() => {
                    const renderTaxonomyOptionCard = (opt: StylingTaxonomyOption) => {
                      const currentCatId = activeMenuSpec.id;
                      const picked = selection[currentCatId]?.[0] === opt.id;
                      const previewing =
                        previewTarget?.catId === currentCatId && previewTarget.itemId === opt.id;
                      const label = getStylingOptionLabelLocalized(
                        opt.id,
                        getStylingOptionLabel(opt.id, opt.label_en),
                        locale,
                      );
                      const builtInImage = resolveBuiltInOptionImage(currentCatId, opt.id);
                      const isPropCard = currentCatId === 'furniture';

                      if (!builtInImage && !opt.swatch) {
                        return (
                          <Pressable
                            key={opt.id}
                            accessibilityRole="button"
                            accessibilityLabel={label}
                            accessibilityState={{ selected: picked }}
                            onPress={() =>
                              toggleTaxonomyOption(currentCatId, opt.id, activeMenuSpec.slot)
                            }
                            style={[styles.subChip, styles.quickTextChip]}
                          >
                            <View
                              style={[
                                styles.subChipPill,
                                picked && { backgroundColor: accent.container },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.subChipText,
                                  picked && { color: accent.onContainer, fontWeight: '600' },
                                ]}
                              >
                                {label}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      }

                      return (
                        <Pressable
                          key={opt.id}
                          accessibilityRole="button"
                          accessibilityLabel={label}
                          accessibilityState={{ selected: picked }}
                          onPress={() => {
                            if (builtInImage) {
                              toggleTaxonomyOption(currentCatId, opt.id, activeMenuSpec.slot);
                              setPreviewTarget(
                                picked
                                  ? null
                                  : {
                                      catId: currentCatId,
                                      itemId: opt.id,
                                      title: label,
                                      imageSource: builtInImage,
                                      isContain: true,
                                      slot: activeMenuSpec.slot,
                                    },
                              );
                            } else {
                              toggleTaxonomyOption(currentCatId, opt.id, activeMenuSpec.slot);
                            }
                          }}
                          style={styles.tplCard}
                        >
                          <View
                            style={[
                              styles.tplThumb,
                              builtInImage ? styles.tplThumbMedia : null,
                              previewing && styles.tplThumbPreview,
                              picked && { borderColor: accent.primary },
                            ]}
                          >
                            {builtInImage ? (
                              <AmbientMediaImage
                                source={builtInImage}
                                accessibilityLabel=""
                                recyclingKey={`${currentCatId}:${opt.id}`}
                                fit={isPropCard ? 'ambient-contain' : 'cover'}
                                contentPosition="center"
                                allowSlightHorizontalCover={false}
                                studioBackgroundColor={
                                  isPropCard ? COLORS.surfaceStudioGrey : undefined
                                }
                                loadingPlaceholder="none"
                                blurRadius={8}
                              />
                            ) : (
                              <View
                                style={[
                                  styles.swatchCardFill,
                                  { backgroundColor: opt.swatch ?? COLORS.surfaceSoft },
                                ]}
                              />
                            )}
                            {picked ? (
                              <View style={[styles.checkBadge, { backgroundColor: accent.primary }]}>
                                <Check size={12} color={accent.onPrimary} />
                              </View>
                            ) : null}
                          </View>
                          <Text
                            style={[
                              styles.tplName,
                              (picked || previewing) && { color: accent.light, fontWeight: '600' },
                            ]}
                            numberOfLines={1}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      );
                    };

                    if (isLiveArtStyleCat) {
                      return (
                        <FlatList<PublicStyleCard>
                          ref={artStyleCardsRailRef}
                          horizontal
                          data={artStyleCatalog.cards}
                          keyExtractor={(card) => card.key}
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.cardsRail}
                          getItemLayout={(_, index) => ({
                            length: 76,
                            offset: 12 + (76 + 8) * index,
                            index,
                          })}
                          onEndReached={() => {
                            if (artStyleCatalog.hasMore && !artStyleCatalog.loadingMore) {
                              void artStyleCatalog.loadMore();
                            }
                          }}
                          onEndReachedThreshold={0.4}
                          initialNumToRender={8}
                          maxToRenderPerBatch={8}
                          windowSize={5}
                          ListEmptyComponent={
                            artStyleCatalog.loading ? (
                              <View style={styles.cloudSkeletonRow}>
                                {[0, 1, 2, 3, 4].map((idx) => (
                                  <View key={idx} style={styles.tplCard}>
                                    <View style={styles.cloudSkeletonThumb} />
                                    <View style={styles.cloudSkeletonLine} />
                                  </View>
                                ))}
                              </View>
                            ) : artStyleCatalog.error ? (
                              <View style={styles.cloudStateBox}>
                                <Text style={styles.cloudStateText}>
                                  {t('styling.stylesLoadFailed')}
                                </Text>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={t('styling.retryStylesA11y')}
                                  onPress={() => artStyleCatalog.refresh()}
                                  style={styles.cloudRetryBtn}
                                >
                                  <RotateCcw size={13} color={COLORS.textPrimary} />
                                  <Text style={styles.cloudRetryText}>{t('common.retry')}</Text>
                                </Pressable>
                              </View>
                            ) : (
                              <View style={styles.cloudStateBox}>
                                <Text style={styles.cloudStateText}>
                                  {t('styling.stylesEmpty')}
                                </Text>
                              </View>
                            )
                          }
                          ListFooterComponent={
                            artStyleCatalog.loadingMore ? (
                              <View style={styles.cloudFooterLoader}>
                                <ActivityIndicator size="small" color={COLORS.textSecondary} />
                              </View>
                            ) : undefined
                          }
                          renderItem={({ item: card, index }) => {
                            const variantKey = card.variant ?? card.asset.defaultVariant;
                            const cardRefKey = publicStyleReferenceKey({
                              asset_id: card.asset.id,
                              revision: card.asset.revision,
                              variant: variantKey,
                              usage: 'style',
                            });
                            const picked = cloudArtStyle?.key === cardRefKey;
                            const previewing =
                              previewTarget?.catId === 'style' &&
                              !previewTarget.slot &&
                              previewTarget.itemId === cardRefKey;
                            const thumbSource =
                              card.asset.imageUrl ??
                              card.asset.variants.find((v) => v.key === variantKey)?.imageUrl ??
                              card.asset.variants[0]?.imageUrl;
                            return (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={card.title}
                                accessibilityState={{ selected: picked }}
                                onPress={() => {
                                  const target = buildArtStylePreviewTarget(card);
                                  if (!target) {
                                    console.warn('[StylingWorkbench] build art style preview target failed', {
                                      assetId: card.asset.id,
                                      variant: card.variant ?? card.asset.defaultVariant,
                                    });
                                    showToast(t('styling.cloudAssetUnavailable'), 'error');
                                    return;
                                  }
                                  void Haptics.selectionAsync().catch(() => undefined);
                                  setSelectedPresetId(undefined);
                                  if (picked) {
                                    setCloudArtStyle(null);
                                    if (
                                      !hasAnyStylingDraftSelection({
                                        selection,
                                        references: cloudReferences,
                                        customUploads,
                                        cloudArtStyle: null,
                                      })
                                    ) {
                                      setBaseRecipeId(undefined);
                                    }
                                    setPreviewTarget(null);
                                    return;
                                  }
                                  if (target.artStyle) {
                                    setSelection((prev) => {
                                      if (!prev.style) return prev;
                                      const next = { ...prev };
                                      delete next.style;
                                      return next;
                                    });
                                    setCloudArtStyle(target.artStyle);
                                  }
                                  setPreviewTarget(target);
                                }}
                                style={styles.tplCard}
                              >
                                <View
                                  style={[
                                    styles.tplThumb,
                                    styles.tplThumbMedia,
                                    previewing && styles.tplThumbPreview,
                                    picked && { borderColor: accent.primary },
                                  ]}
                                >
                                  {thumbSource ? (
                                    <AmbientMediaImage
                                      source={thumbSource}
                                      accessibilityLabel=""
                                      recyclingKey={cardRefKey}
                                      fit="cover"
                                      contentPosition="top"
                                      cachePolicy="memory-disk"
                                      priority={index < 6 ? 'high' : 'normal'}
                                      blurRadius={8}
                                    />
                                  ) : null}
                                  {picked ? (
                                    <View
                                      style={[
                                        styles.checkBadge,
                                        { backgroundColor: accent.primary },
                                      ]}
                                    >
                                      <Check size={12} color={accent.onPrimary} />
                                    </View>
                                  ) : null}
                                </View>
                                <Text
                                  style={[
                                    styles.tplName,
                                    (picked || previewing) && {
                                      color: accent.light,
                                      fontWeight: '600',
                                    },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {card.title}
                                </Text>
                              </Pressable>
                            );
                          }}
                        />
                      );
                    }

                    if (isLiveCloudSlot && activeSlot) {
                      if (
                        activeSlot === 'makeup' &&
                        cloudCatalog.hasLoadedInitial &&
                        !cloudCatalog.error &&
                        visibleCloudCards.length === 0
                      ) {
                        return (
                          <ScrollView
                            ref={cardsRailScrollRef}
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.cardsRail}
                          >
                            {customUploadRailCard}
                            {visibleCategoryOptions.map((opt) => renderTaxonomyOptionCard(opt))}
                          </ScrollView>
                        );
                      }
                      const activeCatId = activeMenuSpec.id;
                      const activeSlotRef = cloudReferences[activeSlot];
                      const activeRefKey =
                        activeSlotRef?.template_id && activeSlotRef?.revision
                          ? `${activeSlotRef.template_id}@${activeSlotRef.revision}/${activeSlotRef.variant ?? ''}`
                          : '';
                      const isContainSlot = CLOUD_CONTAIN_SLOTS.has(activeSlot);
                      return (
                        <FlatList<PublicStyleCard>
                          ref={cloudCardsRailRef}
                          horizontal
                          data={visibleCloudCards}
                          keyExtractor={(card) => card.key}
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.cardsRail}
                          ListHeaderComponent={customUploadRailCard ?? undefined}
                          onEndReached={() => {
                            if (cloudCatalog.hasMore && !cloudCatalog.loadingMore) {
                              void cloudCatalog.loadMore();
                            }
                          }}
                          onEndReachedThreshold={0.4}
                          initialNumToRender={8}
                          maxToRenderPerBatch={8}
                          windowSize={5}
                          ListEmptyComponent={
                            cloudCatalog.loading ? (
                              <View style={styles.cloudSkeletonRow}>
                                {[0, 1, 2, 3, 4].map((idx) => (
                                  <View key={idx} style={styles.tplCard}>
                                    <View
                                      style={[
                                        styles.cloudSkeletonThumb,
                                        activeSlot === 'makeup' && styles.cloudSkeletonThumbSquare,
                                      ]}
                                    />
                                    <View style={styles.cloudSkeletonLine} />
                                  </View>
                                ))}
                              </View>
                            ) : cloudCatalog.error ? (
                              <View style={styles.cloudStateBox}>
                                <Text style={styles.cloudStateText}>
                                  {t('styling.assetsLoadFailed')}
                                </Text>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={t('styling.retryAssetsA11y')}
                                  onPress={() => cloudCatalog.refresh()}
                                  style={styles.cloudRetryBtn}
                                >
                                  <RotateCcw size={13} color={COLORS.textPrimary} />
                                  <Text style={styles.cloudRetryText}>{t('common.retry')}</Text>
                                </Pressable>
                              </View>
                            ) : (
                              <View style={styles.cloudStateBox}>
                                <Text style={styles.cloudStateText}>
                                  {t('styling.assetsEmpty')}
                                </Text>
                              </View>
                            )
                          }
                          ListFooterComponent={
                            cloudCatalog.loadingMore ? (
                              <View style={styles.cloudFooterLoader}>
                                <ActivityIndicator size="small" color={COLORS.textSecondary} />
                              </View>
                            ) : undefined
                          }
                          renderItem={({ item: card, index }) => {
                            const variantKey = card.variant ?? card.asset.defaultVariant;
                            const cardRefKey = publicStyleReferenceKey({
                              asset_id: card.asset.id,
                              revision: card.asset.revision,
                              variant: variantKey,
                              usage: activeSlot,
                            });
                            const picked = activeRefKey === cardRefKey;
                            const previewing =
                              previewTarget?.catId === activeCatId &&
                              previewTarget.itemId === cardRefKey;
                            const thumbSource =
                              card.asset.imageUrl ??
                              card.asset.variants.find((v) => v.key === variantKey)?.imageUrl ??
                              card.asset.variants[0]?.imageUrl;
                            return (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={card.title}
                                accessibilityState={{ selected: picked }}
                                onPress={() => {
                                  const target = buildCloudPreviewTarget(
                                    card,
                                    activeSlot,
                                    activeCatId,
                                  );
                                  if (!target || !target.cloudRef) {
                                    showToast(t('styling.cloudAssetUnavailable'), 'error');
                                    return;
                                  }
                                  void Haptics.selectionAsync().catch(() => undefined);
                                  setSelectedPresetId(undefined);
                                  if (picked) {
                                    const nextRefs = { ...cloudReferences };
                                    delete nextRefs[activeSlot];
                                    setCloudReferences(nextRefs);
                                    if (
                                      !hasAnyStylingDraftSelection({
                                        selection,
                                        references: nextRefs,
                                        customUploads,
                                        cloudArtStyle,
                                      })
                                    ) {
                                      setBaseRecipeId(undefined);
                                    }
                                    setPreviewTarget(null);
                                    return;
                                  }
                                  const currentRefCount = countDistinctActiveVisualRefs(
                                    customUploads,
                                    cloudReferences,
                                    isStudioSheet,
                                  );
                                  const nextRefCount = countDistinctActiveVisualRefs(
                                    customUploads,
                                    { ...cloudReferences, [activeSlot]: target.cloudRef },
                                    isStudioSheet,
                                  );
                                  if (
                                    nextRefCount > currentRefCount &&
                                    subjects.length + nextRefCount > stylingBudget.maxTotalImages
                                  ) {
                                    showToast(
                                      t('styling.totalLimitToast', { max: stylingBudget.maxTotalImages }),
                                      'info',
                                    );
                                    return;
                                  }
                                  const nextDraft = applyCloudReferenceToDraft({
                                    catId: activeCatId,
                                    slot: activeSlot,
                                    reference: target.cloudRef,
                                    prevSelection: selection,
                                    prevReferences: cloudReferences,
                                    prevCustomUploads: customUploads,
                                  });
                                  setSelection(nextDraft.selection);
                                  setCloudReferences(nextDraft.references);
                                  setCustomUploads(nextDraft.customUploads);
                                  setPreviewTarget(target);
                                }}
                                style={styles.tplCard}
                              >
                                <View
                                  style={[
                                    styles.tplThumb,
                                    activeSlot === 'makeup' && styles.tplThumbSquare,
                                    styles.tplThumbMedia,
                                    previewing && styles.tplThumbPreview,
                                    picked && { borderColor: accent.primary },
                                  ]}
                                >
                                  {thumbSource ? (
                                    <AmbientMediaImage
                                      source={thumbSource}
                                      accessibilityLabel=""
                                      recyclingKey={cardRefKey}
                                      fit={isContainSlot ? 'ambient-contain' : 'cover'}
                                      contentPosition={
                                        isContainSlot || activeSlot === 'makeup' ? 'center' : 'top'
                                      }
                                      allowSlightHorizontalCover={false}
                                      studioBackgroundColor={
                                        isContainSlot ? COLORS.surfaceStudioGrey : undefined
                                      }
                                      cachePolicy="memory-disk"
                                      priority={index < 6 ? 'high' : 'normal'}
                                      blurRadius={8}
                                    />
                                  ) : null}
                                  {picked ? (
                                    <View
                                      style={[
                                        styles.checkBadge,
                                        { backgroundColor: accent.primary },
                                      ]}
                                    >
                                      <Check size={12} color={accent.onPrimary} />
                                    </View>
                                  ) : null}
                                </View>
                                <Text
                                  style={[
                                    styles.tplName,
                                    (picked || previewing) && {
                                      color: accent.light,
                                      fontWeight: '600',
                                    },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {card.title}
                                </Text>
                              </Pressable>
                            );
                          }}
                        />
                      );
                    }

                    if (railMode === 'taxonomy_options' && activeMenuSpec.id === 'furniture') {
                      return (
                        <FlatList<StylingTaxonomyOption>
                          ref={propCardsRailRef}
                          horizontal
                          data={visibleCategoryOptions}
                          keyExtractor={(opt) => opt.id}
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.cardsRail}
                          ListHeaderComponent={customUploadRailCard ?? undefined}
                          initialNumToRender={8}
                          maxToRenderPerBatch={8}
                          windowSize={5}
                          renderItem={({ item: opt }) => renderTaxonomyOptionCard(opt)}
                        />
                      );
                    }

                    return (
                      <ScrollView
                        ref={cardsRailScrollRef}
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.cardsRail}
                      >
                        {customUploadRailCard}
                        {railMode === 'preset'
                          ? availablePresets.map((preset) => {
                              const picked = selectedPresetId === preset.id;
                              const previewing =
                                previewTarget?.catId === 'preset' &&
                                previewTarget.itemId === preset.id;
                              const presetAsset = MEDIA_ASSETS[preset.previewAssetKey] as number;
                              return (
                                <Pressable
                                  key={preset.id}
                                  accessibilityRole="button"
                                  onPress={() => {
                                    if (picked) {
                                      void Haptics.selectionAsync().catch(() => undefined);
                                      setSelectedPresetId(undefined);
                                      setBaseRecipeId(undefined);
                                      setSelection({});
                                      setCloudReferences({});
                                      setCustomUploads({});
                                      setPreviewTarget(null);
                                      return;
                                    }
                                    applyPresetSelection(preset.id);
                                    setPreviewTarget(buildPresetPreviewTarget(preset.id, locale));
                                  }}
                                  style={styles.tplCard}
                                >
                                  <View
                                    style={[
                                      styles.tplThumb,
                                      previewing && styles.tplThumbPreview,
                                      picked && { borderColor: accent.primary },
                                    ]}
                                  >
                                    <Image
                                      source={presetAsset}
                                      accessibilityLabel=""
                                      style={StyleSheet.absoluteFill}
                                      contentFit="cover"
                                      contentPosition="top"
                                      cachePolicy="disk"
                                      enforceEarlyResizing
                                      recyclingKey={preset.id}
                                    />
                                    {picked ? (
                                      <View style={[styles.checkBadge, { backgroundColor: accent.primary }]}>
                                        <Check size={12} color={accent.onPrimary} />
                                      </View>
                                    ) : null}
                                  </View>
                                  <Text
                                    style={[
                                      styles.tplName,
                                      picked && { color: accent.light, fontWeight: '600' },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {getStylingPresetLabelLocalized(preset.id, preset.label, locale)}
                                  </Text>
                                </Pressable>
                              );
                            })
                          : visibleCategoryOptions.map((opt) => renderTaxonomyOptionCard(opt))}
                      </ScrollView>
                    );
                  })()}
                </View>
                <View style={styles.dockHairline} />
              </>
            ) : null}

            <View
              style={[
                styles.catMenuBar,
                !showOptionTray && !hasGuideStrip && styles.catMenuBarCollapsed,
              ]}
            >
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.catMenuRail}
              >
                {STYLING_MENU_CATEGORIES.filter(
                  (cat) => !isStudioSheet || cat.id === 'preset' || isCategoryAllowedInThreeView(cat.id),
                ).map((cat) => {
                  const active = activeCat === cat.id;
                  const hasPick = hasStylingCategorySelection({
                    catId: cat.id,
                    slot: cat.slot,
                    subCategoryId: cat.subCategoryId,
                    selectedPresetId,
                    baseRecipeId,
                    retouchHasDraft: hasRetouchInput,
                    selection,
                    references: cloudReferences,
                    customUploads,
                    cloudArtStyle,
                  });
                  return (
                    <Pressable
                      key={cat.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => undefined);
                        if (activeCat === cat.id) {
                          if (cat.id === STYLING_RETOUCH_CATEGORY_ID) {
                            Keyboard.dismiss();
                          }
                          setActiveCat(null);
                          return;
                        }
                        if (cat.id !== STYLING_RETOUCH_CATEGORY_ID) {
                          Keyboard.dismiss();
                        }
                        setActiveCat(cat.id);
                        setPreviewTarget(
                          cat.id === 'preset'
                            ? buildPresetPreviewTarget(selectedPresetId, locale)
                            : null,
                        );
                      }}
                      style={[styles.catMenuItem, active && styles.catMenuItemActive]}
                    >
                      {renderCategoryIcon(cat.id, active)}
                      <Text style={[styles.catMenuLabel, active && styles.catMenuLabelActive]}>
                        {getStylingCategoryLabelLocalized(cat.id, cat.label, locale)}
                      </Text>
                      {hasPick && cat.id !== 'preset' ? (
                        <View style={[styles.catDot, { backgroundColor: accent.primary }]} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
    </>
  );
}
