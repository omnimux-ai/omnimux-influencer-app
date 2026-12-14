import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { Gem } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { RECHARGE_PACKS } from '@/services/api/starmiro-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII } from '@/theme/tokens';

export default function RechargeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const isGuest = useAuthStore((s) => s.isGuest);
  const credits = useAuthStore((s) => s.credits);
  const dataMode = useAuthStore((s) => s.dataMode);
  const openLoginGate = useAuthStore((s) => s.openLoginGate);
  const simulateMockTopup = useAuthStore((s) => s.simulateMockTopup);
  const openWebWallet = useAuthStore((s) => s.openWebWallet);

  const [selectedPackId, setSelectedPackId] = useState(RECHARGE_PACKS[0].id);
  const activePack = RECHARGE_PACKS.find((p) => p.id === selectedPackId) ?? RECHARGE_PACKS[0];

  const handleConfirm = async () => {
    if (isGuest) {
      openLoginGate(() => {
        void handleConfirm();
      });
      return;
    }
    if (dataMode === 'mock') {
      await simulateMockTopup(activePack.diamonds);
      router.back();
    } else {
      await openWebWallet();
    }
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="充值星钻"
        leftKind="back"
        onLeftPress={() => router.back()}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.balanceHero}>
          <Text style={styles.heroHint}>当前星钻余额</Text>
          <View style={styles.balanceRow}>
            <Gem size={26} color={COLORS.brandRose} />
            <Text style={styles.balanceNum}>{isGuest ? 0 : credits}</Text>
          </View>
          <Text style={styles.heroHint}>按次消耗 失败自动退钻</Text>
        </View>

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
                  <View style={styles.packTitleRow}>
                    <Text style={styles.packName}>{p.name}</Text>
                    {p.tag ? (
                      <View style={styles.packTag}>
                        <Text style={styles.packTagText}>{p.tag}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.packSub}>
                    {p.diamonds} 星钻 {p.sub}
                  </Text>
                </View>
                <Text style={styles.packPrice}>{p.price}</Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        <InkButton
          label="立即充值"
          trailingLabel={activePack.price}
          onPress={() => void handleConfirm()}
          style={{ flex: 1 }}
        />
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
    backgroundColor: '#1B151F',
    borderWidth: 1,
    borderColor: 'rgba(244, 162, 184, 0.24)',
    gap: 8,
  },
  heroHint: {
    fontSize: 13,
    color: COLORS.textMuted,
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
    backgroundColor: '#1C1720',
    borderColor: COLORS.brandRose,
  },
  packLeft: {
    flex: 1,
    gap: 4,
  },
  packTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  packName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  packTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.brandRoseBg,
  },
  packTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.brandRose,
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
    backgroundColor: COLORS.surfaceCard,
    flexDirection: 'row',
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
});
