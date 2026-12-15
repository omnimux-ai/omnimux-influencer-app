import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { resolveLoginGateCopy } from '@/domain/influencer/auth-gate';
import { openWebUrl } from '@/services/web/web-storage';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII } from '@/theme/tokens';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';

export function GlobalAuthAndPaywallModals() {
  const dataMode = useAuthStore((s) => s.dataMode);
  const credits = useAuthStore((s) => s.credits);
  const loginGateOpen = useAuthStore((s) => s.loginGateOpen);
  const loginGateReason = useAuthStore((s) => s.loginGateReason);
  const loginBusy = useAuthStore((s) => s.loginBusy);
  const userCodePrompt = useAuthStore((s) => s.userCodePrompt);
  const verificationUrl = useAuthStore((s) => s.verificationUrl);
  const closeLoginGate = useAuthStore((s) => s.closeLoginGate);
  const signInWithDeviceFlow = useAuthStore((s) => s.signInWithDeviceFlow);
  const loginCopy = resolveLoginGateCopy(loginGateReason);

  const paywallOpen = useAuthStore((s) => s.paywallOpen);
  const paywallAwaiting = useAuthStore((s) => s.paywallAwaiting);
  const pendingPaywall = useAuthStore((s) => s.pendingPaywall);
  const closePaywall = useAuthStore((s) => s.closePaywall);
  const openWebWallet = useAuthStore((s) => s.openWebWallet);
  const simulateMockTopup = useAuthStore((s) => s.simulateMockTopup);
  const checkWalletResume = useAuthStore((s) => s.checkWalletResume);

  const [checkingResume, setCheckingResume] = useState(false);
  const [openingWallet, setOpeningWallet] = useState(false);

  const handleOpenWallet = async () => {
    if (openingWallet) return;
    setOpeningWallet(true);
    try {
      await openWebWallet();
    } finally {
      setOpeningWallet(false);
    }
  };

  const handleCheckPaid = async () => {
    if (checkingResume) return;
    if (dataMode === 'mock') {
      await simulateMockTopup(100);
      return;
    }
    setCheckingResume(true);
    try {
      const resumed = await checkWalletResume();
      if (!resumed) {
        useToastStore.getState().show('星钻暂未到账，请稍后重试', 'info');
      }
    } finally {
      setCheckingResume(false);
    }
  };

  return (
    <>
      <BottomSheetModal
        visible={loginGateOpen}
        title={loginCopy.title}
        presentation="overlay"
        onClose={closeLoginGate}
        footer={
          <>
            <InkButton label="取消" variant="secondary" onPress={closeLoginGate} style={{ flex: 1 }} />
            {Platform.OS === 'web' && userCodePrompt && verificationUrl ? (
              <InkButton
                label="打开授权页面"
                onPress={() => {
                  if (!openWebUrl(verificationUrl) && typeof window !== 'undefined') {
                    window.location.assign(verificationUrl);
                  }
                }}
                style={{ flex: 1 }}
              />
            ) : (
              <InkButton
                label={dataMode === 'mock' ? '一键登录测试账户' : '浏览器授权登录'}
                loading={loginBusy}
                onPress={() => void signInWithDeviceFlow()}
                style={{ flex: 1 }}
              />
            )}
          </>
        }
      >
        <View style={styles.card}>
          {userCodePrompt ? (
            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>设备授权码</Text>
              <Text style={styles.codeValue}>{userCodePrompt}</Text>
            </View>
          ) : (
            <Text style={styles.cardDesc}>{loginCopy.cardDesc}</Text>
          )}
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
                loading={checkingResume}
                onPress={() => void handleCheckPaid()}
                style={{ flex: 1 }}
              />
            </>
          ) : (
            <>
              <InkButton label="暂不充值" variant="secondary" onPress={closePaywall} style={{ flex: 1 }} />
              <InkButton
                label={dataMode === 'mock' ? '模拟跳转钱包' : '前往网页钱包充值'}
                loading={openingWallet}
                onPress={() => void handleOpenWallet()}
                style={{ flex: 1 }}
              />
            </>
          )
        }
      >
        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={styles.summaryCol}>
              <Text style={styles.summaryLabel}>当前余额</Text>
              <Text style={styles.summaryValue}>{credits} 星钻</Text>
            </View>
            {pendingPaywall && pendingPaywall.requiredCredits > 0 ? (
              <>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryCol}>
                  <Text style={styles.summaryLabel}>本次需要</Text>
                  <Text style={[styles.summaryValue, styles.summaryValueWarn]}>
                    {pendingPaywall.requiredCredits} 星钻
                  </Text>
                </View>
              </>
            ) : null}
          </View>
        </View>
        {paywallAwaiting ? (
          <View style={styles.card}>
            <Text style={styles.cardDesc}>支付完成后将自动继续任务</Text>
          </View>
        ) : null}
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
  summaryCard: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  summaryValueWarn: {
    color: COLORS.warning,
  },
});
