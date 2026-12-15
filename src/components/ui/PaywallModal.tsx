import { StyleSheet, Text, View } from 'react-native';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII } from '@/theme/tokens';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';

export function GlobalAuthAndPaywallModals() {
  const dataMode = useAuthStore((s) => s.dataMode);
  const credits = useAuthStore((s) => s.credits);
  const loginGateOpen = useAuthStore((s) => s.loginGateOpen);
  const loginBusy = useAuthStore((s) => s.loginBusy);
  const userCodePrompt = useAuthStore((s) => s.userCodePrompt);
  const closeLoginGate = useAuthStore((s) => s.closeLoginGate);
  const signInWithDeviceFlow = useAuthStore((s) => s.signInWithDeviceFlow);

  const paywallOpen = useAuthStore((s) => s.paywallOpen);
  const paywallAwaiting = useAuthStore((s) => s.paywallAwaiting);
  const pendingPaywall = useAuthStore((s) => s.pendingPaywall);
  const closePaywall = useAuthStore((s) => s.closePaywall);
  const openWebWallet = useAuthStore((s) => s.openWebWallet);
  const simulateMockTopup = useAuthStore((s) => s.simulateMockTopup);
  const checkWalletResume = useAuthStore((s) => s.checkWalletResume);

  return (
    <>
      <BottomSheetModal
        visible={loginGateOpen}
        title="登录星镜拍"
        presentation="overlay"
        onClose={closeLoginGate}
        footer={
          <>
            <InkButton label="取消" variant="secondary" onPress={closeLoginGate} style={{ flex: 1 }} />
            <InkButton
              label={dataMode === 'mock' ? '一键登录测试账户' : '浏览器授权登录'}
              loading={loginBusy}
              onPress={() => void signInWithDeviceFlow()}
              style={{ flex: 1 }}
            />
          </>
        }
      >
        <View style={styles.card}>
          <Text style={styles.cardTitle}>已暂存当前创作草稿</Text>
          <Text style={styles.cardDesc}>
            登录后自动恢复刚才的参数与素材，直接继续提交生成。
          </Text>
          {userCodePrompt ? (
            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>设备授权码</Text>
              <Text style={styles.codeValue}>{userCodePrompt}</Text>
            </View>
          ) : null}
        </View>
      </BottomSheetModal>

      <BottomSheetModal
        visible={paywallOpen}
        title={paywallAwaiting ? '等待钱包到账' : '星钻不足'}
        presentation="overlay"
        onClose={closePaywall}
        footer={
          paywallAwaiting ? (
            <>
              <InkButton label="返回编辑" variant="secondary" onPress={closePaywall} style={{ flex: 1 }} />
              <InkButton
                label={dataMode === 'mock' ? '模拟支付到账' : '我已完成支付'}
                onPress={() => {
                  if (dataMode === 'mock') void simulateMockTopup(100);
                  else void checkWalletResume();
                }}
                style={{ flex: 1 }}
              />
            </>
          ) : (
            <>
              <InkButton label="暂不充值" variant="secondary" onPress={closePaywall} style={{ flex: 1 }} />
              <InkButton
                label={dataMode === 'mock' ? '模拟跳转钱包' : '前往网页钱包充值'}
                onPress={() => void openWebWallet()}
                style={{ flex: 1 }}
              />
            </>
          )
        }
      >
        <View style={styles.chipRow}>
          <View style={styles.chip}>
            <Text style={styles.chipText}>当前余额 {credits}</Text>
          </View>
          {pendingPaywall ? (
            <View style={[styles.chip, styles.warnChip]}>
              <Text style={[styles.chipText, { color: COLORS.warning }]}>
                本次需要 {pendingPaywall.requiredCredits} 星钻
              </Text>
            </View>
          ) : null}
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {paywallAwaiting ? '充值完成切回本页将自动续传' : '按次消耗星钻 失败自动退回'}
          </Text>
          <Text style={styles.cardDesc}>
            充值到账后将自动继续当前生成任务。
          </Text>
        </View>
      </BottomSheetModal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: 14,
    gap: 8,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  cardDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  codeBox: {
    marginTop: 4,
    padding: 12,
    borderRadius: RADII.chip,
    backgroundColor: COLORS.bgApp,
    borderWidth: 1,
    borderColor: COLORS.brand,
    alignItems: 'center',
    gap: 4,
  },
  codeLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  codeValue: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 2,
    color: COLORS.brandLight,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  warnChip: {
    borderColor: 'rgba(251, 191, 36, 0.35)',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
});
