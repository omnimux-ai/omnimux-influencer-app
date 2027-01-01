import { PenLine, RefreshCw, Sparkles } from 'lucide-react-native';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { workCaptionPresentation } from '@/domain/influencer/work-post';
import { useT } from '@/i18n';
import type { useWorkCaption } from '@/stores/work-caption-store';
import { COLORS, RADII, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';

export type WorkCaptionController = ReturnType<typeof useWorkCaption>;

export function WorkCaptionAction({ caption, onEdit }: {
  caption: WorkCaptionController;
  onEdit: () => void;
}) {
  const t = useT();
  const view = workCaptionPresentation(caption);
  if (view === 'hidden') return null;
  if (view === 'edit') {
    const text = caption.draft.trim();
    return (
      <SpringPressable
        accessibilityRole="button"
        accessibilityLabel={text || t('workCaption.edit')}
        accessibilityHint={t('workCaption.edit')}
        accessibilityLiveRegion="polite"
        onPress={onEdit}
        containerStyle={styles.wrap}
        style={styles.hit}
      >
        <Text style={styles.description} numberOfLines={2}>{text || t('workCaption.edit')}</Text>
        <PenLine size={14} color={COLORS.textPrimary} strokeWidth={1.8} />
      </SpringPressable>
    );
  }
  const busy = view === 'pending';
  const retry = view === 'retry';
  const Icon = retry ? RefreshCw : Sparkles;
  const label = busy ? t('workCaption.generating') : retry ? t('workCaption.retry') : t('workCaption.generate');
  return (
    <SpringPressable
      haptic
      accessibilityRole="button"
      accessibilityLabel={retry ? t('workCaption.failed') : label}
      accessibilityState={{ busy, disabled: busy }}
      accessibilityLiveRegion="polite"
      disabled={busy}
      onPress={() => {
        if (retry) void caption.retry();
        else void caption.generate();
      }}
      containerStyle={styles.wrap}
      style={styles.hit}
    >
      <GlassSurface allowLiquidGlass={false} style={styles.pill}>
        {busy ? <ActivityIndicator size="small" color={COLORS.textPrimary} /> : (
          <Icon size={16} color={COLORS.textPrimary} strokeWidth={1.9} />
        )}
        <Text style={styles.label}>{label}</Text>
      </GlassSurface>
    </SpringPressable>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start', maxWidth: '100%' },
  hit: { flexDirection: 'row', gap: 7, alignItems: 'center', minHeight: TOUCH_TARGET_MIN, minWidth: TOUCH_TARGET_MIN },
  description: {
    ...TYPOGRAPHY.body, fontSize: 16, flexShrink: 1, color: COLORS.textPrimary,
    textShadowColor: COLORS.backdropDim, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4,
  },
  pill: {
    paddingHorizontal: 13, paddingVertical: 6, minHeight: 33, borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.grabber,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  label: { ...TYPOGRAPHY.label, color: COLORS.textPrimary },
});
