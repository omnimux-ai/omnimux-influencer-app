import { Image } from 'expo-image';
import { Gem, Lock, Unlock, X } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { isCharacterDesignBundledSource } from '@/assets/character-design-media';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { CharacterReferenceSheet } from '@/components/remake/StyleReferenceSheet';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import type { LikenessConsentGate } from '@/components/ui/LikenessConsentSheet';
import { SpringPressable } from '@/components/ui/SpringPressable';
import type { AppLocale } from '@/domain/influencer/app-edition';
import { CN_CHARACTER_DESIGN_PRESETS } from '@/domain/influencer/character-design-cn';
import {
  CHARACTER_DESIGN_PRESETS,
  getCharacterCategoryLabel,
  getCharacterCategoryShortLabel,
  getCharacterPresetName,
  getCharacterTierLabel,
  type CharacterDesignPreset,
  type CharacterDesignTaxonomy,
} from '@/domain/influencer/character-design-taxonomy';
import type { CharacterDesignDraftState, CharacterReferenceImage } from '@/domain/influencer/character-design-state';
import type { useT } from '@/i18n';
import { COLORS } from '@/theme/tokens';
import type { useThemeAccent } from '@/theme/use-theme-accent';
import {
  formatCharacterCredits,
  getPresetPreviewAsset,
  type SelectedTraitEntry,
} from './CharacterDesignHelpers';
import { characterDesignStyles as styles } from './styles';

export type CharacterDesignSheetKind = 'summary' | 'confirm' | 'photo' | 'presets' | null;

export interface CharacterDesignSheetsProps {
  accent: ReturnType<typeof useThemeAccent>;
  t: ReturnType<typeof useT>;
  locale: AppLocale;
  dataMode: 'mock' | 'live';
  isCnDomestic: boolean;
  taxonomy: CharacterDesignTaxonomy;
  draft: CharacterDesignDraftState;
  selectedEntries: SelectedTraitEntry[];
  activeSheet: CharacterDesignSheetKind;
  quotedCredits: number;
  submitting: boolean;
  likenessConsent: LikenessConsentGate;
  onClose: () => void;
  onJumpCategory: (catId: string) => void;
  onToggleLock: (catId: string) => void;
  onClearCategory: (catId: string) => void;
  onResetAll: () => void;
  onConfirmGenerate: () => void;
  onApplyReference: (image: CharacterReferenceImage) => void;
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
    draft,
    selectedEntries,
    activeSheet,
    quotedCredits,
    submitting,
    likenessConsent,
    onClose,
    onJumpCategory,
    onToggleLock,
    onClearCategory,
    onResetAll,
    onConfirmGenerate,
    onApplyReference,
    onTakePhoto,
    onLoadSampleRef,
    onRemoveRefPhoto,
    onApplyPreset,
  } = props;

  const activeTierMeta = taxonomy.tiers.find((item) => item.id === draft.tier);
  const activeTierLabel = activeTierMeta
    ? getCharacterTierLabel(activeTierMeta, locale)
    : draft.tier;

  const selectedByCategory = new Map<string, SelectedTraitEntry[]>();
  for (const entry of selectedEntries) {
    const group = selectedByCategory.get(entry.cat.id);
    if (group) group.push(entry);
    else selectedByCategory.set(entry.cat.id, [entry]);
  }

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
  for (const entry of selectedEntries) {
    if (entry.source === undefined) continue;
    confirmVisuals.push({
      ...entry,
      source: entry.source,
      allowSlightHorizontalCover: entry.cat.id === 'costume',
    });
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

          {selectedByCategory.size === 0 ? (
            <View style={styles.specRow}>
              <Text style={styles.specLabel}>{t('charDesign.summaryEmpty')}</Text>
            </View>
          ) : (
            <>
              {Array.from(selectedByCategory.values(), (entries) => {
                const cat = entries[0].cat;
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
                        {entries.map((item) => (
                          <View
                            key={item.key}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                          >
                            {item.swatch ? (
                              <View
                                style={[
                                  styles.inlineSwatch,
                                  { backgroundColor: item.swatch },
                                ]}
                              />
                            ) : null}
                            <Text style={styles.summaryEditValText}>{item.label}</Text>
                          </View>
                        ))}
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
            {selectedEntries.map((item) => (
              <View key={item.key} style={styles.summaryPair}>
                <Text style={styles.summaryCat}>
                  {getCharacterCategoryShortLabel(item.cat, locale)}
                </Text>
                {item.swatch ? (
                  <View
                    style={[
                      styles.inlineSwatch,
                      { backgroundColor: item.swatch },
                    ]}
                  />
                ) : null}
                <Text style={styles.summaryVal}>
                  {item.label}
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

      <CharacterReferenceSheet
        visible={activeSheet === 'photo'}
        title={draft.refPhoto ? t('charDesign.changeRefTitle') : t('charDesign.uploadRefTitle')}
        onClose={onClose}
        onApply={onApplyReference}
        overlay={likenessConsent.sheet}
        ensureConsent={likenessConsent.ensureConsent}
        sourceActions={
          <View style={styles.sheetGap}>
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
        }
      />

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
