import { useIsFocused, useRouter } from 'expo-router';
import { AlertCircle, Play } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { VideoCardPreview } from '@/components/ui/VideoCardPreview';
import { WorkPreviewModal } from '@/components/ui/WorkPreviewModal';
import { useMeasuredMediaRatios } from '@/components/ui/useMeasuredMediaRatios';
import { hasActiveGatewayTasks } from '@/domain/influencer/live-adapters';
import type { InfluencerTask } from '@/domain/influencer/types';
import { isImageTaskKind, isVideoTaskKind } from '@/domain/influencer/upscale';
import {
  groupAdaptiveGridRows,
  resolveRemakeFromTaskPlan,
  resolveTaskMediaAspectRatio,
  resolveWorkCardMedia,
  shouldContainTaskImage,
  type AdaptiveGridRow,
} from '@/domain/influencer/work-preview';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore, type WorksFilter } from '@/stores/workbench-store';
import { COLORS, RADII } from '@/theme/tokens';

export default function WorksScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const openPaywall = useAuthStore((s) => s.openPaywall);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  const showToast = useToastStore((s) => s.show);

  const works = useWorkbenchStore((s) => s.works);
  const worksFilter = useWorkbenchStore((s) => s.worksFilter);
  const setWorksFilter = useWorkbenchStore((s) => s.setWorksFilter);
  const syncingTasks = useWorkbenchStore((s) => s.syncingTasks);
  const pendingMultiviewTaskIds = useWorkbenchStore((s) => s.pendingMultiviewTaskIds);
  const syncLiveTasks = useWorkbenchStore((s) => s.syncLiveTasks);
  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);

  const { getRatio, recordDimensions, onImageLoad } = useMeasuredMediaRatios();

  const [previewTaskId, setPreviewTaskId] = useState<string | null>(null);
  const previewTask = previewTaskId
    ? works.find((w) => w.task_id === previewTaskId) ?? null
    : null;

  const hasActiveTasks =
    hasActiveGatewayTasks(works) || Object.keys(pendingMultiviewTaskIds).length > 0;

  useEffect(() => {
    if (!focused || dataMode !== 'live' || isGuest) return;
    void syncLiveTasks();
  }, [focused, dataMode, isGuest, syncLiveTasks]);

  useEffect(() => {
    if (!focused || dataMode !== 'live' || isGuest || !hasActiveTasks) return;
    const timer = setInterval(() => {
      void syncLiveTasks();
    }, 4500);
    return () => clearInterval(timer);
  }, [focused, dataMode, isGuest, hasActiveTasks, syncLiveTasks]);

  const filtered = works.filter((w) => {
    if (worksFilter === 'character') return isImageTaskKind(w.kind);
    if (worksFilter === 'video') return isVideoTaskKind(w.kind);
    if (worksFilter === 'running') {
      return hasActiveGatewayTasks([w]);
    }
    return true;
  });

  const rows = groupAdaptiveGridRows(filtered, {
    getKey: (item) => item.task_id,
    getAspectRatio: (item) => {
      const media = resolveWorkCardMedia(item);
      const sourceKey = media.posterSource ?? media.videoPreviewUri ?? item.image_uri;
      return resolveTaskMediaAspectRatio(item, getRatio(sourceKey));
    },
  });

  const handleRemakeFromWork = (item: InfluencerTask) => {
    const plan = resolveRemakeFromTaskPlan(
      item,
      dataMode,
      MEDIA_ASSETS.starmiroHomeKnit as number,
    );
    if (plan.needsLiveVideoPicker) {
      prepareRemake();
      showToast('Live 模式请在爆款复刻中选取真实参考视频', 'info');
      router.push('/remake');
      return;
    }
    prepareRemake({ video: plan.video });
    router.push('/remake');
  };

  const renderCard = (
    item: InfluencerTask,
    layout: { kind: 'wide'; aspectRatio: number } | { kind: 'portrait' },
  ) => {
    const cardStyle =
      layout.kind === 'wide'
        ? [styles.card, styles.cardWide, { aspectRatio: layout.aspectRatio }]
        : [styles.card, styles.cardPortrait];

    const isRunning =
      item.status === 'running' ||
      item.status === 'analyzing' ||
      item.status === 'queued' ||
      item.status === 'waiting' ||
      item.status === 'submitting' ||
      item.status === 'reconciling';

    if (isRunning) {
      const label =
        item.status === 'analyzing'
          ? `拆解中 ${item.progress}%`
          : item.status === 'submitting'
            ? `深度解析 ${item.progress}%`
            : item.status === 'reconciling'
              ? `结果核对 ${item.progress}%`
              : item.status === 'queued' || item.status === 'waiting'
                ? '排队中'
                : `生成中 ${item.progress}%`;
      return (
        <View key={item.task_id} style={cardStyle}>
          {item.image_uri ? (
            <AmbientMediaImage
              source={item.image_uri}
              fit={layout.kind === 'wide' ? 'ambient-contain' : 'cover'}
              contentPosition={layout.kind === 'wide' ? 'center' : 'top'}
              blurRadius={14}
              opacity={0.35}
              onLoad={onImageLoad(item.image_uri)}
            />
          ) : null}
          <View style={styles.statusPill}>
            <Text style={[styles.statusText, { color: COLORS.brandLight }]}>{label}</Text>
          </View>
          <Text style={styles.runningTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${item.progress}%` }]} />
          </View>
        </View>
      );
    }

    if (item.status === 'failed_credits') {
      return (
        <View key={item.task_id} style={cardStyle}>
          <View style={styles.statusPill}>
            <Text style={[styles.statusText, { color: COLORS.warning }]}>星钻不足</Text>
          </View>
          <View style={styles.centerBox}>
            <Text style={styles.needCredits}>需要 {item.needed_credits ?? 35} 星钻</Text>
            <InkButton
              label="去充值"
              onPress={() =>
                openPaywall(item.needed_credits ?? 35, async () => {
                  showToast('充值到账后可重新提交', 'success');
                })
              }
              style={{ minHeight: 36, paddingHorizontal: 14 }}
            />
          </View>
        </View>
      );
    }

    if (item.status === 'failed') {
      return (
        <Pressable
          key={item.task_id}
          accessibilityRole="button"
          onPress={() => setPreviewTaskId(item.task_id)}
          style={cardStyle}
        >
          <View style={styles.statusPill}>
            <Text style={[styles.statusText, { color: COLORS.error }]}>已退回星钻</Text>
          </View>
          <View style={styles.centerBox}>
            <AlertCircle size={24} color={COLORS.textMuted} />
            <Text style={styles.failHint}>点击查看原因</Text>
          </View>
        </Pressable>
      );
    }

    const media = resolveWorkCardMedia(item);
    const measuredRatio = getRatio(media.posterSource ?? media.videoPreviewUri);
    const useContain =
      layout.kind === 'wide' || shouldContainTaskImage(item, { measuredRatio });

    return (
      <Pressable
        key={item.task_id}
        accessibilityRole="button"
        accessibilityLabel={`查看作品 ${item.title}`}
        onPress={() => setPreviewTaskId(item.task_id)}
        style={cardStyle}
      >
        {media.posterSource !== null ? (
          <AmbientMediaImage
            source={media.posterSource}
            fit={useContain ? 'ambient-contain' : 'cover'}
            contentPosition={useContain ? 'center' : 'top'}
            blurRadius={14}
            onLoad={onImageLoad(media.posterSource)}
          />
        ) : isVideoTaskKind(item.kind) ? (
          <Play size={26} color={COLORS.textSecondary} />
        ) : null}
        {media.posterSource === null && media.videoPreviewUri ? (
          <VideoCardPreview
            key={media.videoPreviewUri}
            uri={media.videoPreviewUri}
            mode="thumbnail"
            active={false}
            contentFit={useContain ? 'contain' : 'cover'}
            onMediaDimensions={(w, h) => recordDimensions(media.videoPreviewUri, w, h)}
          />
        ) : null}
        <GradientScrim
          stops={[
            { offset: '0%', color: '#000000', opacity: 0.14 },
            { offset: '48%', color: '#000000', opacity: 0 },
            { offset: '100%', color: '#000000', opacity: 0.84 },
          ]}
        />

        <View style={styles.bottomBar}>
          <Text style={styles.workTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={(e) => {
              e.stopPropagation();
              handleRemakeFromWork(item);
            }}
            style={styles.actionChip}
          >
            <Play size={11} color={COLORS.textOnBrand} fill={COLORS.textOnBrand} />
            <Text style={styles.actionChipText}>拍同款</Text>
          </Pressable>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="作品"
        leftKind="back"
        onLeftPress={() => router.back()}
      />

      <View style={styles.filterBar}>
        <SegmentedTrack<WorksFilter>
          value={worksFilter}
          onChange={setWorksFilter}
          options={[
            { value: 'all', label: '全部' },
            { value: 'video', label: '视频' },
            { value: 'character', label: '形象' },
            { value: 'running', label: '进行中' },
          ]}
        />
      </View>

      <FlatList<AdaptiveGridRow<InfluencerTask>>
        data={rows}
        keyExtractor={(row) => row.key}
        contentContainerStyle={styles.gridContent}
        refreshControl={
          <RefreshControl
            refreshing={syncingTasks}
            tintColor={COLORS.brandRose}
            onRefresh={() => {
              if (dataMode === 'live' && !isGuest) {
                void syncLiveTasks();
                void refreshProfile();
              }
            }}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              {dataMode === 'live' ? '暂无云端生成作品' : '暂无匹配作品'}
            </Text>
            <InkButton
              label="去拍同款"
              onPress={() => {
                prepareRemake();
                router.push('/remake');
              }}
            />
          </View>
        }
        renderItem={({ item: row }) => {
          if (row.kind === 'wide') {
            return renderCard(row.item, { kind: 'wide', aspectRatio: row.aspectRatio });
          }
          return (
            <View style={styles.gridRow}>
              {renderCard(row.items[0], { kind: 'portrait' })}
              {row.items[1] ? (
                renderCard(row.items[1], { kind: 'portrait' })
              ) : (
                <View style={styles.pairSpacer} />
              )}
            </View>
          );
        }}
      />

      {/* Unified Work Preview & Delete Modal */}
      <WorkPreviewModal task={previewTask} onClose={() => setPreviewTaskId(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  filterBar: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  gridContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 28,
    gap: 8,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pairSpacer: {
    flex: 1,
  },
  card: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardWide: {
    width: '100%',
  },
  cardPortrait: {
    flex: 1,
    aspectRatio: 3 / 4,
  },
  statusPill: {
    position: 'absolute',
    top: 8,
    left: 8,
    zIndex: 2,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.76)',
    justifyContent: 'center',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  runningTitle: {
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.brandLight,
  },
  centerBox: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
  },
  needCredits: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  failHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  bottomBar: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  workTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  actionChip: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: COLORS.brand,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textOnBrand,
  },
  emptyBox: {
    paddingTop: 72,
    alignItems: 'center',
    gap: 14,
  },
  emptyTitle: {
    fontSize: 15,
    color: COLORS.textSecondary,
  },
});
