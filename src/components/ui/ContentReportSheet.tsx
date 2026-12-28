import * as WebBrowser from 'expo-web-browser';
import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { getSupportUrl } from '@/config/env';
import {
  buildContentReportPayload,
  CONTENT_REPORT_REASONS,
  MAX_CONTENT_REPORT_NOTE_LENGTH,
  type ContentReportReason,
  type ContentReportTargetType,
} from '@/domain/influencer/content-report';
import { useT } from '@/i18n';
import { gatewayApi, GatewayError } from '@/services/api/gateway-client';
import { openWebUrl } from '@/services/web/web-storage';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';
import { ModalActionNotice } from './ModalActionNotice';
import { SpringPressable } from './SpringPressable';

export interface ContentReportSheetProps {
  visible: boolean;
  targetType: ContentReportTargetType;
  targetId: string | null;
  onClose: () => void;
}

export function ContentReportSheet(props: ContentReportSheetProps) {
  const { visible, targetType, targetId, onClose } = props;
  const accent = useThemeAccent();
  const t = useT();
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const showToast = useToastStore((s) => s.show);

  const [reason, setReason] = useState<ContentReportReason>('inappropriate_nsfw');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fallbackMessage, setFallbackMessage] = useState<string | null>(null);

  const handleClose = () => {
    setFallbackMessage(null);
    setNote('');
    setReason('inappropriate_nsfw');
    onClose();
  };

  const openSupport = () => {
    const url = getSupportUrl();
    if (Platform.OS === 'web') {
      if (!openWebUrl(url) && typeof window !== 'undefined') {
        window.location.assign(url);
      }
      return;
    }
    void WebBrowser.openBrowserAsync(url);
  };

  const handleSubmit = async () => {
    if (submitting || !targetId) return;
    const payload = buildContentReportPayload({ targetType, targetId, reason, note });
    if (!payload) return;

    if (dataMode === 'mock') {
      showToast(t('report.submitted'), 'success');
      handleClose();
      return;
    }

    setSubmitting(true);
    setFallbackMessage(null);
    try {
      await gatewayApi.submitContentReport(token, payload);
      showToast(t('report.submitted'), 'success');
      handleClose();
    } catch (error) {
      if (error instanceof GatewayError && (error.status === 404 || error.status === 501)) {
        setFallbackMessage(t('report.unavailableFallback'));
      } else {
        setFallbackMessage(
          error instanceof Error && error.message.trim()
            ? error.message
            : t('report.unavailableFallback'),
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const reasonLabel = (item: ContentReportReason): string => {
    switch (item) {
      case 'inappropriate_nsfw':
        return t('report.reasonNsfw');
      case 'unauthorized_likeness':
        return t('report.reasonLikeness');
      case 'copyright':
        return t('report.reasonCopyright');
      case 'other':
        return t('report.reasonOther');
    }
  };

  return (
    <BottomSheetModal
      visible={visible && Boolean(targetId)}
      title={t('report.title')}
      presentation="overlay"
      onClose={handleClose}
      footer={
        <>
          <InkButton
            label={t('common.cancel')}
            variant="secondary"
            disabled={submitting}
            onPress={handleClose}
            style={{ flex: 1 }}
          />
          <InkButton
            label={t('report.submit')}
            loading={submitting}
            disabled={submitting || !targetId}
            onPress={() => void handleSubmit()}
            style={{ flex: 1.3 }}
          />
        </>
      }
    >
      <View style={styles.body}>
        <View accessibilityRole="radiogroup" style={styles.reasonList}>
          {CONTENT_REPORT_REASONS.map((item) => {
            const selected = item === reason;
            return (
              <SpringPressable
                key={item}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled: submitting }}
                disabled={submitting}
                haptic
                pressScale={0.98}
                onPress={() => setReason(item)}
                style={[
                  styles.reasonRow,
                  selected && { backgroundColor: accent.container, borderColor: accent.border },
                ]}
              >
                <Text
                  style={[
                    styles.reasonLabel,
                    selected && { color: accent.onContainer, fontWeight: '600' },
                  ]}
                >
                  {reasonLabel(item)}
                </Text>
                {selected ? <Check size={16} color={accent.primary} strokeWidth={2.5} /> : null}
              </SpringPressable>
            );
          })}
        </View>

        <View style={styles.noteBox}>
          <TextInput
            accessibilityLabel={t('report.notePlaceholder')}
            value={note}
            onChangeText={setNote}
            placeholder={t('report.notePlaceholder')}
            placeholderTextColor={COLORS.textMuted}
            multiline
            maxLength={MAX_CONTENT_REPORT_NOTE_LENGTH}
            editable={!submitting}
            style={styles.noteInput}
          />
        </View>

        {fallbackMessage ? (
          <ModalActionNotice
            tone="info"
            message={fallbackMessage}
            actionLabel={t('report.openSupport')}
            onAction={openSupport}
            onDismiss={() => setFallbackMessage(null)}
          />
        ) : null}
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: SPACING.md,
  },
  reasonList: {
    gap: 8,
  },
  reasonRow: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN + 4,
    paddingHorizontal: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  reasonLabel: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
    flex: 1,
  },
  noteBox: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  noteInput: {
    minHeight: 72,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.textPrimary,
    textAlignVertical: 'top',
    paddingVertical: 0,
  },
});
