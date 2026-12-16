import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import { AlertCircle, ChevronRight, Gem } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import type { DataMode } from '@/config/env';
import { useAuthStore } from '@/stores/auth-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

export default function MeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const focused = useIsFocused();
  const isGuest = useAuthStore((s) => s.isGuest);
  const username = useAuthStore((s) => s.username);
  const credits = useAuthStore((s) => s.credits);
  const dataMode = useAuthStore((s) => s.dataMode);
  const bootstrapError = useAuthStore((s) => s.bootstrapError);
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  const setDataMode = useAuthStore((s) => s.setDataMode);
  const openLoginGate = useAuthStore((s) => s.openLoginGate);
  const signOut = useAuthStore((s) => s.signOut);
  const resetMockCredits = useAuthStore((s) => s.resetMockCredits);
  const linkTelemetryEnabled = useAuthStore((s) => s.linkTelemetryEnabled);
  const setLinkTelemetryEnabled = useAuthStore((s) => s.setLinkTelemetryEnabled);

  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);

  const [devPanelOpen, setDevPanelOpen] = useState(false);
  const [retryingAccount, setRetryingAccount] = useState(false);
  const tapCountRef = useRef(0);
  const tapResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  const defaultIdentity =
    identities.find((x) => x.id === defaultIdentityId) ?? identities[0] ?? null;

  useEffect(() => {
    if (focused && dataMode === 'live' && !isGuest) {
      void refreshProfile();
    }
  }, [focused, dataMode, isGuest, refreshProfile]);

  useEffect(() => {
    return () => {
      if (tapResetTimerRef.current) {
        clearTimeout(tapResetTimerRef.current);
      }
    };
  }, []);

  const handleRetryAccount = async () => {
    if (retryingAccount) return;
    setRetryingAccount(true);
    try {
      await bootstrap();
      const nextAuth = useAuthStore.getState();
      if (
        nextAuth.dataMode === 'live' &&
        !nextAuth.isGuest &&
        !nextAuth.bootstrapError &&
        nextAuth.token
      ) {
        const wb = useWorkbenchStore.getState();
        void Promise.all([wb.refreshLivePricing(), wb.syncLiveTasks({ fresh: true })]);
      }
    } finally {
      setRetryingAccount(false);
    }
  };

  const handleVersionTap = () => {
    tapCountRef.current += 1;
    if (tapResetTimerRef.current) {
      clearTimeout(tapResetTimerRef.current);
    }
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      setDevPanelOpen((v) => !v);
      return;
    }
    tapResetTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, 3000);
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="我的"
        leftKind="back"
        fallbackHref="/"
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom + 16, 28) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.accountCard}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="我的形象"
            onPress={() => router.push('/identities')}
            style={({ pressed }) => [styles.accountLeft, pressed && styles.pressed]}
          >
            <View style={styles.avatar}>
              <Image
                source={defaultIdentity?.previewAsset ?? MEDIA_ASSETS.starmiroHomeKnit}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition="top"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.accountName} numberOfLines={1}>
                {isGuest ? '游客模式' : username || '星镜拍账户'}
              </Text>
              <Text style={styles.accountSub} numberOfLines={1}>
                {defaultIdentity ? `默认形象 ${defaultIdentity.name}` : '点击进入个人形象库'}
              </Text>
            </View>
          </Pressable>
          <InkButton
            label={isGuest ? '登录' : dataMode === 'mock' ? '重置额度' : '退出登录'}
            variant="secondary"
            onPress={() => {
              if (isGuest) openLoginGate('account');
              else if (dataMode === 'mock') resetMockCredits();
              else void signOut();
            }}
            style={{ paddingHorizontal: 14 }}
          />
        </View>

        {dataMode === 'live' && !isGuest && bootstrapError ? (
          <View style={styles.errorBanner}>
            <View style={styles.errorLeft}>
              <AlertCircle size={16} color={COLORS.error} />
              <Text style={styles.errorText} numberOfLines={2}>
                {bootstrapError}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="重试连接账户"
              disabled={retryingAccount}
              onPress={() => void handleRetryAccount()}
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.retryText}>{retryingAccount ? '连接中' : '重试'}</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.walletCard}>
          <Text style={styles.walletLabel}>星钻余额</Text>
          <View style={styles.walletValueRow}>
            <Gem size={22} color={COLORS.brandRose} />
            <Text style={styles.walletNum}>{isGuest ? 0 : credits}</Text>
          </View>
          <InkButton
            label="充值星钻"
            onPress={() => router.push('/recharge')}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="我的形象"
          onPress={() => router.push('/identities')}
          style={({ pressed }) => [styles.navCard, pressed && styles.navCardPressed]}
        >
          <Text style={styles.rowTitle}>我的形象</Text>
          <ChevronRight size={15} color={COLORS.textSecondary} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="我的作品"
          onPress={() => router.push('/works')}
          style={({ pressed }) => [styles.navCard, pressed && styles.navCardPressed]}
        >
          <Text style={styles.rowTitle}>我的作品</Text>
          <ChevronRight size={15} color={COLORS.textSecondary} />
        </Pressable>

        <View style={styles.settingCard}>
          <View style={styles.settingCopy}>
            <Text style={styles.rowTitle}>链接体验改进</Text>
            <Text style={styles.settingSub}>记录导入链接以优化解析体验</Text>
          </View>
          <Switch
            accessibilityLabel="链接体验改进"
            value={linkTelemetryEnabled}
            onValueChange={setLinkTelemetryEnabled}
            trackColor={{ false: COLORS.surfaceHistory, true: COLORS.brandRose }}
            thumbColor={COLORS.surfaceInk}
            ios_backgroundColor={COLORS.surfaceHistory}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关于"
          onPress={() => router.push('/about')}
          style={({ pressed }) => [styles.navCard, pressed && styles.navCardPressed]}
        >
          <Text style={styles.rowTitle}>关于</Text>
          <ChevronRight size={15} color={COLORS.textSecondary} />
        </Pressable>

        {devPanelOpen ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.rowTitle}>开发者调试</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="收起开发者调试"
                onPress={() => setDevPanelOpen(false)}
                style={({ pressed }) => [styles.collapseBtn, pressed && styles.pressed]}
              >
                <Text style={styles.collapseText}>收起</Text>
              </Pressable>
            </View>
            <Text style={styles.devSubLabel}>数据源模式</Text>
            <SegmentedTrack<DataMode>
              value={dataMode}
              onChange={setDataMode}
              options={[
                { value: 'mock', label: 'Mock 演示' },
                { value: 'live', label: 'Live 网关' },
              ]}
            />
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="版本信息"
          onPress={handleVersionTap}
          onLongPress={() => setDevPanelOpen((v) => !v)}
          style={styles.versionFoot}
        >
          <Text style={styles.versionText}>{`星镜拍 ${appVersion}`}</Text>
        </Pressable>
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
    padding: 16,
    gap: 12,
    paddingBottom: 28,
  },
  accountCard: {
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  accountLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.brandRose,
    backgroundColor: COLORS.surfaceSoft,
  },
  accountName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  accountSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  walletCard: {
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 10,
  },
  walletLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  walletValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  walletNum: {
    fontSize: 28,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  card: {
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 10,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  settingCard: {
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  settingCopy: {
    flex: 1,
  },
  settingSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  navCard: {
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  navCardPressed: {
    backgroundColor: COLORS.surfaceSoft,
    borderColor: COLORS.borderStrong,
    transform: [{ scale: 0.985 }],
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
  collapseBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  collapseText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  devSubLabel: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  versionFoot: {
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  versionText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
});
