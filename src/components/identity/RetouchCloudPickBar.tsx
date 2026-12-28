import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { X } from 'lucide-react-native';
import { useEffect, useRef, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  getRetouchReferenceKey,
  type StylingCustomUploadItem,
} from '@/domain/influencer/styling';
import { useI18n } from '@/stores/locale-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface RetouchCloudPickBarProps {
  references: readonly StylingCustomUploadItem[];
  activePreviewKey: string | null;
  onSelectPreview: (item: StylingCustomUploadItem) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export function RetouchCloudPickBar(props: RetouchCloudPickBarProps) {
  const { t } = useI18n();
  const accent = useThemeAccent();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const prevCountRef = useRef(props.references.length);

  useEffect(() => {
    if (props.references.length > prevCountRef.current) {
      requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    }
    prevCountRef.current = props.references.length;
  }, [props.references.length]);

  const count = props.references.length;
  const confirmLabel = count > 0 ? t('retouch.doneCount', { count }) : t('common.done');

  return (
    <GlassSurface variant="floating" style={styles.bar}>
      <SpringPressable
        accessibilityRole="button"
        accessibilityLabel={t('retouch.cancelPick')}
        haptic
        onPress={props.onCancel}
        style={styles.cancelBtn}
      >
        <X size={18} color={COLORS.textPrimary} strokeWidth={2} />
      </SpringPressable>

      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.queueContent}
        style={styles.queueScroll}
      >
        {count === 0 ? (
          <Text style={styles.emptyText} numberOfLines={1}>
            {t('retouch.pickHint')}
          </Text>
        ) : (
          props.references.map((item, idx) => {
            const key = getRetouchReferenceKey(item);
            const active = props.activePreviewKey === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={
                  item.title
                    ? t('retouch.previewRefIndexTitle', { index: idx + 1, title: item.title })
                    : t('retouch.previewRefIndex', { index: idx + 1 })
                }
                accessibilityState={{ selected: active }}
                hitSlop={{ top: 3, bottom: 3, left: 2, right: 2 }}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  props.onSelectPreview(item);
                }}
                style={[
                  styles.miniThumb,
                  item.isStudioGrey && styles.miniThumbStudioGrey,
                  active && { borderColor: accent.primary },
                ]}
              >
                {item.isContain || item.isStudioGrey ? (
                  <AmbientMediaImage
                    source={item.uri}
                    accessibilityLabel=""
                    fit="ambient-contain"
                    contentPosition="center"
                    studioBackgroundColor={
                      item.isStudioGrey ? COLORS.surfaceStudioGrey : undefined
                    }
                    loadingPlaceholder="none"
                    blurRadius={6}
                  />
                ) : (
                  <Image
                    source={item.uri}
                    accessibilityLabel=""
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    contentPosition="top"
                    cachePolicy="disk"
                    enforceEarlyResizing
                  />
                )}
              </Pressable>
            );
          })
        )}
      </ScrollView>

      <SpringPressable
        accessibilityRole="button"
        accessibilityLabel={confirmLabel}
        haptic
        onPress={props.onConfirm}
        style={[styles.confirmBtn, { backgroundColor: accent.primary }]}
      >
        <Text style={[styles.confirmText, { color: accent.onPrimary }]}>{confirmLabel}</Text>
      </SpringPressable>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  bar: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    padding: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cancelBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  queueScroll: {
    flex: 1,
    minWidth: 0,
  },
  queueContent: {
    flexGrow: 1,
    alignItems: 'center',
    gap: 6,
    minHeight: TOUCH_TARGET_MIN,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  miniThumb: {
    ...SQUIRCLE,
    width: 38,
    height: 38,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1.5,
    borderColor: COLORS.mediaEdge,
  },
  miniThumbStudioGrey: {
    backgroundColor: COLORS.surfaceStudioGrey,
  },
  confirmBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 16,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  confirmText: {
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
