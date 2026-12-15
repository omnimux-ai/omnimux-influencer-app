import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import {
  MAX_ALBUM_IDENTITY_SHOTS,
  buildDefaultAlbumIdentityName,
  mergeAlbumPhotoDrafts,
  promoteAlbumPhotoToPrimary,
  type AlbumPhotoCandidate,
} from '@/domain/influencer/identity-import';
import type { IdentityKind } from '@/domain/influencer/types';
import { pickIdentityImagesFromAlbum } from '@/services/api/album-picker';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII } from '@/theme/tokens';

interface AlbumImportSheetProps {
  visible: boolean;
  initialPhotos: AlbumPhotoCandidate[];
  initialKind: IdentityKind;
  defaultSetAsDefault: boolean;
  existingNames: string[];
  submitting: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    kind: IdentityKind;
    name: string;
    photos: AlbumPhotoCandidate[];
    setAsDefault: boolean;
  }) => Promise<void>;
}

interface AlbumImportDraft {
  anchor: AlbumPhotoCandidate[];
  photos: AlbumPhotoCandidate[];
  kind: IdentityKind;
  nameInput: string;
  nameTouched: boolean;
  setAsDefault: boolean;
}

export function AlbumImportSheet(props: AlbumImportSheetProps) {
  const showToast = useToastStore((s) => s.show);

  const [draft, setDraft] = useState<AlbumImportDraft | null>(null);
  const [pickingMore, setPickingMore] = useState(false);

  const activeDraft =
    draft && draft.anchor === props.initialPhotos
      ? draft
      : {
          anchor: props.initialPhotos,
          photos: props.initialPhotos,
          kind: props.initialKind,
          nameInput: buildDefaultAlbumIdentityName(props.initialKind, props.existingNames),
          nameTouched: false,
          setAsDefault: props.defaultSetAsDefault,
        };

  const { photos, kind, nameInput, setAsDefault } = activeDraft;
  const busy = props.submitting || pickingMore;

  const updateDraft = (updater: (curr: AlbumImportDraft) => AlbumImportDraft) => {
    setDraft((prev) => {
      const base: AlbumImportDraft =
        prev && prev.anchor === props.initialPhotos
          ? prev
          : {
              anchor: props.initialPhotos,
              photos: props.initialPhotos,
              kind: props.initialKind,
              nameInput: buildDefaultAlbumIdentityName(props.initialKind, props.existingNames),
              nameTouched: false,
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

  const handleKindChange = (nextKind: IdentityKind) => {
    updateDraft((curr) => ({
      ...curr,
      kind: nextKind,
      nameInput: curr.nameTouched
        ? curr.nameInput
        : buildDefaultAlbumIdentityName(nextKind, props.existingNames),
    }));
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
          showToast(`已跳过 ${res.skippedCount} 张不符合要求的图片：${res.firstError}`, 'info');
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
          showToast(`已跳过 ${res.skippedCount} 张不符合要求的图片：${res.firstError}`, 'info');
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
      title="相册导入形象"
      onClose={handleClose}
      footer={
        <>
          <InkButton
            label="取消"
            variant="secondary"
            disabled={props.submitting}
            onPress={handleClose}
            style={{ flex: 1 }}
          />
          <InkButton
            label="确认导入"
            disabled={photos.length === 0 || pickingMore}
            loading={props.submitting}
            onPress={() =>
              void props.onConfirm({
                kind,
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
          <Text style={styles.sectionTitle}>已选照片</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="重新选择照片"
            disabled={busy}
            onPress={() => void handleRepick()}
            style={({ pressed }) => [styles.chipBtn, pressed && !busy && styles.pressed]}
          >
            <Text style={styles.chipText}>{pickingMore ? '读取中' : '重新选择'}</Text>
          </Pressable>
        </View>

        <View style={styles.photoRow}>
          {photos.map((photo, idx) => {
            const isPrimary = idx === 0;
            return (
              <Pressable
                key={photo.uri}
                accessibilityRole="button"
                accessibilityLabel={isPrimary ? '主图照片' : `将第 ${idx + 1} 张照片设为主图`}
                onPress={() => handlePromote(idx)}
                style={({ pressed }) => [
                  styles.photoTile,
                  isPrimary && styles.photoTilePrimary,
                  pressed && !isPrimary && styles.pressed,
                ]}
              >
                <Image
                  source={photo.uri}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  contentPosition="top"
                />

                {photos.length > 1 ? (
                  isPrimary ? (
                    <View style={styles.primaryPill}>
                      <Text style={styles.primaryPillText}>主图</Text>
                    </View>
                  ) : (
                    <View style={styles.setPrimaryBar}>
                      <Text style={styles.setPrimaryText}>设为主图</Text>
                    </View>
                  )
                ) : null}

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`移除第 ${idx + 1} 张照片`}
                  hitSlop={8}
                  disabled={busy}
                  onPress={() => handleRemove(idx)}
                  style={styles.removeBtn}
                >
                  <X size={13} color={COLORS.textPrimary} />
                </Pressable>
              </Pressable>
            );
          })}

          {canAddMore ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="添加照片"
              disabled={busy}
              onPress={() => void handleAddMore()}
              style={({ pressed }) => [styles.addTile, pressed && !busy && styles.pressed]}
            >
              <Plus size={20} color={COLORS.textSecondary} />
              <Text style={styles.addTileText}>添加照片</Text>
            </Pressable>
          ) : null}

          {Array.from({ length: spacerCount }).map((_, idx) => (
            <View key={`spacer_${idx}`} style={styles.photoSpacer} />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>形象分类</Text>
        <SegmentedTrack<IdentityKind>
          value={kind}
          onChange={handleKindChange}
          options={[
            { value: 'self', label: '本人形象' },
            { value: 'virtual', label: '虚拟分身' },
          ]}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>形象名称</Text>
        <TextInput
          value={nameInput}
          onChangeText={(txt) => {
            updateDraft((curr) => ({ ...curr, nameTouched: true, nameInput: txt }));
          }}
          maxLength={16}
          placeholder="输入形象名称"
          placeholderTextColor={COLORS.textMuted}
          style={styles.textInput}
        />
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.sectionTitle}>设为默认形象</Text>
        <Switch
          accessibilityLabel="设为默认形象"
          value={setAsDefault}
          onValueChange={(val) => updateDraft((curr) => ({ ...curr, setAsDefault: val }))}
          trackColor={{ false: '#2B2B33', true: COLORS.brand }}
          thumbColor="#FFFFFF"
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
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  photoRow: {
    flexDirection: 'row',
    gap: 8,
  },
  photoTile: {
    flex: 1,
    aspectRatio: 3 / 4,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  photoTilePrimary: {
    borderColor: COLORS.brandRose,
  },
  primaryPill: {
    position: 'absolute',
    top: 6,
    left: 6,
    height: 22,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.84)',
    borderWidth: 1,
    borderColor: COLORS.brandRoseBorder,
    justifyContent: 'center',
  },
  primaryPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.brandRose,
  },
  setPrimaryBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 5,
    backgroundColor: 'rgba(9, 9, 11, 0.72)',
    alignItems: 'center',
  },
  setPrimaryText: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  removeBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addTile: {
    flex: 1,
    aspectRatio: 3 / 4,
    borderRadius: 14,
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
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
