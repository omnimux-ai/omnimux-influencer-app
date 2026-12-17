import * as Haptics from 'expo-haptics';
import { Gem } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import type { RemakeQualityOption } from '@/domain/influencer/remake-quality';
import type { VideoGenerationResolution } from '@/domain/influencer/types';
import { COLORS, RADII, SPACING } from '@/theme/tokens';

export interface RemakeGenerateSheetProps {
  visible: boolean;
  durationSec: number;
  options: RemakeQualityOption[];
  selectedResolution: VideoGenerationResolution | null;
  submitting: boolean;
  onSelectResolution: (res: VideoGenerationResolution) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function RemakeGenerateSheet(props: RemakeGenerateSheetProps) {
  const selectedOption =
    props.options.find(
      (opt) => opt.resolution === props.selectedResolution && opt.available,
    ) ?? null;

  return (
    <BottomSheetModal
      visible={props.visible}
      title="选择视频质量"
      presentation="overlay"
      onClose={() => {
        if (!props.submitting) {
          props.onClose();
        }
      }}
      footerTop={
        selectedOption === null ? (
          <Text style={styles.unavailableHint}>当前视频生成通道暂不可用，请稍后重试</Text>
        ) : undefined
      }
      footer={
        <InkButton
          label="确认生成"
          trailingIcon={
            selectedOption && selectedOption.credits !== null ? (
              <Gem size={14} color={COLORS.textOnInk} />
            ) : undefined
          }
          trailingLabel={
            selectedOption && selectedOption.credits !== null
              ? `${selectedOption.credits} 星钻`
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
          <Text style={styles.durationLabel}>参考视频时长</Text>
          <Text style={styles.durationValue}>{`${props.durationSec} 秒`}</Text>
        </View>

        <View accessibilityRole="radiogroup" style={styles.optionList}>
          {props.options.map((option) => {
            const selected = option.resolution === selectedOption?.resolution;
            const disabled = !option.available || props.submitting;
            const accessibilityLabel = !option.available
              ? `${option.label} ${option.tierName} 暂不可用`
              : option.credits !== null
                ? `${option.label} ${option.tierName} ${option.credits} 星钻`
                : `${option.label} ${option.tierName} 按实际计费`;

            return (
              <Pressable
                key={option.resolution}
                accessibilityRole="radio"
                accessibilityLabel={accessibilityLabel}
                accessibilityState={{ checked: selected, disabled }}
                disabled={disabled}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  props.onSelectResolution(option.resolution);
                }}
                style={({ pressed }) => [
                  styles.optionRow,
                  selected && styles.optionRowSelected,
                  !option.available && styles.optionRowDisabled,
                  pressed && !disabled && styles.pressed,
                ]}
              >
                <View style={styles.optionLeft}>
                  <Text style={styles.optionCode}>{option.label}</Text>
                  <Text style={styles.optionTier}>{option.tierName}</Text>
                </View>

                <View style={styles.optionRight}>
                  {!option.available ? (
                    <Text style={styles.optionMutedText}>暂不可用</Text>
                  ) : option.credits !== null ? (
                    <>
                      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                        <Gem
                          size={14}
                          color={selected ? COLORS.brandRose : COLORS.textMuted}
                        />
                      </View>
                      <Text
                        style={[
                          styles.optionCreditsText,
                          selected && styles.optionCreditsTextSelected,
                        ]}
                      >
                        {`${option.credits} 星钻`}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.optionMutedText}>按实际计费</Text>
                  )}
                </View>
              </Pressable>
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
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  optionRowSelected: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRoseBorder,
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
    fontVariant: ['tabular-nums'],
  },
  optionTier: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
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
  optionCreditsTextSelected: {
    color: COLORS.textPrimary,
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
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
