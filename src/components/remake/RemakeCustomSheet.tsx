import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { ImagePlus, X } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import {
  REMAKE_CUSTOM_MAX_IMAGES,
  REMAKE_CUSTOM_PROMPT_MAX_LENGTH,
  hasRemakeCustomDraft,
} from '@/domain/influencer/remake-recipe';
import type { RefImageItem } from '@/domain/influencer/types';
import { pickValidatedAlbumImages } from '@/services/api/album-picker';
import { useT } from '@/i18n';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface RemakeCustomSheetProps {
  visible: boolean;
  initialPrompt: string;
  initialImages: RefImageItem[];
  allowedCustomMax: number;
  remainingTotal: number;
  archivedImageIds?: ReadonlySet<string>;
  onReplaceArchivedImage?: (imageId: string) => void;
  onClose: () => void;
  onSave: (draft: { prompt: string; images: RefImageItem[] }) => void;
}

function RemakeCustomSheetContent(props: Omit<RemakeCustomSheetProps, 'visible'>) {
  const accent = useThemeAccent();
  const t = useT();
  const showToast = useToastStore((s) => s.show);
  const [draftPrompt, setDraftPrompt] = useState(props.initialPrompt);
  const [draftImages, setDraftImages] = useState<RefImageItem[]>(() =>
    props.initialImages.map((img) => ({ ...img })),
  );
  const [pickingImages, setPickingImages] = useState(false);

  const hasDraft = hasRemakeCustomDraft({ prompt: draftPrompt, images: draftImages });
  const hasOverflow = draftImages.length > props.allowedCustomMax;
  const canAddMore = draftImages.length < props.allowedCustomMax;
  const isQuotaExhausted = props.remainingTotal <= 0 || props.allowedCustomMax <= 0;

  const handleRequestClose = () => {
    if (pickingImages) return;
    Keyboard.dismiss();
    props.onClose();
  };

  const handlePickImages = async () => {
    const remainingSlots = Math.max(0, props.allowedCustomMax - draftImages.length);
    if (remainingSlots <= 0 || pickingImages) return;
    Keyboard.dismiss();
    setPickingImages(true);
    try {
      const res = await pickValidatedAlbumImages({
        limit: remainingSlots,
        maxLimit: REMAKE_CUSTOM_MAX_IMAGES,
      });
      if (res.status === 'error') {
        showToast(res.reason, 'error');
        return;
      }
      if (res.status === 'picked') {
        if (res.skippedCount > 0 && res.firstError) {
          showToast(
            t('albumImport.skippedImages', {
              count: res.skippedCount,
              reason: res.firstError,
            }),
            'info',
          );
        }
        setDraftImages((prev) => {
          const seen = new Set(prev.map((img) => img.uri));
          const next = [...prev];
          const stamp = Date.now();
          res.images.forEach((cand, idx) => {
            if (next.length >= props.allowedCustomMax) return;
            if (!cand.uri || seen.has(cand.uri)) return;
            seen.add(cand.uri);
            next.push({
              id: `remake-custom-${stamp}-${idx}`,
              label: t('remakeSheet.customRefLabel'),
              uri: cand.uri,
              ...(cand.bytes > 0 ? { bytes: cand.bytes } : {}),
              mimeType: cand.mimeType,
            });
          });
          return next;
        });
      }
    } finally {
      setPickingImages(false);
    }
  };

  const handleRemoveImage = (uri: string) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setDraftImages((prev) => prev.filter((img) => img.uri !== uri));
  };

  const handleClear = () => {
    if (!hasDraft || pickingImages) return;
    void Haptics.selectionAsync().catch(() => undefined);
    setDraftPrompt('');
    setDraftImages([]);
  };

  const handleSave = () => {
    if (pickingImages || hasOverflow) return;
    Keyboard.dismiss();
    props.onSave({
      prompt: draftPrompt,
      images: draftImages,
    });
    props.onClose();
  };

  return (
    <BottomSheetModal
      visible
      title={t('remakeSheet.customTitle')}
      presentation="overlay"
      onClose={handleRequestClose}
      footer={
        <>
          <InkButton
            label={t('common.clearAll')}
            variant="secondary"
            disabled={!hasDraft || pickingImages}
            onPress={handleClear}
            style={{ flex: 1 }}
          />
          <InkButton
            label={t('remakeSheet.saveRules')}
            disabled={pickingImages || hasOverflow}
            onPress={handleSave}
            style={{ flex: 1 }}
          />
        </>
      }
    >
      <View style={styles.card}>
        <View style={styles.refRow}>
          {draftImages.map((img, idx) => {
            const isOverflow = idx >= props.allowedCustomMax;
            const isArchived = Boolean(props.archivedImageIds?.has(img.id));
            return (
              <View key={img.uri} style={styles.refSlotWrap}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    isArchived
                      ? t('remakeSheet.archivedRefA11y', { index: idx + 1 })
                      : t('retouch.selectedRefA11y', { index: idx + 1 })
                  }
                  disabled={!isArchived || !props.onReplaceArchivedImage}
                  onPress={() => {
                    if (isArchived && props.onReplaceArchivedImage) {
                      props.onReplaceArchivedImage(img.id);
                    }
                  }}
                  style={[
                    styles.refThumbFrame,
                    {
                      borderColor: isOverflow
                        ? COLORS.errorBorder
                        : isArchived
                          ? COLORS.warningBorder
                          : accent.border,
                    },
                  ]}
                >
                  <Image
                    source={img.uri}
                    style={[StyleSheet.absoluteFill, isArchived && styles.refThumbArchived]}
                    contentFit="cover"
                    contentPosition="top"
                    cachePolicy="disk"
                    enforceEarlyResizing
                  />
                </Pressable>
                {isArchived ? (
                  <Text style={styles.archivedCaption} numberOfLines={1}>
                    {t('remakeSheet.archived')}
                  </Text>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('retouch.removeRefA11y', { index: idx + 1 })}
                  hitSlop={11}
                  onPress={() => handleRemoveImage(img.uri)}
                  style={({ pressed }) => [styles.refRemoveBtn, pressed && styles.pressed]}
                >
                  <X size={12} color={COLORS.textPrimary} strokeWidth={2} />
                </Pressable>
              </View>
            );
          })}

          {canAddMore ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('retouch.addRefA11y')}
              disabled={pickingImages}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => undefined);
                void handlePickImages();
              }}
              style={({ pressed }) => [
                styles.refAddBtn,
                pickingImages && styles.refAddBtnDisabled,
                pressed && !pickingImages && styles.pressed,
              ]}
            >
              {pickingImages ? (
                <ActivityIndicator size="small" color={COLORS.textSecondary} />
              ) : (
                <ImagePlus size={22} color={COLORS.textSecondary} strokeWidth={1.75} />
              )}
            </Pressable>
          ) : null}
        </View>

        {hasOverflow ? (
          <Text style={styles.quotaErrorText}>
            {t('remakeSheet.overflowError', { max: props.allowedCustomMax })}
          </Text>
        ) : isQuotaExhausted ? (
          <Text style={styles.quotaMutedText}>
            {t('remakeSheet.quotaExhausted')}
          </Text>
        ) : null}

        <TextInput
          value={draftPrompt}
          onChangeText={setDraftPrompt}
          placeholder={t('remakeSheet.customPlaceholder')}
          placeholderTextColor={COLORS.textMuted}
          multiline
          maxLength={REMAKE_CUSTOM_PROMPT_MAX_LENGTH}
          textAlignVertical="top"
          accessibilityLabel={t('remakeSheet.customInputA11y')}
          style={styles.promptInput}
        />

        {draftPrompt.length > 0 ? (
          <View style={styles.counterRow}>
            <Text style={styles.counterText}>
              {`${draftPrompt.length}/${REMAKE_CUSTOM_PROMPT_MAX_LENGTH}`}
            </Text>
          </View>
        ) : null}
      </View>
    </BottomSheetModal>
  );
}

export function RemakeCustomSheet(props: RemakeCustomSheetProps) {
  if (!props.visible) return null;
  const { visible: _visible, ...contentProps } = props;
  return <RemakeCustomSheetContent {...contentProps} />;
}

const styles = StyleSheet.create({
  card: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    padding: 12,
    gap: 12,
  },
  refRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  refSlotWrap: {
    width: 54,
    position: 'relative',
    alignItems: 'center',
    gap: 4,
  },
  refThumbArchived: {
    opacity: 0.42,
  },
  archivedCaption: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.warning,
  },
  refThumbFrame: {
    ...SQUIRCLE,
    width: 54,
    height: 54,
    borderRadius: RADII.sm,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceTile,
    borderWidth: 1,
  },
  refAddBtn: {
    ...SQUIRCLE,
    width: 54,
    height: 54,
    minWidth: TOUCH_TARGET_MIN,
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refAddBtnDisabled: {
    opacity: 0.42,
  },
  refRemoveBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quotaErrorText: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.error,
  },
  quotaMutedText: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.textMuted,
  },
  promptInput: {
    minHeight: 72,
    maxHeight: 120,
    paddingHorizontal: 4,
    paddingVertical: 2,
    color: COLORS.textPrimary,
    fontSize: 16,
    lineHeight: 22,
  },
  counterRow: {
    alignItems: 'flex-end',
  },
  counterText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
