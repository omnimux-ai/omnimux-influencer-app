import * as Haptics from 'expo-haptics';
import {
  Clapperboard,
  Cloud,
  Images,
} from 'lucide-react-native';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { RetouchCloudCatalogRail } from '../RetouchCloudCatalogRail';
import { RetouchTemplateFrameSheet } from '../RetouchTemplateFrameSheet';
import {
  FEMALE_PROP_CATEGORIES,
  type FemalePropCategoryId,
} from '@/domain/influencer/female-props';
import {
  resolveRetouchSourceSheetOptions,
} from '@/domain/influencer/retouch-template-frame';
import {
  resolveStylingImageBudget,
  type StylingCustomUploadItem,
  type StylingMenuCategorySpec,
} from '@/domain/influencer/styling';
import {
  getCloudSubcategoryLabelLocalized,
  getStylingCategoryLabelLocalized,
} from '@/domain/influencer/styling-labels-en';
import type { AppLocale } from '@/domain/influencer/app-edition';
import type { StylingRefSlot } from '@/domain/influencer/types';
import type { useT } from '@/i18n';
import { COLORS } from '@/theme/tokens';
import type { useThemeAccent } from '@/theme/use-theme-accent';
import { stylingWorkbenchStyles as styles } from './styles';
import { renderCategoryIcon, type PreviewTargetState } from './StylingWorkbenchHelpers';

export interface StylingRetouchCloudPickTrayProps {
  accent: ReturnType<typeof useThemeAccent>;
  t: ReturnType<typeof useT>;
  locale: AppLocale;
  dataMode: 'mock' | 'live';
  activeCloudSlot: StylingRefSlot;
  cloudBrowseSeed: string | undefined;
  handleToggleRetouchCloudItem: (item: StylingCustomUploadItem) => void;
  previewTarget: PreviewTargetState | null;
  retouchBudget: ReturnType<typeof resolveStylingImageBudget>;
  retouchCloudCategories: readonly StylingMenuCategorySpec[];
  retouchCloudPropFilter: FemalePropCategoryId;
  retouchReferences: StylingCustomUploadItem[];
  retouchSelectedKeys: Set<string>;
  retouchSelectedSlots: Set<StylingRefSlot>;
  setRetouchCloudCat: Dispatch<SetStateAction<StylingRefSlot>>;
  setRetouchCloudPropFilter: Dispatch<SetStateAction<FemalePropCategoryId>>;
}

export function StylingRetouchCloudPickTray(p: StylingRetouchCloudPickTrayProps) {
  const {
    accent,
    activeCloudSlot,
    cloudBrowseSeed,
    dataMode,
    handleToggleRetouchCloudItem,
    locale,
    previewTarget,
    retouchBudget,
    retouchCloudCategories,
    retouchCloudPropFilter,
    retouchReferences,
    retouchSelectedKeys,
    retouchSelectedSlots,
    setRetouchCloudCat,
    setRetouchCloudPropFilter,
    t,
  } = p;
  return (
              <>
                <View style={styles.templateTray}>
                  <View style={styles.cloudTrayHead}>
                    <Text style={styles.cloudTrayTitle}>{t('styling.cloudAssetsTitle')}</Text>
                    <Text style={styles.cloudTrayCount}>
                      {`${retouchReferences.length}/${retouchBudget.allowedRetouchReferenceMax}`}
                    </Text>
                  </View>
                  {dataMode === 'mock' && activeCloudSlot === 'furniture' ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.subStrip}
                    >
                      {FEMALE_PROP_CATEGORIES.map((cat) => {
                        const picked = retouchCloudPropFilter === cat.id;
                        return (
                          <Pressable
                            key={cat.id}
                            accessibilityRole="button"
                            accessibilityState={{ selected: picked }}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => undefined);
                              setRetouchCloudPropFilter(cat.id as FemalePropCategoryId);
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
                  ) : null}
                  <RetouchCloudCatalogRail
                    activeSlot={activeCloudSlot}
                    dataMode={dataMode}
                    browseSeed={cloudBrowseSeed}
                    propSubCategory={retouchCloudPropFilter}
                    selectedKeys={retouchSelectedKeys}
                    previewKey={previewTarget?.itemId ?? null}
                    onToggleItem={handleToggleRetouchCloudItem}
                  />
                </View>
                <View style={styles.dockHairline} />
                <View style={styles.catMenuBar}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.catMenuRail}
                  >
                    {retouchCloudCategories.map((cat) => {
                      const slot = cat.slot!;
                      const active = activeCloudSlot === slot;
                      const hasPick = retouchSelectedSlots.has(slot);
                      return (
                        <Pressable
                          key={cat.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => {
                            void Haptics.selectionAsync().catch(() => undefined);
                            setRetouchCloudCat(slot);
                            setRetouchCloudPropFilter('all');
                          }}
                          style={[styles.catMenuItem, active && styles.catMenuItemActive]}
                        >
                          {renderCategoryIcon(cat.id, active)}
                          <Text style={[styles.catMenuLabel, active && styles.catMenuLabelActive]}>
                            {getStylingCategoryLabelLocalized(cat.id, cat.label, locale)}
                          </Text>
                          {hasPick ? (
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

export interface StylingRetouchSheetsProps {
  accent: ReturnType<typeof useThemeAccent>;
  t: ReturnType<typeof useT>;
  handleAddRetouchTemplateFrame: (candidate: StylingCustomUploadItem) => void;
  handleEnterRetouchCloudPick: () => void;
  handleOpenRetouchTemplateFrameSheet: () => void;
  handlePickRetouchReferences: () => Promise<void>;
  pickingRetouchRefs: boolean;
  retouchCloudCategories: readonly StylingMenuCategorySpec[];
  retouchSourceSheetOpen: boolean;
  retouchSpecSheetOpen: boolean;
  retouchTemplateSheetOpen: boolean;
  setRetouchSourceSheetOpen: Dispatch<SetStateAction<boolean>>;
  setRetouchSpecSheetOpen: Dispatch<SetStateAction<boolean>>;
  setRetouchTemplateSheetOpen: Dispatch<SetStateAction<boolean>>;
  specSelectors: ReactNode;
}

export function StylingRetouchSheets(p: StylingRetouchSheetsProps) {
  const {
    accent,
    handleAddRetouchTemplateFrame,
    handleEnterRetouchCloudPick,
    handleOpenRetouchTemplateFrameSheet,
    handlePickRetouchReferences,
    pickingRetouchRefs,
    retouchCloudCategories,
    retouchSourceSheetOpen,
    retouchSpecSheetOpen,
    retouchTemplateSheetOpen,
    setRetouchSourceSheetOpen,
    setRetouchSpecSheetOpen,
    setRetouchTemplateSheetOpen,
    specSelectors,
    t,
  } = p;
  const renderSpecSelectors = () => specSelectors;
  return (
    <>
      {/* AI Retouch Reference Source Sheet */}
      {/* app/identity-studio.tsx already wraps StylingWorkbench in KeyboardAvoidingView. */}
      {(() => {
        const retouchSourceOptions = resolveRetouchSourceSheetOptions({
          cloudCategoryCount: retouchCloudCategories.length,
        });
        return (
          <BottomSheetModal
            visible={retouchSourceSheetOpen}
            title={t('styling.addRefTitle')}
            presentation="overlay"
            avoidKeyboard={false}
            onClose={() => setRetouchSourceSheetOpen(false)}
          >
            <View style={styles.sheetGap}>
              {retouchSourceOptions.showCloudAssets ? (
                <InkButton
                  label={t('styling.cloudAssetsTitle')}
                  icon={<Cloud size={18} color={accent.onPrimary} strokeWidth={2} />}
                  onPress={handleEnterRetouchCloudPick}
                />
              ) : null}
              <InkButton
                label={t('common.pickFromAlbum')}
                variant={retouchSourceOptions.albumVariant}
                icon={
                  <Images
                    size={18}
                    color={
                      retouchSourceOptions.albumVariant === 'primary'
                        ? accent.onPrimary
                        : COLORS.textPrimary
                    }
                    strokeWidth={1.9}
                  />
                }
                loading={pickingRetouchRefs}
                onPress={() => {
                  setRetouchSourceSheetOpen(false);
                  void handlePickRetouchReferences();
                }}
              />
              <InkButton
                label={t('styling.templateFrameBtn')}
                variant="secondary"
                icon={<Clapperboard size={18} color={COLORS.textPrimary} strokeWidth={1.9} />}
                onPress={handleOpenRetouchTemplateFrameSheet}
              />
            </View>
          </BottomSheetModal>
        );
      })()}

      <RetouchTemplateFrameSheet
        visible={retouchTemplateSheetOpen}
        onClose={() => setRetouchTemplateSheetOpen(false)}
        onSelectFrame={handleAddRetouchTemplateFrame}
      />

      {/* AI Retouch Spec Settings Sheet */}
      {/* app/identity-studio.tsx already wraps StylingWorkbench in KeyboardAvoidingView. */}
      <BottomSheetModal
        visible={retouchSpecSheetOpen}
        title={t('styling.specSheetTitle')}
        presentation="overlay"
        avoidKeyboard={false}
        onClose={() => setRetouchSpecSheetOpen(false)}
        footer={
          <InkButton
            label={t('common.done')}
            onPress={() => setRetouchSpecSheetOpen(false)}
            style={{ flex: 1 }}
          />
        }
      >
        <View style={styles.sheetGap}>{renderSpecSelectors()}</View>
      </BottomSheetModal>
    </>
  );
}
