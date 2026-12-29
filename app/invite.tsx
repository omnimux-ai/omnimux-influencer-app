import { useIsFocused } from 'expo-router';
import { Copy, Download, Gem, Share2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  InvitePosterCard,
  type InvitePosterCardHandle,
} from '@/components/referral/InvitePosterCard';
import { InkButton } from '@/components/ui/InkButton';
import { ModalActionNotice } from '@/components/ui/ModalActionNotice';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { getAppEdition, getInviteLandingBaseUrl } from '@/config/env';
import {
  DEFAULT_REFERRAL_BIND_WINDOW_HOURS,
  DEFAULT_REFERRAL_MAX_INVITES,
  DEFAULT_REFERRAL_REWARD_CREDITS,
  buildInviteShareContent,
  extractReferralCodeFromText,
  formatReferralStatusLabel,
  formatRemainingBindWindow,
  resolveLocalizedInviteShare,
} from '@/domain/influencer/app-referral';
import {
  copyTextToClipboard,
  invokeSystemShare,
} from '@/services/share/template-share-service';
import { useLocale, useT } from '@/i18n';
import { useAuthStore } from '@/stores/auth-store';
import { useReferralStore } from '@/stores/referral-store';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export default function InviteScreen() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const accent = useThemeAccent();
  const locale = useLocale();
  const t = useT();
  const posterRef = useRef<InvitePosterCardHandle | null>(null);

  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const isGuest = useAuthStore((s) => s.isGuest);
  const accountKey = useAuthStore((s) => s.accountKey);
  const openLoginGate = useAuthStore((s) => s.openLoginGate);

  const summary = useReferralStore((s) => s.summary);
  const loading = useReferralStore((s) => s.loading);
  const error = useReferralStore((s) => s.error);
  const bindingSubmitting = useReferralStore((s) => s.bindingSubmitting);
  const bindError = useReferralStore((s) => s.bindError);
  const refreshReferral = useReferralStore((s) => s.refreshReferral);
  const submitBindCode = useReferralStore((s) => s.submitBindCode);
  const clearError = useReferralStore((s) => s.clearError);
  const clearBindError = useReferralStore((s) => s.clearBindError);

  const [codeInput, setCodeInput] = useState('');
  const [posterError, setPosterError] = useState<string | null>(null);
  const [savingPoster, setSavingPoster] = useState(false);

  useEffect(() => {
    if (!focused) return;
    if (dataMode === 'live' && isGuest) return;
    void refreshReferral({ dataMode, token, isGuest, accountKey });
  }, [focused, dataMode, token, isGuest, accountKey, refreshReferral]);

  const campaign = summary?.campaign;
  const inviterCredits = Math.max(
    0,
    Math.round(campaign?.inviter_reward_credits ?? DEFAULT_REFERRAL_REWARD_CREDITS),
  );
  const inviteeCredits = Math.max(
    0,
    Math.round(campaign?.invitee_reward_credits ?? DEFAULT_REFERRAL_REWARD_CREDITS),
  );
  const maxPerInviter = campaign?.max_rewards_per_inviter ?? DEFAULT_REFERRAL_MAX_INVITES;
  const bindWindowHours = campaign?.bind_window_hours ?? DEFAULT_REFERRAL_BIND_WINDOW_HOURS;
  const stats = summary?.stats;
  const myBinding = summary?.my_binding;
  const records = summary?.records ?? [];
  const myCode = summary?.my_code ?? '';

  const edition = getAppEdition();
  const shareContent = myCode
    ? buildInviteShareContent(myCode, getInviteLandingBaseUrl(), inviteeCredits, locale, edition)
    : null;
  const { shareUrl, shareTokenText } = resolveLocalizedInviteShare({
    summary,
    fallback: shareContent,
    locale,
    edition,
  });
  const remainingBindHint = myBinding?.bind_deadline_at
    ? formatRemainingBindWindow(myBinding.bind_deadline_at, undefined, locale)
    : null;

  const handleCopyToken = async () => {
    if (!shareTokenText) return;
    const res = await copyTextToClipboard(`${shareTokenText} ${shareUrl}`.trim());
    if (res.ok) {
      useToastStore.getState().show(t('invite.copiedToken'), 'success');
    } else {
      useToastStore.getState().show(res.error ?? t('invite.copyTokenFailed'), 'error');
    }
  };

  const handleCopyCodeOnly = async () => {
    if (!myCode) return;
    const res = await copyTextToClipboard(myCode);
    if (res.ok) {
      useToastStore.getState().show(t('invite.copiedCode'), 'success');
    } else {
      useToastStore.getState().show(res.error ?? t('invite.copyFailed'), 'error');
    }
  };

  const handleSavePoster = async () => {
    if (savingPoster || !posterRef.current) return;
    setSavingPoster(true);
    setPosterError(null);
    try {
      const res = await posterRef.current.savePoster();
      if (!res.ok) {
        setPosterError(res.error ?? t('invite.savePosterFailed'));
      }
    } finally {
      setSavingPoster(false);
    }
  };

  const handleShare = async () => {
    if (!shareContent) return;
    const outcome = await invokeSystemShare({
      title: shareContent.systemTitle,
      message: `${shareTokenText} ${shareUrl}`.trim(),
      url: shareUrl,
    });
    if (outcome === 'unavailable' || outcome === 'failed') {
      await handleCopyToken();
    }
  };

  const handleBindSubmit = async () => {
    if (bindingSubmitting) return;
    const outcome = await submitBindCode(codeInput, {
      dataMode,
      token,
      isGuest,
      accountKey,
    });
    if (outcome.ok) {
      setCodeInput('');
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
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}
    >
      <OverlayHeader title={t('invite.title')} leftKind="back" fallbackHref="/me" />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom + 24, 36) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {dataMode === 'live' && isGuest ? (
          <View style={styles.panel}>
            <Text style={styles.heroTitle}>{t('invite.heroTitle')}</Text>
            <Text style={styles.bodyMuted}>{t('invite.guestDesc')}</Text>
            <InkButton label={t('invite.signInBtn')} onPress={() => openLoginGate('account')} />
          </View>
        ) : loading && !summary ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={accent.primary} />
          </View>
        ) : error && !summary ? (
          <View style={styles.panel}>
            <Text style={styles.errorText}>{error}</Text>
            <InkButton
              label={t('invite.retryLoad')}
              variant="secondary"
              onPress={() => void refreshReferral({ dataMode, token, isGuest, accountKey })}
            />
          </View>
        ) : !summary?.enabled ? (
          <View style={styles.panel}>
            <Text style={styles.heroTitle}>{t('invite.inactiveTitle')}</Text>
            <Text style={styles.bodyMuted}>{t('invite.inactiveDesc')}</Text>
          </View>
        ) : (
          <>
            {error && summary ? (
              <ModalActionNotice
                tone="error"
                message={error}
                actionLabel={t('common.retry')}
                onAction={() => void refreshReferral({ dataMode, token, isGuest, accountKey })}
                onDismiss={clearError}
              />
            ) : null}

            <View style={styles.heroCard}>
              <Text style={[styles.eyebrow, { color: accent.primary }]}>{t('invite.eyebrow')}</Text>
              <Text style={styles.heroTitle}>
                {t('invite.headline', { credits: inviterCredits })}
              </Text>
              <Text style={styles.heroSub}>{t('invite.subline')}</Text>
              {campaign?.budget_exhausted ? (
                <Text style={styles.budgetNotice}>{t('invite.budgetExhausted')}</Text>
              ) : null}
              <View style={styles.statsRow}>
                <View style={styles.statCell}>
                  <View style={styles.statValueRow}>
                    <Gem size={16} color={accent.primary} />
                    <Text style={styles.statValue}>{stats?.total_earned_credits ?? 0}</Text>
                  </View>
                  <Text style={styles.statLabel}>{t('invite.statEarned')}</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statCell}>
                  <Text style={styles.statValue}>{stats?.rewarded_count ?? 0}</Text>
                  <Text style={styles.statLabel}>{t('invite.statInvited')}</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statCell}>
                  <Text style={styles.statValue}>{stats?.remaining_quota_count ?? 0}</Text>
                  <Text style={styles.statLabel}>{t('invite.statRemaining')}</Text>
                </View>
              </View>
            </View>

            {myBinding?.bound ? (
              <View style={styles.boundRow}>
                <Text style={styles.boundLabel}>
                  {t('invite.boundCode', { code: myBinding.referral_code ?? '' })}
                </Text>
                <Text
                  style={[
                    styles.boundStatus,
                    myBinding.status === 'rewarded' && { color: accent.primary },
                  ]}
                >
                  {formatReferralStatusLabel(myBinding.status, myBinding.reward_credits ?? inviteeCredits, locale)}
                </Text>
              </View>
            ) : myBinding?.can_bind ? (
              <View style={styles.panel}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionTitle}>{t('invite.bindSection')}</Text>
                  {remainingBindHint ? (
                    <Text style={styles.windowHint}>{remainingBindHint}</Text>
                  ) : null}
                </View>
                <View style={styles.bindRow}>
                  <TextInput
                    style={styles.codeInput}
                    value={codeInput}
                    onChangeText={(next) => {
                      const extracted = extractReferralCodeFromText(next);
                      setCodeInput(extracted ?? next);
                      if (bindError) clearBindError();
                    }}
                    placeholder={t('invite.bindPlaceholder')}
                    placeholderTextColor={COLORS.textMuted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={160}
                    accessibilityLabel={t('invite.bindInputA11y')}
                  />
                  <InkButton
                    label={bindingSubmitting ? t('invite.binding') : t('invite.confirmBind')}
                    variant="secondary"
                    onPress={() => void handleBindSubmit()}
                    disabled={bindingSubmitting}
                    style={styles.bindBtn}
                  />
                </View>
                {bindError ? (
                  <ModalActionNotice
                    tone="error"
                    message={bindError}
                    onDismiss={clearBindError}
                  />
                ) : null}
              </View>
            ) : null}

            <View style={styles.panel}>
              <Text style={styles.sectionTitle}>{t('invite.myCodeTitle')}</Text>
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={t('invite.copyCodeA11y', { code: myCode })}
                haptic
                pressScale={0.985}
                onPress={() => void handleCopyCodeOnly()}
                style={styles.codeDisplay}
              >
                <Text style={styles.codeDisplayText}>{myCode}</Text>
                <Copy size={18} color={COLORS.textSecondary} strokeWidth={1.9} />
              </SpringPressable>

              <InkButton
                label={t('invite.copyToken')}
                onPress={() => void handleCopyToken()}
              />

              <View style={styles.secondaryActions}>
                <InkButton
                  label={savingPoster ? t('invite.savingPoster') : t('invite.savePoster')}
                  variant="secondary"
                  disabled={savingPoster}
                  onPress={() => void handleSavePoster()}
                  icon={<Download size={16} color={COLORS.textPrimary} strokeWidth={2} />}
                  style={styles.secondaryBtn}
                />
                <InkButton
                  label={t('invite.shareFriends')}
                  variant="secondary"
                  onPress={() => void handleShare()}
                  icon={<Share2 size={16} color={COLORS.textPrimary} strokeWidth={2} />}
                  style={styles.secondaryBtn}
                />
              </View>

              {posterError ? (
                <ModalActionNotice
                  tone="error"
                  message={posterError}
                  onDismiss={() => setPosterError(null)}
                />
              ) : null}
            </View>

            {myCode && shareUrl ? (
              <InvitePosterCard
                ref={posterRef}
                code={myCode}
                shareUrl={shareUrl}
                rewardCredits={inviteeCredits}
              />
            ) : null}

            <View style={styles.panel}>
              <Text style={styles.sectionTitle}>{t('invite.progressTitle')}</Text>
              {records.length === 0 ? (
                <Text style={styles.emptyText}>{t('invite.emptyRecords')}</Text>
              ) : (
                <View style={styles.recordsList}>
                  {records.map((item, idx) => (
                    <View key={item.id}>
                      {idx > 0 ? <View style={styles.divider} /> : null}
                      <View style={styles.recordRow}>
                        <Text style={styles.recordName} numberOfLines={1}>
                          {item.invitee_label}
                        </Text>
                        <Text
                          style={[
                            styles.recordStatus,
                            item.status === 'rewarded' && { color: accent.primary },
                          ]}
                        >
                          {formatReferralStatusLabel(item.status, item.reward_credits || inviterCredits, locale)}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>

            <View style={styles.rulesCard}>
              <Text style={styles.rulesTitle}>{t('invite.rulesTitle')}</Text>
              <Text style={styles.ruleLine}>
                {t('invite.rule1', { hours: bindWindowHours })}
              </Text>
              <Text style={styles.ruleLine}>{t('invite.rule2')}</Text>
              <Text style={styles.ruleLine}>
                {t('invite.rule3', { max: maxPerInviter })}
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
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
    paddingTop: SPACING.md,
    gap: SPACING.md,
  },
  centerBox: {
    paddingVertical: SPACING.xxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  eyebrow: {
    ...TYPOGRAPHY.micro,
    fontWeight: '600',
  },
  heroTitle: {
    ...TYPOGRAPHY.titleHero,
    color: COLORS.textPrimary,
  },
  heroSub: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  budgetNotice: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  statsRow: {
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  statValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    backgroundColor: COLORS.borderLight,
  },
  panel: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: SPACING.xs,
    columnGap: SPACING.sm,
  },
  sectionTitle: {
    ...TYPOGRAPHY.titleSection,
    color: COLORS.textPrimary,
  },
  windowHint: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  bindRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  codeInput: {
    ...SQUIRCLE,
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
    paddingHorizontal: SPACING.md,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  bindBtn: {
    paddingHorizontal: SPACING.lg,
  },
  boundRow: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    paddingHorizontal: SPACING.lg,
    minHeight: TOUCH_TARGET_MIN + 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  boundLabel: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  boundStatus: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  codeDisplay: {
    ...SQUIRCLE,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
    minHeight: 56,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  codeDisplayText: {
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
  },
  secondaryActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  secondaryBtn: {
    flex: 1,
  },
  recordsList: {
    gap: 0,
  },
  recordRow: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  recordName: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
    flex: 1,
  },
  recordStatus: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.borderLight,
  },
  emptyText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    paddingVertical: SPACING.sm,
  },
  bodyMuted: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.error,
  },
  rulesCard: {
    paddingHorizontal: SPACING.xs,
    paddingTop: SPACING.xs,
    gap: SPACING.xs,
  },
  rulesTitle: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
    marginBottom: 2,
  },
  ruleLine: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
    lineHeight: 19,
  },
});
