import { ExternalLink, RefreshCw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { APP_ABOUT_COPY } from '@/domain/influencer/app-update';
import { useLocale, useT } from '@/i18n';
import { useAppUpdateStore } from '@/stores/app-update-store';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';

export function GlobalAppUpdateModal() {
  const evaluation = useAppUpdateStore((s) => s.evaluation);
  const promptVisible = useAppUpdateStore((s) => s.promptVisible);
  const syncPromptVisibility = useAppUpdateStore((s) => s.syncPromptVisibility);
  const loginGateOpen = useAuthStore((s) => s.loginGateOpen);
  const paywallOpen = useAuthStore((s) => s.paywallOpen);

  useEffect(() => {
    if (!loginGateOpen && !paywallOpen) {
      syncPromptVisibility();
    }
  }, [loginGateOpen, paywallOpen, syncPromptVisibility]);

  const available = evaluation?.status === 'update_available' ? evaluation : null;
  const visible = Boolean(promptVisible && available);
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) {
    setMounted(true);
  }
  useEffect(() => {
    if (visible || !mounted) return;
    const timer = setTimeout(() => setMounted(false), 320);
    return () => clearTimeout(timer);
  }, [visible, mounted]);

  if (!mounted || !available) {
    return null;
  }
  return <AppUpdateModalContent visible={visible} available={available} />;
}

function AppUpdateModalContent({
  visible,
  available,
}: {
  visible: boolean;
  available: Extract<
    NonNullable<ReturnType<typeof useAppUpdateStore.getState>['evaluation']>,
    { status: 'update_available' }
  >;
}) {
  const accent = useThemeAccent();
  const locale = useLocale();
  const t = useT();
  const openingUpdate = useAppUpdateStore((s) => s.openingUpdate);
  const checkingMode = useAppUpdateStore((s) => s.checkingMode);
  const snoozePrompt = useAppUpdateStore((s) => s.snoozePrompt);
  const dismissCurrentRelease = useAppUpdateStore((s) => s.dismissCurrentRelease);
  const openPendingUpdate = useAppUpdateStore((s) => s.openPendingUpdate);
  const checkForUpdate = useAppUpdateStore((s) => s.checkForUpdate);
  const isForced = Boolean(available.isForced);
  const hasDirectAction = Boolean(available.canReloadWeb || available.updateUrl);

  const latestDisplay = available
    ? available.canReloadWeb && available.currentLabel === available.latestLabel
      ? t('update.ready')
      : available.latestLabel
    : '';

  const primaryLabel = available?.canReloadWeb ? t('about.reloadWeb') : t('update.updateNow');
  const primaryIcon = available?.canReloadWeb ? (
    <RefreshCw size={15} color={accent.onPrimary} />
  ) : (
    <ExternalLink size={15} color={accent.onPrimary} />
  );

  let footerTop: React.ReactNode = null;
  let footer: React.ReactNode = null;

  if (available) {
    if (isForced) {
      footer = hasDirectAction ? (
        <InkButton
          label={primaryLabel}
          icon={primaryIcon}
          loading={openingUpdate}
          onPress={() => void openPendingUpdate()}
          style={styles.flexBtn}
        />
      ) : (
        <InkButton
          label={t('update.recheck')}
          icon={<RefreshCw size={15} color={accent.onPrimary} />}
          loading={checkingMode === 'manual'}
          onPress={() => void checkForUpdate({ source: 'manual', forceCheck: true })}
          style={styles.flexBtn}
        />
      );
    } else if (hasDirectAction) {
      footerTop = (
        <>
          <InkButton
            label={t('update.remindLater')}
            variant="secondary"
            onPress={snoozePrompt}
            style={styles.flexBtn}
          />
          <InkButton
            label={primaryLabel}
            icon={primaryIcon}
            loading={openingUpdate}
            onPress={() => void openPendingUpdate()}
            style={styles.flexBtn}
          />
        </>
      );
      footer = (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('update.skipVersion')}
          onPress={() => void dismissCurrentRelease()}
          style={({ pressed }) => [styles.dismissRow, pressed && styles.dismissRowPressed]}
        >
          <Text style={styles.dismissText}>{t('update.skipVersion')}</Text>
        </Pressable>
      );
    } else {
      footer = (
        <>
          <InkButton
            label={t('update.skipVersion')}
            variant="secondary"
            onPress={() => void dismissCurrentRelease()}
            style={styles.flexBtn}
          />
          <InkButton
            label={t('update.later')}
            onPress={snoozePrompt}
            style={styles.flexBtn}
          />
        </>
      );
    }
  }

  return (
    <BottomSheetModal
      visible={visible}
      title={isForced ? t('update.forceTitle') : t('update.availableTitle')}
      presentation="overlay"
      overlayZIndex={920}
      dismissible={!isForced}
      onClose={snoozePrompt}
      footerTop={footerTop}
      footer={footer}
    >
      {available ? (
        <>
          <View style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryCol}>
                <Text style={styles.summaryLabel}>{t('about.currentVersion')}</Text>
                <Text style={styles.summaryValue} numberOfLines={1}>
                  {available.currentLabel}
                </Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryCol}>
                <Text style={styles.summaryLabel}>{t('update.latestVersion')}</Text>
                <Text style={[styles.summaryValue, { color: accent.primary }]} numberOfLines={1}>
                  {latestDisplay}
                </Text>
              </View>
            </View>
          </View>

          {available.notes.length > 0 ? (
            <View style={styles.notesBlock}>
              <Text style={styles.notesTitle}>{t('update.notesTitle')}</Text>
              <View style={styles.notesList}>
                {available.notes.map((line, index) => (
                  <View key={`${index}-${line}`} style={styles.noteRow}>
                    <View style={styles.noteBullet} />
                    <Text style={styles.noteLine}>{line}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {isForced ? (
            <Text style={styles.hintText}>
              {locale === 'en'
                ? 'Please update to the latest version to continue using Starmiro.'
                : APP_ABOUT_COPY.forceUpdateHint}
            </Text>
          ) : null}

          {!available.canReloadWeb && !available.updateUrl ? (
            <Text style={styles.hintText}>
              {locale === 'en'
                ? 'Install the latest version from TestFlight or the App Store.'
                : APP_ABOUT_COPY.storeUpdateHint}
            </Text>
          ) : null}
        </>
      ) : null}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  summaryCard: {
    ...SQUIRCLE,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.card,
    padding: 14,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  summaryCol: {
    flex: 1,
    gap: 4,
  },
  summaryDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: COLORS.borderLight,
  },
  summaryLabel: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  notesBlock: {
    gap: SPACING.sm,
    paddingHorizontal: 2,
  },
  notesTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  notesList: {
    gap: 6,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  noteBullet: {
    width: 4,
    height: 4,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.textMuted,
    marginTop: 9,
  },
  noteLine: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
    color: COLORS.textPrimary,
  },
  hintText: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
    paddingHorizontal: 2,
  },
  flexBtn: {
    flex: 1,
  },
  dismissRow: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissRowPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.96 }],
  },
  dismissText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
});
