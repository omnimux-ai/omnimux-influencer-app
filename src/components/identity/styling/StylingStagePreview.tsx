import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import {
  Camera,
  Plus,
  RotateCcw,
  Shuffle,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react-native';
import type { ComponentRef, Dispatch, ReactNode, RefObject, SetStateAction } from 'react';
import {
  FlatList,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { RetouchCloudPickBar } from '../RetouchCloudPickBar';
import {
  applyCloudReferenceToDraft,
  applyCustomUploadToDraft,
  hasAnyStylingDraftSelection,
  resolveStylingImageBudget,
  resolveStylingPreviewActionLabel,
  resolveStylingStageDisplayMode,
  type StylingCloudArtStyle,
  type StylingCustomUploadItem,
  type StylingCustomUploadMap,
} from '@/domain/influencer/styling';
import type { AppLocale } from '@/domain/influencer/app-edition';
import type {
  Selection,
  StylingRefSlot,
  StylingReferenceInput,
} from '@/domain/influencer/types';
import { useT } from '@/i18n';
import { COLORS } from '@/theme/tokens';
import type { useThemeAccent } from '@/theme/use-theme-accent';
import { stylingWorkbenchStyles as styles } from './styles';
import {
  CLOUD_CONTAIN_SLOTS,
  countDistinctActiveVisualRefs,
  subjectKey,
  type PreviewTargetState,
  type StylingSubjectDraft,
  type StylingWorkbenchProps,
} from './StylingWorkbenchHelpers';

export interface StylingStagePreviewProps {
  accent: ReturnType<typeof useThemeAccent>;
  t: ReturnType<typeof useT>;
  locale: AppLocale;
  dataMode: 'mock' | 'live';
  props: StylingWorkbenchProps;
  activeBudget: ReturnType<typeof resolveStylingImageBudget>;
  stylingBudget: ReturnType<typeof resolveStylingImageBudget>;
  applyPresetSelection: (presetId: string) => void;
  cloudArtStyle: StylingCloudArtStyle | null;
  cloudReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
  failedSubjectUris: Record<string, boolean>;
  handleCancelRetouchCloudPick: () => void;
  handleConfirmRetouchCloudPick: () => void;
  handlePickSubjectsFromAlbum: (mode?: 'append' | 'replace') => void;
  handlePreviewRetouchQueueItem: (item: StylingCustomUploadItem) => void;
  handleRemoveSubject: (index: number) => void;
  handleResetDraft: () => void;
  handleSubjectImageError: (targetUri?: string | number | null) => void;
  handleSubjectImageLoad: (targetUri?: string | number | null) => void;
  handleSubjectPagerScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  handleSubjectPagerScrollBeginDrag: () => void;
  handleSubjectPagerScrollEnd: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  handleTakeSubjectPhoto: () => void;
  hasMultipleSubjects: boolean;
  importedCustomUploads: StylingCustomUploadMap;
  isPreviewSelected: boolean;
  isRetouchMode: boolean;
  isStudioSheet: boolean;
  isSubjectImageFailed: boolean;
  keyboardVisible: boolean;
  previewTarget: PreviewTargetState | null;
  prompt: string;
  randomizeUnlocked: () => void;
  retouchComposer: ReactNode;
  replaceWithSingleSubject: (
    uri: string | number,
    opts?: { meta?: { bytes?: number; mimeType?: string }; closeSheet?: boolean; guided?: boolean },
  ) => void;
  retouchCloudPickMode: boolean;
  retouchReferences: StylingCustomUploadItem[];
  safeActiveSubjectIndex: number;
  selectedPresetId: string | undefined;
  selection: Selection;
  setBaseRecipeId: Dispatch<SetStateAction<string | undefined>>;
  setCloudArtStyle: Dispatch<SetStateAction<StylingCloudArtStyle | null>>;
  setCloudReferences: Dispatch<SetStateAction<Partial<Record<StylingRefSlot, StylingReferenceInput>>>>;
  setCustomUploads: Dispatch<SetStateAction<StylingCustomUploadMap>>;
  setPhotoSheetOpen: Dispatch<SetStateAction<boolean>>;
  setPreviewTarget: Dispatch<SetStateAction<PreviewTargetState | null>>;
  setSelectedPresetId: Dispatch<SetStateAction<string | undefined>>;
  setSelection: Dispatch<SetStateAction<Selection>>;
  setStageHeight: Dispatch<SetStateAction<number>>;
  setStageWidth: Dispatch<SetStateAction<number>>;
  setSubjectState: Dispatch<SetStateAction<{ items: StylingSubjectDraft[]; activeIndex: number }>>;
  setSubjectStripViewportWidth: Dispatch<SetStateAction<number>>;
  showToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  stageDisplayMode: ReturnType<typeof resolveStylingStageDisplayMode>;
  stageWidth: number;
  subjectPagerRef: RefObject<FlatList<StylingSubjectDraft> | null>;
  subjectStripScrollRef: RefObject<ComponentRef<typeof ScrollView> | null>;
  subjectUri: string | number | null;
  subjects: StylingSubjectDraft[];
  toggleTaxonomyOption: (catId: string, optionId: string, slot?: StylingRefSlot) => void;
}

export function StylingStagePreview(p: StylingStagePreviewProps) {
  const {
    accent,
    activeBudget,
    applyPresetSelection,
    cloudArtStyle,
    cloudReferences,
    customUploads,
    dataMode,
    failedSubjectUris,
    handleCancelRetouchCloudPick,
    handleConfirmRetouchCloudPick,
    handlePickSubjectsFromAlbum,
    handlePreviewRetouchQueueItem,
    handleRemoveSubject,
    handleResetDraft,
    handleSubjectImageError,
    handleSubjectImageLoad,
    handleSubjectPagerScroll,
    handleSubjectPagerScrollBeginDrag,
    handleSubjectPagerScrollEnd,
    handleTakeSubjectPhoto,
    hasMultipleSubjects,
    importedCustomUploads,
    isPreviewSelected,
    isRetouchMode,
    isStudioSheet,
    isSubjectImageFailed,
    keyboardVisible,
    locale,
    previewTarget,
    prompt,
    props,
    randomizeUnlocked,
    retouchComposer,
    replaceWithSingleSubject,
    retouchCloudPickMode,
    retouchReferences,
    safeActiveSubjectIndex,
    selectedPresetId,
    selection,
    setBaseRecipeId,
    setCloudArtStyle,
    setCloudReferences,
    setCustomUploads,
    setPhotoSheetOpen,
    setPreviewTarget,
    setSelectedPresetId,
    setSelection,
    setStageHeight,
    setStageWidth,
    setSubjectState,
    setSubjectStripViewportWidth,
    showToast,
    stageDisplayMode,
    stageWidth,
    stylingBudget,
    subjectPagerRef,
    subjectStripScrollRef,
    subjectUri,
    subjects,
    t,
    toggleTaxonomyOption,
  } = p;
  const renderRetouchComposer = () => retouchComposer;

  const renderBottomSubjectStrip = () => {
    if (!hasMultipleSubjects || keyboardVisible) return null;
    return (
      <View pointerEvents="box-none" style={styles.subjectStripCenterWrap}>
        <ScrollView
          ref={subjectStripScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onLayout={(e) => setSubjectStripViewportWidth(Math.round(e.nativeEvent.layout.width))}
          style={styles.subjectStripScroll}
          contentContainerStyle={styles.subjectStripContent}
        >
          {subjects.map((subj, idx) => {
            const active = idx === safeActiveSubjectIndex;
            const itemFailed = Boolean(failedSubjectUris[subjectKey(subj.uri)]);
            return (
              <Pressable
                key={subj.id}
                accessibilityRole="button"
                accessibilityLabel={t('styling.switchSubjectA11y', { index: idx + 1 })}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  setSubjectState((prev) => ({ ...prev, activeIndex: idx }));
                }}
                style={styles.subjectStripSlot}
              >
                <View
                  style={[
                    styles.subjectStripThumb,
                    active ? styles.subjectStripThumbActive : styles.subjectStripThumbInactive,
                  ]}
                >
                  {itemFailed ? (
                    <View style={styles.subjectStripFallback}>
                      <User size={18} color={COLORS.textMuted} />
                    </View>
                  ) : (
                    <Image
                      source={subj.uri}
                      accessibilityLabel=""
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      contentPosition="top"
                      cachePolicy="disk"
                      enforceEarlyResizing
                    />
                  )}
                  <View
                    pointerEvents="none"
                    style={[
                      styles.subjectStripThumbBorder,
                      active
                        ? [styles.subjectStripThumbBorderActive, { borderColor: accent.primary }]
                        : styles.subjectStripThumbBorderInactive,
                    ]}
                  />
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  };

  return (
      <View style={styles.stageArea}>
        {/* Top Protagonist Stage */}
        <View
          onLayout={(event) => {
            const nextWidth = Math.round(event.nativeEvent.layout.width);
            const nextHeight = Math.round(event.nativeEvent.layout.height);
            if (nextWidth > 0) setStageWidth(nextWidth);
            if (nextHeight > 0) setStageHeight(nextHeight);
          }}
          style={styles.stageBox}
        >
          {stageDisplayMode === 'preview' && previewTarget ? (
            <View style={StyleSheet.absoluteFill}>
              <AmbientMediaImage
                source={previewTarget.imageSource}
                placeholderSource={previewTarget.placeholderSource}
                accessibilityLabel={previewTarget.title}
                recyclingKey={`${previewTarget.catId}:${previewTarget.itemId}`}
                priority="high"
                fit={previewTarget.isContain ? 'ambient-contain' : 'cover'}
                contentPosition={previewTarget.isContain ? 'center' : 'top'}
                allowSlightHorizontalCover={
                  previewTarget.isContain &&
                  !previewTarget.isStudioGrey &&
                  previewTarget.catId !== 'furniture' &&
                  !(
                    previewTarget.cloudRef &&
                    CLOUD_CONTAIN_SLOTS.has(previewTarget.catId as StylingRefSlot)
                  )
                }
                studioBackgroundColor={
                  previewTarget.isStudioGrey ||
                  previewTarget.catId === 'furniture' ||
                  (previewTarget.cloudRef &&
                    CLOUD_CONTAIN_SLOTS.has(previewTarget.catId as StylingRefSlot))
                    ? COLORS.surfaceStudioGrey
                    : undefined
                }
                loadingPlaceholder={
                  previewTarget.catId === 'body_type' || previewTarget.catId === 'furniture'
                    ? 'none'
                    : undefined
                }
                blurRadius={16}
              />
              <View style={styles.stageTopBar}>
                {subjectUri ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('styling.backToSubjectA11y')}
                    onPress={() => setPreviewTarget(null)}
                    style={({ pressed }) => [styles.pipButton, pressed && styles.pipButtonPressed]}
                  >
                    <View style={styles.pipMediaFrame}>
                      {isSubjectImageFailed ? (
                        <View style={styles.pipFallbackBox}>
                          <User size={22} color={COLORS.textMuted} />
                        </View>
                      ) : (
                        <Image
                          source={subjectUri}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          contentPosition="top"
                          cachePolicy="disk"
                          enforceEarlyResizing
                          onLoad={() => handleSubjectImageLoad()}
                          onError={() => handleSubjectImageError()}
                        />
                      )}
                      <View pointerEvents="none" style={styles.pipLabelScrim}>
                        <GradientScrim
                          stops={[
                            { offset: '0%', color: COLORS.bgApp, opacity: 0 },
                            { offset: '55%', color: COLORS.bgApp, opacity: 0.34 },
                            { offset: '100%', color: COLORS.bgApp, opacity: 0.68 },
                          ]}
                        />
                        <Text style={styles.pipLabelText}>{t('compare.original')}</Text>
                      </View>
                      <View pointerEvents="none" style={styles.pipInsetBorder} />
                    </View>
                  </Pressable>
                ) : previewTarget.catId === 'preset' ? (
                  <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setPhotoSheetOpen(true)}
                      style={styles.glassPill}
                    >
                      <Upload size={14} color={COLORS.textPrimary} />
                      <Text style={styles.glassPillText}>{t('styling.uploadSubject')}</Text>
                    </Pressable>
                  </GlassSurface>
                ) : (
                  <GlassSurface variant="clear" interactive style={styles.previewCloseShell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('styling.closePreviewA11y')}
                      onPress={() => setPreviewTarget(null)}
                      style={styles.previewClose}
                    >
                      <X size={21} color={COLORS.textPrimary} />
                    </Pressable>
                  </GlassSurface>
                )}
                {previewTarget.catId === 'preset' && subjectUri ? (
                  <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('styling.randomizeA11y')}
                      onPress={randomizeUnlocked}
                      style={styles.stageActionIconBtn}
                    >
                      <Shuffle size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
                    </Pressable>
                  </GlassSurface>
                ) : null}
              </View>
              {retouchCloudPickMode || (previewTarget.catId === 'preset' && isPreviewSelected) ? null : (
                <GlassSurface variant="floating" style={styles.previewFooter}>
                  <Text style={styles.previewTitle} numberOfLines={1}>
                    {previewTarget.title}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: isPreviewSelected }}
                    onPress={() => {
                      if (previewTarget.catId === 'preset') {
                        applyPresetSelection(previewTarget.itemId);
                      } else if (previewTarget.isCustomUpload && previewTarget.slot) {
                        const slot = previewTarget.slot;
                        if (isPreviewSelected) {
                          void Haptics.selectionAsync().catch(() => undefined);
                          setSelectedPresetId(undefined);
                          const nextCustomUploads = { ...customUploads };
                          delete nextCustomUploads[slot];
                          setCustomUploads(nextCustomUploads);
                          if (
                            !hasAnyStylingDraftSelection({
                              selection,
                              references: cloudReferences,
                              customUploads: nextCustomUploads,
                            })
                          ) {
                            setBaseRecipeId(undefined);
                          }
                          return;
                        }
                        const imported = importedCustomUploads[slot];
                        if (!imported) return;
                        if (
                          !customUploads[slot] &&
                          !cloudReferences[slot] &&
                          stylingBudget.totalCount >= stylingBudget.maxTotalImages
                        ) {
                          showToast(
                            t('styling.totalLimitToast', { max: stylingBudget.maxTotalImages }),
                            'info',
                          );
                          return;
                        }
                        void Haptics.selectionAsync().catch(() => undefined);
                        setSelectedPresetId(undefined);
                        const nextDraft = applyCustomUploadToDraft({
                          catId: previewTarget.catId,
                          slot,
                          upload: imported,
                          prevSelection: selection,
                          prevReferences: cloudReferences,
                          prevCustomUploads: customUploads,
                        });
                        setSelection(nextDraft.selection);
                        setCloudReferences(nextDraft.references);
                        setCustomUploads(nextDraft.customUploads);
                      } else if (previewTarget.artStyle) {
                        const targetStyle = previewTarget.artStyle;
                        void Haptics.selectionAsync().catch(() => undefined);
                        setSelectedPresetId(undefined);
                        if (isPreviewSelected) {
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
                          return;
                        }
                        setSelection((prev) => {
                          if (!prev.style) return prev;
                          const next = { ...prev };
                          delete next.style;
                          return next;
                        });
                        setCloudArtStyle(targetStyle);
                      } else if (previewTarget.cloudRef && previewTarget.slot) {
                        const slot = previewTarget.slot;
                        if (isPreviewSelected) {
                          void Haptics.selectionAsync().catch(() => undefined);
                          setSelectedPresetId(undefined);
                          const nextRefs = { ...cloudReferences };
                          delete nextRefs[slot];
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
                          return;
                        }
                        const currentRefCount = countDistinctActiveVisualRefs(
                          customUploads,
                          cloudReferences,
                          isStudioSheet,
                        );
                        const nextRefCount = countDistinctActiveVisualRefs(
                          customUploads,
                          { ...cloudReferences, [slot]: previewTarget.cloudRef },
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
                        void Haptics.selectionAsync().catch(() => undefined);
                        setSelectedPresetId(undefined);
                        const nextDraft = applyCloudReferenceToDraft({
                          catId: previewTarget.catId,
                          slot,
                          reference: previewTarget.cloudRef,
                          prevSelection: selection,
                          prevReferences: cloudReferences,
                          prevCustomUploads: customUploads,
                        });
                        setSelection(nextDraft.selection);
                        setCloudReferences(nextDraft.references);
                        setCustomUploads(nextDraft.customUploads);
                      } else {
                        toggleTaxonomyOption(previewTarget.catId, previewTarget.itemId, previewTarget.slot);
                      }
                    }}
                    style={[
                      styles.pickBtn,
                      isPreviewSelected && { backgroundColor: accent.primary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pickBtnText,
                        isPreviewSelected && { color: accent.onPrimary },
                      ]}
                    >
                      {(() => {
                        if (previewTarget.catId === 'preset') {
                          return isPreviewSelected
                            ? t('styling.actionSelected')
                            : t('styling.actionUsePreset');
                        }
                        if (isPreviewSelected) {
                          return t('styling.actionCancelSelect');
                        }
                        return locale === 'en'
                          ? t('styling.actionUse')
                          : resolveStylingPreviewActionLabel({
                              catId: previewTarget.catId,
                              isSelected: isPreviewSelected,
                              isCustomUpload: previewTarget.isCustomUpload,
                            });
                      })()}
                    </Text>
                  </Pressable>
                </GlassSurface>
              )}
            </View>
          ) : stageDisplayMode === 'subject' && subjectUri ? (
            <View style={StyleSheet.absoluteFill}>
              <FlatList<StylingSubjectDraft>
                ref={subjectPagerRef}
                data={subjects}
                extraData={failedSubjectUris}
                keyExtractor={(item) => item.id}
                horizontal
                pagingEnabled
                decelerationRate="fast"
                directionalLockEnabled
                showsHorizontalScrollIndicator={false}
                scrollEnabled={hasMultipleSubjects}
                bounces={hasMultipleSubjects}
                overScrollMode="never"
                scrollsToTop={false}
                initialScrollIndex={safeActiveSubjectIndex}
                getItemLayout={(_, index) => ({
                  length: stageWidth,
                  offset: stageWidth * index,
                  index,
                })}
                windowSize={3}
                initialNumToRender={2}
                maxToRenderPerBatch={2}
                scrollEventThrottle={16}
                onScrollToIndexFailed={(info) => {
                  subjectPagerRef.current?.scrollToOffset({
                    offset: info.index * stageWidth,
                    animated: false,
                  });
                }}
                onScrollBeginDrag={handleSubjectPagerScrollBeginDrag}
                onScroll={handleSubjectPagerScroll}
                onMomentumScrollEnd={handleSubjectPagerScrollEnd}
                onScrollEndDrag={handleSubjectPagerScrollEnd}
                renderItem={({ item }) => {
                  const itemFailed = Boolean(failedSubjectUris[subjectKey(item.uri)]);
                  return (
                    <View style={[styles.subjectSlide, { width: stageWidth }]}>
                      {itemFailed ? (
                        <View style={styles.emptyStage}>
                          <View style={styles.emptyIconCircle}>
                            <Camera size={24} color={COLORS.textMuted} />
                          </View>
                          <Text style={styles.emptyTitle}>{t('styling.subjectLoadFailed')}</Text>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => setPhotoSheetOpen(true)}
                            style={styles.retryPill}
                          >
                            <RotateCcw size={14} color={COLORS.textPrimary} />
                            <Text style={styles.retryPillText}>{t('styling.repick')}</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <Image
                          source={item.uri}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          contentPosition="top"
                          cachePolicy="disk"
                          enforceEarlyResizing
                          onLoad={() => handleSubjectImageLoad(item.uri)}
                          onError={() => handleSubjectImageError(item.uri)}
                        />
                      )}
                    </View>
                  );
                }}
              />
              {!retouchCloudPickMode ? (
                <View pointerEvents="box-none" style={styles.stageActionRail}>
                  {activeBudget.remainingSubjectSlots > 0 ? (
                    <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('styling.addMoreSubjectsA11y')}
                        onPress={() => setPhotoSheetOpen(true)}
                        style={styles.stageActionIconBtn}
                      >
                        <Plus size={19} color={COLORS.textPrimary} strokeWidth={2} />
                      </Pressable>
                    </GlassSurface>
                  ) : null}
                  <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('styling.removeSubjectA11y')}
                      onPress={() => handleRemoveSubject(safeActiveSubjectIndex)}
                      style={styles.stageActionIconBtn}
                    >
                      <Trash2 size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
                    </Pressable>
                  </GlassSurface>
                  {!isRetouchMode ? (
                    <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('styling.randomizeA11y')}
                        onPress={randomizeUnlocked}
                        style={styles.stageActionIconBtn}
                      >
                        <Shuffle size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
                      </Pressable>
                    </GlassSurface>
                  ) : null}
                  {subjects.length > 0 ||
                  selectedPresetId !== undefined ||
                  hasAnyStylingDraftSelection({
                    selection,
                    references: cloudReferences,
                    customUploads,
                    cloudArtStyle,
                  }) ||
                  prompt.trim().length > 0 ? (
                    <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('styling.resetDraftA11y')}
                        onPress={handleResetDraft}
                        style={styles.stageActionIconBtn}
                      >
                        <RotateCcw size={17} color={COLORS.textPrimary} strokeWidth={1.9} />
                      </Pressable>
                    </GlassSurface>
                  ) : null}
                </View>
              ) : null}
              {isRetouchMode && !retouchCloudPickMode && !isSubjectImageFailed ? (
                <View pointerEvents="box-none" style={styles.retouchOverlay}>
                  {keyboardVisible ? (
                    <Pressable
                      accessible={false}
                      onPress={Keyboard.dismiss}
                      style={styles.retouchDismissBackdrop}
                    />
                  ) : null}
                  {hasMultipleSubjects && !keyboardVisible ? (
                    <View pointerEvents="box-none" style={styles.retouchSubjectStripWrap}>
                      {renderBottomSubjectStrip()}
                    </View>
                  ) : null}
                  {renderRetouchComposer()}
                </View>
              ) : !retouchCloudPickMode && hasMultipleSubjects && !keyboardVisible ? (
                <View pointerEvents="box-none" style={styles.subjectStripFloating}>
                  {renderBottomSubjectStrip()}
                </View>
              ) : null}
            </View>
          ) : isRetouchMode ? (
            <View style={styles.emptyRetouchWrap}>
              <ScrollView
                style={styles.emptyStageScroll}
                contentContainerStyle={styles.emptyStageCompact}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                showsVerticalScrollIndicator={false}
              >
                <Pressable
                  accessible={false}
                  disabled={!keyboardVisible}
                  onPress={Keyboard.dismiss}
                  style={styles.emptyStagePress}
                >
                  <View style={styles.emptyIconCircle}>
                    <Camera size={24} color={accent.primary} />
                  </View>
                  <Text style={styles.emptyTitle}>{t('styling.uploadBareSubject')}</Text>
                  <View style={styles.emptyBtnsRow}>
                    <InkButton
                      label={t('styling.pickAlbumShort')}
                      onPress={() => void handlePickSubjectsFromAlbum('replace')}
                      style={{ flex: 1 }}
                    />
                    <InkButton
                      label={t('styling.takePhotoNow')}
                      variant="secondary"
                      onPress={() => void handleTakeSubjectPhoto()}
                      style={{ flex: 1 }}
                    />
                  </View>
                  {dataMode === 'mock' ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        replaceWithSingleSubject(MEDIA_ASSETS.starmiroModelBase as number, {
                          guided: true,
                        });
                      }}
                      style={styles.sampleTextBtn}
                    >
                      <Text style={[styles.sampleTextLabel, { color: accent.primary }]}>
                        {t('styling.loadSample')}
                      </Text>
                    </Pressable>
                  ) : null}
                </Pressable>
              </ScrollView>
              {!retouchCloudPickMode ? renderRetouchComposer() : null}
            </View>
          ) : (
            <View style={styles.emptyStageFill}>
              <View style={styles.emptyStage}>
                <View style={styles.emptyIconCircle}>
                  <Camera size={24} color={accent.primary} />
                </View>
                <Text style={styles.emptyTitle}>
                  {props.guideMode === 'onboarding_live_portrait'
                    ? t('styling.uploadLiveShot')
                    : t('styling.uploadBareSubject')}
                </Text>
                <View style={styles.emptyBtnsRow}>
                  <InkButton
                    label={t('styling.pickAlbumShort')}
                    onPress={() => void handlePickSubjectsFromAlbum('replace')}
                    style={{ flex: 1 }}
                  />
                  <InkButton
                    label={t('styling.takePhotoNow')}
                    variant="secondary"
                    onPress={() => void handleTakeSubjectPhoto()}
                    style={{ flex: 1 }}
                  />
                </View>
                {dataMode === 'mock' ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      replaceWithSingleSubject(MEDIA_ASSETS.starmiroModelBase as number, {
                        guided: true,
                      });
                    }}
                    style={styles.sampleTextBtn}
                  >
                    <Text style={[styles.sampleTextLabel, { color: accent.primary }]}>
                      {t('styling.loadSample')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          )}

          {retouchCloudPickMode ? (
            <View pointerEvents="box-none" style={styles.cloudPickBarWrap}>
              <RetouchCloudPickBar
                references={retouchReferences}
                activePreviewKey={previewTarget?.itemId ?? null}
                onSelectPreview={handlePreviewRetouchQueueItem}
                onCancel={handleCancelRetouchCloudPick}
                onConfirm={handleConfirmRetouchCloudPick}
              />
            </View>
          ) : null}

        </View>
      </View>
  );
}
