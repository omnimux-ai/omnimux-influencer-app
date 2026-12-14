import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Download, ImagePlus, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumImportSheet } from '@/components/identity/AlbumImportSheet';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import {
  getIdentityModelMeta,
  getViewModeSpec,
  isMultiPanelViewMode,
} from '@/domain/influencer/identity-design';
import type { AlbumPhotoCandidate } from '@/domain/influencer/identity-import';
import { resolveIdentitySaveTarget } from '@/domain/influencer/media-save';
import type { IdentityKind, StreamerIdentity } from '@/domain/influencer/types';
import { pickIdentityImagesFromAlbum } from '@/services/api/album-picker';
import { saveMediaToPhotoLibrary } from '@/services/api/media-save-service';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII } from '@/theme/tokens';

export default function IdentitiesLibraryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const token = useAuthStore((s) => s.token);
  const showToast = useToastStore((s) => s.show);

  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const identityLibTab = useWorkbenchStore((s) => s.identityLibTab);
  const setIdentityLibTab = useWorkbenchStore((s) => s.setIdentityLibTab);
  const setDefaultIdentity = useWorkbenchStore((s) => s.setDefaultIdentity);
  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);
  const submitting = useWorkbenchStore((s) => s.submitting);
  const importAlbumIdentity = useWorkbenchStore((s) => s.importAlbumIdentity);

  const [previewIdentity, setPreviewIdentity] = useState<StreamerIdentity | null>(null);
  const [showingMultiView, setShowingMultiView] = useState(false);
  const [savingMedia, setSavingMedia] = useState(false);
  const [pickingAlbum, setPickingAlbum] = useState(false);
  const [importDraftPhotos, setImportDraftPhotos] = useState<AlbumPhotoCandidate[]>([]);
  const [importSheetOpen, setImportSheetOpen] = useState(false);

  const filtered = identities.filter((x) => x.kind === identityLibTab);

  const handleStartAlbumImport = async () => {
    if (pickingAlbum || submitting) return;
    setPickingAlbum(true);
    try {
      const res = await pickIdentityImagesFromAlbum({ limit: 3 });
      if (res.status === 'error') {
        showToast(res.reason, 'error');
        return;
      }
      if (res.status === 'picked') {
        if (res.skippedCount > 0 && res.firstError) {
          showToast(`已跳过 ${res.skippedCount} 张不符合要求的图片：${res.firstError}`, 'info');
        }
        setImportDraftPhotos(res.images);
        setImportSheetOpen(true);
      }
    } finally {
      setPickingAlbum(false);
    }
  };

  const handleSaveIdentity = async () => {
    if (!previewIdentity || savingMedia) return;
    const target = resolveIdentitySaveTarget(previewIdentity, showingMultiView);
    if (!target) {
      showToast('暂无可保存的形象照片', 'error');
      return;
    }
    setSavingMedia(true);
    try {
      await saveMediaToPhotoLibrary({
        source: target.source,
        mediaKind: target.mediaKind,
        token,
      });
      showToast(`已将${target.label}保存至系统相册`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败，请重试', 'error');
    } finally {
      setSavingMedia(false);
    }
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="我的形象"
        leftKind="back"
        onLeftPress={() => router.back()}
      />

      <View style={styles.tabWrap}>
        <SegmentedTrack<IdentityKind>
          value={identityLibTab}
          onChange={setIdentityLibTab}
          options={[
            { value: 'self', label: '本人形象' },
            { value: 'virtual', label: '虚拟分身' },
          ]}
        />
      </View>

      <FlatList
        data={filtered}
        numColumns={2}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.gridContent}
        columnWrapperStyle={styles.gridRow}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>暂无形象，可相册导入或新建形象</Text>
          </View>
        }
        renderItem={({ item }) => {
          const isDef = item.id === defaultIdentityId;
          const cardBadge = item.viewMode
            ? getViewModeSpec(item.viewMode).badge
            : item.has360
              ? '360°'
              : null;
          const metaText =
            item.sourceType === 'generated'
              ? item.makeupLabel
              : item.kind === 'self' || item.shotsCount > 1
                ? `${item.shotsCount} 视角 ${item.polishLabel}`
                : item.polishLabel;
          return (
            <View style={[styles.card, isDef && styles.cardDefault]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`预览形象 ${item.name}`}
                onPress={() => {
                  setShowingMultiView(false);
                  setPreviewIdentity(item);
                }}
                style={styles.mediaBox}
              >
                <Image
                  source={item.previewAsset}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  contentPosition="top"
                />
                <View style={styles.topRow}>
                  {isDef ? (
                    <View style={styles.defaultBadge}>
                      <Text style={styles.defaultBadgeText}>默认</Text>
                    </View>
                  ) : (
                    <View />
                  )}
                  {cardBadge ? (
                    <View style={styles.badge360}>
                      <Text style={styles.badge360Text}>{cardBadge}</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.scrimBox}>
                  <GradientScrim
                    stops={[
                      { offset: '0%', color: '#09090B', opacity: 0 },
                      { offset: '100%', color: '#09090B', opacity: 0.9 },
                    ]}
                  />
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {metaText}
                  </Text>
                </View>
              </Pressable>

              <View style={styles.actionsRow}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isDef}
                  onPress={() => setDefaultIdentity(item.id)}
                  style={[styles.cardBtn, isDef && styles.cardBtnDisabled]}
                >
                  <Text style={[styles.cardBtnText, isDef && styles.cardBtnTextDisabled]}>
                    {isDef ? '当前默认' : '设为默认'}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    prepareRemake({ identityId: item.id });
                    router.push('/remake');
                  }}
                  style={({ pressed }) => [styles.cardBtn, styles.cardBtnPrimary, pressed && styles.pressed]}
                >
                  <Text style={styles.cardBtnPrimaryText}>去复刻</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
      />

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        <InkButton
          label="相册导入"
          variant="secondary"
          icon={<ImagePlus size={16} color={COLORS.textPrimary} />}
          loading={pickingAlbum}
          disabled={submitting}
          onPress={() => void handleStartAlbumImport()}
          style={{ flex: 1 }}
        />
        <InkButton
          label="新建形象"
          disabled={pickingAlbum || submitting}
          onPress={() => {
            prepareStudio('fresh');
            router.push('/identity-studio');
          }}
          style={{ flex: 1 }}
        />
      </View>

      <AlbumImportSheet
        visible={importSheetOpen}
        initialPhotos={importDraftPhotos}
        initialKind={identityLibTab}
        defaultSetAsDefault={identities.length === 0}
        existingNames={identities.map((x) => x.name)}
        submitting={submitting}
        onClose={() => setImportSheetOpen(false)}
        onConfirm={async (payload) => {
          const created = await importAlbumIdentity(payload);
          if (created) {
            setImportSheetOpen(false);
          }
        }}
      />

      <BottomSheetModal
        visible={previewIdentity !== null}
        title={previewIdentity?.name ?? ''}
        fullscreen
        onClose={() => setPreviewIdentity(null)}
        footer={
          previewIdentity ? (
            <>
              <InkButton
                label="保存相册"
                icon={<Download size={15} color={COLORS.textOnInk} />}
                loading={savingMedia}
                onPress={() => void handleSaveIdentity()}
                style={{ flex: 1 }}
              />
              <InkButton
                label="去复刻"
                variant="secondary"
                disabled={savingMedia}
                onPress={() => {
                  const targetId = previewIdentity.id;
                  setPreviewIdentity(null);
                  prepareRemake({ identityId: targetId });
                  router.push('/remake');
                }}
                style={{ flex: 1 }}
              />
            </>
          ) : undefined
        }
      >
        {previewIdentity ? (
          <View style={styles.previewBody}>
            <View style={styles.previewMediaBox}>
              <Image
                source={
                  showingMultiView && previewIdentity.multiviewAsset
                    ? previewIdentity.multiviewAsset
                    : previewIdentity.previewAsset
                }
                style={StyleSheet.absoluteFill}
                contentFit={
                  showingMultiView || isMultiPanelViewMode(previewIdentity.viewMode)
                    ? 'contain'
                    : 'cover'
                }
                contentPosition="top"
              />
            </View>
            <View style={styles.previewTagsRow}>
              {previewIdentity.viewMode ? (
                <View style={styles.previewTagChip}>
                  <Text style={styles.previewTagText}>
                    {getViewModeSpec(previewIdentity.viewMode).label}
                  </Text>
                </View>
              ) : null}
              {previewIdentity.modelId ? (
                <View style={styles.previewTagChip}>
                  <Text style={styles.previewTagText}>
                    {getIdentityModelMeta(previewIdentity.modelId).label}
                  </Text>
                </View>
              ) : null}
              {previewIdentity.resolution ? (
                <View style={styles.previewTagChip}>
                  <Text style={styles.previewTagText}>{previewIdentity.resolution}</Text>
                </View>
              ) : null}
              {previewIdentity.shotsCount > 0 ? (
                <View style={styles.previewTagChip}>
                  <Text style={styles.previewTagText}>{previewIdentity.shotsCount} 视角</Text>
                </View>
              ) : null}
            </View>
            {previewIdentity.prompt ? (
              <View style={styles.promptBox}>
                <Text style={styles.promptBoxLabel}>生成描述</Text>
                <Text selectable style={styles.promptBoxText}>
                  {previewIdentity.prompt}
                </Text>
              </View>
            ) : null}
            <View style={styles.previewActionsInline}>
              <InkButton
                label="微调重绘"
                icon={<Sparkles size={15} color={COLORS.textPrimary} />}
                variant="secondary"
                disabled={savingMedia}
                onPress={() => {
                  const targetId = previewIdentity.id;
                  setPreviewIdentity(null);
                  prepareStudio('prefill', targetId);
                  router.push('/identity-studio');
                }}
                style={{ flex: 1 }}
              />
              {previewIdentity.multiviewAsset ? (
                <InkButton
                  label={showingMultiView ? '查看主图' : '360° 定妆图'}
                  variant="secondary"
                  onPress={() => setShowingMultiView((v) => !v)}
                  style={{ flex: 1 }}
                />
              ) : null}
            </View>
          </View>
        ) : null}
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  tabWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  gridContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 10,
  },
  gridRow: {
    gap: 10,
  },
  card: {
    flex: 1,
    maxWidth: '48.8%',
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  cardDefault: {
    borderColor: COLORS.brandRose,
  },
  mediaBox: {
    aspectRatio: 3 / 4,
    backgroundColor: COLORS.surfaceMedia,
    overflow: 'hidden',
  },
  topRow: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  defaultBadge: {
    height: 22,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(244, 162, 184, 0.72)',
    justifyContent: 'center',
  },
  defaultBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.brandRose,
  },
  badge360: {
    height: 22,
    paddingHorizontal: 7,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.74)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
  },
  badge360Text: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  scrimBox: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 28,
    paddingHorizontal: 10,
    paddingBottom: 8,
    gap: 2,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  cardMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  actionsRow: {
    padding: 8,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: COLORS.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  cardBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 9,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBtnDisabled: {
    opacity: 0.72,
    borderColor: 'rgba(244, 162, 184, 0.25)',
  },
  cardBtnPrimary: {
    backgroundColor: COLORS.surfaceInk,
    borderColor: 'transparent',
  },
  cardBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  cardBtnTextDisabled: {
    color: COLORS.brandRose,
  },
  cardBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textOnInk,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceCard,
    flexDirection: 'row',
    gap: 10,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
  emptyBox: {
    paddingTop: 72,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  previewBody: {
    gap: 12,
  },
  previewMediaBox: {
    height: 440,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.bgApp,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  previewTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  previewActionsInline: {
    flexDirection: 'row',
    gap: 10,
  },
  previewTagChip: {
    height: 26,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
  },
  previewTagText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  promptBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 6,
  },
  promptBoxLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  promptBoxText: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textPrimary,
  },
});
