import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Check, Film, FolderOpen, Link2, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { VideoCardPreview } from '@/components/ui/VideoCardPreview';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import {
  RECENT_PROJECT_TABS,
  buildRecentProjectItems,
  evaluateRecentVideoEligibility,
  formatPickerDuration,
  normalizeRecentSelectedWorkVideo,
  type AlbumVideoSummary,
  type DemoVideoCandidate,
  type RecentProjectItem,
  type RecentProjectTab,
} from '@/domain/influencer/recent-projects';
import type { InfluencerTask, MediaVideoMeta } from '@/domain/influencer/types';
import {
  resolveRemakeFromTaskPlan,
  resolveRemoteTaskVideoUri,
  resolveVideoThumbnailCacheKey,
  resolveWorkCardMedia,
  shouldPreferVideoFirstFramePreview,
} from '@/domain/influencer/work-preview';
import { DEMO_VIDEOS } from '@/services/api/starmiro-catalog';
import {
  RECENT_ALBUM_PAGE_SIZE,
  ensureAlbumVideoReadPermission,
  fetchRecentAlbumVideoPage,
  openAlbumPermissionSettings,
  openLimitedAlbumVideoPicker,
  pickSystemAlbumVideoToRefMeta,
  resolveAlbumVideoToRefMeta,
  subscribeAlbumLibraryChanges,
  type AlbumPermissionState,
} from '@/services/media/recent-album-videos';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface RecentProjectPickerSheetProps {
  visible: boolean;
  initialTab?: RecentProjectTab;
  works: readonly InfluencerTask[];
  tasksLoadedOnce: boolean;
  syncingTasks: boolean;
  tasksHasMore?: boolean;
  loadingMoreTasks?: boolean;
  tasksLoadMoreError?: boolean;
  onSyncWorks: () => Promise<void>;
  onLoadMoreWorks?: () => Promise<void> | void;
  onSelectVideo: (video: MediaVideoMeta, opts?: { trimmedNotice?: boolean }) => void;
  onImportLink: (rawUrl: string) => Promise<{ ok: true } | { ok: false; reason: string }>;
  onLinkImported: () => void;
  onClose: () => void;
}

const DEMO_CANDIDATES: DemoVideoCandidate[] = DEMO_VIDEOS.map((item, idx) => ({
  id: `demo_${idx}`,
  title: item.title,
  durationSec: item.duration,
  coverAsset: item.coverAsset,
}));

interface AlbumSnapshot {
  permissionState: AlbumPermissionState;
  canAskAgain: boolean;
  items: AlbumVideoSummary[];
  hasMore: boolean;
}

async function loadAlbumFirstPageSnapshot(requestIfUndetermined: boolean): Promise<AlbumSnapshot> {
  try {
    const perm = await ensureAlbumVideoReadPermission({ requestIfUndetermined });
    if (perm.state !== 'granted' && perm.state !== 'limited') {
      return {
        permissionState: perm.state,
        canAskAgain: perm.canAskAgain,
        items: [],
        hasMore: false,
      };
    }
    const page = await fetchRecentAlbumVideoPage({
      offset: 0,
      limit: RECENT_ALBUM_PAGE_SIZE,
    });
    return {
      permissionState: perm.state,
      canAskAgain: perm.canAskAgain,
      items: page.items,
      hasMore: page.hasMore,
    };
  } catch {
    return {
      permissionState: 'unavailable',
      canAskAgain: false,
      items: [],
      hasMore: false,
    };
  }
}

export function RecentProjectPickerSheet(props: RecentProjectPickerSheetProps) {
  if (!props.visible) {
    return null;
  }
  return <RecentProjectPickerContent {...props} />;
}

function RecentProjectPickerContent(props: RecentProjectPickerSheetProps) {
  const accent = useThemeAccent();
  const { initialTab = 'all' } = props;
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const token = useAuthStore((s) => s.token);
  const showToast = useToastStore((s) => s.show);
  const invalidateWorkMediaCache = useWorkbenchStore((s) => s.invalidateWorkMediaCache);

  const [activeTab, setActiveTab] = useState<RecentProjectTab>(initialTab);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [gridWidth, setGridWidth] = useState(() => Math.min(windowWidth, 430));

  const [permissionState, setPermissionState] = useState<AlbumPermissionState>('loading');
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [albumVideos, setAlbumVideos] = useState<AlbumVideoSummary[]>([]);
  const [hasMoreAlbum, setHasMoreAlbum] = useState(false);
  const [loadingAlbum, setLoadingAlbum] = useState(() => Platform.OS !== 'web');
  const [loadingMoreAlbum, setLoadingMoreAlbum] = useState(false);
  const [resolvingSelection, setResolvingSelection] = useState(false);
  const [pickingSystemAlbum, setPickingSystemAlbum] = useState(false);

  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkAuthorized, setLinkAuthorized] = useState(false);
  const [linkImporting, setLinkImporting] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const epochRef = useRef(0);
  const albumOffsetRef = useRef(0);
  const onCloseRef = useRef(props.onClose);
  const onSyncWorksRef = useRef(props.onSyncWorks);
  useEffect(() => {
    onCloseRef.current = props.onClose;
    onSyncWorksRef.current = props.onSyncWorks;
  }, [props.onClose, props.onSyncWorks]);

  const applyAlbumSnapshot = useCallback((snapshot: AlbumSnapshot) => {
    albumOffsetRef.current = snapshot.items.length;
    setPermissionState(snapshot.permissionState);
    setCanAskAgain(snapshot.canAskAgain);
    setAlbumVideos(snapshot.items);
    setHasMoreAlbum(snapshot.hasMore);
    setLoadingAlbum(false);
  }, []);

  const refreshAlbumFirstPage = useCallback(async (requestIfUndetermined: boolean) => {
    const reqEpoch = ++epochRef.current;
    setLoadingAlbum(true);
    setPermissionState('loading');
    const snapshot = await loadAlbumFirstPageSnapshot(requestIfUndetermined);
    if (epochRef.current !== reqEpoch) return;
    applyAlbumSnapshot(snapshot);
  }, [applyAlbumSnapshot]);

  const loadMoreAlbum = useCallback(async () => {
    if (loadingAlbum || loadingMoreAlbum || !hasMoreAlbum) return;
    if (permissionState !== 'granted' && permissionState !== 'limited') return;
    const reqEpoch = epochRef.current;
    setLoadingMoreAlbum(true);
    try {
      const page = await fetchRecentAlbumVideoPage({
        offset: albumOffsetRef.current,
        limit: RECENT_ALBUM_PAGE_SIZE,
      });
      if (epochRef.current !== reqEpoch) return;
      albumOffsetRef.current += page.items.length;
      setAlbumVideos((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const next = [...prev];
        for (const item of page.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            next.push(item);
          }
        }
        return next;
      });
      setHasMoreAlbum(page.hasMore);
    } finally {
      if (epochRef.current === reqEpoch) {
        setLoadingMoreAlbum(false);
      }
    }
  }, [loadingAlbum, loadingMoreAlbum, hasMoreAlbum, permissionState]);

  useEffect(() => {
    if (dataMode === 'live' && !isGuest && !props.tasksLoadedOnce && !props.syncingTasks) {
      void onSyncWorksRef.current();
    }
  }, [dataMode, isGuest, props.tasksLoadedOnce, props.syncingTasks]);

  useEffect(() => {
    let active = true;
    const reqEpoch = ++epochRef.current;
    void loadAlbumFirstPageSnapshot(true).then((snapshot) => {
      if (!active || epochRef.current !== reqEpoch) return;
      applyAlbumSnapshot(snapshot);
    });
    return () => {
      active = false;
      epochRef.current += 1;
    };
  }, [applyAlbumSnapshot]);

  useEffect(() => {
    if (permissionState !== 'granted' && permissionState !== 'limited') return;
    return subscribeAlbumLibraryChanges(() => {
      void refreshAlbumFirstPage(false);
    });
  }, [permissionState, refreshAlbumFirstPage]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    Keyboard.dismiss();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (linkImporting || resolvingSelection) return true;
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [linkImporting, resolvingSelection]);

  const gridItems = useMemo(() => {
    if (activeTab === 'link') return [];
    return buildRecentProjectItems({
      tab: activeTab,
      albumVideos,
      works: props.works,
      dataMode,
      demoVideos: DEMO_CANDIDATES,
    });
  }, [activeTab, albumVideos, props.works, dataMode]);

  const selectedItem = useMemo(
    () => gridItems.find((item) => item.key === selectedKey) ?? null,
    [gridItems, selectedKey],
  );

  const canLoadWorksTab =
    dataMode === 'live' &&
    !isGuest &&
    (activeTab === 'works' || activeTab === 'all') &&
    Boolean(props.onLoadMoreWorks);
  const worksPagination = useLazyListPagination({
    enabled: canLoadWorksTab,
    axis: 'vertical',
    hasLoadedInitial: props.tasksLoadedOnce,
    hasMore: Boolean(props.tasksHasMore),
    loading: props.syncingTasks,
    loadingMore: Boolean(props.loadingMoreTasks),
    hasError: Boolean(props.tasksLoadMoreError),
    itemsCount: gridItems.length,
    resetKey: `${dataMode}:${activeTab}`,
    onLoadMore: () => props.onLoadMoreWorks?.(),
  });

  const tileSize = Math.max(88, Math.floor((gridWidth - 4) / 3));
  const showLimitedPickMore =
    (activeTab === 'album' || activeTab === 'all') && permissionState === 'limited';

  const handleGridLayout = (event: LayoutChangeEvent) => {
    worksPagination.handleLayout(event);
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - gridWidth) > 1) {
      setGridWidth(nextWidth);
    }
  };

  const handleRequestOrOpenSettings = async () => {
    if (canAskAgain) {
      await refreshAlbumFirstPage(true);
    } else {
      await openAlbumPermissionSettings();
    }
  };

  const handleOpenLimitedPicker = async () => {
    await openLimitedAlbumVideoPicker();
    await refreshAlbumFirstPage(false);
  };

  const handlePickFromSystemAlbum = async () => {
    if (pickingSystemAlbum || resolvingSelection) return;
    setPickingSystemAlbum(true);
    try {
      const picked = await pickSystemAlbumVideoToRefMeta(dataMode);
      if (picked.status === 'picked') {
        props.onSelectVideo(picked.video, { trimmedNotice: picked.trimmedNotice });
      } else if (picked.status === 'error') {
        showToast(picked.reason, 'error');
      }
    } finally {
      setPickingSystemAlbum(false);
    }
  };

  const handleConfirmSelection = async () => {
    if (!selectedItem || resolvingSelection) return;
    const eligibility = evaluateRecentVideoEligibility(selectedItem.durationSec, dataMode);
    if (!eligibility.eligible) {
      showToast(eligibility.reason || '该视频暂不可用作参考视频', 'info');
      return;
    }

    if (selectedItem.kind === 'demo') {
      props.onSelectVideo(
        {
          uri: `mock://demo-${selectedItem.demo.title}.mp4`,
          fileName: selectedItem.demo.title,
          container: 'mp4',
          durationSec: selectedItem.demo.durationSec,
          rawDurationSec: selectedItem.demo.durationSec,
          width: 1080,
          height: 1920,
          cover: selectedItem.demo.coverAsset,
          sourceKind: 'mock',
        },
        { trimmedNotice: eligibility.needsMockTrimNotice },
      );
      return;
    }

    if (selectedItem.kind === 'work') {
      const plan = resolveRemakeFromTaskPlan(
        selectedItem.task,
        dataMode,
        MEDIA_ASSETS.starmiroHomeKnit as number,
      );
      if (plan.needsLiveVideoPicker) {
        showToast('该作品暂无可用视频文件', 'error');
        return;
      }
      props.onSelectVideo(normalizeRecentSelectedWorkVideo(plan.video, eligibility), {
        trimmedNotice: eligibility.needsMockTrimNotice,
      });
      return;
    }

    setResolvingSelection(true);
    try {
      const resolved = await resolveAlbumVideoToRefMeta(selectedItem.album, dataMode);
      if (!resolved.ok) {
        showToast(resolved.reason, 'error');
        return;
      }
      props.onSelectVideo(resolved.video, { trimmedNotice: resolved.trimmedNotice });
    } finally {
      setResolvingSelection(false);
    }
  };

  const handleImportLink = async () => {
    if (linkImporting || !linkAuthorized || !linkUrlInput.trim()) return;
    setLinkError(null);
    setLinkImporting(true);
    try {
      const res = await props.onImportLink(linkUrlInput);
      if (res.ok) {
        setLinkUrlInput('');
        setLinkAuthorized(false);
        setLinkError(null);
        props.onLinkImported();
      } else if (res.reason === '') {
        props.onClose();
      } else {
        setLinkError(res.reason);
      }
    } finally {
      setLinkImporting(false);
    }
  };

  const renderGridItem = ({ item }: { item: RecentProjectItem }) => {
    const selected = item.key === selectedKey;
    const eligibility = evaluateRecentVideoEligibility(item.durationSec, dataMode);
    const durationLabel = formatPickerDuration(item.durationSec);
    const workMedia = item.kind === 'work' ? resolveWorkCardMedia(item.task) : null;
    const preferFirstFrame =
      item.kind === 'work' ? shouldPreferVideoFirstFramePreview(item.task) : false;
    const effectiveWorkPoster = preferFirstFrame ? null : (workMedia?.posterSource ?? null);
    const workThumbCacheKey =
      item.kind === 'work' ? resolveVideoThumbnailCacheKey(item.task) : null;
    const workRemoteVideoUri =
      item.kind === 'work' ? resolveRemoteTaskVideoUri(item.task) : null;

    return (
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: selected, disabled: !eligibility.eligible }}
        accessibilityLabel={`${item.title}${durationLabel ? ` ${durationLabel}` : ''}`}
        onPress={() => {
          if (!eligibility.eligible) {
            showToast(eligibility.reason || '该视频暂不可用作参考视频', 'info');
            return;
          }
          void Haptics.selectionAsync().catch(() => undefined);
          setSelectedKey((prev) => (prev === item.key ? null : item.key));
        }}
        style={({ pressed }) => [
          styles.tile,
          { width: tileSize, height: tileSize },
          !eligibility.eligible && styles.tileIneligible,
          pressed && eligibility.eligible && styles.tilePressed,
        ]}
      >
        {item.kind === 'album' ? (
          <Image
            source={{ uri: item.album.thumbnailUri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
            recyclingKey={item.key}
            cachePolicy="memory-disk"
          />
        ) : item.kind === 'demo' ? (
          <Image
            source={item.demo.coverAsset}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
          />
        ) : effectiveWorkPoster !== null ? (
          <Image
            source={effectiveWorkPoster}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
            recyclingKey={item.key}
            cachePolicy="memory-disk"
          />
        ) : workMedia?.videoPreviewUri && item.kind === 'work' ? (
          <VideoCardPreview
            uri={workMedia.videoPreviewUri}
            fallbackUri={
              workRemoteVideoUri && workRemoteVideoUri !== workMedia.videoPreviewUri
                ? workRemoteVideoUri
                : null
            }
            cacheKey={workThumbCacheKey}
            authToken={token}
            mode="thumbnail"
            active={false}
            contentFit="cover"
            onCacheInvalidated={() => invalidateWorkMediaCache(item.task.task_id, 'video')}
          />
        ) : (
          <View style={styles.tileFallback}>
            <Film size={22} color={COLORS.textMuted} />
          </View>
        )}

        {durationLabel ? (
          <View pointerEvents="none" style={styles.tileBottomScrim}>
            <GradientScrim
              stops={[
                { offset: '0%', color: COLORS.mediaScrim, opacity: 0 },
                { offset: '100%', color: COLORS.mediaScrim, opacity: 0.56 },
              ]}
            />
          </View>
        ) : null}

        {durationLabel ? (
          <Text style={styles.tileDuration} numberOfLines={1}>
            {durationLabel}
          </Text>
        ) : null}

        <View
          pointerEvents="none"
          style={[
            styles.radioCircle,
            selected && {
              borderWidth: 1.5,
              borderColor: COLORS.textPrimary,
              backgroundColor: accent.primary,
            },
          ]}
        >
          {selected ? <Check size={14} color={accent.onPrimary} strokeWidth={2.8} /> : null}
        </View>

        {selected ? (
          <View
            pointerEvents="none"
            style={[styles.tileSelectedBorder, { borderColor: accent.border }]}
          />
        ) : null}
      </Pressable>
    );
  };

  const renderEmptyOrLoading = () => {
    const waitingInitialAlbum =
      (activeTab === 'album' || activeTab === 'all') &&
      (loadingAlbum || permissionState === 'loading');
    if (waitingInitialAlbum) {
      return (
        <View style={styles.stateBox}>
          <ActivityIndicator color={COLORS.textSecondary} />
          <Text style={styles.stateText}>加载最新视频</Text>
        </View>
      );
    }

    if (activeTab === 'works') {
      if (
        dataMode === 'live' &&
        !isGuest &&
        ((!props.tasksLoadedOnce && props.syncingTasks) || props.loadingMoreTasks)
      ) {
        return (
          <View style={styles.stateBox}>
            <ActivityIndicator color={COLORS.textSecondary} />
            <Text style={styles.stateText}>同步作品记录</Text>
          </View>
        );
      }
      return (
        <View style={styles.stateBox}>
          <Film size={26} color={COLORS.textMuted} />
          <Text style={styles.stateText}>暂无已完成视频作品</Text>
          <InkButton
            label="从相册选取"
            variant="secondary"
            onPress={() => setActiveTab('album')}
            style={styles.stateBtn}
          />
        </View>
      );
    }

    if (activeTab === 'album') {
      if (permissionState === 'denied') {
        return (
          <View style={styles.stateBox}>
            <FolderOpen size={26} color={COLORS.textMuted} />
            <Text style={styles.stateText}>未开启相册访问权限</Text>
            <View style={styles.stateActions}>
              <InkButton
                label={canAskAgain ? '允许访问相册' : '前往设置'}
                onPress={() => void handleRequestOrOpenSettings()}
                style={styles.stateBtn}
              />
              <InkButton
                label="系统相册选取"
                variant="secondary"
                loading={pickingSystemAlbum}
                onPress={() => void handlePickFromSystemAlbum()}
                style={styles.stateBtn}
              />
            </View>
          </View>
        );
      }

      if (permissionState === 'unavailable') {
        return (
          <View style={styles.stateBox}>
            <FolderOpen size={26} color={COLORS.textMuted} />
            <Text style={styles.stateText}>从本机选择参考视频</Text>
            <InkButton
              label="系统相册选取"
              loading={pickingSystemAlbum}
              onPress={() => void handlePickFromSystemAlbum()}
              style={styles.stateBtn}
            />
          </View>
        );
      }

      return (
        <View style={styles.stateBox}>
          <FolderOpen size={26} color={COLORS.textMuted} />
          <Text style={styles.stateText}>相册暂无视频</Text>
          <InkButton
            label="系统相册选取"
            variant="secondary"
            loading={pickingSystemAlbum}
            onPress={() => void handlePickFromSystemAlbum()}
            style={styles.stateBtn}
          />
        </View>
      );
    }

    // activeTab === 'all' empty in Live mode
    return (
      <View style={styles.stateBox}>
        <Film size={26} color={COLORS.textMuted} />
        <Text style={styles.stateText}>
          {permissionState === 'denied' ? '未开启相册权限，暂无作品' : '暂无可用参考视频'}
        </Text>
        <View style={styles.stateActions}>
          {permissionState === 'denied' ? (
            <InkButton
              label={canAskAgain ? '允许访问相册' : '前往设置'}
              onPress={() => void handleRequestOrOpenSettings()}
              style={styles.stateBtn}
            />
          ) : (
            <InkButton
              label="系统相册选取"
              loading={pickingSystemAlbum}
              onPress={() => void handlePickFromSystemAlbum()}
              style={styles.stateBtn}
            />
          )}
          <InkButton
            label="链接导入"
            variant="secondary"
            icon={<Link2 size={15} color={COLORS.textPrimary} />}
            onPress={() => setActiveTab('link')}
            style={styles.stateBtn}
          />
        </View>
      </View>
    );
  };

  const selectedDurationLabel = selectedItem
    ? formatPickerDuration(selectedItem.durationSec)
    : '';
  const footerSummary = selectedItem
    ? `已选 1 个视频${selectedDurationLabel ? ` ${selectedDurationLabel}` : ''}`
    : '选择 4 至 30 秒参考视频';

  return (
    <View style={[StyleSheet.absoluteFill, styles.overlayRoot]} accessibilityViewIsModal>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View style={[styles.header, { paddingTop: Math.max(insets.top, 8) }]}>
          <View style={styles.headerSideLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭最新项目"
              hitSlop={6}
              disabled={linkImporting || resolvingSelection}
              onPress={props.onClose}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
            >
              <X size={22} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <Text style={styles.headerTitle} numberOfLines={1}>
            最新项目
          </Text>

          <View style={styles.headerSideRight}>
            {showLimitedPickMore ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="选择更多相册视频"
                onPress={() => void handleOpenLimitedPicker()}
                style={({ pressed }) => [styles.pickMoreBtn, pressed && styles.pressed]}
              >
                <Text style={[styles.pickMoreText, { color: accent.primary }]} numberOfLines={1}>
                  选择更多
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.tabBar} accessibilityRole="tablist">
          {RECENT_PROJECT_TABS.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <Pressable
                key={tab.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={tab.label}
                onPress={() => {
                  if (tab.id === activeTab) return;
                  void Haptics.selectionAsync().catch(() => undefined);
                  setActiveTab(tab.id);
                }}
                style={({ pressed }) => [styles.tabBtn, pressed && styles.pressed]}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1}>
                  {tab.label}
                </Text>
                {active ? (
                  <View style={[styles.tabIndicator, { backgroundColor: accent.primary }]} />
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {activeTab === 'link' ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.linkBody}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.linkInputWrap}>
              <TextInput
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

            {linkError ? <Text style={styles.linkErrorText}>{linkError}</Text> : null}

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
                我已获得使用该链接内容的必要授权，且依法有权对其进行使用。
              </Text>
            </Pressable>
          </ScrollView>
        ) : (
          <View style={styles.gridWrap} onLayout={handleGridLayout}>
            {gridItems.length === 0 ? (
              renderEmptyOrLoading()
            ) : (
              <FlatList
                data={gridItems}
                numColumns={3}
                keyExtractor={(item) => item.key}
                renderItem={renderGridItem}
                columnWrapperStyle={styles.gridRow}
                contentContainerStyle={styles.gridContent}
                showsVerticalScrollIndicator={false}
                removeClippedSubviews={Platform.OS !== 'web'}
                onEndReachedThreshold={0.4}
                onEndReached={() => {
                  if (activeTab !== 'works' && hasMoreAlbum && !loadingMoreAlbum) {
                    void loadMoreAlbum();
                  }
                  worksPagination.handleEndReached();
                }}
                onContentSizeChange={worksPagination.handleContentSizeChange}
                onScrollBeginDrag={worksPagination.handleScrollBeginDrag}
                ListFooterComponent={
                  <LazyLoadFooter
                    loadingMore={
                      (activeTab !== 'works' && loadingMoreAlbum) ||
                      (canLoadWorksTab && Boolean(props.loadingMoreTasks))
                    }
                    error={canLoadWorksTab && Boolean(props.tasksLoadMoreError)}
                    onRetry={() => void props.onLoadMoreWorks?.()}
                  />
                }
              />
            )}
          </View>
        )}

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
          {activeTab === 'link' ? (
            <InkButton
              label="导入"
              variant="primary"
              loading={linkImporting}
              disabled={linkImporting || !linkAuthorized || !linkUrlInput.trim()}
              onPress={() => void handleImportLink()}
              style={styles.flex}
            />
          ) : (
            <>
              <Text style={styles.footerSummary} numberOfLines={1}>
                {footerSummary}
              </Text>
              <InkButton
                label="下一步"
                variant="primary"
                loading={resolvingSelection}
                disabled={!selectedItem || resolvingSelection}
                onPress={() => void handleConfirmSelection()}
                style={styles.nextBtn}
              />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  overlayRoot: {
    zIndex: 850,
    elevation: 18,
    backgroundColor: COLORS.bgApp,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.xs,
    minHeight: 52,
    backgroundColor: COLORS.bgApp,
  },
  headerSideLeft: {
    flex: 1,
    alignItems: 'flex-start',
  },
  headerSideRight: {
    flex: 1,
    alignItems: 'flex-end',
  },
  closeBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginHorizontal: SPACING.sm,
  },
  pickMoreBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickMoreText: {
    fontSize: 14,
    fontWeight: '500',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgApp,
  },
  tabBtn: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tabText: {
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  tabTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    width: 24,
    height: 2.5,
    borderRadius: RADII.pill,
  },
  gridWrap: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  gridContent: {
    gap: 2,
    paddingTop: 2,
    paddingBottom: SPACING.md,
  },
  gridRow: {
    gap: 2,
  },
  tile: {
    position: 'relative',
    backgroundColor: COLORS.surfaceMedia,
    overflow: 'hidden',
  },
  tileIneligible: {
    opacity: 0.46,
  },
  tilePressed: {
    opacity: 0.88,
  },
  tileFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceSoft,
  },
  tileBottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '18%',
  },
  tileDuration: {
    position: 'absolute',
    right: 6,
    bottom: 5,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  radioCircle: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    borderWidth: 1.75,
    borderColor: COLORS.textPrimary,
    backgroundColor: COLORS.mediaDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileSelectedBorder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 2,
  },
  stateBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    gap: SPACING.md,
  },
  stateText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  stateActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  stateBtn: {
    minWidth: 132,
  },
  linkBody: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  linkInputWrap: {
    position: 'relative',
  },
  linkInput: {
    ...SQUIRCLE,
    minHeight: 112,
    padding: SPACING.md,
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
  linkErrorText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.error,
  },
  consentRow: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  consentBox: {
    ...SQUIRCLE,
    width: 20,
    height: 20,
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
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    backgroundColor: COLORS.surfaceCard,
  },
  footerSummary: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  nextBtn: {
    minWidth: 108,
  },
  pressed: {
    opacity: 0.72,
  },
});
