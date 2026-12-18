import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useIsFocused, useRouter } from 'expo-router';
import { Check, ChevronDown, ChevronUp, Film, Gem, Upload, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import { normalizePickedVideoDurationSec } from '@/domain/influencer/media-validation';
import {
  DEFAULT_VIDEO_UPSCALE_OPTIONS,
  VIDEO_UPSCALE_BITRATE_LABELS,
  VIDEO_UPSCALE_MODEL_LABELS,
  VIDEO_UPSCALE_SCENE_LABELS,
  VIDEO_UPSCALE_STYLE_LABELS,
  applyRecommendedVideoUpscaleDefaults,
  buildUpscaleVideoSourceFromTask,
  coerceVideoUpscaleForm,
  compileVideoUpscaleRequest,
  extractFileExtension,
  formatUpscaleCredits,
  getUpscaleVideoSourceLabel,
  isSelectableUpscaleVideoWork,
  quoteVideoUpscaleCredits,
  resolveActiveVideoUpscaleModel,
  shouldRefreshUpscaleCapabilitiesOnFocus,
  validateUpscaleVideoCandidate,
  type VideoUpscaleFormState,
} from '@/domain/influencer/upscale';
import {
  resolvePlayableTaskVideoUri,
  resolveVideoThumbnailCacheKey,
  shouldPreferVideoFirstFramePreview,
} from '@/domain/influencer/work-preview';
import { DEMO_VIDEOS } from '@/services/api/starmiro-catalog';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

const PICKER_LIST_SEP = () => <View style={styles.pickerSeparator} />;

export default function UpscaleVideoScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const focused = useIsFocused();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const token = useAuthStore((s) => s.token);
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
  const upscaleVideoSource = useWorkbenchStore((s) => s.upscaleVideoSource);
  const setUpscaleVideoSource = useWorkbenchStore((s) => s.setUpscaleVideoSource);
  const preuploadLocalVideo = useWorkbenchStore((s) => s.preuploadLocalVideo);
  const submitVideoUpscale = useWorkbenchStore((s) => s.submitVideoUpscale);

  const [form, setForm] = useState<VideoUpscaleFormState>({
    modelId: DEFAULT_VIDEO_UPSCALE_OPTIONS.defaultModel,
    resolution: '720p',
    resolutionLimit: '',
    fps: '',
    bitrateLevel: '',
    bitrate: '',
    scene: '',
    enhanceStyle: '',
  });
  const [advancedOpen, setAdvancedOpen] = useState(false);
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
        showToast('刷新失败，请检查网络后重试', 'error');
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
        gatewayCapabilities.videoUpscaleAvailable,
        Boolean(gatewayCapabilities.videoUpscale),
      )
    ) {
      refreshedOnFocusRef.current = true;
      void refreshLivePricing();
    }
  }, [
    focused,
    dataMode,
    isGuest,
    gatewayCapabilities.videoUpscaleAvailable,
    gatewayCapabilities.videoUpscale,
    refreshLivePricing,
  ]);

  const options = useMemo(() => {
    if (dataMode === 'live') {
      return (
        gatewayCapabilities.videoUpscale ?? {
          ...DEFAULT_VIDEO_UPSCALE_OPTIONS,
          models: DEFAULT_VIDEO_UPSCALE_OPTIONS.models.map((m) => ({
            ...m,
            available: false,
          })),
        }
      );
    }
    return DEFAULT_VIDEO_UPSCALE_OPTIONS;
  }, [dataMode, gatewayCapabilities.videoUpscale]);

  const activeModel = useMemo(
    () => resolveActiveVideoUpscaleModel(options.models, form.modelId, options.defaultModel),
    [options.models, options.defaultModel, form.modelId],
  );

  const upscaleSourceKind = upscaleVideoSource?.kind;
  const lastAppliedAutoDefaultsKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const key = `${upscaleSourceKind ?? 'none'}:${activeModel.id}:${activeModel.scenes.join(',')}:${activeModel.enhanceStyles.join(',')}`;
    if (lastAppliedAutoDefaultsKeyRef.current === key) return;
    lastAppliedAutoDefaultsKeyRef.current = key;
    const sourceForDefaults = upscaleSourceKind ? { kind: upscaleSourceKind } : null;
    setForm((prev) => {
      const next = applyRecommendedVideoUpscaleDefaults(prev, sourceForDefaults, activeModel);
      return next.scene !== prev.scene || next.enhanceStyle !== prev.enhanceStyle ? next : prev;
    });
  }, [upscaleSourceKind, activeModel]);

  const normalizedForm = useMemo(
    () => coerceVideoUpscaleForm(form, activeModel),
    [form, activeModel],
  );

  const upscalableWorks = useMemo(
    () => works.filter((w) => isSelectableUpscaleVideoWork(w, dataMode)),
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
    resetKey: `${dataMode}:video-work-picker`,
    onLoadMore: loadMoreLiveTasks,
  });

  const serviceUnavailable =
    dataMode === 'live' &&
    !isGuest &&
    (gatewayCapabilities.creationEnabled === false ||
      gatewayCapabilities.videoUpscaleAvailable === false ||
      !activeModel.available);

  const fieldCheck = useMemo(() => {
    const res = compileVideoUpscaleRequest({
      sourceTaskId: 'validation_placeholder',
      model: activeModel,
      form: normalizedForm,
    });
    return res.ok ? {} : res.fieldErrors;
  }, [activeModel, normalizedForm]);

  const canSubmit = Boolean(
    upscaleVideoSource && !serviceUnavailable && Object.keys(fieldCheck).length === 0,
  );
  const upscaleQuote = useMemo(
    () =>
      (dataMode === 'live' && isGuest) ||
      serviceUnavailable ||
      Object.keys(fieldCheck).length > 0
        ? null
        : quoteVideoUpscaleCredits(activeModel, normalizedForm, upscaleVideoSource),
    [
      dataMode,
      isGuest,
      serviceUnavailable,
      fieldCheck,
      activeModel,
      normalizedForm,
      upscaleVideoSource,
    ],
  );

  const handleSelectModel = (modelId: string) => {
    const nextModel =
      options.models.find((m) => m.id === modelId) ?? activeModel;
    setForm((prev) =>
      applyRecommendedVideoUpscaleDefaults(
        { ...prev, modelId: nextModel.id },
        upscaleVideoSource,
        nextModel,
      ),
    );
  };

  useEffect(() => {
    if (
      dataMode !== 'live' ||
      isGuest ||
      upscaleVideoSource?.kind !== 'local' ||
      upscaleVideoSource.uploadedGatewayUrl
    ) {
      return;
    }
    preuploadLocalVideo({
      uri: upscaleVideoSource.uri,
      fileName: upscaleVideoSource.fileName,
      container: upscaleVideoSource.container,
      bytes: upscaleVideoSource.bytes,
      mimeType: upscaleVideoSource.mimeType,
      maxBytes: options.maxInputBytes,
    });
  }, [dataMode, isGuest, options.maxInputBytes, preuploadLocalVideo, upscaleVideoSource]);

  const handlePickAlbumVideo = async () => {
    if (dispatchingSubmit) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        allowsEditing: false,
        quality: 1,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const fileName = asset.fileName ?? '相册原片视频.mp4';
        const rawSec = normalizePickedVideoDurationSec(asset.duration, Platform.OS);
        const width = asset.width && asset.width > 0 ? asset.width : undefined;
        const height = asset.height && asset.height > 0 ? asset.height : undefined;
        const meta = await resolveLocalFileMeta({
          uri: asset.uri,
          knownBytes: asset.fileSize,
          knownMime: asset.mimeType,
          fallbackMime: 'video/mp4',
        });
        const check = validateUpscaleVideoCandidate(
          {
            fileNameOrUri: fileName || asset.uri,
            mimeType: meta.mimeType,
            bytes: meta.bytes > 0 ? meta.bytes : asset.fileSize,
            durationSec: rawSec,
            width,
            height,
          },
          options,
          activeModel,
        );
        if (!check.ok) {
          showToast(check.reason, 'error');
          return;
        }
        const container =
          extractFileExtension(fileName || asset.uri) ||
          (meta.mimeType === 'video/quicktime' ? 'mov' : 'mp4');
        setUpscaleVideoSource({
          kind: 'local',
          uri: asset.uri,
          fileName,
          container,
          durationSec: rawSec,
          width,
          height,
          bytes: meta.bytes > 0 ? meta.bytes : asset.fileSize,
          mimeType: meta.mimeType,
        });
        return;
      }
      if (!result.canceled) return;
    } catch {
      if (dataMode === 'live') {
        showToast('请从相册选取需要提升画质的视频', 'info');
        return;
      }
    }
    if (dataMode === 'mock') {
      const next = DEMO_VIDEOS[0];
      setUpscaleVideoSource({
        kind: 'local',
        uri: `mock://demo-upscale-${next.title}.mp4`,
        fileName: `${next.title}.mp4`,
        container: 'mp4',
        durationSec: next.duration,
        width: 1080,
        height: 1920,
        cover: next.coverAsset,
        isMock: true,
      });
    }
  };

  const handleSubmit = async () => {
    if (upscaleSubmitGuardRef.current) return;
    upscaleSubmitGuardRef.current = true;
    setDispatchingSubmit(true);
    try {
      const ok = await submitVideoUpscale(normalizedForm, {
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

  const sourceTitle = getUpscaleVideoSourceLabel(upscaleVideoSource);
  const sourcePreviewImage =
    upscaleVideoSource?.cover ??
    (upscaleVideoSource?.isMock ? (MEDIA_ASSETS.trendUrban as number) : undefined);
  const selectedSourceTask =
    upscaleVideoSource?.kind === 'task'
      ? works.find((w) => w.task_id === upscaleVideoSource.taskId) ?? null
      : null;
  const selectedSourceCacheKey = selectedSourceTask
    ? resolveVideoThumbnailCacheKey(selectedSourceTask)
    : upscaleVideoSource?.kind === 'local'
      ? upscaleVideoSource.uri
      : null;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <OverlayHeader
        title="超清视频"
        leftKind="close"
        fallbackHref="/"
        showCredits
        onCreditsPress={() => router.push('/recharge')}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {serviceUnavailable ? (
          <View style={styles.unavailableBanner}>
            <Text style={styles.unavailableText}>云端视频超清暂未开启</Text>
            <InkButton
              label="刷新状态"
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
            <Text style={styles.panelTitle}>原片素材</Text>
            {upscaleVideoSource ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="更换原片视频"
                onPress={() => setWorkPickerOpen(true)}
                style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
              >
                <Text style={styles.headChipText}>从作品选</Text>
              </Pressable>
            ) : null}
          </View>

          {upscaleVideoSource ? (
            <View style={styles.filledWrap}>
              <View style={styles.mediaBox}>
                <MediaSlotPreview
                  imageSource={sourcePreviewImage}
                  videoUri={
                    upscaleVideoSource.kind === 'local'
                      ? upscaleVideoSource.uri
                      : upscaleVideoSource.videoUri
                  }
                  cacheKey={selectedSourceCacheKey}
                  authToken={token}
                  emptyKind="video"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="移除原片视频"
                  hitSlop={10}
                  disabled={dispatchingSubmit}
                  onPress={() => setUpscaleVideoSource(null)}
                  style={({ pressed }) => [styles.removeBtn, pressed && styles.pressed]}
                >
                  <X size={14} color={COLORS.textPrimary} />
                </Pressable>
              </View>
              <View style={styles.sourceMetaRow}>
                <Text style={styles.sourceFileName} numberOfLines={1}>
                  {sourceTitle}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="重新选取原片视频"
                  disabled={dispatchingSubmit}
                  onPress={() => void handlePickAlbumVideo()}
                  style={({ pressed }) => [styles.changeBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.changeBtnText}>更换</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="从相册选取视频"
                disabled={dispatchingSubmit}
                onPress={() => void handlePickAlbumVideo()}
                style={({ pressed }) => [styles.emptyBtn, pressed && styles.pressed]}
              >
                <Upload size={15} color={COLORS.textPrimary} />
                <Text style={styles.emptyBtnText}>相册选取</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="从作品选视频"
                disabled={dispatchingSubmit}
                onPress={() => setWorkPickerOpen(true)}
                style={({ pressed }) => [styles.emptyBtn, pressed && styles.pressed]}
              >
                <Film size={15} color={COLORS.textPrimary} />
                <Text style={styles.emptyBtnText}>从作品选</Text>
              </Pressable>
            </View>
          )}
        </View>

        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>画质模式</Text>
          <SegmentedTrack
            value={activeModel.id}
            onChange={handleSelectModel}
            options={options.models.map((m) => ({
              value: m.id,
              label: VIDEO_UPSCALE_MODEL_LABELS[m.id] ?? m.id,
              disabled: dataMode === 'live' && !isGuest && !m.available,
            }))}
          />
          {activeModel.requireSdr ? (
            <Text style={styles.factNote}>暂不支持 HDR 视频，原片不超过 1080P</Text>
          ) : null}
        </View>

        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>导出设置</Text>

          <View style={styles.fieldBlock}>
            <Text style={styles.fieldLabel}>清晰度</Text>
            <View style={styles.grid4} accessibilityRole="radiogroup">
              {activeModel.resolutions.map((res) => {
                const selected =
                  normalizedForm.resolutionLimit.trim() === '' &&
                  normalizedForm.resolution === res;
                return (
                  <Pressable
                    key={res}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      setForm((prev) => ({ ...prev, resolution: res, resolutionLimit: '' }));
                    }}
                    style={({ pressed }) => [
                      styles.gridOption,
                      styles.grid4Item,
                      selected && styles.gridOptionActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.gridOptionText,
                        selected && styles.gridOptionTextActive,
                      ]}
                    >
                      {res.toUpperCase()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {activeModel.scenes.length > 0 ? (
            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>视频类型</Text>
              <View style={styles.grid3} accessibilityRole="radiogroup">
                {[{ value: '', label: '自动' }, ...activeModel.scenes.map((sc) => ({
                  value: sc,
                  label: VIDEO_UPSCALE_SCENE_LABELS[sc] ?? sc,
                }))].map((item) => {
                  const selected = normalizedForm.scene === item.value;
                  return (
                    <Pressable
                      key={item.value || 'auto'}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => undefined);
                        setForm((prev) => ({ ...prev, scene: item.value }));
                      }}
                      style={({ pressed }) => [
                        styles.gridOption,
                        styles.grid3Item,
                        selected && styles.gridOptionActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.gridOptionText,
                          selected && styles.gridOptionTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {activeModel.enhanceStyles.length > 0 ? (
            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>画面风格</Text>
              <SegmentedTrack
                value={normalizedForm.enhanceStyle}
                onChange={(val) => setForm((prev) => ({ ...prev, enhanceStyle: val }))}
                options={[
                  { value: '', label: '自动' },
                  ...activeModel.enhanceStyles.map((st) => ({
                    value: st,
                    label: VIDEO_UPSCALE_STYLE_LABELS[st] ?? st,
                  })),
                ]}
              />
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: advancedOpen }}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setAdvancedOpen((prev) => !prev);
            }}
            style={({ pressed }) => [styles.advancedToggle, pressed && styles.pressed]}
          >
            <Text style={styles.advancedToggleText}>高级设置</Text>
            {advancedOpen ? (
              <ChevronUp size={16} color={COLORS.textSecondary} />
            ) : (
              <ChevronDown size={16} color={COLORS.textSecondary} />
            )}
          </Pressable>

          {advancedOpen ? (
            <View style={styles.advancedBody}>
              {activeModel.supportsResolutionLimit ? (
                <View style={styles.fieldBlock}>
                  <Text style={styles.fieldLabel}>自定义短边 (px)</Text>
                  <TextInput
                    value={normalizedForm.resolutionLimit}
                    onChangeText={(txt) =>
                      setForm((prev) => ({ ...prev, resolutionLimit: txt }))
                    }
                    placeholder={`${activeModel.resolutionLimitMin ?? 128}-${activeModel.resolutionLimitMax ?? 2160}`}
                    placeholderTextColor={COLORS.textMuted}
                    keyboardType="number-pad"
                    style={[
                      styles.numInput,
                      fieldCheck.resolutionLimit && styles.numInputError,
                    ]}
                  />
                  {fieldCheck.resolutionLimit ? (
                    <Text style={styles.fieldError}>{fieldCheck.resolutionLimit}</Text>
                  ) : null}
                </View>
              ) : null}

              <View style={styles.fieldBlock}>
                <Text style={styles.fieldLabel}>画面帧率 (fps)</Text>
                <TextInput
                  value={normalizedForm.fps}
                  onChangeText={(txt) => setForm((prev) => ({ ...prev, fps: txt }))}
                  placeholder={`${activeModel.fpsMin}-${activeModel.fpsMax}`}
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="decimal-pad"
                  style={[styles.numInput, fieldCheck.fps && styles.numInputError]}
                />
                {fieldCheck.fps ? (
                  <Text style={styles.fieldError}>{fieldCheck.fps}</Text>
                ) : null}
              </View>

              <View style={styles.fieldBlock}>
                <Text style={styles.fieldLabel}>画质档位</Text>
                <SegmentedTrack
                  value={normalizedForm.bitrateLevel}
                  onChange={(val) => setForm((prev) => ({ ...prev, bitrateLevel: val }))}
                  options={[
                    { value: '', label: '自动' },
                    ...activeModel.bitrateLevels.map((lv) => ({
                      value: lv,
                      label: VIDEO_UPSCALE_BITRATE_LABELS[lv] ?? lv,
                    })),
                  ]}
                />
              </View>

              <View style={styles.fieldBlock}>
                <Text style={styles.fieldLabel}>自定义码率 (kbps)</Text>
                <TextInput
                  value={normalizedForm.bitrate}
                  onChangeText={(txt) => setForm((prev) => ({ ...prev, bitrate: txt }))}
                  placeholder={`${activeModel.bitrateMinKbps}-${activeModel.bitrateMaxKbps}`}
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="number-pad"
                  style={[styles.numInput, fieldCheck.bitrate && styles.numInputError]}
                />
                {fieldCheck.bitrate ? (
                  <Text style={styles.fieldError}>{fieldCheck.bitrate}</Text>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        <InkButton
          label="提升画质"
          trailingIcon={upscaleQuote ? <Gem size={13} color={COLORS.textOnInk} /> : undefined}
          trailingLabel={upscaleQuote ? formatUpscaleCredits(upscaleQuote.credits) : undefined}
          disabled={!canSubmit || dispatchingSubmit}
          loading={dispatchingSubmit}
          onPress={() => void handleSubmit()}
          style={{ flex: 1 }}
        />
      </View>

      <BottomSheetModal
        visible={workPickerOpen}
        title="选择视频作品"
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
                <ActivityIndicator size="small" color={COLORS.brandRose} />
              </View>
            ) : (
              <View style={styles.pickerEmpty}>
                <Text style={styles.pickerEmptyText}>暂无已完成视频作品</Text>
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
              (upscaleVideoSource?.kind === 'task' && upscaleVideoSource.taskId === item.task_id) ||
              (upscaleVideoSource?.kind === 'local' &&
                Boolean(item.video_uri) &&
                upscaleVideoSource.uri === item.video_uri);
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  const source = buildUpscaleVideoSourceFromTask(item, dataMode);
                  if (!source) return;
                  if (source.kind === 'local' && dataMode === 'live') {
                    const check = validateUpscaleVideoCandidate(
                      {
                        fileNameOrUri: source.fileName || source.uri,
                        mimeType: source.mimeType,
                        bytes: source.bytes,
                        durationSec: source.durationSec,
                        width: source.width,
                        height: source.height,
                      },
                      options,
                      activeModel,
                    );
                    if (!check.ok) {
                      showToast(check.reason, 'error');
                      return;
                    }
                  }
                  void Haptics.selectionAsync().catch(() => undefined);
                  setUpscaleVideoSource(source);
                  setWorkPickerOpen(false);
                }}
                style={({ pressed }) => [
                  styles.pickerItem,
                  selected && styles.pickerItemSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.pickerThumb}>
                  <MediaSlotPreview
                    imageSource={
                      shouldPreferVideoFirstFramePreview(item)
                        ? null
                        : (item.cached_image_uri ?? item.image_uri)
                    }
                    videoUri={resolvePlayableTaskVideoUri(item)}
                    cacheKey={resolveVideoThumbnailCacheKey(item)}
                    authToken={token}
                    emptyKind="video"
                  />
                </View>
                <Text style={styles.pickerTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                {selected ? <Check size={16} color={COLORS.brandRose} /> : null}
              </Pressable>
            );
          }}
        />
      </BottomSheetModal>
    </KeyboardAvoidingView>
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
    padding: 12,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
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
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 12,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panelTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  headChipBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
  },
  headChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  emptyBox: {
    flexDirection: 'row',
    gap: 10,
  },
  emptyBtn: {
    flex: 1,
    minHeight: 88,
    borderRadius: RADII.track,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  filledWrap: {
    gap: 10,
  },
  mediaBox: {
    width: '100%',
    height: 196,
    borderRadius: RADII.track,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    position: 'relative',
  },
  removeBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.72)',
    borderWidth: 1,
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
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
  },
  changeBtnText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  factNote: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  fieldBlock: {
    gap: 8,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  grid4: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  grid4Item: {
    width: '23%',
    flexGrow: 1,
  },
  grid3: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  grid3Item: {
    width: '31%',
    flexGrow: 1,
  },
  gridOption: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 8,
    borderRadius: RADII.chip,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridOptionActive: {
    backgroundColor: COLORS.surfaceInk,
    borderColor: 'transparent',
  },
  gridOptionText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  gridOptionTextActive: {
    color: COLORS.textOnInk,
    fontWeight: '600',
  },
  advancedToggle: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  advancedToggleText: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  advancedBody: {
    gap: 12,
    paddingTop: 4,
  },
  numInput: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.track,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    fontSize: 16,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  numInputError: {
    borderColor: COLORS.error,
  },
  fieldError: {
    fontSize: 12,
    color: COLORS.error,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 8,
    borderRadius: RADII.track,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  pickerItemSelected: {
    borderColor: COLORS.brandRoseBorder,
    backgroundColor: COLORS.brandRoseBg,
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
