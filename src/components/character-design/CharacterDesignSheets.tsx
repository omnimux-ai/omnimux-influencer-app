import { Image } from 'expo-image';
import { Gem, Lock, Unlock, X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  isCharacterDesignBundledSource,
  resolveCharacterDesignMediaSource,
} from '@/assets/character-design-media';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { SpringPressable } from '@/components/ui/SpringPressable';
import type { AppLocale } from '@/domain/influencer/app-edition';
import {
  CN_CHARACTER_CLOUD_SLOTS,
  CN_CHARACTER_DESIGN_PRESETS,
  getCnCharacterCategoryThumbRatio,
  type CharacterDesignCloudRef,
  type CnCharacterCloudSlot,
} from '@/domain/influencer/character-design-cn';
import {
  CHARACTER_DESIGN_PRESETS,
  getCharacterCategoryLabel,
  getCharacterCategoryShortLabel,
  getCharacterOptionLabel,
  getCharacterPresetName,
  getCharacterTierLabel,
  type CharacterDesignCategory,
  type CharacterDesignPreset,
  type CharacterDesignTaxonomy,
} from '@/domain/influencer/character-design-taxonomy';
import type { CharacterDesignDraftState } from '@/domain/influencer/character-design-state';
import type { useT } from '@/i18n';
import { COLORS } from '@/theme/tokens';
import type { useThemeAccent } from '@/theme/use-theme-accent';
import {
  formatCharacterCredits,
  getPresetPreviewAsset,
  resolveCnLocalCharacterOptionImage,
} from './CharacterDesignHelpers';
import type { SelectedTraitEntry } from './CharacterDesignStage';
import { characterDesignStyles as styles } from './styles';

export type CharacterDesignSheetKind = 'summary' | 'confirm' | 'photo' | 'presets' | null;

export interface CharacterDesignSheetsProps {
  accent: ReturnType<typeof useThemeAccent>;
  t: ReturnType<typeof useT>;
  locale: AppLocale;
  dataMode: 'mock' | 'live';
  isCnDomestic: boolean;
  taxonomy: CharacterDesignTaxonomy;
  orderedCategories: CharacterDesignCategory[];
  draft: CharacterDesignDraftState;
  selectedEntries: SelectedTraitEntry[];
  activeSheet: CharacterDesignSheetKind;
  quotedCredits: number;
  submitting: boolean;
  likenessConsentSheet: ReactNode;
  onClose: () => void;
  onJumpCategory: (catId: string) => void;
  onToggleLock: (catId: string) => void;
  onClearCategory: (catId: string) => void;
  onResetAll: () => void;
  onConfirmGenerate: () => void;
  onPickFromAlbum: () => void;
  onTakePhoto: () => void;
  onLoadSampleRef: () => void;
  onRemoveRefPhoto: () => void;
  onApplyPreset: (preset: CharacterDesignPreset) => void;
}

export function CharacterDesignSheets(props: CharacterDesignSheetsProps) {
  const {
    accent,
    t,
    locale,
    dataMode,
    isCnDomestic,
    taxonomy,
    orderedCategories,
    draft,
    selectedEntries,
    activeSheet,
    quotedCredits,
    submitting,
    likenessConsentSheet,
    onClose,
    onJumpCategory,
    onToggleLock,
    onClearCategory,
    onResetAll,
    onConfirmGenerate,
    onPickFromAlbum,
    onTakePhoto,
    onLoadSampleRef,
    onRemoveRefPhoto,
    onApplyPreset,
  } = props;

  const activeTierMeta = taxonomy.tiers.find((item) => item.id === draft.tier);
  const activeTierLabel = activeTierMeta
    ? getCharacterTierLabel(activeTierMeta, locale)
    : draft.tier;

  const activeCloudEntries: { slot: CnCharacterCloudSlot; ref: CharacterDesignCloudRef }[] = [];
  if (isCnDomestic && draft.cloudRefs) {
    for (const slot of CN_CHARACTER_CLOUD_SLOTS) {
      const ref = draft.cloudRefs[slot];
      if (ref) activeCloudEntries.push({ slot, ref });
    }
  }

  const pickedCats = orderedCategories.filter(
    (cat) => (draft.selection[cat.id]?.length ?? 0) > 0,
  );
  const hasAnySummary = pickedCats.length > 0 || activeCloudEntries.length > 0;

  const confirmVisuals: {
    key: string;
    source: string | number;
    label: string;
    isContain?: boolean;
    contentPosition?: 'top' | 'center';
    allowSlightHorizontalCover?: boolean;
    isSquare?: boolean;
    swatch?: string;
  }[] = [];
  if (draft.refPhoto) {
    confirmVisuals.push({
      key: 'ref-photo',
      source: draft.refPhoto.uri,
      label: t('charDesign.refThumbLabel'),
      isContain: false,
      contentPosition: 'top',
    });
  }
  for (const entry of activeCloudEntries) {
    const isContain = entry.slot === 'costume' || entry.slot === 'accessory';
    confirmVisuals.push({
      key: `cloud:${entry.slot}:${entry.ref.assetId}`,
      source: entry.ref.thumbUrl ?? entry.ref.imageUrl,
      label: entry.ref.title,
      isContain,
      contentPosition: isContain ? 'center' : 'top',
      allowSlightHorizontalCover: entry.slot === 'costume',
    });
  }
  for (const item of selectedEntries) {
    const localSrc = isCnDomestic
      ? resolveCnLocalCharacterOptionImage(item.cat.id, item.opt.id)
      : undefined;
    const resolved =
      localSrc ??
      (item.opt.imageUrl
        ? resolveCharacterDesignMediaSource(item.opt.imageUrl) ?? item.opt.imageUrl
        : undefined);
    if (resolved) {
      confirmVisuals.push({
        key: `${item.cat.id}:${item.opt.id}`,
        source: resolved,
        label: getCharacterOptionLabel(item.opt, locale),
        isContain: false,
        contentPosition: localSrc ? 'center' : 'top',
        isSquare:
          isCnDomestic && getCnCharacterCategoryThumbRatio(item.cat.id) === 'square',
        ...(isCnDomestic && item.opt.swatch ? { swatch: item.opt.swatch } : {}),
      });
    }
  }

  const presets = isCnDomestic ? CN_CHARACTER_DESIGN_PRESETS : CHARACTER_DESIGN_PRESETS;

  return (
    <>
      <BottomSheetModal
        visible={activeSheet === 'summary'}
        title={t('charDesign.summaryTitle')}
        presentation="overlay"
        onClose={onClose}
        footer={
          <View style={styles.sheetFooterRow}>
            <InkButton
              label={t('charDesign.resetAll')}
              variant="secondary"
              onPress={() => {
                onResetAll();
                onClose();
              }}
              style={{ flex: 1 }}
            />
            <InkButton
              label={t('common.done')}
              onPress={onClose}
              style={{ flex: 1.4 }}
            />
          </View>
        }
      >
        <View style={styles.sheetGap}>
          {!isCnDomestic ? (
            <View style={styles.specRow}>
              <Text style={styles.specLabel}>{t('charDesign.tierTitle')}</Text>
              <Text style={styles.specValue}>{activeTierLabel}</Text>
            </View>
          ) : null}

          {!hasAnySummary ? (
            <View style={styles.specRow}>
              <Text style={styles.specLabel}>{t('charDesign.summaryEmpty')}</Text>
            </View>
          ) : (
            <>
              {activeCloudEntries.map((entry) => {
                const cat = orderedCategories.find((c) => c.id === entry.slot);
                const catLabel = cat ? getCharacterCategoryLabel(cat, locale) : entry.slot;
                const isLocked = Boolean(draft.locks[entry.slot]);
                return (
                  <View key={`cloud:${entry.slot}`} style={styles.summaryEditRow}>
                    <SpringPressable
                      accessibilityRole="button"
                      haptic
                      onPress={() => {
                        onJumpCategory(entry.slot);
                        onClose();
                      }}
                      containerStyle={styles.summaryEditMainWrap}
                      style={styles.summaryEditMain}
                    >
                      <Text style={styles.summaryEditCat}>{catLabel}</Text>
                      <View style={styles.summaryEditVals}>
                        <Text style={styles.summaryEditValText}>{entry.ref.title}</Text>
                      </View>
                    </SpringPressable>

                    <View style={styles.summaryEditActions}>
                      <SpringPressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          isLocked
                            ? t('charDesign.unlockDimA11y', { label: catLabel })
                            : t('charDesign.lockDimA11y', { label: catLabel })
                        }
                        accessibilityState={{ selected: isLocked }}
                        haptic
                        onPress={() => onToggleLock(entry.slot)}
                        style={[
                          styles.lockBtn,
                          isLocked && {
                            backgroundColor: accent.container,
                            borderColor: accent.border,
                          },
                        ]}
                      >
                        {isLocked ? (
                          <Lock size={15} color={accent.primary} strokeWidth={2} />
                        ) : (
                          <Unlock size={15} color={COLORS.textSecondary} strokeWidth={2} />
                        )}
                      </SpringPressable>
                      <SpringPressable
                        accessibilityRole="button"
                        accessibilityLabel={t('charDesign.removeDimA11y', { label: catLabel })}
                        haptic
                        onPress={() => onClearCategory(entry.slot)}
                        style={styles.lockBtn}
                      >
                        <X size={15} color={COLORS.textSecondary} strokeWidth={2} />
                      </SpringPressable>
                    </View>
                  </View>
                );
              })}

              {pickedCats.map((cat) => {
                const vals = draft.selection[cat.id] ?? [];
                const isLocked = Boolean(draft.locks[cat.id]);
                const catLabel = getCharacterCategoryLabel(cat, locale);
                return (
                  <View key={cat.id} style={styles.summaryEditRow}>
                    <SpringPressable
                      accessibilityRole="button"
                      haptic
                      onPress={() => {
                        onJumpCategory(cat.id);
                        onClose();
                      }}
                      containerStyle={styles.summaryEditMainWrap}
                      style={styles.summaryEditMain}
                    >
                      <Text style={styles.summaryEditCat}>{catLabel}</Text>
                      <View style={styles.summaryEditVals}>
                        {vals.map((vid) => {
                          const opt = cat.options.find((o) => o.id === vid);
                          if (!opt) return null;
                          return (
                            <View
                              key={vid}
                              style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                            >
                              {opt.swatch ? (
                                <View
                                  style={[
                                    styles.inlineSwatch,
                                    { backgroundColor: opt.swatch },
                                  ]}
                                />
                              ) : null}
                              <Text style={styles.summaryEditValText}>
                                {getCharacterOptionLabel(opt, locale)}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </SpringPressable>

                    <View style={styles.summaryEditActions}>
                      <SpringPressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          isLocked
                            ? t('charDesign.unlockDimA11y', { label: catLabel })
                            : t('charDesign.lockDimA11y', { label: catLabel })
                        }
                        accessibilityState={{ selected: isLocked }}
                        haptic
                        onPress={() => onToggleLock(cat.id)}
                        style={[
                          styles.lockBtn,
                          isLocked && {
                            backgroundColor: accent.container,
                            borderColor: accent.border,
                          },
                        ]}
                      >
                        {isLocked ? (
                          <Lock size={15} color={accent.primary} strokeWidth={2} />
                        ) : (
                          <Unlock size={15} color={COLORS.textSecondary} strokeWidth={2} />
                        )}
                      </SpringPressable>
                      <SpringPressable
                        accessibilityRole="button"
                        accessibilityLabel={t('charDesign.removeDimA11y', { label: catLabel })}
                        haptic
                        onPress={() => onClearCategory(cat.id)}
                        style={styles.lockBtn}
                      >
                        <X size={15} color={COLORS.textSecondary} strokeWidth={2} />
                      </SpringPressable>
                    </View>
                  </View>
                );
              })}
            </>
          )}
        </View>
      </BottomSheetModal>

      <BottomSheetModal
        visible={activeSheet === 'confirm'}
        title={t('charDesign.confirmTitle')}
        presentation="overlay"
        onClose={() => {
          if (!submitting) onClose();
        }}
        footer={
          <InkButton
            label={t('charDesign.startGenerate')}
            trailingIcon={<Gem size={14} color={accent.onPrimary} strokeWidth={2} />}
            trailingLabel={t('charDesign.creditsUnit', {
              count: formatCharacterCredits(quotedCredits),
            })}
            loading={submitting}
            disabled={submitting}
            onPress={onConfirmGenerate}
            style={{ flex: 1 }}
          />
        }
      >
        <View style={styles.sheetGap}>
          {confirmVisuals.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.confirmStrip}
            >
              {confirmVisuals.map((item) => {
                const bundled =
                  typeof item.source === 'number' ||
                  isCharacterDesignBundledSource(item.source);
                return (
                  <View key={item.key} style={styles.confirmItem}>
                    <View
                      style={
                        item.isSquare ? styles.confirmThumbSquare : styles.confirmThumb
                      }
                    >
                      <AmbientMediaImage
                        source={item.source}
                        fit={item.isContain ? 'ambient-contain' : 'cover'}
                        contentPosition={
                          item.contentPosition ?? (item.isContain ? 'center' : 'top')
                        }
                        allowSlightHorizontalCover={Boolean(item.allowSlightHorizontalCover)}
                        blurRadius={8}
                        loadingPlaceholder={bundled ? 'none' : 'shimmer'}
                        transition={bundled ? 0 : 120}
                        priority="high"
                      />
                      <View pointerEvents="none" style={styles.thumbHairlineOverlay} />
                      {item.swatch ? (
                        <View pointerEvents="none" style={styles.colorDotShellSm}>
                          <View
                            style={[
                              styles.colorDotFill,
                              { backgroundColor: item.swatch },
                            ]}
                          />
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.confirmLabel} numberOfLines={1}>
                      {item.label}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>
          ) : null}

          <View style={styles.summaryBox}>
            {!isCnDomestic ? (
              <View style={styles.summaryPair}>
                <Text style={styles.summaryCat}>{t('charDesign.tierShort')}</Text>
                <Text style={styles.summaryVal}>{activeTierLabel}</Text>
              </View>
            ) : null}
            {activeCloudEntries.map((entry) => {
              const cat = orderedCategories.find((c) => c.id === entry.slot);
              return (
                <View key={`cloud:${entry.slot}`} style={styles.summaryPair}>
                  <Text style={styles.summaryCat}>
                    {cat ? getCharacterCategoryShortLabel(cat, locale) : entry.slot}
                  </Text>
                  <Text style={styles.summaryVal}>{entry.ref.title}</Text>
                </View>
              );
            })}
            {selectedEntries.map((item) => (
              <View key={`${item.cat.id}:${item.opt.id}`} style={styles.summaryPair}>
                <Text style={styles.summaryCat}>
                  {getCharacterCategoryShortLabel(item.cat, locale)}
                </Text>
                {item.opt.swatch ? (
                  <View
                    style={[
                      styles.inlineSwatch,
                      { backgroundColor: item.opt.swatch },
                    ]}
                  />
                ) : null}
                <Text style={styles.summaryVal}>
                  {getCharacterOptionLabel(item.opt, locale)}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.specRow}>
            <Text style={styles.specLabel}>{t('charDesign.outputSpecLabel')}</Text>
            <Text style={styles.specValue}>
              {isCnDomestic
                ? t('charDesign.outputSpecCnDual')
                : t('charDesign.outputSpecValue')}
            </Text>
          </View>
        </View>
      </BottomSheetModal>

      <BottomSheetModal
        visible={activeSheet === 'photo'}
        title={
          draft.refPhoto ? t('charDesign.changeRefTitle') : t('charDesign.uploadRefTitle')
        }
        presentation="overlay"
        onClose={onClose}
        overlay={likenessConsentSheet}
      >
        <View style={styles.sheetGap}>
          <InkButton label={t('common.pickFromAlbum')} onPress={onPickFromAlbum} />
          <InkButton
            label={t('styling.takePhotoNow')}
            variant="secondary"
            onPress={onTakePhoto}
          />
          {dataMode === 'mock' ? (
            <InkButton
              label={t('charDesign.loadSampleRef')}
              variant="secondary"
              onPress={onLoadSampleRef}
            />
          ) : null}
          {draft.refPhoto ? (
            <InkButton
              label={t('charDesign.removeRef')}
              variant="secondary"
              onPress={() => {
                onRemoveRefPhoto();
                onClose();
              }}
            />
          ) : null}
        </View>
      </BottomSheetModal>

      <BottomSheetModal
        visible={activeSheet === 'presets'}
        title={t('charDesign.presetsTitle')}
        presentation="overlay"
        onClose={onClose}
      >
        <View style={styles.presetGrid}>
          {presets.map((preset) => {
            const tierMeta = taxonomy.tiers.find((item) => item.id === preset.tier);
            const tierLabel = tierMeta
              ? getCharacterTierLabel(tierMeta, locale)
              : preset.tier;
            return (
              <SpringPressable
                key={preset.id}
                accessibilityRole="button"
                haptic
                onPress={() => onApplyPreset(preset)}
                containerStyle={styles.presetCardWrap}
                style={styles.presetCard}
              >
                <View style={styles.presetImgBox}>
                  <Image
                    source={getPresetPreviewAsset(preset.previewAssetKey) || (MEDIA_ASSETS.starmiroModelBase as number)}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    contentPosition="top"
                    cachePolicy="disk"
                  />
                </View>
                <View style={styles.presetInfo}>
                  <Text style={styles.presetName} numberOfLines={1}>
                    {getCharacterPresetName(preset, locale)}
                  </Text>
                  {!isCnDomestic ? (
                    <Text style={styles.presetTier} numberOfLines={1}>
                      {tierLabel}
                    </Text>
                  ) : null}
                </View>
              </SpringPressable>
            );
          })}
        </View>
      </BottomSheetModal>
    </>
  );
}
