import { useCallback, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getAppEdition } from '@/config/env';
import { resolveIdentityStorageScope } from '@/domain/influencer/identity-scope';
import { shouldRequireLikenessConsentPrompt } from '@/domain/influencer/likeness-consent';
import { useT } from '@/i18n';
import {
  loadLikenessConsent,
  saveLikenessConsentAccepted,
} from '@/services/storage/likeness-consent-storage';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';

export interface LikenessConsentGate {
  ensureConsent: (onConfirmed: () => void) => void;
  sheet: ReactNode;
}

/**
 * One-time adult likeness permission confirmation before the first portrait upload in the global edition.
 * No-op on CN edition so domestic flows remain unchanged.
 */
export function useLikenessConsentGate(): LikenessConsentGate {
  const t = useT();
  const edition = getAppEdition();
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const pendingActionRef = useRef<(() => void) | null>(null);

  const resolveScope = useCallback(() => {
    const auth = useAuthStore.getState();
    return (
      resolveIdentityStorageScope({
        dataMode: auth.dataMode,
        isGuest: auth.isGuest,
        token: auth.token,
        accountKey: auth.accountKey,
      }) ?? 'guest'
    );
  }, []);

  const ensureConsent = useCallback(
    (onConfirmed: () => void) => {
      if (edition !== 'global') {
        onConfirmed();
        return;
      }
      const scope = resolveScope();
      void loadLikenessConsent(scope).then((consent) => {
        if (!shouldRequireLikenessConsentPrompt({ edition, consent })) {
          onConfirmed();
          return;
        }
        pendingActionRef.current = onConfirmed;
        setVisible(true);
      });
    },
    [edition, resolveScope],
  );

  const handleClose = useCallback(() => {
    if (saving) return;
    pendingActionRef.current = null;
    setVisible(false);
  }, [saving]);

  const handleConfirm = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      await saveLikenessConsentAccepted(resolveScope());
      const action = pendingActionRef.current;
      pendingActionRef.current = null;
      setVisible(false);
      action?.();
    } finally {
      setSaving(false);
    }
  }, [resolveScope, saving]);

  const sheet: ReactNode =
    edition === 'global' ? (
      <BottomSheetModal
        visible={visible}
        title={t('consent.title')}
        presentation="overlay"
        onClose={handleClose}
        footer={
          <>
            <InkButton
              label={t('common.cancel')}
              variant="secondary"
              disabled={saving}
              onPress={handleClose}
              style={{ flex: 1 }}
            />
            <InkButton
              label={t('consent.confirm')}
              loading={saving}
              disabled={saving}
              onPress={() => void handleConfirm()}
              style={{ flex: 1.4 }}
            />
          </>
        }
      >
        <View style={styles.body}>
          <Text style={styles.copy}>{t('consent.body')}</Text>
        </View>
      </BottomSheetModal>
    ) : null;

  return { ensureConsent, sheet };
}

const styles = StyleSheet.create({
  body: {
    paddingVertical: SPACING.xs,
  },
  copy: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    lineHeight: 22,
  },
});
