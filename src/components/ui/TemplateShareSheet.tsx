import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { AlertCircle, Check, Copy, Share2 } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { getWebOrigin } from '@/config/env';
import { getExploreTemplateTitle } from '@/domain/influencer/explore-adapter';
import {
  buildTemplateSharePayload,
  formatShareAppUnavailableMessage,
  getShareAppTargetDisplay,
  resolveVisibleShareChannels,
  type NativeShareAppTarget,
  type TemplateShareTargetId,
} from '@/domain/influencer/template-share';
import type { HeroTemplateItem } from '@/services/api/starmiro-catalog';
import {
  canUseWebNativeShare,
  copyTextToClipboard,
  invokeSystemShare,
  openExternalShareApp,
} from '@/services/share/template-share-service';
import { useI18n } from '@/stores/locale-store';
import {
  COLORS,
  RADII,
  SHARE_APP_TONES,
  SPACING,
  SQUIRCLE,
  TOUCH_TARGET_MIN,
  TYPOGRAPHY,
} from '@/theme/tokens';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';
import { ModalActionNotice } from './ModalActionNotice';
import { SpringPressable } from './SpringPressable';

export interface TemplateShareSheetProps {
  visible: boolean;
  template: HeroTemplateItem | null;
  onClose: () => void;
  onShareComplete?: (payload: { template: HeroTemplateItem; channel: TemplateShareTargetId }) => void;
}

type CopyState = 'idle' | 'copying' | 'auto_copied' | 'manual_copied' | 'failed';

interface NoticeState {
  tone: 'info' | 'error';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function TemplateShareSheet(props: TemplateShareSheetProps) {
  const { locale, t } = useI18n();
  const { visible, template, onClose, onShareComplete } = props;
  const activeTemplateId = visible && template ? template.id : null;
  const activeTemplateTitle = visible && template ? getExploreTemplateTitle(template, locale) : '';

  const sharePayload = useMemo(() => {
    if (!activeTemplateId) return null;
    return buildTemplateSharePayload({
      id: activeTemplateId,
      title: activeTemplateTitle,
      webOrigin: getWebOrigin(),
      locale,
    });
  }, [activeTemplateId, activeTemplateTitle, locale]);

  const channels = useMemo(() => {
    const platform =
      Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
    return resolveVisibleShareChannels({
      platform,
      canUseWebShare: canUseWebNativeShare(),
    });
  }, []);

  const activeSessionKey = visible && sharePayload ? sharePayload.templateId : null;
  const [prevSessionKey, setPrevSessionKey] = useState<string | null>(activeSessionKey);
  const [copyState, setCopyState] = useState<CopyState>(activeSessionKey ? 'copying' : 'idle');
  const [copyError, setCopyError] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [launchingChannel, setLaunchingChannel] = useState<TemplateShareTargetId | null>(null);
  const sessionSeqRef = useRef(0);
  const launchingRef = useRef(false);
  const copiedForSeqRef = useRef<number | null>(null);

  if (activeSessionKey !== prevSessionKey) {
    setPrevSessionKey(activeSessionKey);
    setNotice(null);
    setLaunchingChannel(null);
    setCopyError(null);
    setCopyState(activeSessionKey ? 'copying' : 'idle');
  }

  useEffect(() => {
    sessionSeqRef.current += 1;
    const seq = sessionSeqRef.current;
    launchingRef.current = false;
    copiedForSeqRef.current = null;

    if (!visible || !sharePayload) {
      return;
    }

    void copyTextToClipboard(sharePayload.clipboardText).then((result) => {
      if (sessionSeqRef.current !== seq) return;
      if (result.ok) {
        copiedForSeqRef.current = seq;
        setCopyState('auto_copied');
        setCopyError(null);
      } else {
        setCopyState('failed');
        setCopyError(result.error ?? t('templateShare.copyFailedHint'));
      }
    });
  }, [t, visible, sharePayload]);

  const ensureCopied = useCallback(
    async (seq: number): Promise<boolean> => {
      if (!sharePayload) return false;
      if (copiedForSeqRef.current === seq) return true;
      const result = await copyTextToClipboard(sharePayload.clipboardText);
      if (sessionSeqRef.current !== seq) return false;
      if (result.ok) {
        copiedForSeqRef.current = seq;
        setCopyState((prev) => (prev === 'manual_copied' ? 'manual_copied' : 'auto_copied'));
        setCopyError(null);
        return true;
      }
      setCopyState('failed');
      setCopyError(result.error ?? t('templateShare.copyFailedHint'));
      return false;
    },
    [sharePayload, t],
  );

  const handleManualCopy = useCallback(async () => {
    if (!template || !sharePayload) return;
    const seq = sessionSeqRef.current;
    void Haptics.selectionAsync().catch(() => undefined);
    setCopyState('copying');
    setNotice(null);
    const result = await copyTextToClipboard(sharePayload.clipboardText);
    if (sessionSeqRef.current !== seq) return;
    if (result.ok) {
      copiedForSeqRef.current = seq;
      setCopyState('manual_copied');
      setCopyError(null);
      onShareComplete?.({ template, channel: 'copy' });
    } else {
      setCopyState('failed');
      setCopyError(result.error ?? t('templateShare.copyFailedHint'));
    }
  }, [onShareComplete, sharePayload, t, template]);

  const handleSystemShare = useCallback(async () => {
    if (!template || !sharePayload || launchingRef.current) return;
    const seq = sessionSeqRef.current;
    launchingRef.current = true;
    setLaunchingChannel('system');
    setNotice(null);
    try {
      await ensureCopied(seq);
      const outcome = await invokeSystemShare({
        title: sharePayload.systemShareTitle,
        message: sharePayload.systemShareMessage,
        url: sharePayload.shareUrl,
      });
      if (sessionSeqRef.current !== seq) return;
      if (outcome === 'shared') {
        onShareComplete?.({ template, channel: 'system' });
        onClose();
      } else if (outcome === 'unavailable' || outcome === 'failed') {
        setNotice({
          tone: 'info',
          message: t('templateShare.systemShareFallback'),
        });
      }
    } finally {
      if (sessionSeqRef.current === seq) {
        launchingRef.current = false;
        setLaunchingChannel(null);
      }
    }
  }, [ensureCopied, onClose, onShareComplete, sharePayload, t, template]);

  const handleOpenApp = useCallback(
    async (target: NativeShareAppTarget) => {
      if (!template || !sharePayload || launchingRef.current) return;
      const seq = sessionSeqRef.current;
      launchingRef.current = true;
      setLaunchingChannel(target.id);
      setNotice(null);
      try {
        await ensureCopied(seq);
        const result = await openExternalShareApp(target);
        if (sessionSeqRef.current !== seq) return;
        if (result.opened) {
          onShareComplete?.({ template, channel: target.id });
          onClose();
        } else {
          const targetDisplay = getShareAppTargetDisplay(target, locale);
          setNotice({
            tone: 'info',
            message: formatShareAppUnavailableMessage(targetDisplay.label, locale),
            actionLabel: t('templateShare.moreApps'),
            onAction: () => {
              void handleSystemShare();
            },
          });
        }
      } finally {
        if (sessionSeqRef.current === seq) {
          launchingRef.current = false;
          setLaunchingChannel(null);
        }
      }
    },
    [ensureCopied, handleSystemShare, locale, onClose, onShareComplete, sharePayload, t, template],
  );

  const renderStatusRow = () => {
    if (copyState === 'copying') {
      return (
        <View style={styles.statusRow}>
          <ActivityIndicator size="small" color={COLORS.textSecondary} />
          <Text style={styles.statusMuted} numberOfLines={1}>
            {t('templateShare.copying')}
          </Text>
        </View>
      );
    }
    if (copyState === 'auto_copied' || copyState === 'manual_copied') {
      return (
        <View style={styles.statusRow}>
          <Check size={14} color={COLORS.success} strokeWidth={2.2} />
          <Text style={styles.statusSuccess} numberOfLines={1}>
            {copyState === 'auto_copied' ? t('templateShare.autoCopied') : t('templateShare.copied')}
          </Text>
        </View>
      );
    }
    if (copyState === 'failed') {
      return (
        <View style={styles.statusRow}>
          <AlertCircle size={14} color={COLORS.error} strokeWidth={2} />
          <Text style={styles.statusError} numberOfLines={1}>
            {copyError ? t('templateShare.copyFailedHint') : t('templateShare.copyFailedRetry')}
          </Text>
        </View>
      );
    }
    return null;
  };

  const noticeNode = notice ? (
    <ModalActionNotice
      tone={notice.tone}
      message={notice.message}
      actionLabel={notice.actionLabel}
      onAction={notice.onAction}
      onDismiss={() => setNotice(null)}
    />
  ) : undefined;

  const isSheetVisible = Boolean(visible && template);

  return (
    <BottomSheetModal
      visible={isSheetVisible}
      presentation="overlay"
      sheetSize="auto"
      title={t('templateShare.title')}
      onClose={onClose}
    >
      {template ? (
        <View style={styles.body}>
          <View style={styles.previewCard}>
            <View style={styles.thumbFrame}>
              <Image
                source={template.coverAsset}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition="top"
                cachePolicy="disk"
                enforceEarlyResizing
              />
            </View>
            <View style={styles.previewMeta}>
              <Text style={styles.previewTitle} numberOfLines={1}>
                {activeTemplateTitle}
              </Text>
              {renderStatusRow()}
            </View>
            {channels.appTargets.length > 0 ? (
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={t('templateShare.copyLabel')}
                haptic
                disabled={copyState === 'copying' || !sharePayload}
                onPress={() => {
                  void handleManualCopy();
                }}
                style={styles.copyPill}
              >
                <Copy size={14} color={COLORS.textPrimary} strokeWidth={1.9} />
                <Text style={styles.copyPillLabel}>{t('common.copy')}</Text>
              </SpringPressable>
            ) : null}
          </View>

          {channels.appTargets.length > 0 ? (
            <View style={styles.appsGrid}>
              {channels.appTargets.map((target) => {
                const targetDisplay = getShareAppTargetDisplay(target, locale);
                const tone = SHARE_APP_TONES[target.id];
                const busy = launchingChannel === target.id;
                return (
                  <SpringPressable
                    key={target.id}
                    accessibilityRole="button"
                    accessibilityLabel={targetDisplay.accessibilityLabel}
                    accessibilityState={{ disabled: launchingChannel !== null, busy }}
                    disabled={launchingChannel !== null}
                    haptic
                    onPress={() => {
                      void handleOpenApp(target);
                    }}
                    containerStyle={styles.appCellWrap}
                    style={styles.appCell}
                  >
                    <View style={[styles.appIconShell, { backgroundColor: tone.bg }]}>
                      {busy ? (
                        <ActivityIndicator size="small" color={tone.fg} />
                      ) : (
                        <Text
                          style={[
                            styles.appBadgeText,
                            targetDisplay.badgeText.length > 1 && styles.appBadgeTextMulti,
                            { color: tone.fg },
                          ]}
                        >
                          {targetDisplay.badgeText}
                        </Text>
                      )}
                    </View>
                    <Text style={styles.appLabel} numberOfLines={1}>
                      {targetDisplay.label}
                    </Text>
                  </SpringPressable>
                );
              })}

              {channels.showSystemShare ? (
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={t('templateShare.moreAppsLabel')}
                  accessibilityState={{
                    disabled: launchingChannel !== null,
                    busy: launchingChannel === 'system',
                  }}
                  disabled={launchingChannel !== null}
                  haptic
                  onPress={() => {
                    void handleSystemShare();
                  }}
                  containerStyle={styles.appCellWrap}
                  style={styles.appCell}
                >
                  <View
                    style={[styles.appIconShell, { backgroundColor: SHARE_APP_TONES.system.bg }]}
                  >
                    {launchingChannel === 'system' ? (
                      <ActivityIndicator size="small" color={SHARE_APP_TONES.system.fg} />
                    ) : (
                      <Share2 size={20} color={SHARE_APP_TONES.system.fg} strokeWidth={1.85} />
                    )}
                  </View>
                  <Text style={styles.appLabel} numberOfLines={1}>
                    {t('templateShare.moreApps')}
                  </Text>
                </SpringPressable>
              ) : null}
            </View>
          ) : (
            <View style={styles.webActionsRow}>
              <InkButton
                label={t('common.copyLink')}
                variant="primary"
                loading={copyState === 'copying'}
                disabled={!sharePayload}
                onPress={() => {
                  void handleManualCopy();
                }}
                style={styles.webActionBtn}
              />
              {channels.showSystemShare ? (
                <InkButton
                  label={t('templateShare.systemShare')}
                  variant="secondary"
                  loading={launchingChannel === 'system'}
                  disabled={!sharePayload}
                  onPress={() => {
                    void handleSystemShare();
                  }}
                  style={styles.webActionBtn}
                />
              ) : null}
            </View>
          )}

          {noticeNode}
        </View>
      ) : null}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: SPACING.lg,
    paddingBottom: SPACING.xs,
  },
  previewCard: {
    ...SQUIRCLE,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
  },
  thumbFrame: {
    ...SQUIRCLE,
    width: 44,
    aspectRatio: 3 / 4,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  previewMeta: {
    flex: 1,
    minWidth: 0,
    gap: SPACING.xs,
  },
  previewTitle: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    minHeight: 18,
  },
  statusMuted: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textSecondary,
  },
  statusSuccess: {
    ...TYPOGRAPHY.micro,
    color: COLORS.successText,
  },
  statusError: {
    ...TYPOGRAPHY.micro,
    color: COLORS.errorText,
    flex: 1,
  },
  copyPill: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: 64,
    paddingLeft: 12,
    paddingRight: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexShrink: 0,
  },
  copyPillLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
  },
  appsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: SPACING.lg,
  },
  appCellWrap: {
    width: '33.3333%',
    alignItems: 'center',
  },
  appCell: {
    width: '100%',
    minHeight: 76,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  appIconShell: {
    ...SQUIRCLE,
    width: 52,
    height: 52,
    borderRadius: RADII.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appBadgeText: {
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 24,
  },
  appBadgeTextMulti: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 20,
  },
  appLabel: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  webActionsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  webActionBtn: {
    flex: 1,
  },
});
