import { usePathname, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { ModalActionNotice } from '@/components/ui/ModalActionNotice';
import { DEFAULT_REFERRAL_REWARD_CREDITS } from '@/domain/influencer/app-referral';
import { useT } from '@/i18n';
import { useAuthStore } from '@/stores/auth-store';
import { useReferralStore } from '@/stores/referral-store';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export function InviteBindSheet() {
  const visible = useReferralStore((s) => s.promptVisible);
  const pendingCode = useReferralStore((s) => s.pendingPromptCode);
  if (!visible || !pendingCode) {
    return null;
  }
  return <InviteBindSheetContent pendingCode={pendingCode} />;
}

function InviteBindSheetContent({ pendingCode }: { pendingCode: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const accent = useThemeAccent();
  const t = useT();
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const isGuest = useAuthStore((s) => s.isGuest);
  const accountKey = useAuthStore((s) => s.accountKey);

  const summary = useReferralStore((s) => s.summary);
  const bindingSubmitting = useReferralStore((s) => s.bindingSubmitting);
  const bindError = useReferralStore((s) => s.bindError);
  const submitBindCode = useReferralStore((s) => s.submitBindCode);
  const dismissPrompt = useReferralStore((s) => s.dismissPrompt);
  const clearBindError = useReferralStore((s) => s.clearBindError);

  const rewardCredits = Math.max(
    0,
    Math.round(summary?.campaign?.invitee_reward_credits ?? DEFAULT_REFERRAL_REWARD_CREDITS),
  );

  const handleConfirmBind = async () => {
    if (!pendingCode || bindingSubmitting) return;
    const outcome = await submitBindCode(pendingCode, {
      dataMode,
      token,
      isGuest,
      accountKey,
    });
    if (outcome.ok) {
      if (outcome.result.rewarded) {
        useToastStore
          .getState()
          .show(
            t('invite.rewardArrived', { credits: Math.round(outcome.result.reward_credits) }),
            'success',
          );
      } else {
        useToastStore.getState().show(t('invite.bindSuccess'), 'success');
      }
      if (pathname !== '/invite') {
        router.push('/invite');
      }
    }
  };

  return (
    <BottomSheetModal
      visible
      title={t('invite.detectedTitle')}
      onClose={() => {
        if (bindingSubmitting) return;
        dismissPrompt();
      }}
      footer={
        <View style={styles.footerActions}>
          <InkButton
            label={bindingSubmitting ? t('invite.binding') : t('invite.confirmBind')}
            onPress={() => void handleConfirmBind()}
            disabled={bindingSubmitting}
            style={styles.flexBtn}
          />
          <InkButton
            label={t('invite.skipForNow')}
            variant="secondary"
            onPress={() => dismissPrompt()}
            disabled={bindingSubmitting}
            style={styles.cancelBtn}
          />
        </View>
      }
    >
      <View style={styles.body}>
        <View style={styles.codeBox}>
          <Text style={styles.codeLabel}>{t('invite.detectedCodeLabel')}</Text>
          <Text style={[styles.codeValue, { color: accent.primary }]}>
            {pendingCode ?? ''}
          </Text>
        </View>
        <Text style={styles.desc}>
          {t('invite.detectedDesc', { credits: rewardCredits })}
        </Text>
        {bindError ? (
          <ModalActionNotice
            tone="error"
            message={bindError}
            onDismiss={clearBindError}
          />
        ) : null}
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  codeBox: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.xs,
  },
  codeLabel: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
  },
  codeValue: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
  },
  desc: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  footerActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
  cancelBtn: {
    paddingHorizontal: SPACING.lg,
  },
});
