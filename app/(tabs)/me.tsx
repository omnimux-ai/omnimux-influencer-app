import { Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InkButton } from '@/components/ui/InkButton';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import type { DataMode } from '@/config/env';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII } from '@/theme/tokens';

export default function MeScreen() {
  const insets = useSafeAreaInsets();
  const isGuest = useAuthStore((s) => s.isGuest);
  const username = useAuthStore((s) => s.username);
  const credits = useAuthStore((s) => s.credits);
  const dataMode = useAuthStore((s) => s.dataMode);
  const setDataMode = useAuthStore((s) => s.setDataMode);
  const openLoginGate = useAuthStore((s) => s.openLoginGate);
  const signOut = useAuthStore((s) => s.signOut);
  const openPaywall = useAuthStore((s) => s.openPaywall);
  const showToast = useToastStore((s) => s.show);

  const [pushEnabled, setPushEnabled] = useState(true);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>我的</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.accountCard}>
          <View style={styles.accountLeft}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{isGuest ? '?' : 'O'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.accountName} numberOfLines={1}>
                {isGuest ? '游客模式' : username}
              </Text>
              <Text style={styles.accountSub}>
                {isGuest ? '登录后同步作品与积分钱包' : 'OmniMux 创作者账户'}
              </Text>
            </View>
          </View>
          <InkButton
            label={isGuest ? '登录' : '退出登录'}
            variant="secondary"
            onPress={() => {
              if (isGuest) openLoginGate();
              else void signOut();
            }}
            style={{ minHeight: 38, paddingHorizontal: 14 }}
          />
        </View>

        <View style={styles.walletCard}>
          <View style={styles.walletTop}>
            <Text style={styles.walletLabel}>积分余额</Text>
            <Text style={styles.walletRate}>1 USD = 10 积分</Text>
          </View>
          <View style={styles.walletValueRow}>
            <Sparkles size={22} color={COLORS.brandLight} />
            <Text style={styles.walletNum}>{isGuest ? 0 : credits}</Text>
          </View>
          <InkButton
            label="前往钱包充值"
            onPress={() => {
              if (isGuest) {
                openLoginGate();
                return;
              }
              openPaywall(40, async () => {
                showToast('积分已更新', 'success');
              });
            }}
          />
        </View>

        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowTitle}>数据源模式</Text>
            <Text style={styles.walletRate}>
              {dataMode === 'mock' ? '离线演示' : '真实网关'}
            </Text>
          </View>
          <SegmentedTrack<DataMode>
            value={dataMode}
            onChange={setDataMode}
            options={[
              { value: 'mock', label: 'Mock 演示' },
              { value: 'live', label: 'Live 网关' },
            ]}
          />
        </View>

        <View style={[styles.card, styles.row]}>
          <Text style={styles.rowTitle}>成片推送</Text>
          <Switch
            value={pushEnabled}
            onValueChange={(next) => {
              setPushEnabled(next);
              showToast(next ? '已开启成片通知' : '已关闭成片通知', 'info');
            }}
            trackColor={{ false: COLORS.surfaceSoft, true: COLORS.brand }}
            thumbColor={COLORS.textPrimary}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.rowTitle}>AI 内容合规与版本</Text>
          <Text style={styles.complianceDesc}>
            上传参考视频或肖像前，请确认已获对应使用权。生成产物保留 AI 合成标识，TestFlight v1.0 内测版。
          </Text>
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
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  content: {
    padding: 16,
    gap: 12,
  },
  accountCard: {
    padding: 16,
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
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.brandGlow,
    borderWidth: 1,
    borderColor: COLORS.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.brandLight,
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
    padding: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    gap: 12,
  },
  walletTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  walletLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  walletRate: {
    fontSize: 12,
    color: COLORS.textMuted,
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  complianceDesc: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
});
