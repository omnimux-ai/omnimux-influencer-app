import * as Haptics from 'expo-haptics';
import { Check, ImagePlus, Link2, X } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { MAX_LOCAL_ALBUM_IMPORT_ITEMS } from '@/domain/influencer/local-works';
import type { InfluencerTask } from '@/domain/influencer/types';
import { useT } from '@/i18n';
import { pickWorkMediaFromAlbum } from '@/services/api/work-album-picker';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface WorkImportSheetProps {
  visible: boolean;
  onClose: () => void;
  onImported?: (tasks: InfluencerTask[]) => void;
}

type ImportSheetStep = 'choose' | 'link';

function WorkImportSheetContent(props: Omit<WorkImportSheetProps, 'visible'>) {
  const accent = useThemeAccent();
  const t = useT();
  const showToast = useToastStore((s) => s.show);
  const importWorkFromLink = useWorkbenchStore((s) => s.importWorkFromLink);
  const importWorksFromAlbum = useWorkbenchStore((s) => s.importWorksFromAlbum);

  const [step, setStep] = useState<ImportSheetStep>('choose');
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkAuthorized, setLinkAuthorized] = useState(false);
  const [linkImporting, setLinkImporting] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [albumImporting, setAlbumImporting] = useState(false);
  const [albumError, setAlbumError] = useState<string | null>(null);

  const busy = linkImporting || albumImporting;

  const resetAndClose = () => {
    setStep('choose');
    setLinkUrlInput('');
    setLinkAuthorized(false);
    setLinkError(null);
    setAlbumError(null);
    props.onClose();
  };

  const handleClose = () => {
    if (busy) return;
    resetAndClose();
  };

  const handleAlbumImport = async () => {
    if (busy) return;
    void Haptics.selectionAsync().catch(() => undefined);
    setAlbumError(null);
    setAlbumImporting(true);
    try {
      const picked = await pickWorkMediaFromAlbum({ limit: MAX_LOCAL_ALBUM_IMPORT_ITEMS });
      if (picked.status === 'canceled') {
        return;
      }
      if (picked.status === 'error') {
        setAlbumError(picked.reason);
        return;
      }

      const saved = await importWorksFromAlbum(picked.items);
      if (!saved.ok) {
        setAlbumError(saved.reason);
        return;
      }

      if (picked.skippedCount > 0 && picked.firstError) {
        showToast(
          t('workImport.skippedFiles', {
            count: picked.skippedCount,
            reason: picked.firstError,
          }),
          'info',
        );
      }

      resetAndClose();
      props.onImported?.(saved.tasks);
    } finally {
      setAlbumImporting(false);
    }
  };

  const handleConfirmLinkImport = () => {
    if (busy || !linkAuthorized || !linkUrlInput.trim()) return;
    setLinkError(null);
    setLinkImporting(true);
    void importWorkFromLink(linkUrlInput)
      .then((res) => {
        if (res.ok) {
          resetAndClose();
          props.onImported?.([res.task]);
        } else if (res.reason === '') {
          resetAndClose();
        } else {
          setLinkError(res.reason);
        }
      })
      .finally(() => {
        setLinkImporting(false);
      });
  };

  const linkFooter =
    step === 'link' ? (
      <>
        <InkButton
          label={t('common.back')}
          variant="secondary"
          disabled={linkImporting}
          onPress={() => {
            setStep('choose');
            setLinkError(null);
          }}
          style={{ flex: 1 }}
        />
        <InkButton
          label={t('common.import')}
          variant="primary"
          loading={linkImporting}
          disabled={linkImporting || !linkAuthorized || !linkUrlInput.trim()}
          onPress={handleConfirmLinkImport}
          style={{ flex: 1 }}
        />
      </>
    ) : undefined;

  return (
    <BottomSheetModal
      visible
      title={step === 'link' ? t('workImport.linkTitle') : t('workImport.title')}
      presentation="overlay"
      onClose={handleClose}
      footer={linkFooter}
    >
      {step === 'choose' ? (
        <View style={styles.chooseBody}>
          <View style={styles.twoColRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('workImport.linkTitle')}
              disabled={busy}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => undefined);
                setAlbumError(null);
                setLinkError(null);
                setStep('link');
              }}
              style={({ pressed }) => [
                styles.actionTile,
                busy && styles.disabledTile,
                pressed && !busy && styles.pressed,
              ]}
            >
              <Link2 size={22} color={COLORS.textPrimary} strokeWidth={1.75} />
              <Text style={styles.actionTileTitle}>{t('workImport.linkTitle')}</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('workImport.albumImportTitle')}
              disabled={busy}
              onPress={() => void handleAlbumImport()}
              style={({ pressed }) => [
                styles.actionTile,
                busy && styles.disabledTile,
                pressed && !busy && styles.pressed,
              ]}
            >
              {albumImporting ? (
                <ActivityIndicator size="small" color={accent.primary} />
              ) : (
                <ImagePlus size={22} color={COLORS.textPrimary} strokeWidth={1.75} />
              )}
              <Text style={styles.actionTileTitle}>{t('workImport.albumImportTitle')}</Text>
            </Pressable>
          </View>

          {albumError ? <Text style={styles.errorText}>{albumError}</Text> : null}
        </View>
      ) : (
        <>
          <View style={styles.linkInputWrap}>
            <TextInput
              accessibilityLabel={t('workImport.linkInputA11y')}
              value={linkUrlInput}
              onChangeText={(txt) => {
                setLinkUrlInput(txt);
                if (linkError) setLinkError(null);
              }}
              placeholder={t('workImport.linkPlaceholder')}
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              multiline
              textAlignVertical="top"
              style={styles.linkInput}
            />
            {linkUrlInput.trim().length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('workImport.clearLinkA11y')}
                hitSlop={10}
                onPress={() => {
                  setLinkUrlInput('');
                  setLinkError(null);
                }}
                style={({ pressed }) => [styles.linkClearBtn, pressed && styles.pressed]}
              >
                <X size={14} color={COLORS.textSecondary} />
              </Pressable>
            ) : null}
          </View>

          {linkError ? <Text style={styles.errorText}>{linkError}</Text> : null}

          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={t('workImport.rightsA11y')}
            accessibilityState={{ checked: linkAuthorized }}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setLinkAuthorized((prev) => !prev);
            }}
            style={({ pressed }) => [styles.consentRow, pressed && styles.pressed]}
          >
            <View
              style={[
                styles.consentBox,
                linkAuthorized && { backgroundColor: accent.primary, borderColor: accent.primary },
              ]}
            >
              {linkAuthorized ? (
                <Check size={12} color={accent.onPrimary} strokeWidth={2.8} />
              ) : null}
            </View>
            <Text style={styles.consentText}>
              {t('workImport.rightsLabel')}
            </Text>
          </Pressable>
        </>
      )}
    </BottomSheetModal>
  );
}

export function WorkImportSheet(props: WorkImportSheetProps) {
  if (!props.visible) return null;
  return <WorkImportSheetContent onClose={props.onClose} onImported={props.onImported} />;
}

const styles = StyleSheet.create({
  chooseBody: {
    gap: SPACING.md,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  actionTile: {
    ...SQUIRCLE,
    flex: 1,
    minHeight: 92,
    padding: SPACING.md,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  disabledTile: {
    opacity: 0.42,
  },
  actionTileTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  linkInputWrap: {
    position: 'relative',
  },
  linkInput: {
    ...SQUIRCLE,
    minHeight: 100,
    padding: 12,
    paddingRight: 38,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 16,
    lineHeight: 22,
  },
  linkClearBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.error,
  },
  consentRow: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 4,
  },
  consentBox: {
    ...SQUIRCLE,
    width: 18,
    height: 18,
    marginTop: 2,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
