import { Image } from 'expo-image';
import { Gem, Lock, Unlock, X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  isCharacterDesignBundledSource,
  resolveCharacterDesignMediaSource,
} from '@/assets/character-design-media';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { SpringPressable } from '@/components/ui/SpringPressable';
import type { AppLocale } from '@/domain/influencer/app-edition';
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
} from './CharacterDesignHelpers';
import type { SelectedTraitEntry } from './CharacterDesignStage';
import { characterDesignStyles as styles } from './styles';

export type CharacterDesignSheetKind = 'summary' | 'confirm' | 'photo' | 'presets' | null;

export interface CharacterDesignSheetsProps {
  accent: ReturnType<typeof useThemeAccent>;
  t: ReturnType<typeof useT>;
  locale: AppLocale;
  dataMode: 'mock' | 'live';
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
  const pickedCats = orderedCategories.filter(
    (cat) => (draft.selection[cat.id]?.length ?? 0) > 0,
  );

  const confirmVisuals: {
    key: string;
    source: string | number;
    label: string;
  }[] = [];
  if (draft.refPhoto) {
    confirmVisuals.push({
      key: 'ref-photo',
      source: draft.refPhoto.uri,
      label: t('charDesign.refThumbLabel'),
    });
  }
  for (const item of selectedEntries) {
    if (item.opt.imageUrl) {
      const resolved = resolveCharacterDesignMediaSource(item.opt.imageUrl) ?? item.opt.imageUrl;
      confirmVisuals.push({
        key: `${item.cat.id}:${item.opt.id}`,
        source: resolved,
        label: getCharacterOptionLabel(item.opt, locale),
      });
    }
  }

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
          <View style={styles.specRow}>
            <Text style={styles.specLabel}>{t('charDesign.tierTitle')}</Text>
            <Text style={styles.specValue}>{activeTierLabel}</Text>
          </View>

          {pickedCats.length === 0 ? (
            <View style={styles.specRow}>
              <Text style={styles.specLabel}>{t('charDesign.summaryEmpty')}</Text>
            </View>
          ) : (
            pickedCats.map((cat) => {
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
            })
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
                const bundled = isCharacterDesignBundledSource(item.source);
                return (
                  <View key={item.key} style={styles.confirmItem}>
                    <View style={styles.confirmThumb}>
                      <Image
                        source={item.source}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        contentPosition="top"
                        cachePolicy="memory-disk"
                        enforceEarlyResizing
                        transition={bundled ? 0 : 120}
                      />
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
            <View style={styles.summaryPair}>
              <Text style={styles.summaryCat}>{t('charDesign.tierShort')}</Text>
              <Text style={styles.summaryVal}>{activeTierLabel}</Text>
            </View>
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
            <Text style={styles.specValue}>{t('charDesign.outputSpecValue')}</Text>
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
          {CHARACTER_DESIGN_PRESETS.map((preset) => {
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
                  <Text style={styles.presetTier} numberOfLines={1}>
                    {tierLabel}
                  </Text>
                </View>
              </SpringPressable>
            );
          })}
        </View>
      </BottomSheetModal>
    </>
  );
}
