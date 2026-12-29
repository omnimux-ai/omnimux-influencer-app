import { Check } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { LOCALE_OPTION_ORDER, type LocalePreference } from '@/domain/influencer/locale';
import {
  getThemeAccentLabel,
  THEME_ACCENT_ORDER,
  THEME_ACCENT_PALETTES,
  type ThemeAccentId,
} from '@/domain/influencer/theme-accent';
import { useLocale, useT } from '@/i18n';
import {
  COLORS,
  RADII,
  SPACING,
  SQUIRCLE,
  TOUCH_TARGET_MIN,
  TYPOGRAPHY,
} from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface ThemeAccentPickerSheetProps {
  visible: boolean;
  value: ThemeAccentId;
  onSelect: (accentId: ThemeAccentId) => void;
  onClose: () => void;
}

export function ThemeAccentPickerSheet({
  visible,
  value,
  onSelect,
  onClose,
}: ThemeAccentPickerSheetProps) {
  const locale = useLocale();
  const t = useT();

  return (
    <BottomSheetModal
      visible={visible}
      title={t('me.themeAccent')}
      presentation="overlay"
      onClose={onClose}
    >
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('me.themeAccentOptionsA11y')}
        style={styles.optionList}
      >
        {THEME_ACCENT_ORDER.map((id) => {
          const palette = THEME_ACCENT_PALETTES[id];
          const label = getThemeAccentLabel(id, locale);
          const selected = id === value;
          return (
            <SpringPressable
              key={id}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: selected }}
              haptic
              pressScale={0.98}
              onPress={() => {
                onSelect(id);
                onClose();
              }}
              style={[
                styles.optionRow,
                selected && {
                  backgroundColor: palette.container,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={styles.optionLeft}>
                <View
                  style={[
                    styles.swatchDot,
                    { backgroundColor: palette.swatch },
                    selected && styles.swatchDotSelected,
                  ]}
                />
                <Text
                  style={[
                    styles.optionLabel,
                    selected && { color: palette.onContainer, fontWeight: '600' },
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </View>
              {selected ? (
                <Check size={18} color={palette.primary} strokeWidth={2.5} />
              ) : null}
            </SpringPressable>
          );
        })}
      </View>
    </BottomSheetModal>
  );
}

export interface LanguagePickerSheetProps {
  visible: boolean;
  value: LocalePreference;
  onSelect: (preference: LocalePreference) => void;
  onClose: () => void;
}

export function LanguagePickerSheet({
  visible,
  value,
  onSelect,
  onClose,
}: LanguagePickerSheetProps) {
  const accent = useThemeAccent();
  const t = useT();

  return (
    <BottomSheetModal
      visible={visible}
      title={t('me.language')}
      presentation="overlay"
      onClose={onClose}
    >
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('me.languageOptionsA11y')}
        style={styles.optionList}
      >
        {LOCALE_OPTION_ORDER.map((pref) => {
          const label =
            pref === 'en'
              ? t('me.languageEn')
              : pref === 'zh-CN'
                ? t('me.languageZhCn')
                : t('me.languageSystem');
          const selected = pref === value;
          return (
            <SpringPressable
              key={pref}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: selected }}
              haptic
              pressScale={0.98}
              onPress={() => {
                onSelect(pref);
                onClose();
              }}
              style={[
                styles.optionRow,
                selected && {
                  backgroundColor: accent.container,
                  borderColor: accent.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.optionLabel,
                  selected && { color: accent.onContainer, fontWeight: '600' },
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
              {selected ? (
                <Check size={18} color={accent.primary} strokeWidth={2.5} />
              ) : null}
            </SpringPressable>
          );
        })}
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  optionList: {
    gap: SPACING.sm,
  },
  optionRow: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN + 8,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  optionLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  optionLabel: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
    flex: 1,
  },
  swatchDot: {
    width: 22,
    height: 22,
    borderRadius: RADII.pill,
  },
  swatchDotSelected: {
    borderWidth: 2,
    borderColor: COLORS.textPrimary,
  },
});
