import {
  Gem,
} from 'lucide-react-native';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import {
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { AspectRatioPicker } from '@/components/ui/AspectRatioPicker';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import type { shouldShowDailyFreeStylingBadge } from '@/domain/influencer/app-billing';
import type {
  StylingGenerationTierId,
  StylingOutputViewMode,
  resolveStylingImageBudget,
  validateStylingReadiness,
} from '@/domain/influencer/styling';
import type { IdentityAspectRatio } from '@/domain/influencer/types';
import type { useT } from '@/i18n';
import { COLORS } from '@/theme/tokens';
import type { useThemeAccent } from '@/theme/use-theme-accent';
import { stylingWorkbenchStyles as styles } from './styles';
import type { StylingSubjectDraft, StylingWorkbenchProps } from './StylingWorkbenchHelpers';

export interface StylingSpecSelectorsProps {
  t: ReturnType<typeof useT>;
  showViewMode?: boolean;
  outputViewMode: StylingOutputViewMode;
  setOutputViewMode: Dispatch<SetStateAction<StylingOutputViewMode>>;
  tierId: StylingGenerationTierId;
  setTierId: Dispatch<SetStateAction<StylingGenerationTierId>>;
  isStudioSheet: boolean;
  effectiveAspectRatio: IdentityAspectRatio;
  setAspectRatio: Dispatch<SetStateAction<IdentityAspectRatio>>;
  aspectRatioOptions: { value: IdentityAspectRatio; label: string }[];
}

export function StylingSpecSelectors(p: StylingSpecSelectorsProps) {
  const {
    aspectRatioOptions,
    effectiveAspectRatio,
    isStudioSheet,
    outputViewMode,
    setAspectRatio,
    setOutputViewMode,
    setTierId,
    showViewMode,
    t,
    tierId,
  } = p;
  const opts = { showViewMode };
  return (
    <>
      {opts?.showViewMode ? (
        <View style={styles.sheetSection}>
          <Text style={styles.sheetFieldLabel}>{t('styling.outputView')}</Text>
          <SegmentedTrack<StylingOutputViewMode>
            value={outputViewMode}
            onChange={setOutputViewMode}
            options={[
              { value: 'single', label: t('studio.viewSingle') },
              { value: 'three_view', label: t('studio.viewThree') },
              { value: 'six_view', label: t('studio.viewSix') },
            ]}
          />
        </View>
      ) : null}

      <View style={styles.sheetSection}>
        <Text style={styles.sheetFieldLabel}>{t('styling.outputTier')}</Text>
        <SegmentedTrack<StylingGenerationTierId>
          value={tierId}
          onChange={setTierId}
          options={[
            { value: 'fast', label: t('styling.tierFast') },
            { value: 'studio', label: t('styling.tierStudio') },
          ]}
        />
      </View>

      {!(opts?.showViewMode && isStudioSheet) ? (
        <View style={styles.sheetSection}>
          <Text style={styles.sheetFieldLabel}>{t('styling.aspectRatio')}</Text>
          <AspectRatioPicker
            value={effectiveAspectRatio}
            onChange={setAspectRatio}
            options={aspectRatioOptions}
          />
        </View>
      ) : null}
    </>
  );
}

export interface StylingConfirmSheetsProps {
  accent: ReturnType<typeof useThemeAccent>;
  t: ReturnType<typeof useT>;
  activeBudget: ReturnType<typeof resolveStylingImageBudget>;
  confirmMediaItems: { key: string; label: string; source: string | number; isContain?: boolean }[];
  confirmPromptSummaryItems: { key: string; categoryLabel: string; valueLabel: string; swatch?: string }[];
  confirmSheetOpen: boolean;
  dailyFreeStyling: ReturnType<typeof shouldShowDailyFreeStylingBadge>;
  dataMode: 'mock' | 'live';
  dispatchingSubmit: boolean;
  freeOnboardingSingleView: boolean;
  handlePickSubjectsFromAlbum: (mode?: 'append' | 'replace') => void;
  handleStartGenerate: (promptOverride?: string) => Promise<void>;
  handleTakeSubjectPhoto: () => void;
  isGenerating: boolean;
  isSubjectImageFailed: boolean;
  likenessConsentSheet: ReactNode;
  photoSheetOpen: boolean;
  pickingSubjects: boolean;
  prompt: string;
  props: StylingWorkbenchProps;
  readinessCheck: ReturnType<typeof validateStylingReadiness>;
  replaceWithSingleSubject: (
    uri: string | number,
    opts?: { meta?: { bytes?: number; mimeType?: string }; closeSheet?: boolean; guided?: boolean },
  ) => void;
  setConfirmSheetOpen: Dispatch<SetStateAction<boolean>>;
  setPhotoSheetOpen: Dispatch<SetStateAction<boolean>>;
  setPrompt: Dispatch<SetStateAction<string>>;
  specSelectors: ReactNode;
  stylingPriceLabel: string;
  subjects: StylingSubjectDraft[];
}

export function StylingConfirmSheets(p: StylingConfirmSheetsProps) {
  const {
    accent,
    activeBudget,
    confirmMediaItems,
    confirmPromptSummaryItems,
    confirmSheetOpen,
    dailyFreeStyling,
    dataMode,
    dispatchingSubmit,
    freeOnboardingSingleView,
    handlePickSubjectsFromAlbum,
    handleStartGenerate,
    handleTakeSubjectPhoto,
    isGenerating,
    isSubjectImageFailed,
    likenessConsentSheet,
    photoSheetOpen,
    pickingSubjects,
    prompt,
    props,
    readinessCheck,
    replaceWithSingleSubject,
    setConfirmSheetOpen,
    setPhotoSheetOpen,
    setPrompt,
    specSelectors,
    stylingPriceLabel,
    subjects,
    t,
  } = p;
  const renderSpecSelectors = (_opts?: { showViewMode?: boolean }) => specSelectors;
  return (
    <>
      {/* Photo Source Sheet */}
      {/* app/identity-studio.tsx already wraps StylingWorkbench in KeyboardAvoidingView. */}
      <BottomSheetModal
        visible={photoSheetOpen}
        title={
          props.guideMode === 'onboarding_live_portrait'
            ? t('styling.pickLiveShotTitle')
            : subjects.length > 0 && !isSubjectImageFailed
              ? t('styling.addSubjectTitle')
              : t('styling.baseSubjectTitle')
        }
        presentation="overlay"
        avoidKeyboard={false}
        onClose={() => setPhotoSheetOpen(false)}
      >
        <View style={styles.sheetGap}>
          {subjects.length > 0 && activeBudget.remainingSubjectSlots > 0 ? (
            <InkButton
              label={t('styling.addFromAlbum')}
              loading={pickingSubjects}
              onPress={() => void handlePickSubjectsFromAlbum('append')}
            />
          ) : null}
          {subjects.length === 0 || isSubjectImageFailed ? (
            <InkButton
              label={subjects.length > 0 ? t('styling.repick') : t('common.pickFromAlbum')}
              variant={
                subjects.length > 0 && activeBudget.remainingSubjectSlots > 0
                  ? 'secondary'
                  : 'primary'
              }
              loading={
                pickingSubjects && !(subjects.length > 0 && activeBudget.remainingSubjectSlots > 0)
              }
              onPress={() => void handlePickSubjectsFromAlbum('replace')}
            />
          ) : null}
          {subjects.length === 0 || activeBudget.remainingSubjectSlots > 0 ? (
            <InkButton
              label={t('styling.takePhotoNow')}
              variant="secondary"
              onPress={() => void handleTakeSubjectPhoto()}
            />
          ) : null}
          {dataMode === 'mock' && subjects.length === 0 ? (
            <InkButton
              label={t('styling.loadSample')}
              variant="secondary"
              onPress={() => {
                replaceWithSingleSubject(MEDIA_ASSETS.starmiroModelBase as number, {
                  closeSheet: true,
                  guided: true,
                });
              }}
            />
          ) : null}
        </View>
      </BottomSheetModal>

      {likenessConsentSheet}

      {/* Pre-Generate Confirm Sheet */}
      {/* app/identity-studio.tsx already wraps StylingWorkbench in KeyboardAvoidingView. */}
      <BottomSheetModal
        visible={confirmSheetOpen}
        title={t('styling.confirmSheetTitle')}
        presentation="overlay"
        avoidKeyboard={false}
        onClose={() => {
          if (!dispatchingSubmit && !isGenerating) {
            setConfirmSheetOpen(false);
          }
        }}
        footerTop={
          !readinessCheck.ok && readinessCheck.reason ? (
            <Text style={styles.readinessHint}>{readinessCheck.reason}</Text>
          ) : undefined
        }
        footer={
          <InkButton
            label={t('styling.startGenerate')}
            trailingIcon={
              freeOnboardingSingleView || dailyFreeStyling.free ? undefined : (
                <Gem size={14} color={accent.onPrimary} />
              )
            }
            trailingLabel={stylingPriceLabel}
            loading={dispatchingSubmit || isGenerating}
            disabled={!readinessCheck.ok || dispatchingSubmit || isGenerating}
            onPress={() => void handleStartGenerate()}
            style={{ flex: 1 }}
          />
        }
      >
        <View style={styles.sheetGap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.confirmStrip}
          >
            {confirmMediaItems.map((item) => (
              <View key={item.key} style={styles.confirmItem}>
                <View style={styles.confirmThumb}>
                  <AmbientMediaImage
                    source={item.source}
                    fit={item.key === 'body_type' ? 'cover' : item.isContain ? 'ambient-contain' : 'cover'}
                    contentPosition={item.key === 'body_type' || item.isContain ? 'center' : 'top'}
                    allowSlightHorizontalCover={
                      item.key !== 'body_type' && item.key !== 'furniture' && item.isContain
                    }
                    studioBackgroundColor={
                      item.key === 'furniture'
                        ? COLORS.surfaceStudioGrey
                        : undefined
                    }
                    loadingPlaceholder={
                      item.key === 'body_type' || item.key === 'furniture'
                        ? 'none'
                        : undefined
                    }
                    blurRadius={8}
                  />
                </View>
                <Text style={styles.confirmItemLabel} numberOfLines={1}>
                  {item.label}
                </Text>
              </View>
            ))}
          </ScrollView>

          {confirmPromptSummaryItems.length > 0 ? (
            <View style={styles.confirmSummaryBox}>
              {confirmPromptSummaryItems.map((item) => (
                <View key={item.key} style={styles.confirmSummaryItem}>
                  <Text style={styles.confirmSummaryCat}>{item.categoryLabel}</Text>
                  {item.swatch ? (
                    <View
                      style={[styles.confirmSummarySwatch, { backgroundColor: item.swatch }]}
                    />
                  ) : null}
                  <Text style={styles.confirmSummaryVal}>{item.valueLabel}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {renderSpecSelectors({ showViewMode: true })}

          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            placeholder={t('styling.promptPlaceholder')}
            placeholderTextColor={COLORS.textMuted}
            maxLength={500}
            style={[styles.promptField, { fontSize: 16 }]}
          />
        </View>
      </BottomSheetModal>
    </>
  );
}
