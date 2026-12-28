import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import {
  AlertCircle,
  ArrowUpCircle,
  Check,
  ChevronRight,
  ExternalLink,
  RefreshCw,
} from 'lucide-react-native';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import {
  formatAppVersionLabel,
  getAppAboutCopy,
  type UpdateCheckEvaluation,
} from '@/domain/influencer/app-update';
import { getInstalledAppVersion } from '@/services/app-update-service';
import { useAppUpdateStore } from '@/stores/app-update-store';
import { useI18n } from '@/stores/locale-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

type AboutUpdateState =
  | { status: 'idle' }
  | { status: 'checking' }
  | UpdateCheckEvaluation
  | { status: 'error'; message: string };

export default function AboutScreen() {
  const insets = useSafeAreaInsets();
  const accent = useThemeAccent();
  const { locale, t } = useI18n();
  const aboutCopy = getAppAboutCopy(locale);
  const installed = useMemo(() => getInstalledAppVersion(), []);
  const currentVersionLabel = formatAppVersionLabel(
    installed.version,
    installed.buildNumber,
    installed.platform,
  );

  const evaluation = useAppUpdateStore((s) => s.evaluation);
  const checkingMode = useAppUpdateStore((s) => s.checkingMode);
  const manualErrorMessage = useAppUpdateStore((s) => s.manualErrorMessage);
  const openingUpdate = useAppUpdateStore((s) => s.openingUpdate);
  const checkForUpdate = useAppUpdateStore((s) => s.checkForUpdate);
  const openPendingUpdate = useAppUpdateStore((s) => s.openPendingUpdate);

  const updateState: AboutUpdateState =
    checkingMode === 'manual'
      ? { status: 'checking' }
      : manualErrorMessage
        ? { status: 'error', message: manualErrorMessage }
        : evaluation ?? { status: 'idle' };

  const isChecking = updateState.status === 'checking';

  const handleCheckUpdate = async () => {
    if (isChecking) return;
    void Haptics.selectionAsync().catch(() => undefined);
    await checkForUpdate({ source: 'manual', forceCheck: true });
  };

  const handleOpenUpdate = async () => {
    if (updateState.status !== 'update_available' || openingUpdate) return;
    await openPendingUpdate();
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title={t('about.title')}
        leftKind="back"
        fallbackHref="/me"
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom + SPACING.xl, SPACING.xxl) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandSection}>
          <View style={styles.iconFrame}>
            <Image
              source={MEDIA_ASSETS.brandIcon as string | number}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="disk"
              enforceEarlyResizing
              accessibilityLabel={aboutCopy.brandName}
            />
          </View>
          <Text style={styles.brandName}>{aboutCopy.brandName}</Text>
          <Text style={styles.brandDesc}>{aboutCopy.description}</Text>
        </View>

        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={styles.rowLabel}>{t('update.currentVersion')}</Text>
            <Text style={styles.versionValue}>{currentVersionLabel}</Text>
          </View>

          <View style={styles.divider} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('about.checkForUpdates')}
            accessibilityState={{ busy: isChecking, disabled: isChecking }}
            disabled={isChecking}
            onPress={() => void handleCheckUpdate()}
            style={({ pressed }) => [styles.actionRow, pressed && !isChecking && styles.actionRowPressed]}
          >
            <Text style={styles.rowLabel}>{t('about.checkForUpdates')}</Text>
            <View style={styles.rowStatusWrap}>
              {updateState.status === 'idle' ? (
                <ChevronRight size={16} color={COLORS.textSecondary} />
              ) : null}

              {updateState.status === 'checking' ? (
                <>
                  <ActivityIndicator size="small" color={COLORS.textSecondary} />
                  <Text style={styles.statusMuted}>{t('update.checking')}</Text>
                </>
              ) : null}

              {updateState.status === 'up_to_date' ? (
                <>
                  <Check size={15} color={COLORS.success} />
                  <Text style={styles.statusSuccess}>{t('update.upToDate')}</Text>
                </>
              ) : null}

              {updateState.status === 'update_available' ? (
                <>
                  <ArrowUpCircle size={15} color={accent.primary} />
                  <Text style={[styles.statusRose, { color: accent.primary }]}>{t('update.hasUpdate')}</Text>
                </>
              ) : null}

              {updateState.status === 'error' ? (
                <>
                  <AlertCircle size={15} color={COLORS.error} />
                  <Text style={styles.statusError}>{t('update.checkFailed')}</Text>
                </>
              ) : null}
            </View>
          </Pressable>
        </View>

        {updateState.status === 'update_available' ? (
          <View style={[styles.updateCard, { borderColor: accent.border }]}>
            <Text style={styles.updateTitle}>{t('update.foundVersion', { version: updateState.latestLabel })}</Text>
            {updateState.notes.length > 0 ? (
              <View style={styles.notesList}>
                {updateState.notes.map((line, index) => (
                  <Text key={`${index}-${line}`} style={styles.noteLine}>
                    {line}
                  </Text>
                ))}
              </View>
            ) : null}
            {updateState.isForced ? (
              <Text style={styles.updateHint}>{aboutCopy.forceUpdateHint}</Text>
            ) : null}
            {updateState.canReloadWeb ? (
              <InkButton
                label={t('update.refreshNow')}
                icon={<RefreshCw size={15} color={accent.onPrimary} />}
                onPress={() => void handleOpenUpdate()}
              />
            ) : updateState.updateUrl ? (
              <InkButton
                label={t('update.goToUpdate')}
                icon={<ExternalLink size={15} color={accent.onPrimary} />}
                loading={openingUpdate}
                onPress={() => void handleOpenUpdate()}
              />
            ) : (
              <Text style={styles.updateHint}>{aboutCopy.storeUpdateHint}</Text>
            )}
          </View>
        ) : null}

        {updateState.status === 'error' ? (
          <View style={styles.errorBanner}>
            <View style={styles.errorLeft}>
              <AlertCircle size={16} color={COLORS.error} />
              <Text style={styles.errorText} numberOfLines={2}>
                {updateState.message}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('update.retryCheck')}
              onPress={() => void handleCheckUpdate()}
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.retryText}>{t('common.retry')}</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xl,
    gap: SPACING.lg,
  },
  brandSection: {
    alignItems: 'center',
    paddingVertical: SPACING.md,
    gap: SPACING.md,
  },
  iconFrame: {
    ...SQUIRCLE,
    width: 72,
    height: 72,
    borderRadius: RADII.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
    backgroundColor: COLORS.surfaceCard,
  },
  brandName: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  brandDesc: {
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.textSecondary,
    textAlign: 'center',
    maxWidth: 320,
  },
  infoCard: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    overflow: 'hidden',
  },
  infoRow: {
    minHeight: 52,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.borderLight,
    marginLeft: SPACING.lg,
  },
  actionRow: {
    minHeight: 54,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  actionRowPressed: {
    backgroundColor: COLORS.surfaceSoft,
  },
  rowLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  versionValue: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  rowStatusWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusMuted: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  statusSuccess: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  statusRose: {
    fontSize: 13,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  statusError: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.error,
  },
  updateCard: {
    ...SQUIRCLE,
    padding: SPACING.lg,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    gap: 10,
  },
  updateTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  notesList: {
    gap: 4,
  },
  noteLine: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  updateHint: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  errorBanner: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: RADII.card,
    backgroundColor: COLORS.errorBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  errorLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textPrimary,
  },
  retryBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.errorText,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
