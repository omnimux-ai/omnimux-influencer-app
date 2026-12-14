import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useIsFocused, useRouter } from 'expo-router';
import { Film, Plus, Upload, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { ReferenceTemplateCarousel } from '@/components/ui/ReferenceTemplateCarousel';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { validateImageCandidate, validateVideoCandidate } from '@/domain/influencer/media-validation';
import { shouldAutoLoadExplore } from '@/domain/influencer/explore-adapter';
import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS, quoteVideoCredits } from '@/domain/influencer/pricing';
import { hasCustomStyleOverrides } from '@/domain/influencer/remake-recipe';
import type { StyleDimensionId } from '@/domain/influencer/types';
import { clampTrimDuration } from '@/native/video-trimmer';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import {
  DEMO_VIDEOS,
  STYLE_DIMS,
  STYLE_PRESETS,
  VIDEO_REF_TEMPLATES,
  type HeroTemplateItem,
} from '@/services/api/starmiro-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII } from '@/theme/tokens';

const TRIM_OPTIONS = [4, 10, 12, 15, 30];

export default function RemakeModalScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const focused = useIsFocused();
  const dataMode = useAuthStore((s) => s.dataMode);
  const showToast = useToastStore((s) => s.show);

  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const selectedIdentityId = useWorkbenchStore((s) => s.selectedIdentityId);
  const selectIdentityForRemake = useWorkbenchStore((s) => s.selectIdentityForRemake);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);
  const pricingConfig = useWorkbenchStore((s) => s.pricingConfig);

  const refVideo = useWorkbenchStore((s) => s.refVideo);
  const setRefVideo = useWorkbenchStore((s) => s.setRefVideo);
  const updateRefVideoDuration = useWorkbenchStore((s) => s.updateRefVideoDuration);

  const activeStyleDim = useWorkbenchStore((s) => s.activeStyleDim);
  const setActiveStyleDim = useWorkbenchStore((s) => s.setActiveStyleDim);
  const styleOverrides = useWorkbenchStore((s) => s.styleOverrides);
  const setStyleOverride = useWorkbenchStore((s) => s.setStyleOverride);
  const resetStyleOverrides = useWorkbenchStore((s) => s.resetStyleOverrides);
  const customRefImages = useWorkbenchStore((s) => s.customRefImages);
  const addCustomRefImage = useWorkbenchStore((s) => s.addCustomRefImage);
  const removeCustomRefImage = useWorkbenchStore((s) => s.removeCustomRefImage);
  const liveExploreTemplates = useWorkbenchStore((s) => s.liveExploreTemplates);
  const loadingExplore = useWorkbenchStore((s) => s.loadingExplore);
  const exploreLoaded = useWorkbenchStore((s) => s.exploreLoaded);
  const exploreError = useWorkbenchStore((s) => s.exploreError);
  const loadLiveExplore = useWorkbenchStore((s) => s.loadLiveExplore);

  const remakeScrollTarget = useWorkbenchStore((s) => s.remakeScrollTarget);
  const clearRemakeScrollTarget = useWorkbenchStore((s) => s.clearRemakeScrollTarget);
  const submitting = useWorkbenchStore((s) => s.submitting);
  const submitRemakeGeneration = useWorkbenchStore((s) => s.submitRemakeGeneration);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const stylePanelYRef = useRef(0);

  const [highlightRefCard, setHighlightRefCard] = useState(false);
  const [trimOpen, setTrimOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [failedRefCoverKey, setFailedRefCoverKey] = useState<string | null>(null);

  const activeRefCoverKey = refVideo ? `${refVideo.uri}:${String(refVideo.cover ?? '')}` : '';
  const refCoverFailed = Boolean(activeRefCoverKey && failedRefCoverKey === activeRefCoverKey);

  const activeIdentity = useMemo(
    () =>
      identities.find((x) => x.id === selectedIdentityId) ??
      identities.find((x) => x.id === defaultIdentityId) ??
      identities[0] ??
      null,
    [identities, selectedIdentityId, defaultIdentityId],
  );

  useEffect(() => {
    if (!focused || !remakeScrollTarget) return;
    const timer = setTimeout(() => {
      if (remakeScrollTarget === 'style' && stylePanelYRef.current > 0) {
        scrollRef.current?.scrollTo({ y: Math.max(0, stylePanelYRef.current - 12), animated: true });
      } else if (remakeScrollTarget === 'top') {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }
      clearRemakeScrollTarget();
    }, 180);
    return () => clearTimeout(timer);
  }, [focused, remakeScrollTarget, clearRemakeScrollTarget]);

  useEffect(() => {
    if (
      shouldAutoLoadExplore({
        focused,
        dataMode,
        exploreLoaded,
        loadingExplore,
        exploreError,
        templateCount: liveExploreTemplates.length,
      })
    ) {
      void loadLiveExplore();
    }
  }, [
    focused,
    dataMode,
    exploreLoaded,
    loadingExplore,
    exploreError,
    liveExploreTemplates.length,
    loadLiveExplore,
  ]);

  const quote = refVideo
    ? quoteVideoCredits(
        refVideo.durationSec,
        pricingConfig.videoPricePerSecUsd,
        pricingConfig.groupRatio,
      )
    : null;
  const fallbackQuote = quoteVideoCredits(
    10,
    pricingConfig.videoPricePerSecUsd,
    pricingConfig.groupRatio,
  );
  const cost = Math.round(quote?.credits ?? fallbackQuote?.credits ?? 11);
  const canSubmit = Boolean(refVideo && activeIdentity);
  const hasStyleCustomized = hasCustomStyleOverrides(styleOverrides);
  const templateItems = dataMode === 'live' ? liveExploreTemplates : VIDEO_REF_TEMPLATES;

  const activePresets = STYLE_PRESETS[activeStyleDim] ?? [];
  const selectedPresetId = styleOverrides[activeStyleDim];

  const overrideChips = useMemo(() => {
    const list: { dimId: StyleDimensionId; dimLabel: string; presetName: string }[] = [];
    STYLE_DIMS.forEach((d) => {
      const val = styleOverrides[d.id];
      if (val !== 'follow') {
        const preset = STYLE_PRESETS[d.id].find((p) => p.id === val);
        if (preset) {
          list.push({ dimId: d.id, dimLabel: d.label, presetName: preset.name });
        }
      }
    });
    return list;
  }, [styleOverrides]);

  const triggerRefHighlight = () => {
    setHighlightRefCard(true);
    setTimeout(() => setHighlightRefCard(false), 1400);
  };

  const handleApplyTemplate = (tpl: HeroTemplateItem) => {
    if (dataMode === 'live') {
      if (tpl.remoteVideoUrl) {
        const isMov = /\.mov(\?|#|$)/i.test(tpl.remoteVideoUrl);
        setRefVideo({
          uri: tpl.remoteVideoUrl,
          fileName: tpl.title,
          container: isMov ? 'mov' : 'mp4',
          durationSec: tpl.duration,
          rawDurationSec: tpl.duration,
          width: tpl.width ?? 1080,
          height: tpl.height ?? 1920,
          fps: tpl.fps ?? 30,
          cover: tpl.coverAsset,
          sourceKind: 'explore',
        });
        triggerRefHighlight();
        showToast(`已将「${tpl.title}」加入参考视频`, 'success');
        return;
      }
      triggerRefHighlight();
      showToast('Live 模式请从相册选取或通过链接提取真实参考视频', 'info');
      return;
    }
    setRefVideo({
      uri: `mock://${tpl.id}.mp4`,
      fileName: tpl.title,
      container: 'mp4',
      durationSec: tpl.duration,
      rawDurationSec: tpl.duration,
      width: 1080,
      height: 1920,
      fps: 30,
      cover: tpl.coverAsset,
      sourceKind: 'mock',
    });
    triggerRefHighlight();
    showToast(`已将「${tpl.title}」加入参考视频`, 'success');
  };

  const handlePickCustomRefImage = async () => {
    if (customRefImages.length >= 3) {
      showToast('最多添加 3 张自定义参考图', 'info');
      return;
    }
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const meta = await resolveLocalFileMeta({
        uri: asset.uri,
        knownBytes: asset.fileSize,
        knownMime: asset.mimeType,
        fallbackMime: 'image/jpeg',
      });
      if (meta.bytes > 0) {
        const check = validateImageCandidate(meta);
        if (!check.ok) {
          showToast(check.reason || '图片格式或大小不符合要求', 'error');
          return;
        }
      }
      addCustomRefImage({
        id: `custom_${Date.now()}`,
        label: `参考图 ${customRefImages.length + 1}`,
        uri: asset.uri,
        bytes: meta.bytes > 0 ? meta.bytes : asset.fileSize,
        mimeType: meta.mimeType,
      });
    } catch {
      showToast('无法读取相册图片，请重试', 'error');
    }
  };

  const handlePickVideo = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        allowsEditing: false,
        quality: 1,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const container = asset.uri.toLowerCase().endsWith('.mov')
          ? 'mov'
          : asset.uri.toLowerCase().endsWith('.mp4')
            ? 'mp4'
            : 'other';
        const rawSec = Math.max(1, Math.round((asset.duration ?? 10_000) / 1000));
        const width = asset.width ?? 1080;
        const height = asset.height ?? 1920;

        const check = validateVideoCandidate({
          container: container === 'other' && asset.mimeType?.includes('mp4') ? 'mp4' : container,
          durationSec: rawSec,
          width,
          height,
        });
        if (check.status === 'invalid') {
          showToast(check.reason, 'error');
          return;
        }
        if (check.status === 'needs_trim' && dataMode === 'live') {
          showToast('Live 模式请先在系统相册将视频裁剪至 4 至 30 秒', 'error');
          return;
        }

        const clamped = clampTrimDuration(Math.max(MIN_VIDEO_SECONDS, rawSec));
        const videoMetaInfo = await resolveLocalFileMeta({
          uri: asset.uri,
          knownBytes: asset.fileSize,
          knownMime: asset.mimeType,
          fallbackMime: container === 'mov' ? 'video/quicktime' : 'video/mp4',
        });

        setRefVideo({
          uri: asset.uri,
          fileName: asset.fileName ?? '相册参考视频.mp4',
          container: container === 'mov' ? 'mov' : 'mp4',
          durationSec: clamped,
          rawDurationSec: rawSec,
          width,
          height,
          bytes: videoMetaInfo.bytes > 0 ? videoMetaInfo.bytes : asset.fileSize,
          mimeType: videoMetaInfo.mimeType,
          cover: VIDEO_REF_TEMPLATES[0].coverAsset,
        });
        if (rawSec > MAX_VIDEO_SECONDS) {
          setTrimOpen(true);
        } else {
          showToast(`已导入 ${clamped} 秒参考视频`, 'success');
        }
        return;
      }
    } catch {
      // Fallback below when simulator photo library cannot open
    }
    if (dataMode === 'live') {
      showToast('Live 模式请从相册选取或通过链接提取 MP4 / MOV 视频', 'info');
      return;
    }
    const currIdx = DEMO_VIDEOS.findIndex((v) => v.title === refVideo?.fileName);
    const next = DEMO_VIDEOS[(currIdx + 1) % DEMO_VIDEOS.length];
    setRefVideo({
      uri: `mock://demo-${next.title}.mp4`,
      fileName: next.title,
      container: 'mp4',
      durationSec: next.duration,
      rawDurationSec: next.duration,
      width: 1080,
      height: 1920,
      cover: next.coverAsset,
    });
    showToast(`已切换示例视频「${next.title}」`, 'info');
  };

  const handleSubmit = async () => {
    const ok = await submitRemakeGeneration();
    if (ok) {
      router.replace('/works');
    }
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="爆款复刻"
        leftKind="close"
        onLeftPress={() => router.back()}
        showCredits
        onCreditsPress={() => router.push('/recharge')}
      />

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {dataMode === 'live' && templateItems.length === 0 ? (
          <View style={styles.carouselPlaceholderWrap}>
            <View style={styles.carouselPlaceholderCard}>
              {loadingExplore || (!exploreLoaded && !exploreError) ? (
                <>
                  <ActivityIndicator color={COLORS.textSecondary} />
                  <Text style={styles.carouselPlaceholderText}>加载灵感模板</Text>
                </>
              ) : (
                <>
                  <Text style={styles.carouselPlaceholderText}>
                    {exploreError ? '灵感模板加载失败' : '暂无可用灵感模板'}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="重试加载灵感模板"
                    onPress={() => void loadLiveExplore()}
                    style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.headChipText}>重试</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        ) : (
          <ReferenceTemplateCarousel
            items={templateItems}
            active={focused && !pickerOpen}
            onApply={handleApplyTemplate}
          />
        )}

        {/* Active Identity Section */}
        <View style={styles.panelCard}>
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>出镜形象</Text>
            {activeIdentity ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="切换形象"
                onPress={() => setPickerOpen(true)}
                style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
              >
                <Text style={styles.headChipText}>切换形象</Text>
              </Pressable>
            ) : null}
          </View>

          {activeIdentity ? (
            <View style={styles.activeIdentityRow}>
              <Image
                source={activeIdentity.previewAsset}
                style={styles.identityThumb}
                contentFit="cover"
                contentPosition="top"
              />
              <View style={styles.identityMetaCol}>
                <Text style={styles.identityName} numberOfLines={1}>
                  {activeIdentity.name}
                </Text>
                <View style={styles.badgesRow}>
                  {activeIdentity.id === defaultIdentityId ? (
                    <View style={styles.rosePill}>
                      <Text style={styles.rosePillText}>默认</Text>
                    </View>
                  ) : null}
                  <View style={styles.violetPill}>
                    <Text style={styles.violetPillText}>
                      {activeIdentity.has360 ? '360° 锁脸' : '基础锁脸'}
                    </Text>
                  </View>
                  <Text style={styles.panelHint}>
                    {activeIdentity.kind === 'self' ? `${activeIdentity.shotsCount} 视角` : '虚拟分身'}
                  </Text>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.emptyIdentityRow}>
              <Text style={styles.panelHint}>暂无可用出镜形象</Text>
              <InkButton
                label="创建形象"
                onPress={() => {
                  prepareStudio('fresh');
                  router.push('/identity-studio');
                }}
                style={{ minHeight: 38, paddingHorizontal: 14 }}
              />
            </View>
          )}
        </View>

        {/* Reference Video Section */}
        <View style={[styles.panelCard, highlightRefCard && styles.panelCardHighlight]}>
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>参考视频</Text>
            <Text style={styles.panelHint}>支持 4 至 30 秒</Text>
          </View>

          {refVideo ? (
            <View style={styles.videoSlotFilled}>
              <Image
                source={
                  !refCoverFailed && refVideo.cover
                    ? typeof refVideo.cover === 'string'
                      ? { uri: refVideo.cover }
                      : refVideo.cover
                    : VIDEO_REF_TEMPLATES[0].coverAsset
                }
                onError={() => setFailedRefCoverKey(activeRefCoverKey)}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition="top"
              />
              <View style={styles.videoSlotOverlay}>
                <View style={styles.slotRow}>
                  <View style={styles.slotBadges}>
                    {refVideo.sourcePlatformLabel ? (
                      <View style={styles.glassBadge}>
                        <Text style={styles.glassBadgeText}>{refVideo.sourcePlatformLabel}</Text>
                      </View>
                    ) : null}
                    <View style={styles.glassBadge}>
                      <Text style={styles.glassBadgeText}>{refVideo.durationSec}s</Text>
                    </View>
                    <View style={[styles.glassBadge, { maxWidth: 168 }]}>
                      <Text style={styles.glassBadgeText} numberOfLines={1}>
                        {refVideo.fileName}
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="清除参考视频"
                    onPress={() => {
                      setRefVideo(null);
                      setTrimOpen(false);
                    }}
                    style={({ pressed }) => [styles.slotChipBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.slotChipText}>清除</Text>
                  </Pressable>
                </View>

                <View style={styles.slotActionGroup}>
                  {dataMode === 'mock' ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setTrimOpen((o) => !o)}
                      style={({ pressed }) => [styles.slotChipBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.slotChipText}>裁剪时长</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handlePickVideo()}
                    style={({ pressed }) => [styles.slotChipBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.slotChipText}>更换视频</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/extract', params: { from: 'remake' } })}
                    style={({ pressed }) => [styles.slotChipBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.slotChipText}>链接提取</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.videoSlotEmpty}>
              <Upload size={22} color={COLORS.textSecondary} />
              <View style={styles.emptyActionRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handlePickVideo()}
                  style={({ pressed }) => [styles.slotChipBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.slotChipText}>选取视频</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/extract', params: { from: 'remake' } })}
                  style={({ pressed }) => [styles.slotChipBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.slotChipText}>链接提取</Text>
                </Pressable>
              </View>
            </View>
          )}

          {dataMode === 'mock' && refVideo && trimOpen ? (
            <View style={styles.trimRow}>
              {TRIM_OPTIONS.map((sec) => {
                const active = refVideo.durationSec === sec;
                return (
                  <Pressable
                    key={sec}
                    accessibilityRole="button"
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      updateRefVideoDuration(sec);
                    }}
                    style={[styles.trimBtn, active && styles.trimBtnActive]}
                  >
                    <Text style={[styles.trimText, active && styles.trimTextActive]}>{sec}s</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>

        {/* 4-Dimension Modular Style Reference Templates */}
        <View
          onLayout={(e) => {
            stylePanelYRef.current = e.nativeEvent.layout.y;
          }}
          style={styles.panelCard}
        >
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>造型参考</Text>
            {hasStyleCustomized ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="重置原片"
                onPress={resetStyleOverrides}
                style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
              >
                <Text style={styles.headChipText}>重置原片</Text>
              </Pressable>
            ) : null}
          </View>

          <SegmentedTrack<StyleDimensionId>
            value={activeStyleDim}
            onChange={setActiveStyleDim}
            options={STYLE_DIMS.map((d) => ({
              value: d.id,
              label: d.label,
              hasDot: styleOverrides[d.id] !== 'follow',
            }))}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hStrip}
          >
            {activePresets.map((item) => {
              const selected = item.id === selectedPresetId;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    setStyleOverride(activeStyleDim, item.id);
                  }}
                  style={({ pressed }) => [
                    styles.recipeCard,
                    selected && styles.recipeCardSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  {item.id === 'follow' || !item.asset ? (
                    <View style={styles.followBox}>
                      <Film
                        size={24}
                        color={selected ? COLORS.brandRose : COLORS.textSecondary}
                      />
                    </View>
                  ) : (
                    <Image
                      source={item.asset}
                      style={styles.recipeImg}
                      contentFit="cover"
                      contentPosition="top"
                    />
                  )}
                  <Text style={styles.recipeName} numberOfLines={1}>
                    {item.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {overrideChips.length > 0 ? (
            <View style={styles.overrideChipsRow}>
              {overrideChips.map((chip) => (
                <Pressable
                  key={chip.dimId}
                  accessibilityRole="button"
                  accessibilityLabel={`移除${chip.dimLabel} ${chip.presetName}`}
                  onPress={() => setStyleOverride(chip.dimId, 'follow')}
                  style={({ pressed }) => [styles.overrideChip, pressed && styles.pressed]}
                >
                  <Text style={styles.overrideChipText}>
                    {chip.dimLabel} {chip.presetName}
                  </Text>
                  <X size={12} color={COLORS.brandRose} />
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.customRefSection}>
            <View style={styles.panelHead}>
              <Text style={styles.customRefTitle}>自选参考图</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="添加自定义参考图"
                onPress={() => void handlePickCustomRefImage()}
                style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
              >
                <View style={styles.addRefBtnInner}>
                  <Plus size={13} color={COLORS.textPrimary} />
                  <Text style={styles.headChipText}>添加图片 {customRefImages.length}/3</Text>
                </View>
              </Pressable>
            </View>

            {customRefImages.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.hStrip}
              >
                {customRefImages.map((img) => (
                  <View key={img.id} style={styles.customRefCard}>
                    <Image
                      source={img.uri}
                      style={styles.customRefImg}
                      contentFit="cover"
                      contentPosition="top"
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`移除参考图 ${img.label}`}
                      onPress={() => removeCustomRefImage(img.id)}
                      style={styles.customRefRemoveBtn}
                    >
                      <X size={12} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        <InkButton
          label="生成视频"
          trailingLabel={`✦ ${cost}`}
          disabled={!canSubmit}
          loading={submitting}
          onPress={() => void handleSubmit()}
          style={{ flex: 1 }}
        />
      </View>

      {/* Identity Picker Sheet */}
      <BottomSheetModal
        visible={pickerOpen}
        title="选择出镜形象"
        onClose={() => setPickerOpen(false)}
        footer={
          <InkButton
            label="新建形象"
            variant="secondary"
            onPress={() => {
              setPickerOpen(false);
              prepareStudio('fresh');
              router.push('/identity-studio');
            }}
            style={{ flex: 1 }}
          />
        }
      >
        <View style={styles.pickerList}>
          {identities.map((item) => {
            const selected = item.id === activeIdentity?.id;
            const isDef = item.id === defaultIdentityId;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  selectIdentityForRemake(item.id);
                  setPickerOpen(false);
                  showToast(`已切换形象「${item.name}」`, 'success');
                }}
                style={[styles.pickerItem, selected && styles.pickerItemSelected]}
              >
                <Image
                  source={item.previewAsset}
                  style={styles.identityThumb}
                  contentFit="cover"
                  contentPosition="top"
                />
                <View style={styles.identityMetaCol}>
                  <Text style={styles.identityName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <View style={styles.badgesRow}>
                    {isDef ? (
                      <View style={styles.rosePill}>
                        <Text style={styles.rosePillText}>默认</Text>
                      </View>
                    ) : null}
                    <View style={styles.violetPill}>
                      <Text style={styles.violetPillText}>
                        {item.has360 ? '360° 锁脸' : '基础锁脸'}
                      </Text>
                    </View>
                    <Text style={styles.panelHint}>
                      {item.kind === 'self' ? `${item.shotsCount} 视角` : '虚拟分身'}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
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
    gap: 12,
    paddingBottom: 28,
  },
  carouselPlaceholderWrap: {
    alignItems: 'center',
    marginBottom: 2,
  },
  carouselPlaceholderCard: {
    width: 248,
    height: 314,
    borderRadius: RADII.media,
    backgroundColor: '#14161B',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 16,
  },
  carouselPlaceholderText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  panelCard: {
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 10,
  },
  panelCardHighlight: {
    borderColor: COLORS.brandRose,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  panelTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  panelHint: {
    fontSize: 13,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  headChipBtn: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    justifyContent: 'center',
  },
  headChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  activeIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  identityThumb: {
    width: 52,
    height: 66,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceMedia,
  },
  identityMetaCol: {
    flex: 1,
    gap: 6,
  },
  identityName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  rosePill: {
    height: 22,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.brandRoseBg,
    borderWidth: 1,
    borderColor: COLORS.brandRoseBorder,
    justifyContent: 'center',
  },
  rosePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.brandRose,
  },
  violetPill: {
    height: 22,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.brandGlow,
    borderWidth: 1,
    borderColor: COLORS.brandRoseBorder,
    justifyContent: 'center',
  },
  violetPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.brandLight,
  },
  emptyIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  videoSlotFilled: {
    height: 136,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceMedia,
  },
  videoSlotOverlay: {
    flex: 1,
    padding: 10,
    backgroundColor: 'rgba(9, 9, 11, 0.36)',
    justifyContent: 'space-between',
  },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  slotBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  glassBadge: {
    height: 26,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.68)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
  },
  glassBadgeText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  slotActionGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotChipBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(20, 20, 22, 0.88)',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    justifyContent: 'center',
  },
  slotChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  videoSlotEmpty: {
    minHeight: 112,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    backgroundColor: '#0B0D12',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 12,
  },
  emptyActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  trimRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  trimBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
  },
  trimBtnActive: {
    backgroundColor: COLORS.surfaceInk,
    borderColor: 'transparent',
  },
  trimText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  trimTextActive: {
    color: COLORS.textOnInk,
    fontWeight: '600',
  },
  hStrip: {
    gap: 10,
    paddingBottom: 2,
  },
  recipeCard: {
    width: 82,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
  },
  recipeCardSelected: {
    borderColor: COLORS.brandRose,
  },
  followBox: {
    width: 82,
    height: 98,
    backgroundColor: '#1B1B22',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipeImg: {
    width: 82,
    height: 98,
  },
  recipeName: {
    paddingVertical: 6,
    paddingHorizontal: 4,
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  overrideChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  overrideChip: {
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.brandRoseBg,
    borderWidth: 1,
    borderColor: COLORS.brandRoseBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  overrideChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.brandRose,
  },
  customRefSection: {
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    gap: 8,
  },
  customRefTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  addRefBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  customRefCard: {
    width: 68,
    height: 82,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceSoft,
  },
  customRefImg: {
    width: '100%',
    height: '100%',
  },
  customRefRemoveBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceCard,
    flexDirection: 'row',
    alignItems: 'center',
  },
  pickerList: {
    gap: 8,
  },
  pickerItem: {
    padding: 10,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pickerItemSelected: {
    backgroundColor: '#1C1720',
    borderColor: COLORS.brandRose,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
