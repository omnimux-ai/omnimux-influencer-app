import * as Haptics from 'expo-haptics';
import { Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import {
  MAX_ALBUM_IDENTITY_SHOTS,
  buildDefaultAlbumIdentityName,
  mergeAlbumPhotoDrafts,
  promoteAlbumPhotoToPrimary,
  type AlbumPhotoCandidate,
} from '@/domain/influencer/identity-import';
import { pickIdentityImagesFromAlbum } from '@/services/api/album-picker';
import { useLocale, useT } from '@/i18n';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

interface AlbumImportSheetProps {
  visible: boolean;
  initialPhotos: AlbumPhotoCandidate[];
  defaultSetAsDefault: boolean;
  existingNames: string[];
  submitting: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    name: string;
    photos: AlbumPhotoCandidate[];
    setAsDefault: boolean;
  }) => Promise<void>;
}

interface AlbumImportDraft {
  anchor: AlbumPhotoCandidate[];
  photos: AlbumPhotoCandidate[];
  nameInput: string;
  setAsDefault: boolean;
}

export function AlbumImportSheet(props: AlbumImportSheetProps) {
  if (!props.visible) {
    return null;
  }
  return <AlbumImportSheetContent {...props} />;
}

function AlbumImportSheetContent(props: AlbumImportSheetProps) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const showToast = useToastStore((s) => s.show);

  const [draft, setDraft] = useState<AlbumImportDraft | null>(null);
  const [pickingMore, setPickingMore] = useState(false);

  const activeDraft =
    draft && draft.anchor === props.initialPhotos
      ? draft
      : {
          anchor: props.initialPhotos,
          photos: props.initialPhotos,
          nameInput: buildDefaultAlbumIdentityName(props.existingNames, locale),
          setAsDefault: props.defaultSetAsDefault,
        };

  const { photos, nameInput, setAsDefault } = activeDraft;
  const busy = props.submitting || pickingMore;

  const updateDraft = (updater: (curr: AlbumImportDraft) => AlbumImportDraft) => {
    setDraft((prev) => {
      const base: AlbumImportDraft =
        prev && prev.anchor === props.initialPhotos
          ? prev
          : {
              anchor: props.initialPhotos,
              photos: props.initialPhotos,
              nameInput: buildDefaultAlbumIdentityName(props.existingNames, locale),
              setAsDefault: props.defaultSetAsDefault,
            };
      return updater(base);
    });
  };

  const handleClose = () => {
    if (props.submitting) return;
    setDraft(null);
    setPickingMore(false);
    props.onClose();
  };

  const handleRepick = async () => {
    if (busy) return;
    setPickingMore(true);
    try {
      const res = await pickIdentityImagesFromAlbum({ limit: MAX_ALBUM_IDENTITY_SHOTS });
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
        updateDraft((curr) => ({ ...curr, photos: res.images }));
      }
    } finally {
      setPickingMore(false);
    }
  };

  const handleAddMore = async () => {
    const remaining = MAX_ALBUM_IDENTITY_SHOTS - photos.length;
    if (busy || remaining <= 0) return;
    setPickingMore(true);
    try {
      const res = await pickIdentityImagesFromAlbum({ limit: remaining });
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
        updateDraft((curr) => ({
          ...curr,
          photos: mergeAlbumPhotoDrafts(curr.photos, res.images, MAX_ALBUM_IDENTITY_SHOTS),
        }));
      }
    } finally {
      setPickingMore(false);
    }
  };

  const handlePromote = (idx: number) => {
    if (busy || idx <= 0) return;
    void Haptics.selectionAsync().catch(() => undefined);
    updateDraft((curr) => ({
      ...curr,
      photos: promoteAlbumPhotoToPrimary(curr.photos, idx),
    }));
  };

  const handleRemove = (idx: number) => {
    if (busy) return;
    void Haptics.selectionAsync().catch(() => undefined);
    updateDraft((curr) => ({
      ...curr,
      photos: curr.photos.filter((_, itemIdx) => itemIdx !== idx),
    }));
  };

  const canAddMore = photos.length < MAX_ALBUM_IDENTITY_SHOTS;
  const spacerCount = Math.max(0, MAX_ALBUM_IDENTITY_SHOTS - photos.length - (canAddMore ? 1 : 0));

  return (
    <BottomSheetModal
      visible={props.visible}
      title={t('albumImport.title')}
      onClose={handleClose}
      footer={
        <>
          <InkButton
            label={t('common.cancel')}
            variant="secondary"
            disabled={props.submitting}
            onPress={handleClose}
            style={{ flex: 1 }}
          />
          <InkButton
            label={t('albumImport.confirmImport')}
            disabled={photos.length === 0 || pickingMore}
            loading={props.submitting}
            onPress={() =>
              void props.onConfirm({
                name: nameInput,
                photos,
                setAsDefault,
              })
            }
            style={{ flex: 1 }}
          />
        </>
      }
    >
      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{t('albumImport.selectedPhotos')}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('albumImport.repickA11y')}
            disabled={busy}
            onPress={() => void handleRepick()}
            style={({ pressed }) => [styles.chipBtn, pressed && !busy && styles.pressed]}
          >
            <Text style={styles.chipText}>
              {pickingMore ? t('albumImport.reading') : t('albumImport.repick')}
            </Text>
          </Pressable>
        </View>

        <View style={styles.photoRow}>
          {photos.map((photo, idx) => {
            const isPrimary = idx === 0;
            return (
              <Pressable
                key={photo.uri}
                accessibilityRole="button"
                accessibilityLabel={
                  isPrimary
                    ? t('albumImport.primaryPhotoA11y')
                    : t('albumImport.promotePhotoA11y', { index: idx + 1 })
                }
                onPress={() => handlePromote(idx)}
                style={({ pressed }) => [
                  styles.photoCell,
                  pressed && !isPrimary && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.photoTile,
                    isPrimary && { borderWidth: 1.5, borderColor: accent.primary },
                  ]}
                >
                  <MediaSlotPreview imageSource={photo.uri} emptyKind="image" />

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('albumImport.removePhotoA11y', { index: idx + 1 })}
                    hitSlop={10}
                    disabled={busy}
                    onPress={() => handleRemove(idx)}
                    style={styles.removeBtn}
                  >
                    <X size={13} color={COLORS.textPrimary} />
                  </Pressable>
                </View>

                {photos.length > 1 ? (
                  <Text
                    style={[
                      styles.photoCaption,
                      isPrimary && { fontWeight: '600', color: accent.primary },
                    ]}
                    numberOfLines={1}
                  >
                    {isPrimary ? t('albumImport.primary') : t('albumImport.setPrimary')}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}

          {canAddMore ? (
            <View style={styles.photoCell}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('albumImport.addPhoto')}
                disabled={busy}
                onPress={() => void handleAddMore()}
                style={({ pressed }) => [styles.addTile, pressed && !busy && styles.pressed]}
              >
                <Plus size={20} color={COLORS.textSecondary} />
                <Text style={styles.addTileText}>{t('albumImport.addPhoto')}</Text>
              </Pressable>
            </View>
          ) : null}

          {Array.from({ length: spacerCount }).map((_, idx) => (
            <View key={`spacer_${idx}`} style={styles.photoSpacer} />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('albumImport.identityName')}</Text>
        <TextInput
          value={nameInput}
          onChangeText={(txt) => {
            updateDraft((curr) => ({ ...curr, nameInput: txt }));
          }}
          maxLength={16}
          placeholder={t('albumImport.identityNamePlaceholder')}
          placeholderTextColor={COLORS.textMuted}
          style={styles.textInput}
        />
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.sectionTitle}>{t('albumImport.setAsDefault')}</Text>
        <Switch
          accessibilityLabel={t('albumImport.setAsDefault')}
          value={setAsDefault}
          onValueChange={(val) => updateDraft((curr) => ({ ...curr, setAsDefault: val }))}
          trackColor={{ false: COLORS.surfaceHistory, true: accent.primary }}
          thumbColor={COLORS.textPrimary}
        />
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 8,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  chipBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  photoCell: {
    flex: 1,
    gap: 6,
  },
  photoTile: {
    ...SQUIRCLE,
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.sm,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  photoCaption: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  removeBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.floatingChrome,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addTile: {
    ...SQUIRCLE,
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addTileText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  photoSpacer: {
    flex: 1,
  },
  textInput: {
    ...SQUIRCLE,
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 16,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
