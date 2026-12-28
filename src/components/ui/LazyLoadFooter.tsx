import { RefreshCw } from 'lucide-react-native';
import { memo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/stores/locale-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface LazyLoadFooterProps {
  loadingMore: boolean;
  error: boolean;
  onRetry: () => void;
  orientation?: 'vertical' | 'horizontal';
}

export const LazyLoadFooter = memo(function LazyLoadFooter(props: LazyLoadFooterProps) {
  const { t } = useI18n();
  const accent = useThemeAccent();
  const orientation = props.orientation ?? 'vertical';

  if (props.loadingMore) {
    return (
      <View
        style={orientation === 'horizontal' ? styles.horizontalLoading : styles.verticalLoading}
        accessibilityLabel={t('common.loadingMore')}
      >
        <ActivityIndicator size="small" color={accent.primary} />
      </View>
    );
  }

  if (props.error) {
    if (orientation === 'horizontal') {
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.retryLoadMore')}
          onPress={props.onRetry}
          style={({ pressed }) => [styles.horizontalRetryCard, pressed && styles.pressed]}
        >
          <RefreshCw size={18} color={COLORS.textSecondary} />
          <Text style={styles.horizontalRetryText}>{t('common.retry')}</Text>
        </Pressable>
      );
    }

    return (
      <View style={styles.verticalErrorRow}>
        <Text style={styles.verticalErrorText}>{t('common.loadFailed')}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.retryLoadMore')}
          onPress={props.onRetry}
          style={({ pressed }) => [styles.verticalRetryBtn, pressed && styles.pressed]}
        >
          <Text style={[styles.verticalRetryText, { color: accent.primary }]}>{t('common.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  return null;
});

const styles = StyleSheet.create({
  verticalLoading: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verticalErrorRow: {
    minHeight: TOUCH_TARGET_MIN,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  verticalErrorText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  verticalRetryBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  verticalRetryText: {
    fontSize: 13,
    fontWeight: '600',
  },
  horizontalLoading: {
    width: 48,
    marginLeft: 10,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  horizontalRetryCard: {
    ...SQUIRCLE,
    width: 94,
    marginLeft: 10,
    padding: 8,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceCard,
    minHeight: TOUCH_TARGET_MIN,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  horizontalRetryText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
