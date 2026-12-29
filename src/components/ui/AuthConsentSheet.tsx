import { StyleSheet, Text, View } from 'react-native';
import { useT } from '@/i18n';
import { COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';

export interface AuthConsentSheetProps {
  visible: boolean;
  onAgree: () => void;
  onDecline: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
}

/**
 * Confirmation sheet shown when the user initiates sign-in or OTP delivery before
 * checking the agreement box; agreeing checks the box and continues the pending action.
 */
export function AuthConsentSheet({
  visible,
  onAgree,
  onDecline,
  onOpenTerms,
  onOpenPrivacy,
}: AuthConsentSheetProps) {
  const accent = useThemeAccent();
  const t = useT();

  return (
    <BottomSheetModal
      visible={visible}
      title={t('auth.consentSheetTitle')}
      presentation="overlay"
      overlayZIndex={910}
      avoidKeyboard={false}
      onClose={onDecline}
      footer={
        <>
          <InkButton
            label={t('auth.consentDecline')}
            variant="secondary"
            disabled={!visible}
            onPress={onDecline}
            style={styles.declineBtn}
          />
          <InkButton
            label={t('auth.consentAgree')}
            disabled={!visible}
            onPress={onAgree}
            style={styles.agreeBtn}
          />
        </>
      }
    >
      <View style={styles.body}>
        <Text style={styles.copy}>
          {t('auth.consentSheetLead')}
          <Text
            accessibilityRole="link"
            onPress={() => {
              if (visible) onOpenTerms();
            }}
            style={[styles.link, { color: accent.light }]}
          >
            {t('auth.terms')}
          </Text>
          {t('auth.consentSheetMiddle')}
          <Text
            accessibilityRole="link"
            onPress={() => {
              if (visible) onOpenPrivacy();
            }}
            style={[styles.link, { color: accent.light }]}
          >
            {t('auth.privacy')}
          </Text>
          {t('auth.consentSheetTail')}
        </Text>
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingVertical: SPACING.xs,
  },
  copy: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    lineHeight: 24,
  },
  link: {
    fontWeight: '600',
  },
  declineBtn: {
    flex: 1,
  },
  agreeBtn: {
    flex: 1.35,
  },
});
