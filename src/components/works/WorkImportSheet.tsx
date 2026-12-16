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
import { LINK_IMPORT_PRIVACY_DISCLOSURE } from '@/domain/influencer/link-telemetry';
import { MAX_LOCAL_ALBUM_IMPORT_ITEMS } from '@/domain/influencer/local-works';
import type { InfluencerTask } from '@/domain/influencer/types';
import { pickWorkMediaFromAlbum } from '@/services/api/work-album-picker';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, TOUCH_TARGET_MIN } from '@/theme/tokens';

export interface WorkImportSheetProps {
  visible: boolean;
  onClose: () => void;
  onImported?: (tasks: InfluencerTask[]) => void;
}

type ImportSheetStep = 'choose' | 'link';

function WorkImportSheetContent(props: Omit<WorkImportSheetProps, 'visible'>) {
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
          `已跳过 ${picked.skippedCount} 个不符合要求的文件：${picked.firstError}`,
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
          label="返回"
          variant="secondary"
          disabled={linkImporting}
          onPress={() => {
            setStep('choose');
            setLinkError(null);
          }}
          style={{ flex: 1 }}
        />
        <InkButton
          label="导入"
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
      title={step === 'link' ? '导入链接' : '导入作品'}
      presentation="overlay"
      onClose={handleClose}
      footer={linkFooter}
    >
      {step === 'choose' ? (
        <View style={styles.chooseBody}>
          <View style={styles.twoColRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="导入链接"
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
              <Text style={styles.actionTileTitle}>导入链接</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="相册导入"
              disabled={busy}
              onPress={() => void handleAlbumImport()}
              style={({ pressed }) => [
                styles.actionTile,
                busy && styles.disabledTile,
                pressed && !busy && styles.pressed,
              ]}
            >
              {albumImporting ? (
                <ActivityIndicator size="small" color={COLORS.brandRose} />
              ) : (
                <ImagePlus size={22} color={COLORS.textPrimary} strokeWidth={1.75} />
              )}
              <Text style={styles.actionTileTitle}>相册导入</Text>
            </Pressable>
          </View>

          {albumError ? <Text style={styles.errorText}>{albumError}</Text> : null}
        </View>
      ) : (
        <>
          <View style={styles.linkInputWrap}>
            <TextInput
              accessibilityLabel="视频链接输入框"
              value={linkUrlInput}
              onChangeText={(txt) => {
                setLinkUrlInput(txt);
                if (linkError) setLinkError(null);
              }}
              placeholder="支持链接导入"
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
                accessibilityLabel="清空链接输入"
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
            accessibilityLabel="确认已获得链接内容使用授权"
            accessibilityState={{ checked: linkAuthorized }}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setLinkAuthorized((prev) => !prev);
            }}
            style={({ pressed }) => [styles.consentRow, pressed && styles.pressed]}
          >
            <View style={[styles.consentBox, linkAuthorized && styles.consentBoxChecked]}>
              {linkAuthorized ? (
                <Check size={12} color={COLORS.textOnBrand} strokeWidth={2.8} />
              ) : null}
            </View>
            <Text style={styles.consentText}>
              我已获得使用该链接内容的必要授权，且依法有权对其进行使用。
            </Text>
          </Pressable>
          <Text style={styles.telemetryNoticeText}>{LINK_IMPORT_PRIVACY_DISCLOSURE}</Text>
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
    flex: 1,
    minHeight: 92,
    padding: SPACING.md,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
    minHeight: 100,
    padding: 12,
    paddingRight: 38,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
    width: 18,
    height: 18,
    marginTop: 2,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentBoxChecked: {
    backgroundColor: COLORS.brand,
    borderColor: COLORS.brand,
  },
  consentText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  telemetryNoticeText: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.textMuted,
    marginTop: 8,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
