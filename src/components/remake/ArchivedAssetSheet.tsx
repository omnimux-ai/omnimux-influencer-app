import { Archive, ImagePlus, Trash2 } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import type { ArchivedRemakeSlotInfo } from '@/domain/influencer/asset-availability';
import { useI18n } from '@/stores/locale-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface ArchivedAssetSheetProps {
  visible: boolean;
  items: readonly ArchivedRemakeSlotInfo[];
  onClose: () => void;
  onReplace: (item: ArchivedRemakeSlotInfo) => void;
  onRemove: (item: ArchivedRemakeSlotInfo) => void;
  onFallbackToOriginal?: (item: ArchivedRemakeSlotInfo) => void;
  onContinueGenerate?: () => void;
}

export function ArchivedAssetSheet(props: ArchivedAssetSheetProps) {
  const { t } = useI18n();
  const accent = useThemeAccent();
  if (!props.visible) return null;

  const getReplaceActionLabelLocalized = (item: ArchivedRemakeSlotInfo): string => {
    if (item.kind === 'identity') return t('archived.changeLook');
    if (item.kind === 'video') return t('archived.repickVideo');
    return t('archived.repickImage');
  };

  const getRemoveActionLabelLocalized = (item: ArchivedRemakeSlotInfo): string => {
    return item.historyId ? t('archived.removeFromHistory') : t('archived.removeItem');
  };

  const getSingleDescriptionLocalized = (item: ArchivedRemakeSlotInfo): string => {
    if (item.kind === 'identity') {
      return t('archived.identityDesc');
    }
    if (item.kind === 'video') {
      return t('archived.videoDesc');
    }
    const base = t('archived.dimDesc', { label: item.label });
    return item.isDefault ? `${base}${t('archived.dimDefaultSuffix')}` : base;
  };

  const isResolvedAll = props.items.length === 0;
  const single = props.items.length === 1 ? props.items[0] : null;

  if (isResolvedAll) {
    return (
      <BottomSheetModal
        visible
        title={t('archived.resolvedTitle')}
        presentation="overlay"
        onClose={props.onClose}
        footer={
          <InkButton
            label={props.onContinueGenerate ? t('archived.continueGenerate') : t('archived.backToWorkbench')}
            onPress={() => {
              props.onClose();
              props.onContinueGenerate?.();
            }}
            style={{ flex: 1 }}
          />
        }
      >
        <Text style={styles.bodyText}>{t('archived.resolvedBody')}</Text>
      </BottomSheetModal>
    );
  }

  if (single) {
    return (
      <BottomSheetModal
        visible
        title={t('archived.singleTitle')}
        presentation="overlay"
        onClose={props.onClose}
        footer={
          <>
            <InkButton
              label={getRemoveActionLabelLocalized(single)}
              variant="secondary"
              icon={<Trash2 size={16} color={COLORS.textPrimary} strokeWidth={1.9} />}
              onPress={() => props.onRemove(single)}
              style={{ flex: 1 }}
            />
            <InkButton
              label={getReplaceActionLabelLocalized(single)}
              icon={<ImagePlus size={16} color={accent.onPrimary} strokeWidth={2} />}
              onPress={() => props.onReplace(single)}
              style={{ flex: 1 }}
            />
          </>
        }
      >
        <View style={styles.singleContent}>
          <View style={styles.contextRow}>
            <View style={styles.thumbFrame}>
              {single.imageSource ? (
                <MediaSlotPreview
                  imageSource={single.imageSource}
                  emptyKind={single.kind === 'video' ? 'video' : 'image'}
                />
              ) : (
                <View style={styles.iconFallback}>
                  <Archive size={20} color={COLORS.warning} strokeWidth={1.8} />
                </View>
              )}
            </View>
            <View style={styles.contextMeta}>
              <Text style={styles.contextTitle} numberOfLines={1}>
                {single.title}
              </Text>
              <View style={styles.statusRow}>
                <Archive size={13} color={COLORS.warning} strokeWidth={2} />
                <Text style={styles.statusText}>{t('common.archived')}</Text>
              </View>
            </View>
          </View>

          <Text style={styles.bodyText}>{getSingleDescriptionLocalized(single)}</Text>

          {single.canFallbackToOriginal && props.onFallbackToOriginal ? (
            <InkButton
              label={t('archived.useOriginal')}
              variant="secondary"
              onPress={() => props.onFallbackToOriginal?.(single)}
            />
          ) : null}
        </View>
      </BottomSheetModal>
    );
  }

  return (
    <BottomSheetModal
      visible
      title={t('archived.multiTitle', { count: props.items.length })}
      presentation="overlay"
      onClose={props.onClose}
    >
      <View style={styles.multiWrap}>
        <Text style={styles.bodyText}>{t('archived.multiBody')}</Text>
        <View style={styles.multiCard}>
          {props.items.map((item, idx) => (
            <View
              key={item.key}
              style={[
                styles.multiRow,
                idx > 0 && styles.multiRowDivider,
              ]}
            >
              <View style={styles.multiLeft}>
                <View style={styles.multiThumb}>
                  {item.imageSource ? (
                    <MediaSlotPreview
                      imageSource={item.imageSource}
                      emptyKind={item.kind === 'video' ? 'video' : 'image'}
                    />
                  ) : (
                    <View style={styles.iconFallback}>
                      <Archive size={16} color={COLORS.warning} strokeWidth={1.8} />
                    </View>
                  )}
                </View>
                <View style={styles.multiInfo}>
                  <Text style={styles.multiTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.statusText}>{t('common.archived')}</Text>
                </View>
              </View>
              <View style={styles.multiActions}>
                <InkButton
                  label={t('common.remove')}
                  variant="secondary"
                  onPress={() => props.onRemove(item)}
                  style={styles.compactBtn}
                />
                <InkButton
                  label={t('archived.repick')}
                  onPress={() => props.onReplace(item)}
                  style={styles.compactBtn}
                />
              </View>
            </View>
          ))}
        </View>
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  singleContent: {
    gap: SPACING.lg,
  },
  contextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  thumbFrame: {
    ...SQUIRCLE,
    width: 48,
    height: 64,
    borderRadius: RADII.sm,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
    opacity: 0.72,
  },
  iconFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceSoft,
  },
  contextMeta: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  contextTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.warning,
  },
  bodyText: {
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  multiWrap: {
    gap: SPACING.md,
  },
  multiCard: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    overflow: 'hidden',
  },
  multiRow: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    gap: SPACING.sm,
  },
  multiRowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
  },
  multiLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  multiThumb: {
    ...SQUIRCLE,
    width: 40,
    height: 52,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
    opacity: 0.72,
  },
  multiInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  multiTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  multiActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  compactBtn: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
  },
});
