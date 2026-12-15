import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ChevronRight, Gem } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import type { DataMode } from '@/config/env';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII } from '@/theme/tokens';

export default function MeScreen() {
  const router = useRouter();
  const isGuest = useAuthStore((s) => s.isGuest);
  const username = useAuthStore((s) => s.username);
  const credits = useAuthStore((s) => s.credits);
  const dataMode = useAuthStore((s) => s.dataMode);
  const setDataMode = useAuthStore((s) => s.setDataMode);
  const openLoginGate = useAuthStore((s) => s.openLoginGate);
  const signOut = useAuthStore((s) => s.signOut);
  const resetMockCredits = useAuthStore((s) => s.resetMockCredits);
  const showToast = useToastStore((s) => s.show);

  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);

  const [pushEnabled, setPushEnabled] = useState(true);

  const defaultIdentity =
    identities.find((x) => x.id === defaultIdentityId) ?? identities[0] ?? null;

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="我的"
        leftKind="back"
        onLeftPress={() => router.back()}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.accountCard}>
          <View style={styles.accountLeft}>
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
                {isGuest ? '游客模式' : username}
              </Text>
              <Text style={styles.accountSub} numberOfLines={1}>
                {defaultIdentity ? `默认形象 ${defaultIdentity.name}` : '点击进入个人形象库'}
              </Text>
            </View>
          </View>
          <InkButton
            label={isGuest ? '登录' : dataMode === 'mock' ? '重置额度' : '退出登录'}
            variant="secondary"
            onPress={() => {
              if (isGuest) openLoginGate('account');
              else if (dataMode === 'mock') resetMockCredits();
              else void signOut();
            }}
            style={{ minHeight: 38, paddingHorizontal: 14 }}
          />
        </View>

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

        <View style={[styles.card, styles.rowBetween]}>
          <Text style={styles.rowTitle}>成片推送通知</Text>
          <Switch
            value={pushEnabled}
            onValueChange={(next) => {
              setPushEnabled(next);
              showToast(next ? '已开启成片推送' : '已关闭成片推送', 'info');
            }}
            trackColor={{ false: COLORS.surfaceSoft, true: COLORS.brand }}
            thumbColor={COLORS.textPrimary}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.rowTitle}>数据源模式</Text>
          <SegmentedTrack<DataMode>
            value={dataMode}
            onChange={setDataMode}
            options={[
              { value: 'mock', label: 'Mock 演示' },
              { value: 'live', label: 'Live 网关' },
            ]}
          />
        </View>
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
});
