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
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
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
  getCharacterCategoryLabel,
  getCharacterOptionLabel,
  type CharacterDesignCategory,
  type CharacterDesignOption,
  type CharacterDesignTaxonomy,
} from '@/domain/influencer/character-design-taxonomy';
import type { CharacterDesignDraftState } from '@/domain/influencer/character-design-state';
import type { InfluencerTask } from '@/domain/influencer/types';
import type { useT } from '@/i18n';
import { COLORS } from '@/theme/tokens';
import type { useThemeAccent } from '@/theme/use-theme-accent';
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

export interface CharacterDesignStageProps {
  accent: ReturnType<typeof useThemeAccent>;
  t: ReturnType<typeof useT>;
  locale: AppLocale;
  apiBaseUrl: string;
  draft: CharacterDesignDraftState;
  taxonomy: CharacterDesignTaxonomy;
  firstCategoryId: string;
  selectedEntries: SelectedTraitEntry[];
  previewTarget: { catId: string; optId: string } | null;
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
    draft,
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

  if (isResultMode && activeTask) {
    if (resultView === 'multiview') {
      if (activeTask.multiview_uri) {
        return (
          <View style={styles.stageArea}>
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
        <View style={styles.stageArea}>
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
      <View style={styles.stageArea}>
        <Image
          source={portraitSource}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition="top"
          cachePolicy="memory-disk"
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

  if (previewTarget && previewCategory && previewOption && previewOption.imageUrl) {
    const pickedArr = draft.selection[previewCategory.id] ?? [];
    const isPicked = pickedArr.includes(previewOption.id);
    const countLabel =
      previewCategory.max > 1 ? `${pickedArr.length}/${previewCategory.max}` : '';

    const previewSource = resolveCharacterDesignMediaSource(previewOption.imageUrl) ?? previewOption.imageUrl;
    const previewBundled = isCharacterDesignBundledSource(previewSource);

    return (
      <View style={styles.stageArea}>
        <View style={styles.previewStageWrap}>
          <View style={styles.previewMediaBox}>
            <AmbientMediaImage
              source={previewSource}
              accessibilityLabel={getCharacterOptionLabel(previewOption, locale)}
              fit="ambient-contain"
              contentPosition="center"
              studioBackgroundColor={COLORS.surfaceInkHover}
              loadingPlaceholder={previewBundled ? 'none' : 'shimmer'}
              transition={previewBundled ? 0 : 120}
              priority="high"
            />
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

  const isCatTier = draft.tier === 'cats';
  const overviewSource = isCatTier
    ? (MEDIA_ASSETS.starmiroPetCat as number)
    : getCharacterDesignOverviewAsset();
  const visualPicks = selectedEntries
    .filter(
      (item) =>
        Boolean(item.opt.imageUrl) &&
        item.cat.id !== 'gender' &&
        item.cat.id !== 'ethnicity_origin_base',
    )
    .slice(0, 5);
  const hasAnything =
    selectedEntries.length > 0 ||
    Boolean(draft.refPhoto) ||
    Object.keys(draft.locks).length > 0;
  const progressValue = Math.max(0, Math.min(100, Math.round(activeTask?.progress ?? 0)));

  return (
    <View style={styles.stageArea}>
      {draft.refPhoto ? (
        <Image
          source={draft.refPhoto.uri}
          accessibilityLabel={t('charDesign.refThumbLabel')}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition="top"
          cachePolicy="disk"
        />
      ) : (
        <View style={styles.overviewCanvas}>
          <View style={isCatTier ? styles.overviewBoardPortrait : styles.overviewBoard}>
            <Image
              source={overviewSource}
              accessibilityLabel={t('charDesign.title')}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              contentPosition="top"
              cachePolicy="memory-disk"
            />
          </View>
          {visualPicks.length > 0 ? (
            <View style={styles.overviewPicksRow}>
              {visualPicks.map((item) => {
                const pickSource = resolveCharacterDesignMediaSource(item.opt.imageUrl) ?? item.opt.imageUrl;
                const pickBundled = isCharacterDesignBundledSource(pickSource);
                return (
                  <SpringPressable
                    key={`${item.cat.id}:${item.opt.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('charDesign.editTraitA11y', {
                      cat: getCharacterCategoryLabel(item.cat, locale),
                      val: getCharacterOptionLabel(item.opt, locale),
                    })}
                    haptic
                    onPress={() => onJumpCategory(item.cat.id)}
                    style={styles.miniPickCard}
                  >
                    <Image
                      source={pickSource}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      contentPosition="top"
                      cachePolicy="memory-disk"
                      enforceEarlyResizing
                      transition={pickBundled ? 0 : 120}
                    />
                  </SpringPressable>
                );
              })}
            </View>
          ) : null}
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
          {selectedEntries.length > 0 ? (
            selectedEntries.map((item) => (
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
            ))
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
            {t('charDesign.selectedCount', { count: selectedEntries.length })}
          </Text>
          <ChevronRight size={14} color={COLORS.textPrimary} strokeWidth={2.2} />
        </SpringPressable>
      </GlassSurface>

      {isGenerating ? (
        <View style={styles.generatingOverlay}>
          <Text style={styles.generatingTitle}>
            {t('charDesign.generatingProgress', { progress: progressValue })}
          </Text>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${progressValue}%`, backgroundColor: accent.primary },
              ]}
            />
          </View>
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
