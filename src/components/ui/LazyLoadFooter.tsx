import { RefreshCw } from 'lucide-react-native';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, TOUCH_TARGET_MIN } from '@/theme/tokens';

export interface LazyLoadFooterProps {
  loadingMore: boolean;
  error: boolean;
  onRetry: () => void;
  orientation?: 'vertical' | 'horizontal';
}

export function LazyLoadFooter(props: LazyLoadFooterProps) {
  const orientation = props.orientation ?? 'vertical';

  if (props.loadingMore) {
    return (
      <View
        style={orientation === 'horizontal' ? styles.horizontalLoading : styles.verticalLoading}
        accessibilityLabel="正在加载更多"
      >
        <ActivityIndicator size="small" color={COLORS.brandRose} />
      </View>
    );
  }

  if (props.error) {
    if (orientation === 'horizontal') {
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="重试加载更多"
          onPress={props.onRetry}
          style={({ pressed }) => [styles.horizontalRetryCard, pressed && styles.pressed]}
        >
          <RefreshCw size={18} color={COLORS.textSecondary} />
          <Text style={styles.horizontalRetryText}>重试</Text>
        </Pressable>
      );
    }

    return (
      <View style={styles.verticalErrorRow}>
        <Text style={styles.verticalErrorText}>加载失败</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="重试加载更多"
          onPress={props.onRetry}
          style={({ pressed }) => [styles.verticalRetryBtn, pressed && styles.pressed]}
        >
          <Text style={styles.verticalRetryText}>重试</Text>
        </Pressable>
      </View>
    );
  }

  return null;
}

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
    color: COLORS.brandRose,
  },
  horizontalLoading: {
    width: 48,
    marginLeft: 10,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  horizontalRetryCard: {
    width: 94,
    marginLeft: 10,
    padding: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.borderLight,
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
