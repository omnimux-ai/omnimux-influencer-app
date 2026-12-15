import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import {
  AlertCircle,
  ArrowUpCircle,
  Check,
  ChevronRight,
  ExternalLink,
  RefreshCw,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import {
  APP_ABOUT_COPY,
  formatAppVersionLabel,
  formatUpdateCheckErrorMessage,
  type UpdateCheckEvaluation,
} from '@/domain/influencer/app-update';
import {
  checkForAppUpdate,
  getInstalledAppVersion,
  openAppUpdateTarget,
} from '@/services/app-update-service';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII, SPACING, TOUCH_TARGET_MIN } from '@/theme/tokens';

type AboutUpdateState =
  | { status: 'idle' }
  | { status: 'checking' }
  | UpdateCheckEvaluation
  | { status: 'error'; message: string };

export default function AboutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const installed = useMemo(() => getInstalledAppVersion(), []);
  const currentVersionLabel = formatAppVersionLabel(
    installed.version,
    installed.buildNumber,
    installed.platform,
  );

  const [updateState, setUpdateState] = useState<AboutUpdateState>({ status: 'idle' });
  const [openingUpdate, setOpeningUpdate] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const requestEpochRef = useRef(0);

  useEffect(() => {
    return () => {
      requestEpochRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const isChecking = updateState.status === 'checking';

  const handleCheckUpdate = async () => {
    if (isChecking) return;
    void Haptics.selectionAsync().catch(() => undefined);

    const epoch = ++requestEpochRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setUpdateState({ status: 'checking' });

    try {
      const result = await checkForAppUpdate({ signal: controller.signal });
      if (epoch !== requestEpochRef.current || controller.signal.aborted) {
        return;
      }
      setUpdateState(result);
    } catch (error) {
      if (epoch !== requestEpochRef.current || controller.signal.aborted) {
        return;
      }
      setUpdateState({
        status: 'error',
        message: formatUpdateCheckErrorMessage(error),
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  const handleOpenUpdate = async () => {
    if (updateState.status !== 'update_available' || openingUpdate) return;
    setOpeningUpdate(true);
    try {
      const opened = await openAppUpdateTarget(updateState);
      if (!opened) {
        useToastStore.getState().show('无法打开更新页面，请稍后重试', 'error');
      }
    } catch {
      useToastStore.getState().show('无法打开更新页面，请稍后重试', 'error');
    } finally {
      setOpeningUpdate(false);
    }
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="关于"
        leftKind="back"
        onLeftPress={() => router.back()}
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
              accessibilityLabel={APP_ABOUT_COPY.brandName}
            />
          </View>
          <Text style={styles.brandName}>{APP_ABOUT_COPY.brandName}</Text>
          <Text style={styles.brandDesc}>{APP_ABOUT_COPY.description}</Text>
        </View>

        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={styles.rowLabel}>当前版本</Text>
            <Text style={styles.versionValue}>{currentVersionLabel}</Text>
          </View>

          <View style={styles.divider} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="检查更新"
            accessibilityState={{ busy: isChecking, disabled: isChecking }}
            disabled={isChecking}
            onPress={() => void handleCheckUpdate()}
            style={({ pressed }) => [styles.actionRow, pressed && !isChecking && styles.actionRowPressed]}
          >
            <Text style={styles.rowLabel}>检查更新</Text>
            <View style={styles.rowStatusWrap}>
              {updateState.status === 'idle' ? (
                <ChevronRight size={16} color={COLORS.textSecondary} />
              ) : null}

              {updateState.status === 'checking' ? (
                <>
                  <ActivityIndicator size="small" color={COLORS.textSecondary} />
                  <Text style={styles.statusMuted}>检查中</Text>
                </>
              ) : null}

              {updateState.status === 'up_to_date' ? (
                <>
                  <Check size={15} color={COLORS.success} />
                  <Text style={styles.statusSuccess}>已是最新版本</Text>
                </>
              ) : null}

              {updateState.status === 'update_available' ? (
                <>
                  <ArrowUpCircle size={15} color={COLORS.brandRose} />
                  <Text style={styles.statusRose}>有新版本</Text>
                </>
              ) : null}

              {updateState.status === 'error' ? (
                <>
                  <AlertCircle size={15} color={COLORS.error} />
                  <Text style={styles.statusError}>检查失败</Text>
                </>
              ) : null}
            </View>
          </Pressable>
        </View>

        {updateState.status === 'update_available' ? (
          <View style={styles.updateCard}>
            <Text style={styles.updateTitle}>{`发现新版本 ${updateState.latestLabel}`}</Text>
            {updateState.notes.length > 0 ? (
              <View style={styles.notesList}>
                {updateState.notes.map((line, index) => (
                  <Text key={`${index}-${line}`} style={styles.noteLine}>
                    {line}
                  </Text>
                ))}
              </View>
            ) : null}
            {updateState.canReloadWeb ? (
              <InkButton
                label="刷新获取新版"
                icon={<RefreshCw size={15} color={COLORS.textOnInk} />}
                onPress={() => void handleOpenUpdate()}
              />
            ) : updateState.updateUrl ? (
              <InkButton
                label="前往更新"
                icon={<ExternalLink size={15} color={COLORS.textOnInk} />}
                loading={openingUpdate}
                onPress={() => void handleOpenUpdate()}
              />
            ) : (
              <Text style={styles.updateHint}>{APP_ABOUT_COPY.storeUpdateHint}</Text>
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
              accessibilityLabel="重试检查更新"
              onPress={() => void handleCheckUpdate()}
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.retryText}>重试</Text>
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
    width: 72,
    height: 72,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
    height: 1,
    backgroundColor: COLORS.borderLight,
    marginHorizontal: SPACING.lg,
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
    color: COLORS.brandRose,
    fontVariant: ['tabular-nums'],
  },
  statusError: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.error,
  },
  updateCard: {
    padding: SPACING.lg,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.brandRoseBorder,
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
    minHeight: TOUCH_TARGET_MIN,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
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
    color: COLORS.brandRose,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
