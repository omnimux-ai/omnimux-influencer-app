import { Gem } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  getRemakeQualityTierLabel,
  type RemakeQualityTierOption,
} from '@/domain/influencer/remake-quality';
import type { VideoQualityTier } from '@/domain/influencer/types';
import { useLocale, useT } from '@/i18n';
import { COLORS, RADII, SPACING, SQUIRCLE } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface RemakeGenerateSheetProps {
  visible: boolean;
  durationSec: number;
  options: RemakeQualityTierOption[];
  selectedTier: VideoQualityTier | null;
  submitting: boolean;
  syncingAssets?: boolean;
  onSelectTier: (tier: VideoQualityTier) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function RemakeGenerateSheet(props: RemakeGenerateSheetProps) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const selectedOption =
    props.options.find(
      (opt) => opt.tier === props.selectedTier && opt.available,
    ) ?? null;

  return (
    <BottomSheetModal
      visible={props.visible}
      title={t('remakeSheet.chooseQuality')}
      presentation="overlay"
      onClose={() => {
        if (!props.submitting) {
          props.onClose();
        }
      }}
      footerTop={
        selectedOption === null ? (
          <Text style={styles.unavailableHint}>{t('remakeSheet.channelUnavailable')}</Text>
        ) : undefined
      }
      footer={
        <InkButton
          label={
            props.submitting && props.syncingAssets
              ? t('remakeSheet.syncingAssets')
              : t('remakeSheet.confirmGenerate')
          }
          trailingIcon={
            selectedOption && selectedOption.credits !== null && !(props.submitting && props.syncingAssets) ? (
              <Gem size={14} color={accent.onPrimary} />
            ) : undefined
          }
          trailingLabel={
            selectedOption && selectedOption.credits !== null && !(props.submitting && props.syncingAssets)
              ? `${selectedOption.credits} ${t('currency.unit')}`
              : undefined
          }
          disabled={!selectedOption || props.submitting}
          loading={props.submitting}
          onPress={props.onConfirm}
          style={{ flex: 1 }}
        />
      }
    >
      <View style={styles.body}>
        <View style={styles.durationRow}>
          <Text style={styles.durationLabel}>{t('remakeSheet.refDuration')}</Text>
          <Text style={styles.durationValue}>
            {t('remakeSheet.durationSec', { sec: props.durationSec })}
          </Text>
        </View>

        <View accessibilityRole="radiogroup" style={styles.optionList}>
          {props.options.map((option) => {
            const tierLabel = getRemakeQualityTierLabel(option.tier, locale);
            const selected = option.tier === selectedOption?.tier;
            const disabled = !option.available || props.submitting;
            const accessibilityLabel = !option.available
              ? t('remakeSheet.tierUnavailableA11y', {
                  res: option.resolutionLabel,
                  label: tierLabel,
                })
              : option.credits !== null
                ? t('remakeSheet.tierCreditsA11y', {
                    res: option.resolutionLabel,
                    label: tierLabel,
                    credits: option.credits,
                  })
                : t('remakeSheet.tierActualA11y', {
                    res: option.resolutionLabel,
                    label: tierLabel,
                  });

            return (
              <SpringPressable
                key={option.tier}
                accessibilityRole="radio"
                accessibilityLabel={accessibilityLabel}
                accessibilityState={{ checked: selected, disabled }}
                disabled={disabled}
                haptic
                pressScale={0.97}
                onPress={() => props.onSelectTier(option.tier)}
                style={[
                  styles.optionRow,
                  selected && {
                    backgroundColor: accent.container,
                    borderColor: accent.border,
                  },
                  !option.available && styles.optionRowDisabled,
                ]}
              >
                <View style={styles.optionLeft}>
                  <Text style={styles.optionCode}>{tierLabel}</Text>
                  <Text style={styles.optionTier}>{option.resolutionLabel}</Text>
                </View>

                <View style={styles.optionRight}>
                  {!option.available ? (
                    <Text style={styles.optionMutedText}>{t('common.unavailable')}</Text>
                  ) : option.credits !== null ? (
                    <>
                      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                        <Gem
                          size={14}
                          color={selected ? accent.primary : COLORS.textMuted}
                        />
                      </View>
                      <Text
                        style={[
                          styles.optionCreditsText,
                          selected && { color: accent.onContainer, fontWeight: '700' },
                        ]}
                      >
                        {`${option.credits} ${t('currency.unit')}`}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.optionMutedText}>{t('currency.billedActual')}</Text>
                  )}
                </View>
              </SpringPressable>
            );
          })}
        </View>
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: SPACING.md,
  },
  durationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  durationLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  durationValue: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  optionList: {
    gap: 10,
  },
  optionRow: {
    ...SQUIRCLE,
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  optionRowDisabled: {
    opacity: 0.42,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: SPACING.sm,
  },
  optionCode: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  optionTier: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  optionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  optionCreditsText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  optionMutedText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  unavailableHint: {
    flex: 1,
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
});
