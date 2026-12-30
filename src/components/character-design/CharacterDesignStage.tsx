import { Image } from 'expo-image';
import {
  ChevronRight,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import {
  getCharacterDesignOverviewAsset,
  isCharacterDesignBundledSource,
  resolveCharacterDesignMediaSource,
} from '@/assets/character-design-media';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { SpringPressable } from '@/components/ui/SpringPressable';
import type { AppLocale } from '@/domain/influencer/app-edition';
import {
  CN_CHARACTER_CLOUD_SLOTS,
  getCnCharacterCategoryThumbRatio,
  type CharacterDesignCloudRef,
  type CnCharacterCloudSlot,
} from '@/domain/influencer/character-design-cn';
import {
  getCharacterCategoryLabel,
  getCharacterOptionLabel,
  type CharacterDesignCategory,
  type CharacterDesignOption,
  type CharacterDesignTaxonomy,
} from '@/domain/influencer/character-design-taxonomy';
import {
  computeCharacterOverviewBoardSize,
  type CharacterOverviewSize,
} from '@/domain/influencer/character-design-layout';
import type { CharacterDesignDraftState } from '@/domain/influencer/character-design-state';
import type { InfluencerTask } from '@/domain/influencer/types';
import { formatActiveTaskStatusLabel } from '@/domain/influencer/work-preview';
import type { useT } from '@/i18n';
import { COLORS } from '@/theme/tokens';
import type { useThemeAccent } from '@/theme/use-theme-accent';
import { resolveCnLocalCharacterOptionImage } from './CharacterDesignHelpers';
import { characterDesignStyles as styles } from './styles';

const PIP_SCRIM_STOPS = [
  { offset: '0%', color: COLORS.bgApp, opacity: 0 },
  { offset: '55%', color: COLORS.bgApp, opacity: 0.36 },
  { offset: '100%', color: COLORS.bgApp, opacity: 0.72 },
] as const;

export interface SelectedTraitEntry {
  cat: CharacterDesignCategory;
  opt: CharacterDesignOption;
}

export type CharacterDesignPreviewTarget =
  | { kind: 'option'; catId: string; optId: string }
  | { kind: 'cloud'; ref: CharacterDesignCloudRef };

export interface CharacterDesignStageProps {
  accent: ReturnType<typeof useThemeAccent>;
  t: ReturnType<typeof useT>;
  locale: AppLocale;
  apiBaseUrl: string;
  isCnDomestic: boolean;
  draft: CharacterDesignDraftState;
  taxonomy: CharacterDesignTaxonomy;
  firstCategoryId: string;
  selectedEntries: SelectedTraitEntry[];
  previewTarget: CharacterDesignPreviewTarget | null;
  previewCategory: CharacterDesignCategory | null;
  previewOption: CharacterDesignOption | null;
  isResultMode: boolean;
  resultView: 'single' | 'multiview';
  activeTask: InfluencerTask | null;
  isGenerating: boolean;
  isFailed: boolean;
  multiviewRunning: boolean;
  onClosePreview: () => void;
  onTogglePreviewOption: (catId: string, optId: string) => void;
  onTogglePreviewCloudRef: (ref: CharacterDesignCloudRef) => void;
  onOpenPhotoSheet: () => void;
  onRemoveRefPhoto: () => void;
  onRandomize: () => void;
  onOpenPresets: () => void;
  onResetAll: () => void;
  onJumpCategory: (catId: string) => void;
  onOpenSummary: () => void;
  onRetryGenerate: () => void;
  onBackToEdit: () => void;
  onGenerateMultiview: () => void;
}

export function CharacterDesignStage(props: CharacterDesignStageProps) {
  const {
    accent,
    t,
    locale,
    isCnDomestic,
    draft,
    taxonomy,
    firstCategoryId,
    selectedEntries,
    previewTarget,
    previewCategory,
    previewOption,
    isResultMode,
    resultView,
    activeTask,
    isGenerating,
    isFailed,
    multiviewRunning,
    onClosePreview,
    onTogglePreviewOption,
    onTogglePreviewCloudRef,
    onOpenPhotoSheet,
    onRemoveRefPhoto,
    onRandomize,
    onOpenPresets,
    onResetAll,
    onJumpCategory,
    onOpenSummary,
    onRetryGenerate,
    onBackToEdit,
    onGenerateMultiview,
  } = props;

  const [overviewSlotSize, setOverviewSlotSize] = useState<CharacterOverviewSize>({
    width: 0,
    height: 0,
  });
  const handleOverviewSlotLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    setOverviewSlotSize((curr) =>
      curr.width === nextWidth && curr.height === nextHeight
        ? curr
        : { width: nextWidth, height: nextHeight },
    );
  }, []);

  if (isResultMode && activeTask) {
    if (resultView === 'multiview') {
      if (activeTask.multiview_uri) {
        return (
          <View key="stage-result-multiview-ready" style={styles.stageArea}>
            <AmbientMediaImage
              source={activeTask.multiview_uri}
              fit="ambient-contain"
              contentPosition="center"
              blurRadius={16}
            />
          </View>
        );
      }
      return (
        <View key="stage-result-multiview-empty" style={styles.stageArea}>
          <View style={styles.multiviewEmptyWrap}>
            {multiviewRunning ? (
              <>
                <ActivityIndicator size="small" color={accent.primary} />
                <Text style={styles.multiviewEmptyText}>{t('charDesign.multiviewRunning')}</Text>
              </>
            ) : (
              <>
                <Text style={styles.multiviewEmptyText}>{t('charDesign.multiviewEmpty')}</Text>
                <InkButton
                  label={t('charDesign.generateMultiview')}
                  onPress={onGenerateMultiview}
                />
              </>
            )}
          </View>
        </View>
      );
    }

    const portraitSource =
      activeTask.image_uri ??
      draft.refPhoto?.uri ??
      (draft.tier === 'cats' ? (MEDIA_ASSETS.starmiroPetCat as number) : (MEDIA_ASSETS.starmiroModelBase as number));

    return (
      <View key="stage-result-single" style={styles.stageArea}>
        <AmbientMediaImage
          source={portraitSource}
          fit="ambient-contain"
          contentPosition="center"
          blurRadius={16}
          priority="high"
        />
        <View pointerEvents="box-none" style={styles.stageActionRail}>
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('charDesign.backToEdit')}
            haptic
            onPress={onBackToEdit}
            style={styles.railIconShell}
          >
            <GlassSurface variant="clear" interactive style={styles.railIconBtn}>
              <RotateCcw size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
            </GlassSurface>
          </SpringPressable>
        </View>
      </View>
    );
  }

  if (previewTarget?.kind === 'cloud') {
    const cloudRef = previewTarget.ref;
    const pickedRef = draft.cloudRefs?.[cloudRef.slot];
    const isPicked = Boolean(pickedRef && pickedRef.assetId === cloudRef.assetId);
    const isContain = cloudRef.slot === 'costume' || cloudRef.slot === 'accessory';
    const hasPlaceholder = Boolean(cloudRef.thumbUrl && cloudRef.thumbUrl !== cloudRef.imageUrl);

    return (
      <View key="stage-preview-cloud" style={styles.stageArea}>
        <View key="preview-cloud-wrap" style={styles.previewStageWrap}>
          <View key="preview-cloud-media" style={styles.previewMediaBox}>
            <AmbientMediaImage
              source={cloudRef.imageUrl}
              {...(hasPlaceholder ? { placeholderSource: cloudRef.thumbUrl } : {})}
              accessibilityLabel={cloudRef.title}
              fit={isContain ? 'ambient-contain' : 'cover'}
              contentPosition={isContain ? 'center' : 'top'}
              allowSlightHorizontalCover={cloudRef.slot === 'costume'}
              blurRadius={12}
              loadingPlaceholder={hasPlaceholder || typeof cloudRef.imageUrl === 'number' ? 'none' : 'shimmer'}
              transition={typeof cloudRef.imageUrl === 'number' ? 0 : 120}
              priority="high"
            />
            <View pointerEvents="none" style={styles.previewMediaEdge} />
          </View>
        </View>

        <View pointerEvents="box-none" style={styles.stageTopLeft}>
          {draft.refPhoto ? (
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={t('charDesign.backToRefA11y')}
              haptic
              onPress={onClosePreview}
              style={styles.pipBtn}
            >
              <Image
                source={draft.refPhoto.uri}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition="top"
                cachePolicy="disk"
              />
              <View pointerEvents="none" style={styles.pipLabelWrap}>
                <GradientScrim stops={PIP_SCRIM_STOPS} />
                <Text style={styles.pipLabelText}>{t('charDesign.originalShort')}</Text>
              </View>
            </SpringPressable>
          ) : (
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={t('charDesign.closePreviewA11y')}
              haptic
              onPress={onClosePreview}
              style={styles.railIconShell}
            >
              <GlassSurface variant="clear" interactive style={styles.railIconBtn}>
                <X size={20} color={COLORS.textPrimary} strokeWidth={2} />
              </GlassSurface>
            </SpringPressable>
          )}
        </View>

        <GlassSurface variant="floating" style={styles.previewFooter}>
          <View style={styles.previewMeta}>
            <Text style={styles.previewTitle} numberOfLines={1}>
              {cloudRef.title}
            </Text>
          </View>
          <SpringPressable
            accessibilityRole="button"
            accessibilityState={{ selected: isPicked }}
            haptic
            onPress={() => onTogglePreviewCloudRef(cloudRef)}
            style={[
              styles.previewPickBtn,
              isPicked && { backgroundColor: accent.primary },
            ]}
          >
            <Text
              style={[
                styles.previewPickBtnText,
                isPicked && { color: accent.onPrimary },
              ]}
            >
              {isPicked ? t('charDesign.cancelOption') : t('charDesign.useOption')}
            </Text>
          </SpringPressable>
        </GlassSurface>
      </View>
    );
  }

  if (previewTarget?.kind === 'option' && previewCategory && previewOption) {
    const localPreviewSource = isCnDomestic
      ? resolveCnLocalCharacterOptionImage(previewCategory.id, previewOption.id)
      : undefined;
    const previewSource =
      localPreviewSource ??
      (previewOption.imageUrl
        ? resolveCharacterDesignMediaSource(previewOption.imageUrl) ?? previewOption.imageUrl
        : undefined);

    if (previewSource) {
      const pickedArr = draft.selection[previewCategory.id] ?? [];
      const isPicked = pickedArr.includes(previewOption.id);
      const countLabel =
        previewCategory.max > 1 ? `${pickedArr.length}/${previewCategory.max}` : '';
      const previewBundled =
        typeof previewSource === 'number' || isCharacterDesignBundledSource(previewSource);
      const isSquarePreview =
        isCnDomestic &&
        getCnCharacterCategoryThumbRatio(previewCategory.id) === 'square';

      return (
        <View key="stage-preview-option" style={styles.stageArea}>
          <View key="preview-option-wrap" style={styles.previewStageWrap}>
            <View
              key="preview-option-media"
              style={
                isSquarePreview
                  ? styles.previewMediaBoxSquare
                  : styles.previewMediaBox
              }
            >
              <AmbientMediaImage
                source={previewSource}
                accessibilityLabel={getCharacterOptionLabel(previewOption, locale)}
                fit={localPreviewSource ? 'cover' : 'ambient-contain'}
                contentPosition="center"
                blurRadius={12}
                loadingPlaceholder={previewBundled ? 'none' : 'shimmer'}
                transition={previewBundled ? 0 : 120}
                priority="high"
              />
              <View pointerEvents="none" style={styles.previewMediaEdge} />
              {isCnDomestic && previewOption.swatch ? (
                <View pointerEvents="none" style={styles.colorDotShellLg}>
                  <View
                    style={[
                      styles.colorDotFill,
                      { backgroundColor: previewOption.swatch },
                    ]}
                  />
                </View>
              ) : null}
            </View>
          </View>

          <View pointerEvents="box-none" style={styles.stageTopLeft}>
            {draft.refPhoto ? (
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={t('charDesign.backToRefA11y')}
                haptic
                onPress={onClosePreview}
                style={styles.pipBtn}
              >
                <Image
                  source={draft.refPhoto.uri}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  contentPosition="top"
                  cachePolicy="disk"
                />
                <View pointerEvents="none" style={styles.pipLabelWrap}>
                  <GradientScrim stops={PIP_SCRIM_STOPS} />
                  <Text style={styles.pipLabelText}>{t('charDesign.originalShort')}</Text>
                </View>
              </SpringPressable>
            ) : (
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={t('charDesign.closePreviewA11y')}
                haptic
                onPress={onClosePreview}
                style={styles.railIconShell}
              >
                <GlassSurface variant="clear" interactive style={styles.railIconBtn}>
                  <X size={20} color={COLORS.textPrimary} strokeWidth={2} />
                </GlassSurface>
              </SpringPressable>
            )}
          </View>

          <GlassSurface variant="floating" style={styles.previewFooter}>
            <View style={styles.previewMeta}>
              <Text style={styles.previewTitle} numberOfLines={1}>
                {getCharacterOptionLabel(previewOption, locale)}
              </Text>
              {countLabel ? <Text style={styles.previewCount}>{countLabel}</Text> : null}
            </View>
            <SpringPressable
              accessibilityRole="button"
              accessibilityState={{ selected: isPicked }}
              haptic
              onPress={() => onTogglePreviewOption(previewCategory.id, previewOption.id)}
              style={[
                styles.previewPickBtn,
                isPicked && { backgroundColor: accent.primary },
              ]}
            >
              <Text
                style={[
                  styles.previewPickBtnText,
                  isPicked && { color: accent.onPrimary },
                ]}
              >
                {isPicked ? t('charDesign.cancelOption') : t('charDesign.useOption')}
              </Text>
            </SpringPressable>
          </GlassSurface>
        </View>
      );
    }
  }

  const isCatTier = !isCnDomestic && draft.tier === 'cats';
  const overviewSource = isCnDomestic
    ? (MEDIA_ASSETS.starmiroModelBase as number)
    : isCatTier
      ? (MEDIA_ASSETS.starmiroPetCat as number)
      : getCharacterDesignOverviewAsset();

  const activeCloudEntries: { slot: CnCharacterCloudSlot; ref: CharacterDesignCloudRef }[] = [];
  if (isCnDomestic && draft.cloudRefs) {
    for (const slot of CN_CHARACTER_CLOUD_SLOTS) {
      const ref = draft.cloudRefs[slot];
      if (ref) activeCloudEntries.push({ slot, ref });
    }
  }

  const visualPicks: {
    key: string;
    catId: string;
    a11yLabel: string;
    source: string | number;
    isContain: boolean;
    contentPosition: 'top' | 'center';
    isSquare?: boolean;
    swatch?: string;
  }[] = [];

  for (const entry of activeCloudEntries) {
    const cat = taxonomy.categories.find((c) => c.id === entry.slot);
    const isContain = entry.slot === 'costume' || entry.slot === 'accessory';
    visualPicks.push({
      key: `cloud:${entry.slot}:${entry.ref.assetId}`,
      catId: entry.slot,
      a11yLabel: t('charDesign.editTraitA11y', {
        cat: cat ? getCharacterCategoryLabel(cat, locale) : entry.slot,
        val: entry.ref.title,
      }),
      source: entry.ref.thumbUrl ?? entry.ref.imageUrl,
      isContain,
      contentPosition: isContain ? 'center' : 'top',
    });
  }
  for (const item of selectedEntries) {
    if (visualPicks.length >= 5) break;
    if (item.cat.id === 'gender' || item.cat.id === 'ethnicity_origin_base') continue;
    const localSrc = isCnDomestic
      ? resolveCnLocalCharacterOptionImage(item.cat.id, item.opt.id)
      : undefined;
    const pickSource =
      localSrc ??
      (item.opt.imageUrl
        ? resolveCharacterDesignMediaSource(item.opt.imageUrl) ?? item.opt.imageUrl
        : undefined);
    if (!pickSource) continue;
    visualPicks.push({
      key: `${item.cat.id}:${item.opt.id}`,
      catId: item.cat.id,
      a11yLabel: t('charDesign.editTraitA11y', {
        cat: getCharacterCategoryLabel(item.cat, locale),
        val: getCharacterOptionLabel(item.opt, locale),
      }),
      source: pickSource,
      isContain: false,
      contentPosition: localSrc ? 'center' : 'top',
      isSquare:
        isCnDomestic && getCnCharacterCategoryThumbRatio(item.cat.id) === 'square',
      ...(isCnDomestic && item.opt.swatch ? { swatch: item.opt.swatch } : {}),
    });
  }

  const totalSelectedCount = selectedEntries.length + activeCloudEntries.length;
  const hasAnything =
    totalSelectedCount > 0 ||
    Boolean(draft.refPhoto) ||
    Object.keys(draft.locks).length > 0;
  const progressValue = Math.max(0, Math.min(100, Math.round(activeTask?.progress ?? 0)));
  const isReconciling = Boolean(activeTask && activeTask.status === 'reconciling');
  const generatingTitle = activeTask
    ? formatActiveTaskStatusLabel(activeTask, { locale })
    : t('charDesign.generatingProgress', { progress: progressValue });
  const isPortraitOverview = isCnDomestic || isCatTier;
  const overviewBoardSize = computeCharacterOverviewBoardSize({
    slotWidth: overviewSlotSize.width,
    slotHeight: overviewSlotSize.height,
    orientation: isPortraitOverview ? 'portrait' : 'landscape',
  });
  const hasMeasuredBoard = overviewBoardSize.width > 0 && overviewBoardSize.height > 0;
  const picksRowNode =
    visualPicks.length > 0 ? (
      <View style={styles.overviewPicksRow}>
        {visualPicks.slice(0, 5).map((item) => {
          const pickBundled =
            typeof item.source === 'number' || isCharacterDesignBundledSource(item.source);
          return (
            <SpringPressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={item.a11yLabel}
              haptic
              onPress={() => onJumpCategory(item.catId)}
              style={item.isSquare ? styles.miniPickCardSquare : styles.miniPickCard}
            >
              <AmbientMediaImage
                source={item.source}
                fit={item.isContain ? 'ambient-contain' : 'cover'}
                contentPosition={item.contentPosition}
                allowSlightHorizontalCover={item.catId === 'costume'}
                blurRadius={8}
                loadingPlaceholder={pickBundled ? 'none' : 'shimmer'}
                transition={pickBundled ? 0 : 120}
                priority="high"
              />
              <View pointerEvents="none" style={styles.miniPickEdge} />
              {item.swatch ? (
                <View pointerEvents="none" style={styles.colorDotShellXs}>
                  <View
                    style={[styles.colorDotFill, { backgroundColor: item.swatch }]}
                  />
                </View>
              ) : null}
            </SpringPressable>
          );
        })}
      </View>
    ) : null;

  return (
    <View key="stage-overview" style={styles.stageArea}>
      {draft.refPhoto ? (
        <Image
          key="overview-ref-photo"
          source={draft.refPhoto.uri}
          accessibilityLabel={t('charDesign.refThumbLabel')}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition="top"
          cachePolicy="disk"
        />
      ) : isPortraitOverview ? (
        <View key="overview-portrait" style={styles.overviewCanvasPortrait}>
          <View
            key="overview-board-slot-portrait"
            style={styles.overviewBoardSlot}
            onLayout={handleOverviewSlotLayout}
          >
            <View style={styles.overviewBoardAnchor}>
              {hasMeasuredBoard ? (
                <View style={[styles.overviewBoardPortrait, overviewBoardSize]}>
                  <AmbientMediaImage
                    source={overviewSource}
                    accessibilityLabel={t('charDesign.title')}
                    fit="cover"
                    contentPosition="top"
                    loadingPlaceholder="none"
                    transition={0}
                    priority="high"
                  />
                  <View pointerEvents="none" style={styles.overviewBoardEdge} />
                </View>
              ) : null}
            </View>
          </View>
          {picksRowNode}
        </View>
      ) : (
        <View key="overview-landscape" style={styles.overviewCanvas}>
          <View
            key="overview-board-slot-landscape"
            style={styles.overviewBoardSlot}
            onLayout={handleOverviewSlotLayout}
          >
            <View style={styles.overviewBoardAnchor}>
              {hasMeasuredBoard ? (
                <View style={[styles.overviewBoard, overviewBoardSize]}>
                  <AmbientMediaImage
                    source={overviewSource}
                    accessibilityLabel={t('charDesign.title')}
                    fit="cover"
                    contentPosition="top"
                    loadingPlaceholder="none"
                    transition={0}
                    priority="high"
                  />
                  <View pointerEvents="none" style={styles.overviewBoardEdge} />
                </View>
              ) : null}
            </View>
          </View>
          {picksRowNode}
        </View>
      )}

      <View pointerEvents="box-none" style={styles.stageTopLeft}>
        <SpringPressable
          accessibilityRole="button"
          accessibilityLabel={
            draft.refPhoto ? t('charDesign.changeRef') : t('charDesign.uploadRef')
          }
          haptic
          onPress={onOpenPhotoSheet}
          style={styles.uploadPillShell}
        >
          <GlassSurface
            variant="clear"
            interactive
            style={[
              styles.uploadPill,
              draft.refPhoto && { borderColor: accent.border, borderWidth: 1 },
            ]}
          >
            <Upload size={15} color={COLORS.textPrimary} strokeWidth={2} />
            <Text style={styles.uploadPillText}>
              {draft.refPhoto ? t('charDesign.changeRef') : t('charDesign.uploadRef')}
            </Text>
          </GlassSurface>
        </SpringPressable>
      </View>

      <View pointerEvents="box-none" style={styles.stageActionRail}>
        <SpringPressable
          accessibilityRole="button"
          accessibilityLabel={t('charDesign.randomA11y')}
          haptic
          onPress={onRandomize}
          style={styles.railIconShell}
        >
          <GlassSurface variant="clear" interactive style={styles.railIconBtn}>
            <Shuffle size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
          </GlassSurface>
        </SpringPressable>

        <SpringPressable
          accessibilityRole="button"
          accessibilityLabel={t('charDesign.presetsA11y')}
          haptic
          onPress={onOpenPresets}
          style={styles.railIconShell}
        >
          <GlassSurface variant="clear" interactive style={styles.railIconBtn}>
            <Sparkles size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
          </GlassSurface>
        </SpringPressable>

        {draft.refPhoto ? (
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('charDesign.removeRefA11y')}
            haptic
            onPress={onRemoveRefPhoto}
            style={styles.railIconShell}
          >
            <GlassSurface variant="clear" interactive style={styles.railIconBtn}>
              <Trash2 size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
            </GlassSurface>
          </SpringPressable>
        ) : null}

        {hasAnything ? (
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('charDesign.resetA11y')}
            haptic
            onPress={onResetAll}
            style={styles.railIconShell}
          >
            <GlassSurface variant="clear" interactive style={styles.railIconBtn}>
              <RotateCcw size={17} color={COLORS.textPrimary} strokeWidth={1.9} />
            </GlassSurface>
          </SpringPressable>
        ) : null}
      </View>

      <GlassSurface variant="floating" style={styles.selectedBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.selectedBarScroll}
          contentContainerStyle={styles.selectedBarContent}
        >
          {totalSelectedCount > 0 ? (
            <>
              {activeCloudEntries.map((entry) => {
                const cat = taxonomy.categories.find((c) => c.id === entry.slot);
                return (
                  <SpringPressable
                    key={`cloud:${entry.slot}:${entry.ref.assetId}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('charDesign.editTraitA11y', {
                      cat: cat ? getCharacterCategoryLabel(cat, locale) : entry.slot,
                      val: entry.ref.title,
                    })}
                    haptic
                    onPress={() => onJumpCategory(entry.slot)}
                    style={styles.traitChipBtn}
                  >
                    <Text style={styles.traitChipText} numberOfLines={1}>
                      {entry.ref.title}
                    </Text>
                  </SpringPressable>
                );
              })}
              {selectedEntries.map((item) => (
                <SpringPressable
                  key={`${item.cat.id}:${item.opt.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={t('charDesign.editTraitA11y', {
                    cat: getCharacterCategoryLabel(item.cat, locale),
                    val: getCharacterOptionLabel(item.opt, locale),
                  })}
                  haptic
                  onPress={() => onJumpCategory(item.cat.id)}
                  style={styles.traitChipBtn}
                >
                  {item.opt.swatch ? (
                    <View
                      style={[
                        styles.inlineSwatch,
                        { backgroundColor: item.opt.swatch },
                      ]}
                    />
                  ) : null}
                  <Text style={styles.traitChipText} numberOfLines={1}>
                    {getCharacterOptionLabel(item.opt, locale)}
                  </Text>
                </SpringPressable>
              ))}
            </>
          ) : (
            <SpringPressable
              accessibilityRole="button"
              haptic
              onPress={() => onJumpCategory(firstCategoryId)}
              style={styles.traitChipBtn}
            >
              <Text style={styles.traitChipText}>{t('charDesign.pickHint')}</Text>
            </SpringPressable>
          )}
        </ScrollView>

        <SpringPressable
          accessibilityRole="button"
          accessibilityLabel={t('charDesign.viewSelectedA11y')}
          haptic
          onPress={onOpenSummary}
          style={styles.selectedMoreBtn}
        >
          <Text style={styles.selectedMoreText}>
            {t('charDesign.selectedCount', { count: totalSelectedCount })}
          </Text>
          <ChevronRight size={14} color={COLORS.textPrimary} strokeWidth={2.2} />
        </SpringPressable>
      </GlassSurface>

      {isGenerating ? (
        <View style={styles.generatingOverlay}>
          <Text style={styles.generatingTitle}>{generatingTitle}</Text>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${progressValue}%`, backgroundColor: accent.primary },
              ]}
            />
          </View>
          {isReconciling ? (
            <>
              <Text style={styles.reconcilingHint}>{t('charDesign.reconcilingHint')}</Text>
              <View style={styles.errorBtnRow}>
                <SpringPressable
                  accessibilityRole="button"
                  haptic
                  onPress={onBackToEdit}
                  style={styles.errorPillBtn}
                >
                  <Text style={styles.errorPillText}>{t('charDesign.backToEdit')}</Text>
                </SpringPressable>
              </View>
            </>
          ) : null}
        </View>
      ) : null}

      {isFailed && activeTask ? (
        <View style={styles.generatingOverlay}>
          <Text style={styles.errorTitle}>
            {activeTask.fail_reason || t('charDesign.generateFailed')}
          </Text>
          <View style={styles.errorBtnRow}>
            <SpringPressable
              accessibilityRole="button"
              haptic
              onPress={onBackToEdit}
              style={styles.errorPillBtn}
            >
              <Text style={styles.errorPillText}>{t('charDesign.backToEdit')}</Text>
            </SpringPressable>
            <SpringPressable
              accessibilityRole="button"
              haptic
              onPress={onRetryGenerate}
              style={[styles.errorPillBtn, { backgroundColor: accent.primary }]}
            >
              <Text style={[styles.errorPillText, { color: accent.onPrimary }]}>
                {t('common.retry')}
              </Text>
            </SpringPressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}
