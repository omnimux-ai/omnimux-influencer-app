import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import {
  countDisplayNameChars,
  MAX_ACCOUNT_DISPLAY_NAME_LENGTH,
  normalizeAccountDisplayNameInput,
  validateAccountDisplayName,
} from '@/domain/influencer/account-profile';
import { useT } from '@/i18n';
import { COLORS, RADII, SPACING, SQUIRCLE, TYPOGRAPHY } from '@/theme/tokens';

export interface DisplayNameEditSheetProps {
  visible: boolean;
  currentName: string;
  onSubmit: (
    rawName: string,
  ) => Promise<{ ok: true; displayName: string } | { ok: false; error: string }>;
  onClose: () => void;
}

export function DisplayNameEditSheet({
  visible,
  currentName,
  onSubmit,
  onClose,
}: DisplayNameEditSheetProps) {
  const t = useT();
  const [draft, setDraft] = useState(currentName);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [prevVisible, setPrevVisible] = useState(visible);
  const savingRef = useRef(false);
  const requestGenRef = useRef(0);

  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (visible) {
      setDraft(currentName);
      setError(null);
      setSaving(false);
    }
  }

  useEffect(() => {
    requestGenRef.current += 1;
    savingRef.current = false;
  }, [visible]);

  const normalizedCount = countDisplayNameChars(normalizeAccountDisplayNameInput(draft));
  const isOverLimit = normalizedCount > MAX_ACCOUNT_DISPLAY_NAME_LENGTH;

  const handleSave = async () => {
    if (saving || savingRef.current) return;
    const validation = validateAccountDisplayName(draft);
    if (!validation.ok) {
      setError(
        t(
          validation.code === 'empty'
            ? 'me.editDisplayNameEmpty'
            : 'me.editDisplayNameTooLong',
          { max: MAX_ACCOUNT_DISPLAY_NAME_LENGTH },
        ),
      );
      return;
    }
    const gen = ++requestGenRef.current;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = await onSubmit(validation.value);
      if (gen !== requestGenRef.current) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onClose();
    } finally {
      if (gen === requestGenRef.current) {
        savingRef.current = false;
        setSaving(false);
      }
    }
  };

  return (
    <BottomSheetModal
      visible={visible}
      title={t('me.editDisplayNameTitle')}
      presentation="overlay"
      dismissible={!saving}
      onClose={() => {
        if (!saving) onClose();
      }}
      footer={
        <>
          <InkButton
            label={t('common.cancel')}
            variant="secondary"
            disabled={saving}
            onPress={onClose}
            style={styles.flexOne}
          />
          <InkButton
            label={t('me.saveDisplayName')}
            loading={saving}
            onPress={() => void handleSave()}
            style={styles.flexOne}
          />
        </>
      }
    >
      <View style={styles.body}>
        <TextInput
          accessibilityLabel={t('me.editDisplayNameTitle')}
          value={draft}
          onChangeText={(next) => {
            setDraft(next);
            if (error) setError(null);
          }}
          placeholder={t('me.editDisplayNamePlaceholder')}
          placeholderTextColor={COLORS.textMuted}
          autoFocus
          editable={!saving}
          returnKeyType="done"
          onSubmitEditing={() => void handleSave()}
          style={[styles.input, error || isOverLimit ? styles.inputError : null]}
        />
        <View style={styles.metaRow}>
          <Text style={styles.hintText} numberOfLines={2}>
            {t('me.editDisplayNameHint')}
          </Text>
          <Text style={[styles.countText, isOverLimit && styles.countError]}>
            {`${normalizedCount}/${MAX_ACCOUNT_DISPLAY_NAME_LENGTH}`}
          </Text>
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error}
          </Text>
        ) : null}
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: SPACING.sm,
  },
  input: {
    ...SQUIRCLE,
    minHeight: 48,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    color: COLORS.textPrimary,
    fontSize: 16,
    lineHeight: 22,
  },
  inputError: {
    borderColor: COLORS.error,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  hintText: {
    ...TYPOGRAPHY.micro,
    fontWeight: '400',
    color: COLORS.textMuted,
    flex: 1,
  },
  countText: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  countError: {
    color: COLORS.error,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.error,
  },
  flexOne: {
    flex: 1,
  },
});
