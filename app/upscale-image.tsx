import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useIsFocused, useRouter } from 'expo-router';
import { Check, Gem, Image as ImageIcon, ImagePlus, Plus, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import { shouldShowUnlimitedImageUpscaleBadge } from '@/domain/influencer/app-billing';
import {
  DEFAULT_IMAGE_UPSCALE_OPTIONS,
  getImageUpscaleModelOptionLabel,
  buildUpscaleImageSourceFromTask,
  coerceImageUpscaleForm,
  formatUpscaleCredits,
  getUpscaleImageSourceCount,
  isSelectableUpscaleImageWork,
  quoteImageUpscaleCredits,
  resolveActiveImageUpscaleModel,
  shouldRefreshUpscaleCapabilitiesOnFocus,
  validateUpscaleImageCandidate,
  type ImageUpscaleFormState,
} from '@/domain/influencer/upscale';
import type { UpscaleImageItem } from '@/domain/influencer/types';
import { useLocale, useT } from '@/i18n';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

const PICKER_LIST_SEP = () => <View style={styles.pickerSeparator} />;

export default function UpscaleImageScreen() {
  const insets = useSafeAreaInsets();
  const accent = useThemeAccent();
  const locale = useLocale();
  const t = useT();
  const router = useRouter();
  const focused = useIsFocused();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const billingMe = useAuthStore((s) => s.billingMe);
  const showToast = useToastStore((s) => s.show);

  const works = useWorkbenchStore((s) => s.works);
  const tasksLoadedOnce = useWorkbenchStore((s) => s.tasksLoadedOnce);
  const syncingTasks = useWorkbenchStore((s) => s.syncingTasks);
  const tasksHasMore = useWorkbenchStore((s) => s.tasksHasMore);
  const loadingMoreTasks = useWorkbenchStore((s) => s.loadingMoreTasks);
  const tasksLoadMoreError = useWorkbenchStore((s) => s.tasksLoadMoreError);
  const loadMoreLiveTasks = useWorkbenchStore((s) => s.loadMoreLiveTasks);
  const gatewayCapabilities = useWorkbenchStore((s) => s.gatewayCapabilities);
  const refreshLivePricing = useWorkbenchStore((s) => s.refreshLivePricing);
  const upscaleImageSource = useWorkbenchStore((s) => s.upscaleImageSource);
  const setUpscaleImageSource = useWorkbenchStore((s) => s.setUpscaleImageSource);
  const preuploadUpscaleImage = useWorkbenchStore((s) => s.preuploadUpscaleImage);
  const submitImageUpscale = useWorkbenchStore((s) => s.submitImageUpscale);

  const [form, setForm] = useState<ImageUpscaleFormState>({
    modelId: DEFAULT_IMAGE_UPSCALE_OPTIONS.defaultModel,
    resolution: '',
    outputFormat: '',
  });
  const [workPickerOpen, setWorkPickerOpen] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [dispatchingSubmit, setDispatchingSubmit] = useState(false);
  const upscaleSubmitGuardRef = useRef(false);

  const handleRefreshCapabilities = async () => {
    if (refreshingStatus) return;
    setRefreshingStatus(true);
    try {
      const ok = await refreshLivePricing();
      if (!ok) {
        showToast(t('upscale.refreshFailed'), 'error');
      }
    } finally {
      setRefreshingStatus(false);
    }
  };

  const refreshedOnFocusRef = useRef(false);
  useEffect(() => {
    if (!focused) {
      refreshedOnFocusRef.current = false;
      return;
    }
    if (dataMode !== 'live' || isGuest || refreshedOnFocusRef.current) return;
    if (
      shouldRefreshUpscaleCapabilitiesOnFocus(
        gatewayCapabilities.imageUpscaleAvailable,
        Boolean(gatewayCapabilities.imageUpscale),
      )
    ) {
      refreshedOnFocusRef.current = true;
      void refreshLivePricing();
    }
  }, [
    focused,
    dataMode,
    isGuest,
    gatewayCapabilities.imageUpscaleAvailable,
    gatewayCapabilities.imageUpscale,
    refreshLivePricing,
  ]);

  const options = useMemo(() => {
    if (dataMode === 'live') {
      return (
        gatewayCapabilities.imageUpscale ?? {
          ...DEFAULT_IMAGE_UPSCALE_OPTIONS,
          models: DEFAULT_IMAGE_UPSCALE_OPTIONS.models.map((m) => ({
            ...m,
            available: false,
          })),
        }
      );
    }
    return DEFAULT_IMAGE_UPSCALE_OPTIONS;
  }, [dataMode, gatewayCapabilities.imageUpscale]);

  const activeModel = useMemo(
    () => resolveActiveImageUpscaleModel(options.models, form.modelId, options.defaultModel),
    [options.models, options.defaultModel, form.modelId],
  );

  const normalizedForm = useMemo(
    () => coerceImageUpscaleForm(form, activeModel),
    [form, activeModel],
  );

  const upscalableWorks = useMemo(
    () => works.filter((w) => isSelectableUpscaleImageWork(w, dataMode)),
    [works, dataMode],
  );

  const workPickerPagination = useLazyListPagination({
    enabled: workPickerOpen && dataMode === 'live' && !isGuest,
    axis: 'vertical',
    hasLoadedInitial: tasksLoadedOnce,
    hasMore: tasksHasMore,
    loading: syncingTasks,
    loadingMore: loadingMoreTasks,
    hasError: Boolean(tasksLoadMoreError),
    itemsCount: upscalableWorks.length,
    resetKey: `${dataMode}:image-work-picker`,
    onLoadMore: loadMoreLiveTasks,
  });

  const serviceUnavailable =
    dataMode === 'live' &&
    !isGuest &&
    (gatewayCapabilities.creationEnabled === false ||
      gatewayCapabilities.imageUpscaleAvailable === false ||
      !activeModel.available);

  const imageCount = getUpscaleImageSourceCount(upscaleImageSource);
  const canSubmit = Boolean(imageCount > 0 && !serviceUnavailable);
  const isMemberFreeUpscale = shouldShowUnlimitedImageUpscaleBadge(billingMe, activeModel.id);
  const upscaleQuote = useMemo(
    () =>
      (dataMode === 'live' && isGuest) || serviceUnavailable
        ? null
        : quoteImageUpscaleCredits(activeModel, normalizedForm, Math.max(1, imageCount)),
    [dataMode, isGuest, serviceUnavailable, activeModel, normalizedForm, imageCount],
  );

  const handleSelectModel = (modelId: string) => {
    const nextModel = options.models.find((m) => m.id === modelId) ?? activeModel;
    setForm((prev) => coerceImageUpscaleForm({ ...prev, modelId: nextModel.id }, nextModel));
    if (
      nextModel.maxImages === 1 &&
      upscaleImageSource?.kind === 'local' &&
      upscaleImageSource.items.length > 1
    ) {
      setUpscaleImageSource({
        kind: 'local',
        items: [upscaleImageSource.items[0]],
      });
    }
  };

  const handlePickAlbumImages = async (append: boolean) => {
    if (dispatchingSubmit) return;
    const existingItems =
      append && upscaleImageSource?.kind === 'local' ? upscaleImageSource.items : [];
    const remaining = Math.max(1, activeModel.maxImages - existingItems.length);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        allowsMultipleSelection: activeModel.maxImages > 1 && remaining > 1,
        selectionLimit: remaining,
        quality: 1,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (!result.canceled && result.assets.length > 0) {
        const accepted: UpscaleImageItem[] = [];
        let firstError = '';
        let skipped = 0;

        const probed = await Promise.all(
          result.assets.map(async (asset, i) => {
            const fileName = asset.fileName ?? t('upscale.defaultImageName', { index: i + 1 });
            const meta = await resolveLocalFileMeta({
              uri: asset.uri,
              knownBytes: asset.fileSize,
              knownMime: asset.mimeType,
              fallbackMime: 'image/jpeg',
            });
            return { asset, i, fileName, meta };
          }),
        );
        for (const { asset, i, fileName, meta } of probed) {
          const check = validateUpscaleImageCandidate(
            {
              fileNameOrUri: fileName || asset.uri,
              mimeType: meta.mimeType,
              bytes: meta.bytes > 0 ? meta.bytes : asset.fileSize,
              width: asset.width,
              height: asset.height,
            },
            activeModel,
            locale,
          );
          if (!check.ok) {
            skipped += 1;
            if (!firstError) firstError = check.reason;
            continue;
          }
          accepted.push({
            id: `up_img_${Date.now()}_${i}`,
            uri: asset.uri,
            fileName,
            bytes: meta.bytes > 0 ? meta.bytes : asset.fileSize,
            mimeType: meta.mimeType,
            width: asset.width,
            height: asset.height,
          });
        }

        if (skipped > 0 && firstError) {
          showToast(
            skipped === result.assets.length
              ? firstError
              : t('upscale.skippedImages', { count: skipped }),
            accepted.length === 0 ? 'error' : 'info',
          );
        }
        if (accepted.length > 0) {
          const combined = [...existingItems, ...accepted].slice(0, activeModel.maxImages);
          setUpscaleImageSource({ kind: 'local', items: combined });
        }
        return;
      }
      if (!result.canceled) return;
    } catch {
      if (dataMode === 'live') {
        showToast(t('upscale.pickImageToast'), 'info');
        return;
      }
    }
    if (dataMode === 'mock') {
      const mockItem: UpscaleImageItem = {
        id: `mock_img_${Date.now()}`,
        uri: MEDIA_ASSETS.starmiroGalaVelvet as number,
        fileName: t('upscale.mockStudioImageName'),
        mimeType: 'image/png',
        isMock: true,
      };
      const combined = [...existingItems, mockItem].slice(0, activeModel.maxImages);
      setUpscaleImageSource({ kind: 'local', items: combined });
    }
  };

  const handleRemoveLocalItem = (id: string) => {
    if (upscaleImageSource?.kind !== 'local') return;
    const next = upscaleImageSource.items.filter((x) => x.id !== id);
    setUpscaleImageSource(next.length > 0 ? { kind: 'local', items: next } : null);
  };

  useEffect(() => {
    if (
      dataMode !== 'live' ||
      isGuest ||
      upscaleImageSource?.kind !== 'local' ||
      !activeModel.available
    ) {
      return;
    }
    for (const item of upscaleImageSource.items) {
      if (!item.remoteUrl && typeof item.uri === 'string' && !item.uri.startsWith('http')) {
        preuploadUpscaleImage(item, activeModel);
      }
    }
  }, [activeModel, dataMode, isGuest, preuploadUpscaleImage, upscaleImageSource]);

  const handleSubmit = async () => {
    if (upscaleSubmitGuardRef.current) return;
    upscaleSubmitGuardRef.current = true;
    setDispatchingSubmit(true);
    try {
      const ok = await submitImageUpscale(normalizedForm, {
        onRetrySubmitted: () => router.dismissTo('/works'),
      });
      if (ok) {
        router.dismissTo('/works');
      }
    } finally {
      upscaleSubmitGuardRef.current = false;
      setDispatchingSubmit(false);
    }
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title={t('upscale.imageTitle')}
        leftKind="close"
        fallbackHref="/"
        showCredits
        onCreditsPress={() => router.push('/recharge')}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {serviceUnavailable ? (
          <View style={styles.unavailableBanner}>
            <Text style={styles.unavailableText}>{t('upscale.imageUnavailable')}</Text>
            <InkButton
              label={t('upscale.refreshStatus')}
              variant="secondary"
              loading={refreshingStatus}
              disabled={refreshingStatus}
              onPress={() => void handleRefreshCapabilities()}
              style={styles.refreshBtn}
            />
          </View>
        ) : null}

        <View style={styles.panelCard}>
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>{t('upscale.sourceImage')}</Text>
            {upscaleImageSource ? (
              <View style={styles.panelActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('upscale.pickImageWorksA11y')}
                  onPress={() => setWorkPickerOpen(true)}
                  style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
                >
                  <View style={styles.compactChipPill}>
                    <Text style={styles.headChipText}>{t('common.pickFromWorks')}</Text>
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('upscale.clearSourceImageA11y')}
                  disabled={dispatchingSubmit}
                  onPress={() => setUpscaleImageSource(null)}
                  style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
                >
                  <View style={styles.compactChipPill}>
                    <Text style={styles.headChipText}>{t('common.clearAll')}</Text>
                  </View>
                </Pressable>
              </View>
            ) : null}
          </View>

          {!upscaleImageSource ? (
            <View style={styles.emptyBoxWrap}>
              <View style={styles.emptyBox}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('upscale.pickImageAlbumA11y')}
                  disabled={dispatchingSubmit}
                  onPress={() => void handlePickAlbumImages(false)}
                  style={({ pressed }) => [styles.emptyBtn, pressed && styles.pressed]}
                >
                  <ImagePlus size={15} color={COLORS.textPrimary} />
                  <Text style={styles.emptyBtnText}>{t('common.pickFromAlbum')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('upscale.pickImageWorksA11y')}
                  disabled={dispatchingSubmit}
                  onPress={() => setWorkPickerOpen(true)}
                  style={({ pressed }) => [styles.emptyBtn, pressed && styles.pressed]}
                >
                  <ImageIcon size={15} color={COLORS.textPrimary} />
                  <Text style={styles.emptyBtnText}>{t('common.pickFromWorks')}</Text>
                </Pressable>
              </View>
              <Text style={styles.prePickHint}>{t('upscale.imagePrePickHint')}</Text>
            </View>
          ) : upscaleImageSource.kind === 'task' ? (
            <View style={styles.filledSingle}>
              <View style={styles.singleMediaBox}>
                <MediaSlotPreview
                  imageSource={upscaleImageSource.imageUri}
                  emptyKind="image"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('upscale.removeSourceImageA11y')}
                  hitSlop={10}
                  disabled={dispatchingSubmit}
                  onPress={() => setUpscaleImageSource(null)}
                  style={({ pressed }) => [styles.removeBtn, pressed && styles.pressed]}
                >
                  <X size={14} color={COLORS.textPrimary} />
                </Pressable>
              </View>
              <View style={styles.sourceMetaRow}>
                <Text style={styles.sourceFileName} numberOfLines={1}>
                  {upscaleImageSource.title}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('upscale.changeSourceImageA11y')}
                  disabled={dispatchingSubmit}
                  onPress={() => void handlePickAlbumImages(false)}
                  style={({ pressed }) => [styles.changeBtn, pressed && styles.pressed]}
                >
                  <View style={styles.compactChipPill}>
                    <Text style={styles.changeBtnText}>{t('common.change')}</Text>
                  </View>
                </Pressable>
              </View>
            </View>
          ) : activeModel.maxImages <= 1 ? (
            <View style={styles.filledSingle}>
              <View style={styles.singleMediaBox}>
                <MediaSlotPreview
                  imageSource={upscaleImageSource.items[0].uri}
                  emptyKind="image"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('upscale.removeSourceImageA11y')}
                  hitSlop={10}
                  disabled={dispatchingSubmit}
                  onPress={() => setUpscaleImageSource(null)}
                  style={({ pressed }) => [styles.removeBtn, pressed && styles.pressed]}
                >
                  <X size={14} color={COLORS.textPrimary} />
                </Pressable>
              </View>
              <View style={styles.sourceMetaRow}>
                <Text style={styles.sourceFileName} numberOfLines={1}>
                  {upscaleImageSource.items[0].fileName}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('upscale.changeSourceImageA11y')}
                  disabled={dispatchingSubmit}
                  onPress={() => void handlePickAlbumImages(false)}
                  style={({ pressed }) => [styles.changeBtn, pressed && styles.pressed]}
                >
                  <View style={styles.compactChipPill}>
                    <Text style={styles.changeBtnText}>{t('common.change')}</Text>
                  </View>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.multiWrap}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.multiStrip}
              >
                {upscaleImageSource.items.map((item) => (
                  <View key={item.id} style={styles.multiCard}>
                    <MediaSlotPreview imageSource={item.uri} emptyKind="image" />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('upscale.removeImageItemA11y', { name: item.fileName })}
                      hitSlop={10}
                      disabled={dispatchingSubmit}
                      onPress={() => handleRemoveLocalItem(item.id)}
                      style={({ pressed }) => [styles.multiRemoveBtn, pressed && styles.pressed]}
                    >
                      <X size={12} color={COLORS.textPrimary} />
                    </Pressable>
                  </View>
                ))}
                {upscaleImageSource.items.length < activeModel.maxImages ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('upscale.addImageA11y')}
                    disabled={dispatchingSubmit}
                    onPress={() => void handlePickAlbumImages(true)}
                    style={({ pressed }) => [styles.multiAddCard, pressed && styles.pressed]}
                  >
                    <Plus size={20} color={COLORS.textSecondary} />
                    <Text style={styles.multiAddText}>{t('common.add')}</Text>
                  </Pressable>
                ) : null}
              </ScrollView>
              <Text style={styles.countNote}>
                {t('upscale.selectedImageCount', { count: upscaleImageSource.items.length, max: activeModel.maxImages })}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>{t('upscale.qualityMode')}</Text>
          <SegmentedTrack
            value={activeModel.id}
            onChange={handleSelectModel}
            options={options.models.map((m) => ({
              value: m.id,
              label: getImageUpscaleModelOptionLabel(m.id, locale),
              disabled: dataMode === 'live' && !isGuest && !m.available,
            }))}
          />
        </View>

        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>{t('upscale.exportSettings')}</Text>
          {activeModel.resolutions.length > 0 || activeModel.outputFormats.length > 0 ? (
            <>
              {activeModel.resolutions.length > 0 ? (
                <View style={styles.fieldBlock}>
                  <Text style={styles.fieldLabel}>{t('upscale.resolution')}</Text>
                  <SegmentedTrack
                    value={normalizedForm.resolution}
                    onChange={(val) => setForm((prev) => ({ ...prev, resolution: val }))}
                    options={activeModel.resolutions.map((res) => ({
                      value: res,
                      label: res.toUpperCase(),
                    }))}
                  />
                </View>
              ) : null}

              {activeModel.outputFormats.length > 0 ? (
                <View style={styles.fieldBlock}>
                  <Text style={styles.fieldLabel}>{t('upscale.imageFormat')}</Text>
                  <SegmentedTrack
                    value={normalizedForm.outputFormat}
                    onChange={(val) => setForm((prev) => ({ ...prev, outputFormat: val }))}
                    options={activeModel.outputFormats.map((fmt) => ({
                      value: fmt,
                      label: fmt.toUpperCase(),
                    }))}
                  />
                </View>
              ) : null}
            </>
          ) : (
            <View style={styles.scaleRow}>
              <Text style={styles.fieldLabel}>{t('upscale.scaleFactor')}</Text>
              <Text style={styles.scaleValue}>
                {t('upscale.scaleFactorValue', { factor: activeModel.scaleFactor ?? 2 })}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        <InkButton
          label={t('upscale.enhanceAction')}
          trailingIcon={
            isMemberFreeUpscale
              ? undefined
              : upscaleQuote
                ? <Gem size={13} color={COLORS.textOnInk} />
                : undefined
          }
          trailingLabel={
            isMemberFreeUpscale
              ? t('currency.memberFree')
              : upscaleQuote
                ? formatUpscaleCredits(upscaleQuote.credits)
                : undefined
          }
          disabled={!canSubmit || dispatchingSubmit}
          loading={dispatchingSubmit}
          onPress={() => void handleSubmit()}
          style={{ flex: 1 }}
        />
      </View>

      <BottomSheetModal
        visible={workPickerOpen}
        title={t('upscale.pickImageWorkTitle')}
        scrollable={false}
        sheetSize="medium"
        onClose={() => setWorkPickerOpen(false)}
      >
        <FlatList
          data={upscalableWorks}
          style={styles.pickerFlatList}
          contentContainerStyle={styles.pickerList}
          ItemSeparatorComponent={PICKER_LIST_SEP}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          keyExtractor={(item) => item.task_id}
          onEndReached={workPickerPagination.handleEndReached}
          onEndReachedThreshold={0.4}
          onLayout={workPickerPagination.handleLayout}
          onContentSizeChange={workPickerPagination.handleContentSizeChange}
          onScrollBeginDrag={workPickerPagination.handleScrollBeginDrag}
          ListEmptyComponent={
            dataMode === 'live' && !isGuest && loadingMoreTasks ? (
              <View style={styles.pickerEmpty}>
                <ActivityIndicator size="small" color={accent.primary} />
              </View>
            ) : (
              <View style={styles.pickerEmpty}>
                <Text style={styles.pickerEmptyText}>{t('upscale.noCompletedImages')}</Text>
              </View>
            )
          }
          ListFooterComponent={
            dataMode === 'live' && !isGuest ? (
              <LazyLoadFooter
                loadingMore={loadingMoreTasks}
                error={Boolean(tasksLoadMoreError)}
                onRetry={() => void loadMoreLiveTasks()}
              />
            ) : undefined
          }
          renderItem={({ item }) => {
            const selected =
              (upscaleImageSource?.kind === 'task' && upscaleImageSource.taskId === item.task_id) ||
              (upscaleImageSource?.kind === 'local' &&
                upscaleImageSource.items.length === 1 &&
                upscaleImageSource.items[0].id === item.task_id);
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  const source = buildUpscaleImageSourceFromTask(item, dataMode);
                  if (!source) return;
                  if (source.kind === 'local' && dataMode === 'live') {
                    const first = source.items[0];
                    if (!first) return;
                    const check = validateUpscaleImageCandidate(
                      {
                        fileNameOrUri:
                          first.fileName || (typeof first.uri === 'string' ? first.uri : ''),
                        mimeType: first.mimeType,
                        bytes: first.bytes,
                        width: first.width,
                        height: first.height,
                      },
                      activeModel,
                      locale,
                    );
                    if (!check.ok) {
                      showToast(check.reason, 'error');
                      return;
                    }
                  }
                  void Haptics.selectionAsync().catch(() => undefined);
                  setUpscaleImageSource(source);
                  setWorkPickerOpen(false);
                }}
                style={({ pressed }) => [
                  styles.pickerItem,
                  selected && {
                    borderColor: accent.border,
                    backgroundColor: accent.container,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.pickerThumb}>
                  <MediaSlotPreview
                    imageSource={item.cached_image_uri ?? item.image_uri}
                    emptyKind="image"
                  />
                </View>
                <Text style={styles.pickerTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                {selected ? <Check size={16} color={accent.primary} /> : null}
              </Pressable>
            );
          }}
        />
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 32,
  },
  unavailableBanner: {
    ...SQUIRCLE,
    padding: 12,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  unavailableText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  refreshBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
  },
  panelCard: {
    ...SQUIRCLE,
    padding: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    gap: 12,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panelActions: {
    flexDirection: 'row',
    gap: 8,
  },
  panelTitle: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
  },
  headChipBtn: {
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
  },
  compactChipPill: {
    height: 32,
    paddingHorizontal: 11,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  emptyBoxWrap: {
    gap: 8,
  },
  prePickHint: {
    fontSize: 12,
    lineHeight: 16,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
  emptyBox: {
    flexDirection: 'row',
    gap: 10,
  },
  emptyBtn: {
    ...SQUIRCLE,
    flex: 1,
    minHeight: 88,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  filledSingle: {
    gap: 10,
  },
  singleMediaBox: {
    ...SQUIRCLE,
    width: '100%',
    height: 204,
    borderRadius: RADII.sm,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
    position: 'relative',
  },
  removeBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.mediaOverlayDim,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sourceFileName: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  changeBtn: {
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
  },
  changeBtnText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  multiWrap: {
    gap: 8,
  },
  multiStrip: {
    gap: 8,
    paddingVertical: 2,
  },
  multiCard: {
    ...SQUIRCLE,
    width: 88,
    height: 116,
    borderRadius: RADII.sm,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
    position: 'relative',
  },
  multiRemoveBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.mediaOverlayDim,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  multiAddCard: {
    ...SQUIRCLE,
    width: 88,
    height: 116,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  multiAddText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  countNote: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  fieldBlock: {
    gap: 8,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  scaleRow: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scaleValue: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: COLORS.bgApp,
    flexDirection: 'row',
  },
  pickerEmpty: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  pickerEmptyText: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  pickerFlatList: {
    flex: 1,
    minHeight: 0,
  },
  pickerList: {
    paddingBottom: 8,
  },
  pickerSeparator: {
    height: 8,
  },
  pickerItem: {
    ...SQUIRCLE,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 8,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  pickerThumb: {
    width: 48,
    height: 64,
    borderRadius: RADII.chip,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
  },
  pickerTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
