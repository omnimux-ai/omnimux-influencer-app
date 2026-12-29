import { Image } from 'expo-image';
import { Check, Lock, RotateCcw, Slash, Unlock } from 'lucide-react-native';
import { FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  isCharacterDesignBundledSource,
  resolveCharacterDesignMediaSource,
} from '@/assets/character-design-media';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { InkButton } from '@/components/ui/InkButton';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import type { AppLocale } from '@/domain/influencer/app-edition';
import {
  getCharacterCategoryLabel,
  getCharacterCategoryShortLabel,
  getCharacterOptionLabel,
  getCharacterTierLabel,
  type CharacterDesignCategory,
  type CharacterDesignOption,
  type CharacterDesignTaxonomy,
} from '@/domain/influencer/character-design-taxonomy';
import {
  countLockedCharacterCategories,
  type CharacterDesignDraftState,
} from '@/domain/influencer/character-design-state';
import type { CharacterTier } from '@/domain/influencer/types';
import type { useT } from '@/i18n';
import { COLORS } from '@/theme/tokens';
import type { useThemeAccent } from '@/theme/use-theme-accent';
import {
  CHARACTER_DESIGN_TIER_TAB_ID,
  isLightHexSwatch,
  renderCharacterCategoryIcon,
} from './CharacterDesignHelpers';
import { characterDesignStyles as styles } from './styles';

const OPT_CARD_WIDTH = 76;
const CARDS_RAIL_PAD = 12;
const CARDS_RAIL_GAP = 8;

const getOptionItemLayout = (_: unknown, index: number) => ({
  length: OPT_CARD_WIDTH,
  offset: CARDS_RAIL_PAD + (OPT_CARD_WIDTH + CARDS_RAIL_GAP) * index,
  index,
});

export interface CharacterDesignDockProps {
  accent: ReturnType<typeof useThemeAccent>;
  t: ReturnType<typeof useT>;
  locale: AppLocale;
  taxonomy: CharacterDesignTaxonomy;
  orderedCategories: CharacterDesignCategory[];
  draft: CharacterDesignDraftState;
  activeCatId: string | null;
  isResultMode: boolean;
  resultView: 'single' | 'multiview';
  savedToIdentities: boolean;
  saveLabel: string;
  saveBusy: boolean;
  onSelectCategoryTab: (catId: string) => void;
  onSwitchTier: (tier: CharacterTier) => void;
  onToggleOption: (cat: CharacterDesignCategory, opt: CharacterDesignOption) => void;
  onClearCategory: (catId: string) => void;
  onToggleLock: (catId: string) => void;
  onChangeResultView: (view: 'single' | 'multiview') => void;
  onSaveToIdentities: () => void;
  onGoRemake: () => void;
  onGoStyling: () => void;
  onSavePhoto: () => void;
}

export function CharacterDesignDock(props: CharacterDesignDockProps) {
  const insets = useSafeAreaInsets();
  const {
    accent,
    t,
    locale,
    taxonomy,
    orderedCategories,
    draft,
    activeCatId,
    isResultMode,
    resultView,
    savedToIdentities,
    saveLabel,
    saveBusy,
    onSelectCategoryTab,
    onSwitchTier,
    onToggleOption,
    onClearCategory,
    onToggleLock,
    onChangeResultView,
    onSaveToIdentities,
    onGoRemake,
    onGoStyling,
    onSavePhoto,
  } = props;

  if (isResultMode) {
    return (
      <View
        style={[
          styles.resultDock,
          { paddingBottom: Math.max(insets.bottom + 10, 18) },
        ]}
      >
        <SegmentedTrack<'single' | 'multiview'>
          value={resultView}
          onChange={onChangeResultView}
          options={[
            { value: 'single', label: t('charDesign.resultSingle') },
            { value: 'multiview', label: t('charDesign.resultMultiview') },
          ]}
        />
        <InkButton
          label={
            savedToIdentities
              ? t('charDesign.savedToIdentities')
              : t('charDesign.saveToIdentities')
          }
          variant={savedToIdentities ? 'secondary' : 'primary'}
          onPress={onSaveToIdentities}
        />
        <View style={styles.resultSubRow}>
          <SpringPressable
            accessibilityRole="button"
            haptic
            onPress={onGoRemake}
            containerStyle={styles.resultSubBtnWrap}
            style={styles.resultSubBtn}
          >
            <Text style={styles.resultSubBtnText} numberOfLines={1}>
              {t('charDesign.goRemake')}
            </Text>
          </SpringPressable>
          <SpringPressable
            accessibilityRole="button"
            haptic
            onPress={onGoStyling}
            containerStyle={styles.resultSubBtnWrap}
            style={styles.resultSubBtn}
          >
            <Text style={styles.resultSubBtnText} numberOfLines={1}>
              {t('charDesign.goStyling')}
            </Text>
          </SpringPressable>
          <SpringPressable
            accessibilityRole="button"
            disabled={saveBusy}
            haptic
            onPress={onSavePhoto}
            containerStyle={styles.resultSubBtnWrap}
            style={styles.resultSubBtn}
          >
            <Text style={styles.resultSubBtnText} numberOfLines={1}>
              {saveLabel}
            </Text>
          </SpringPressable>
        </View>
      </View>
    );
  }

  const activeCategory =
    activeCatId && activeCatId !== CHARACTER_DESIGN_TIER_TAB_ID
      ? orderedCategories.find((c) => c.id === activeCatId) ?? null
      : null;

  return (
    <View style={styles.bottomDock}>
      {activeCatId === CHARACTER_DESIGN_TIER_TAB_ID ? (
        <View style={styles.optionTray}>
          <View style={styles.panelHead}>
            <View style={styles.panelHeadLeft}>
              <Text style={styles.panelCatTitle}>{t('charDesign.tierTitle')}</Text>
              <Text style={styles.panelCatMeta}>
                {t('charDesign.dimCount', { count: orderedCategories.length })}
              </Text>
            </View>
            <Text style={styles.panelCatMeta}>
              {t('charDesign.lockedCount', {
                count: countLockedCharacterCategories(draft, taxonomy),
              })}
            </Text>
          </View>
          <View style={styles.tierGridRow}>
            {taxonomy.tiers.map((tierOpt) => {
              const picked = draft.tier === tierOpt.id;
              const tierLabel = getCharacterTierLabel(tierOpt, locale);
              const tierSource = resolveCharacterDesignMediaSource(tierOpt.imageUrl) ?? tierOpt.imageUrl;
              const tierBundled = isCharacterDesignBundledSource(tierSource);
              return (
                <SpringPressable
                  key={tierOpt.id}
                  accessibilityRole="button"
                  accessibilityLabel={tierLabel}
                  accessibilityState={{ selected: picked }}
                  haptic
                  onPress={() => onSwitchTier(tierOpt.id)}
                  containerStyle={styles.tierCardWrap}
                  style={styles.tierCard}
                >
                  <View
                    style={[
                      styles.tierThumb,
                      picked && { borderColor: accent.primary },
                    ]}
                  >
                    <AmbientMediaImage
                      source={tierSource}
                      fit="ambient-contain"
                      contentPosition="center"
                      studioBackgroundColor={COLORS.textPrimary}
                      loadingPlaceholder={tierBundled ? 'none' : 'shimmer'}
                      transition={tierBundled ? 0 : 120}
                      priority="high"
                    />
                    {picked ? (
                      <View
                        style={[
                          styles.checkBadge,
                          { backgroundColor: accent.primary },
                        ]}
                      >
                        <Check size={12} color={accent.onPrimary} strokeWidth={2.8} />
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.optLabel,
                      picked && { color: accent.light, fontWeight: '600' },
                    ]}
                    numberOfLines={1}
                  >
                    {tierLabel}
                  </Text>
                </SpringPressable>
              );
            })}
          </View>
        </View>
      ) : activeCategory ? (
        <View style={styles.optionTray}>
          {(() => {
            const pickedVals = draft.selection[activeCategory.id] ?? [];
            const isLocked = Boolean(draft.locks[activeCategory.id]);
            const catLabel = getCharacterCategoryLabel(activeCategory, locale);
            const metaText =
              activeCategory.max > 1
                ? t('charDesign.multiSelected', {
                    count: pickedVals.length,
                    max: activeCategory.max,
                  })
                : t('charDesign.singleSelected', { count: pickedVals.length });

            return (
              <>
                <View style={styles.panelHead}>
                  <View style={styles.panelHeadLeft}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('charDesign.removeDimA11y', {
                        label: catLabel,
                      })}
                      disabled={pickedVals.length === 0}
                      onPress={() => onClearCategory(activeCategory.id)}
                      style={[
                        styles.clearBtn,
                        pickedVals.length === 0 && styles.clearBtnDisabled,
                      ]}
                    >
                      <RotateCcw
                        size={14}
                        color={
                          pickedVals.length === 0
                            ? COLORS.textSecondary
                            : COLORS.textPrimary
                        }
                        strokeWidth={2}
                      />
                      <Text style={styles.clearBtnText}>{t('common.clear')}</Text>
                    </Pressable>
                    <Text style={styles.panelCatTitle} numberOfLines={1}>
                      {catLabel}
                    </Text>
                    <Text style={styles.panelCatMeta} numberOfLines={1}>
                      {metaText}
                    </Text>
                  </View>

                  <SpringPressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      isLocked
                        ? t('charDesign.unlockDimA11y', { label: catLabel })
                        : t('charDesign.lockDimA11y', { label: catLabel })
                    }
                    accessibilityState={{ selected: isLocked }}
                    haptic
                    onPress={() => onToggleLock(activeCategory.id)}
                    style={[
                      styles.lockBtn,
                      isLocked && {
                        backgroundColor: accent.container,
                        borderColor: accent.border,
                      },
                    ]}
                  >
                    {isLocked ? (
                      <Lock size={16} color={accent.primary} strokeWidth={2} />
                    ) : (
                      <Unlock size={16} color={COLORS.textSecondary} strokeWidth={2} />
                    )}
                  </SpringPressable>
                </View>

                {activeCategory.kind === 'color' ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.cardsRailColor}
                  >
                    {activeCategory.options.map((opt) => {
                      const picked = pickedVals.includes(opt.id);
                      const optLabel = getCharacterOptionLabel(opt, locale);
                      const isNatural = !opt.swatch;
                      return (
                        <SpringPressable
                          key={opt.id}
                          accessibilityRole="button"
                          accessibilityLabel={optLabel}
                          accessibilityState={{ selected: picked }}
                          haptic
                          onPress={() => onToggleOption(activeCategory, opt)}
                          style={styles.colorCard}
                        >
                          <View
                            style={[
                              styles.colorDiscWrap,
                              picked && { borderColor: accent.primary },
                            ]}
                          >
                            <View
                              style={[
                                styles.colorDisc,
                                isNatural
                                  ? styles.colorDiscNatural
                                  : { backgroundColor: opt.swatch },
                              ]}
                            >
                              {isNatural ? (
                                <Slash
                                  size={16}
                                  color={COLORS.textSecondary}
                                  strokeWidth={1.8}
                                />
                              ) : picked ? (
                                <Check
                                  size={15}
                                  color={
                                    isLightHexSwatch(opt.swatch)
                                      ? COLORS.bgApp
                                      : COLORS.textPrimary
                                  }
                                  strokeWidth={3}
                                />
                              ) : null}
                            </View>
                          </View>
                          <Text
                            style={[
                              styles.optLabel,
                              picked && { color: accent.light, fontWeight: '600' },
                            ]}
                            numberOfLines={1}
                          >
                            {optLabel}
                          </Text>
                        </SpringPressable>
                      );
                    })}
                  </ScrollView>
                ) : activeCategory.kind === 'text' ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.cardsRailText}
                  >
                    {activeCategory.options.map((opt) => {
                      const picked = pickedVals.includes(opt.id);
                      const optLabel = getCharacterOptionLabel(opt, locale);
                      return (
                        <SpringPressable
                          key={opt.id}
                          accessibilityRole="button"
                          accessibilityLabel={optLabel}
                          accessibilityState={{ selected: picked }}
                          haptic
                          onPress={() => onToggleOption(activeCategory, opt)}
                          style={[
                            styles.textChip,
                            picked && {
                              backgroundColor: accent.container,
                              borderColor: accent.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.textChipLabel,
                              picked && { color: accent.onContainer, fontWeight: '600' },
                            ]}
                          >
                            {optLabel}
                          </Text>
                        </SpringPressable>
                      );
                    })}
                  </ScrollView>
                ) : (
                  <FlatList<CharacterDesignOption>
                    horizontal
                    data={activeCategory.options}
                    keyExtractor={(opt) => opt.id}
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.cardsRail}
                    getItemLayout={getOptionItemLayout}
                    initialNumToRender={8}
                    maxToRenderPerBatch={8}
                    windowSize={5}
                    removeClippedSubviews={Platform.OS === 'android'}
                    renderItem={({ item: opt, index }) => {
                      const picked = pickedVals.includes(opt.id);
                      const optLabel = getCharacterOptionLabel(opt, locale);
                      const optSource = resolveCharacterDesignMediaSource(opt.imageUrl);
                      const optBundled = isCharacterDesignBundledSource(optSource);
                      return (
                        <SpringPressable
                          accessibilityRole="button"
                          accessibilityLabel={optLabel}
                          accessibilityState={{ selected: picked }}
                          haptic
                          onPress={() => onToggleOption(activeCategory, opt)}
                          style={styles.optCard}
                        >
                          <View
                            style={[
                              styles.optThumb,
                              picked && { borderColor: accent.primary },
                            ]}
                          >
                            {optSource ? (
                              <Image
                                source={optSource}
                                style={StyleSheet.absoluteFill}
                                contentFit="cover"
                                contentPosition="top"
                                cachePolicy="memory-disk"
                                enforceEarlyResizing
                                priority={index < 8 ? 'high' : 'normal'}
                                transition={optBundled ? 0 : 120}
                                recyclingKey={`${activeCategory.id}:${opt.id}`}
                              />
                            ) : (
                              <View style={styles.optFallback}>
                                <Text style={styles.optFallbackText} numberOfLines={2}>
                                  {optLabel}
                                </Text>
                              </View>
                            )}
                            {picked ? (
                              <View
                                style={[
                                  styles.checkBadge,
                                  { backgroundColor: accent.primary },
                                ]}
                              >
                                <Check size={12} color={accent.onPrimary} strokeWidth={2.8} />
                              </View>
                            ) : null}
                          </View>
                          <Text
                            style={[
                              styles.optLabel,
                              picked && { color: accent.light, fontWeight: '600' },
                            ]}
                            numberOfLines={1}
                          >
                            {optLabel}
                          </Text>
                        </SpringPressable>
                      );
                    }}
                  />
                )}
              </>
            );
          })()}
        </View>
      ) : null}

      {activeCatId ? <View style={styles.dockHairline} /> : null}

      <View
        style={[
          styles.catMenuBar,
          { paddingBottom: Math.max(insets.bottom + 4, 12) },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catMenuRail}
        >
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('charDesign.tierTitle')}
            accessibilityState={{
              selected: activeCatId === CHARACTER_DESIGN_TIER_TAB_ID,
            }}
            haptic
            onPress={() => onSelectCategoryTab(CHARACTER_DESIGN_TIER_TAB_ID)}
            style={[
              styles.catMenuItem,
              activeCatId === CHARACTER_DESIGN_TIER_TAB_ID && styles.catMenuItemActive,
            ]}
          >
            {renderCharacterCategoryIcon(
              CHARACTER_DESIGN_TIER_TAB_ID,
              activeCatId === CHARACTER_DESIGN_TIER_TAB_ID
                ? COLORS.textPrimary
                : COLORS.textMuted,
              activeCatId === CHARACTER_DESIGN_TIER_TAB_ID ? 2 : 1.7,
            )}
            <Text
              style={[
                styles.catMenuLabel,
                activeCatId === CHARACTER_DESIGN_TIER_TAB_ID &&
                  styles.catMenuLabelActive,
              ]}
            >
              {t('charDesign.tierShort')}
            </Text>
          </SpringPressable>

          {orderedCategories.map((cat) => {
            const active = activeCatId === cat.id;
            const hasPick = (draft.selection[cat.id]?.length ?? 0) > 0;
            const isLocked = Boolean(draft.locks[cat.id]);
            return (
              <SpringPressable
                key={cat.id}
                accessibilityRole="button"
                accessibilityLabel={getCharacterCategoryLabel(cat, locale)}
                accessibilityState={{ selected: active }}
                haptic
                onPress={() => onSelectCategoryTab(cat.id)}
                style={[styles.catMenuItem, active && styles.catMenuItemActive]}
              >
                {isLocked ? (
                  <View style={styles.catLockMark}>
                    <Lock size={10} color={accent.primary} strokeWidth={2.4} />
                  </View>
                ) : null}
                {hasPick ? (
                  <View
                    style={[styles.catDot, { backgroundColor: accent.primary }]}
                  />
                ) : null}
                {renderCharacterCategoryIcon(
                  cat.id,
                  active ? COLORS.textPrimary : COLORS.textMuted,
                  active ? 2 : 1.7,
                )}
                <Text
                  style={[styles.catMenuLabel, active && styles.catMenuLabelActive]}
                  numberOfLines={1}
                >
                  {getCharacterCategoryShortLabel(cat, locale)}
                </Text>
              </SpringPressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}
