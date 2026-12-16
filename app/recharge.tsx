import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { ExternalLink, Gem, RefreshCw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { useSafeBack } from '@/components/ui/useSafeBack';
import { requiresLoginForAction } from '@/domain/influencer/auth-gate';
import { RECHARGE_PACKS } from '@/services/api/starmiro-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

export default function RechargeScreen() {
  const insets = useSafeAreaInsets();
  const goBack = useSafeBack('/');
  const focused = useIsFocused();
  const isGuest = useAuthStore((s) => s.isGuest);
  const credits = useAuthStore((s) => s.credits);
  const dataMode = useAuthStore((s) => s.dataMode);
  const openLoginGate = useAuthStore((s) => s.openLoginGate);
  const simulateMockTopup = useAuthStore((s) => s.simulateMockTopup);
  const openWebWallet = useAuthStore((s) => s.openWebWallet);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);

  const [selectedPackId, setSelectedPackId] = useState(RECHARGE_PACKS[0].id);
  const [openingWallet, setOpeningWallet] = useState(false);
  const [refreshingBalance, setRefreshingBalance] = useState(false);
  const activePack = RECHARGE_PACKS.find((p) => p.id === selectedPackId) ?? RECHARGE_PACKS[0];

  useEffect(() => {
    if (focused && dataMode === 'live' && !isGuest) {
      void refreshProfile();
    }
  }, [focused, dataMode, isGuest, refreshProfile]);

  const handleRefreshBalance = async () => {
    if (refreshingBalance || dataMode !== 'live' || isGuest) return;
    setRefreshingBalance(true);
    try {
      await refreshProfile();
    } finally {
      setRefreshingBalance(false);
    }
  };

  const handleConfirm = async () => {
    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      openLoginGate('account');
      return;
    }
    if (dataMode === 'mock') {
      await simulateMockTopup(activePack.diamonds);
      goBack();
      return;
    }
    if (openingWallet) return;
    setOpeningWallet(true);
    try {
      await openWebWallet();
    } finally {
      setOpeningWallet(false);
    }
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="充值星钻"
        leftKind="back"
        fallbackHref="/"
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.balanceHero}>
          <View style={styles.heroHeadRow}>
            <Text style={styles.heroHint}>星钻余额</Text>
            {dataMode === 'live' && !isGuest ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="刷新星钻余额"
                disabled={refreshingBalance}
                onPress={() => void handleRefreshBalance()}
                style={({ pressed }) => [styles.refreshBtn, pressed && styles.pressed]}
              >
                {refreshingBalance ? (
                  <ActivityIndicator size="small" color={COLORS.textSecondary} />
                ) : (
                  <RefreshCw size={14} color={COLORS.textSecondary} />
                )}
                <Text style={styles.refreshText}>刷新</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.balanceRow}>
            <Gem size={26} color={COLORS.brandRose} />
            <Text style={styles.balanceNum}>{isGuest ? 0 : credits}</Text>
          </View>
        </View>

        {dataMode === 'live' ? (
          <View style={styles.walletGuideCard}>
            <Text style={styles.guideTitle}>网页钱包充值</Text>
            <Text style={styles.guideBody}>
              星钻充值在网页钱包完成，支付后返回应用将自动更新余额。
            </Text>
          </View>
        ) : (
          <View style={styles.packList}>
            {RECHARGE_PACKS.map((p) => {
              const selected = p.id === selectedPackId;
              return (
                <Pressable
                  key={p.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    setSelectedPackId(p.id);
                  }}
                  style={({ pressed }) => [
                    styles.packCard,
                    selected && styles.packCardSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.packLeft}>
                    <Text style={styles.packName}>{p.name}</Text>
                    <Text style={styles.packSub}>{p.diamonds} 星钻</Text>
                  </View>
                  <Text style={styles.packPrice}>{p.price}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        {dataMode === 'live' ? (
          <InkButton
            label={isGuest ? '登录后充值' : '前往网页钱包充值'}
            icon={!isGuest ? <ExternalLink size={15} color={COLORS.textOnInk} /> : undefined}
            loading={openingWallet}
            onPress={() => void handleConfirm()}
            style={{ flex: 1 }}
          />
        ) : (
          <InkButton
            label="模拟充值"
            trailingLabel={activePack.price}
            onPress={() => void handleConfirm()}
            style={{ flex: 1 }}
          />
        )}
      </View>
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
  scrollContent: {
    padding: 16,
    gap: 12,
  },
  balanceHero: {
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 8,
  },
  heroHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroHint: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  refreshBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  refreshText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  walletGuideCard: {
    padding: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 6,
  },
  guideTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  guideBody: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  balanceNum: {
    fontSize: 32,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  packList: {
    gap: 10,
  },
  packCard: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  packCardSelected: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRose,
  },
  packLeft: {
    flex: 1,
    gap: 4,
  },
  packName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  packSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  packPrice: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.bgApp,
    flexDirection: 'row',
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
