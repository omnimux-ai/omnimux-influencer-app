import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { ChevronRight, Lock, Plus, Shuffle, Upload, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import {
  canSubmitCharacter,
  rollableCategoryCount,
  totalSelectedCount,
} from '@/domain/influencer/look-ownership';
import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS, quoteVideoCredits } from '@/domain/influencer/pricing';
import {
  isAnimalTier,
  TIER_LIST,
  visibleCategoriesForTier,
} from '@/domain/influencer/taxonomy-data';
import type { CharacterTier } from '@/domain/influencer/types';
import { clampTrimDuration } from '@/native/video-trimmer';
import {
  MOCK_CHARACTER_PRESETS,
  MOCK_MOTION_PRESETS,
  MOCK_VISUAL_STYLES,
  MODE_BANNER_META,
} from '@/services/api/mock-adapter';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

const TIER_THUMB: Record<CharacterTier, number> = {
  normal: MEDIA_ASSETS.preset01 as number,
  freak: MEDIA_ASSETS.preset38 as number,
  total: MEDIA_ASSETS.preset15 as number,
  cats: MEDIA_ASSETS.tierCat as number,
  dogs: MEDIA_ASSETS.tierDog as number,
};

export default function CreateScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const isGuest = useAuthStore((s) => s.isGuest);
  const showToast = useToastStore((s) => s.show);

  const surface = useWorkbenchStore((s) => s.surface);
  const setSurface = useWorkbenchStore((s) => s.setSurface);
  const motionMode = useWorkbenchStore((s) => s.motionMode);
  const setMotionMode = useWorkbenchStore((s) => s.setMotionMode);
  const refVideo = useWorkbenchStore((s) => s.refVideo);
  const setRefVideo = useWorkbenchStore((s) => s.setRefVideo);
  const updateRefVideoDuration = useWorkbenchStore((s) => s.updateRefVideoDuration);
  const refImages = useWorkbenchStore((s) => s.refImages);
  const addRefImage = useWorkbenchStore((s) => s.addRefImage);
  const removeRefImage = useWorkbenchStore((s) => s.removeRefImage);
  const visualStyleId = useWorkbenchStore((s) => s.visualStyleId);
  const setVisualStyleId = useWorkbenchStore((s) => s.setVisualStyleId);
  const promptEnabled = useWorkbenchStore((s) => s.promptEnabled);
  const togglePrompt = useWorkbenchStore((s) => s.togglePrompt);
  const promptText = useWorkbenchStore((s) => s.promptText);
  const setPromptText = useWorkbenchStore((s) => s.setPromptText);
  const appendMention = useWorkbenchStore((s) => s.appendMention);

  const look = useWorkbenchStore((s) => s.look);
  const activeCategoryId = useWorkbenchStore((s) => s.activeCategoryId);
  const setActiveCategoryId = useWorkbenchStore((s) => s.setActiveCategoryId);
  const selectTier = useWorkbenchStore((s) => s.selectTier);
  const pickCharacterOption = useWorkbenchStore((s) => s.pickCharacterOption);
  const setCharacterStyleRef = useWorkbenchStore((s) => s.setCharacterStyleRef);
  const resetCharacterFeatures = useWorkbenchStore((s) => s.resetCharacterFeatures);
  const rollCharacterFeatures = useWorkbenchStore((s) => s.rollCharacterFeatures);
  const submitting = useWorkbenchStore((s) => s.submitting);
  const submitCurrentGeneration = useWorkbenchStore((s) => s.submitCurrentGeneration);

  const [trimSheetOpen, setTrimSheetOpen] = useState(false);
  const [trimDraftSec, setTrimDraftSec] = useState(10);
  const [styleSheetOpen, setStyleSheetOpen] = useState(false);
  const [imagePickerSheetOpen, setImagePickerSheetOpen] = useState(false);

  const visibleCats = useMemo(() => visibleCategoriesForTier(look.tier), [look.tier]);
  const activeCat = visibleCats.find((c) => c.id === activeCategoryId) ?? visibleCats[0];
  const selectedTotal = totalSelectedCount(look.selection);
  const rollableCount = rollableCategoryCount(look);

  const currentStyle = MOCK_VISUAL_STYLES.find((s) => s.id === visualStyleId) ?? MOCK_VISUAL_STYLES[0];
  const banner = MODE_BANNER_META[motionMode];

  const videoQuote = refVideo ? quoteVideoCredits(refVideo.durationSec, 0.35, 1) : null;
  const canGenerate =
    surface === 'video' ? Boolean(refVideo && refImages.length > 0) : canSubmitCharacter(look);

  const pickVideoFromLibrary = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      allowsEditing: false,
      quality: 1,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const rawSec = Math.max(MIN_VIDEO_SECONDS, Math.round((asset.duration ?? 10_000) / 1000));
    const clamped = clampTrimDuration(rawSec);
    setRefVideo({
      uri: asset.uri,
      fileName: asset.fileName ?? '相册导入视频.mp4',
      container: asset.uri.toLowerCase().endsWith('.mov') ? 'mov' : 'mp4',
      durationSec: clamped,
      rawDurationSec: rawSec,
      width: asset.width ?? 1080,
      height: asset.height ?? 1920,
      cover: MEDIA_ASSETS.motionSelfie as number,
    });
    if (rawSec > MAX_VIDEO_SECONDS) {
      setTrimDraftSec(clamped);
      setTrimSheetOpen(true);
    } else {
      showToast(`已导入 ${clamped} 秒参考视频`, 'success');
    }
  };

  const pickImagesFromLibrary = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 10 - refImages.length,
      quality: 0.9,
    });
    if (result.canceled) return;
    for (const asset of result.assets) {
      addRefImage({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: asset.fileName ?? '相册图片',
        uri: asset.uri,
        bytes: asset.fileSize,
        mimeType: asset.mimeType ?? 'image/jpeg',
      });
    }
    setImagePickerSheetOpen(false);
  };

  const handleGenerate = async () => {
    const ok = await submitCurrentGeneration();
    if (ok) {
      router.push('/(tabs)/works');
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.topBar}>
        <SegmentedTrack
          value={surface}
          onChange={setSurface}
          options={[
            { value: 'video', label: '动态视频' },
            { value: 'character', label: '角色设计' },
          ]}
        />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {surface === 'video' ? (
          <>
            <View style={styles.bannerCard}>
              <Image source={banner.banner} style={StyleSheet.absoluteFill} contentFit="cover" />
              <View style={styles.bannerScrim}>
                <Text style={styles.bannerTitle}>{banner.title}</Text>
                <Text style={styles.bannerSub}>{banner.subtitle}</Text>
              </View>
            </View>

            <SegmentedTrack
              value={motionMode}
              onChange={setMotionMode}
              options={[
                { value: 'motion', label: '动作迁移' },
                { value: 'replace', label: '主体替换' },
                { value: 'recreate', label: '爆款复刻' },
              ]}
            />

            <View style={styles.panelCard}>
              <View style={styles.panelHead}>
                <Text style={styles.panelTitle}>参考视频</Text>
                <Text style={styles.panelHint}>支持 4 至 30 秒</Text>
              </View>
              {refVideo ? (
                <View style={styles.filledSlot}>
                  <Image
                    source={refVideo.cover ?? (MEDIA_ASSETS.motionUmbrella as number)}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                  <View style={styles.slotOverlay}>
                    <View style={styles.slotTop}>
                      <View style={styles.slotBadge}>
                        <Text style={styles.slotBadgeText}>{refVideo.durationSec}s</Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="清除参考视频"
                        onPress={() => setRefVideo(null)}
                        style={styles.slotActionChip}
                      >
                        <Text style={styles.slotActionText}>清除</Text>
                      </Pressable>
                    </View>
                    <View style={styles.slotBottom}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setTrimDraftSec(refVideo.durationSec);
                          setTrimSheetOpen(true);
                        }}
                        style={styles.slotActionChip}
                      >
                        <Text style={styles.slotActionText}>裁剪时长</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void pickVideoFromLibrary()}
                        style={styles.slotActionChip}
                      >
                        <Text style={styles.slotActionText}>更换视频</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void pickVideoFromLibrary()}
                  style={styles.emptySlot}
                >
                  <Upload size={22} color={COLORS.textSecondary} />
                  <Text style={styles.emptySlotTitle}>从相册选取视频</Text>
                  <Text style={styles.panelHint}>支持 MP4 / MOV 格式</Text>
                </Pressable>
              )}
            </View>

            <View style={styles.panelCard}>
              <View style={styles.panelHead}>
                <Text style={styles.panelTitle}>参考图片</Text>
                <Text style={styles.panelHint}>{refImages.length} / 10</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.refStrip}>
                {refImages.map((img, idx) => (
                  <View key={img.id} style={styles.refThumbWrap}>
                    <Image
                      source={img.localAsset ?? img.uri}
                      style={styles.refThumb}
                      contentFit="cover"
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`移除参考图 ${idx + 1}`}
                      onPress={() => removeRefImage(img.id)}
                      style={styles.refRemove}
                    >
                      <X size={12} color={COLORS.textPrimary} />
                    </Pressable>
                  </View>
                ))}
                {refImages.length < 10 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="添加参考图片"
                    onPress={() => setImagePickerSheetOpen(true)}
                    style={styles.refAddBtn}
                  >
                    <Plus size={18} color={COLORS.textSecondary} />
                    <Text style={styles.refAddText}>添加</Text>
                  </Pressable>
                ) : null}
              </ScrollView>
            </View>

            {motionMode !== 'recreate' ? (
              <View style={styles.panelCard}>
                <Text style={styles.panelTitle}>画面风格</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setStyleSheetOpen(true)}
                  style={styles.styleRow}
                >
                  <View style={styles.styleRowLeft}>
                    <Image source={currentStyle.thumb} style={styles.styleMiniThumb} contentFit="cover" />
                    <Text style={styles.styleLabel}>{currentStyle.label}</Text>
                  </View>
                  <ChevronRight size={18} color={COLORS.textSecondary} />
                </Pressable>
              </View>
            ) : null}

            <View style={styles.panelCard}>
              <View style={styles.panelHead}>
                <Text style={styles.panelTitle}>提示词</Text>
                <Switch
                  value={promptEnabled}
                  onValueChange={togglePrompt}
                  trackColor={{ false: COLORS.surfaceSoft, true: COLORS.brand }}
                  thumbColor={COLORS.textPrimary}
                />
              </View>
              {promptEnabled ? (
                <View style={{ gap: 8 }}>
                  <View style={styles.mentionRow}>
                    {motionMode !== 'recreate' && refVideo ? (
                      <Pressable onPress={() => appendMention('@参考视频')} style={styles.mentionChip}>
                        <Text style={styles.mentionText}>@参考视频</Text>
                      </Pressable>
                    ) : null}
                    {refImages.map((img, i) => (
                      <Pressable
                        key={img.id}
                        onPress={() => appendMention(`@图${i + 1}`)}
                        style={styles.mentionChip}
                      >
                        <Text style={styles.mentionText}>@图{i + 1}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput
                    multiline
                    value={promptText}
                    onChangeText={setPromptText}
                    placeholder={banner.promptPlaceholder}
                    placeholderTextColor={COLORS.textMuted}
                    style={styles.promptInput}
                  />
                </View>
              ) : null}
            </View>
          </>
        ) : (
          <>
            <View style={styles.panelCard}>
              <View style={styles.panelHead}>
                <Text style={styles.panelTitle}>风格参考图</Text>
                <Text style={styles.panelHint}>选填</Text>
              </View>
              {look.styleReferenceUrl ? (
                <View style={styles.styleRow}>
                  <Text style={styles.styleLabel} numberOfLines={1}>
                    已添加风格参考图
                  </Text>
                  <InkButton
                    label="移除"
                    variant="secondary"
                    onPress={() => setCharacterStyleRef(undefined)}
                    style={{ minHeight: 36, paddingHorizontal: 12 }}
                  />
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setCharacterStyleRef('mock://style-ref.webp')}
                  style={styles.styleRow}
                >
                  <Text style={styles.panelHint}>添加风格参考图</Text>
                  <Text style={{ fontSize: 12, color: COLORS.brandLight }}>示例导入</Text>
                </Pressable>
              )}
            </View>

            <View style={styles.panelCard}>
              <Text style={styles.panelTitle}>角色类型</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tierStrip}>
                {TIER_LIST.map((tier) => {
                  const active = look.tier === tier.id;
                  return (
                    <Pressable
                      key={tier.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => selectTier(tier.id)}
                      style={[styles.tierCard, active && styles.tierCardActive]}
                    >
                      <Image source={TIER_THUMB[tier.id]} style={styles.tierThumb} contentFit="cover" />
                      <Text style={styles.tierLabel}>{tier.label}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.panelCard}>
              <View style={styles.panelHead}>
                <Text style={styles.panelTitle}>外貌特征</Text>
                <Text style={styles.panelHint}>点选自动锁定</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catStrip}>
                {visibleCats.map((cat) => {
                  const active = cat.id === activeCat?.id;
                  const locked = (look.locks[cat.id]?.length ?? 0) > 0;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setActiveCategoryId(cat.id)}
                      style={[styles.catPill, active && styles.catPillActive]}
                    >
                      <Text style={[styles.catPillText, active && styles.catPillTextActive]}>
                        {cat.label}
                      </Text>
                      {locked ? <View style={styles.lockDot} /> : null}
                    </Pressable>
                  );
                })}
              </ScrollView>

              {activeCat ? (
                <View style={styles.optGrid}>
                  {activeCat.options.map((opt) => {
                    const selected = (look.selection[activeCat.id] ?? []).includes(opt.id);
                    const locked = (look.locks[activeCat.id] ?? []).includes(opt.id);
                    return (
                      <Pressable
                        key={opt.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => pickCharacterOption(activeCat.id, opt.id)}
                        style={[styles.optTile, selected && styles.optTileSelected]}
                      >
                        {locked ? (
                          <View style={styles.optLockBadge}>
                            <Lock size={10} color={COLORS.textPrimary} />
                          </View>
                        ) : null}
                        {opt.swatch ? (
                          <View style={[styles.swatch, { backgroundColor: opt.swatch }]} />
                        ) : null}
                        <Text style={styles.optName}>{opt.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          </>
        )}
      </ScrollView>

      <View style={styles.footer}>
        {surface === 'character' ? (
          <View style={styles.summaryRow}>
            <Text style={styles.panelHint}>
              {isAnimalTier(look.tier) ? '宠物角色可直接生成' : `已选 ${selectedTotal} 项特征`}
            </Text>
            <Pressable onPress={resetCharacterFeatures} style={styles.resetPill}>
              <Text style={styles.resetText}>重置特征</Text>
            </Pressable>
          </View>
        ) : null}
        <View style={styles.ctaRow}>
          {surface === 'character' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="随机未锁定特征"
              disabled={rollableCount === 0}
              onPress={rollCharacterFeatures}
              style={[styles.diceBtn, rollableCount === 0 && { opacity: 0.4 }]}
            >
              <Shuffle size={18} color={COLORS.textPrimary} />
            </Pressable>
          ) : null}
          <InkButton
            label={isGuest ? '登录并生成' : surface === 'video' ? '生成视频' : '生成角色'}
            trailingLabel={
              !isGuest
                ? surface === 'video'
                  ? videoQuote
                    ? `✦ ${Math.round(videoQuote.credits)}`
                    : undefined
                  : '✦ 4'
                : undefined
            }
            disabled={!isGuest && !canGenerate}
            loading={submitting}
            onPress={() => void handleGenerate()}
            style={{ flex: 1 }}
          />
        </View>
      </View>

      {/* Duration Trim Sheet */}
      <BottomSheetModal
        visible={trimSheetOpen}
        title="裁剪参考视频"
        onClose={() => setTrimSheetOpen(false)}
        footer={
          <>
            <InkButton label="取消" variant="secondary" onPress={() => setTrimSheetOpen(false)} style={{ flex: 1 }} />
            <InkButton
              label="确认裁剪"
              onPress={() => {
                updateRefVideoDuration(trimDraftSec);
                setTrimSheetOpen(false);
                showToast(`已裁剪为 ${trimDraftSec}s`, 'success');
              }}
              style={{ flex: 1 }}
            />
          </>
        }
      >
        <View style={styles.trimCard}>
          <Text style={styles.trimTitle}>选取时长 {trimDraftSec}s</Text>
          <View style={styles.trimBtns}>
            {[4, 10, 15, 20, 30].map((sec) => (
              <Pressable
                key={sec}
                onPress={() => setTrimDraftSec(sec)}
                style={[styles.trimPresetBtn, trimDraftSec === sec && styles.trimPresetActive]}
              >
                <Text style={[styles.trimPresetText, trimDraftSec === sec && { color: COLORS.textOnInk }]}>
                  {sec}s
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.panelHint}>
            支持 4 至 30 秒，预估消耗 {Math.round(trimDraftSec * 3.5)} 积分
          </Text>
        </View>
      </BottomSheetModal>

      {/* Visual Style Sheet */}
      <BottomSheetModal
        visible={styleSheetOpen}
        title="选择画面风格"
        onClose={() => setStyleSheetOpen(false)}
      >
        <View style={styles.styleGrid}>
          {MOCK_VISUAL_STYLES.map((st) => {
            const active = st.id === visualStyleId;
            return (
              <Pressable
                key={st.id}
                onPress={() => {
                  setVisualStyleId(st.id);
                  setStyleSheetOpen(false);
                }}
                style={[styles.styleGridCard, active && { borderColor: COLORS.brand, borderWidth: 2 }]}
              >
                <Image source={st.thumb} style={StyleSheet.absoluteFill} contentFit="cover" />
                <View style={styles.styleGridOverlay}>
                  <Text style={styles.styleGridLabel}>{st.label}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </BottomSheetModal>

      {/* Reference Image Source Sheet */}
      <BottomSheetModal
        visible={imagePickerSheetOpen}
        title="添加参考图片"
        onClose={() => setImagePickerSheetOpen(false)}
        footer={
          <InkButton label="从系统相册选取" onPress={() => void pickImagesFromLibrary()} style={{ flex: 1 }} />
        }
      >
        <View style={styles.styleGrid}>
          {MOCK_CHARACTER_PRESETS.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => {
                addRefImage({
                  id: `preset-ref-${p.id}`,
                  label: p.name,
                  uri: `mock://${p.id}.webp`,
                  localAsset: p.previewAsset,
                });
                setImagePickerSheetOpen(false);
              }}
              style={styles.styleGridCard}
            >
              <Image source={p.previewAsset} style={StyleSheet.absoluteFill} contentFit="cover" />
              <View style={styles.styleGridOverlay}>
                <Text style={styles.styleGridLabel}>{p.name}</Text>
              </View>
            </Pressable>
          ))}
          {MOCK_MOTION_PRESETS.slice(0, 2).map((m) => (
            <Pressable
              key={m.id}
              onPress={() => {
                addRefImage({
                  id: `prod-ref-${m.id}`,
                  label: m.title,
                  uri: `mock://${m.id}.webp`,
                  localAsset: m.coverAsset,
                });
                setImagePickerSheetOpen(false);
              }}
              style={styles.styleGridCard}
            >
              <Image source={m.coverAsset} style={StyleSheet.absoluteFill} contentFit="cover" />
              <View style={styles.styleGridOverlay}>
                <Text style={styles.styleGridLabel}>{m.title}</Text>
              </View>
            </Pressable>
          ))}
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
  topBar: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 12,
  },
  bannerCard: {
    height: 92,
    borderRadius: RADII.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceMedia,
  },
  bannerScrim: {
    flex: 1,
    paddingHorizontal: 14,
    justifyContent: 'center',
    backgroundColor: 'rgba(9, 9, 11, 0.65)',
    gap: 4,
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  bannerSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  panelCard: {
    backgroundColor: COLORS.surfaceCard,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: 12,
    gap: 10,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panelTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  panelHint: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  emptySlot: {
    minHeight: 112,
    borderRadius: RADII.media,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceMedia,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptySlotTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  filledSlot: {
    height: 136,
    borderRadius: RADII.media,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  slotOverlay: {
    flex: 1,
    padding: 8,
    justifyContent: 'space-between',
    backgroundColor: 'rgba(9, 9, 11, 0.35)',
  },
  slotTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  slotBottom: {
    flexDirection: 'row',
    gap: 8,
  },
  slotBadge: {
    height: 24,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
    justifyContent: 'center',
  },
  slotBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  slotActionChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(20, 20, 22, 0.86)',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    justifyContent: 'center',
  },
  slotActionText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  refStrip: {
    gap: 10,
    paddingVertical: 4,
  },
  refThumbWrap: {
    width: 68,
    height: 68,
  },
  refThumb: {
    width: 68,
    height: 68,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  refRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refAddBtn: {
    width: 68,
    height: 68,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  refAddText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  styleRow: {
    minHeight: 50,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  styleRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  styleMiniThumb: {
    width: 34,
    height: 34,
    borderRadius: RADII.chip,
  },
  styleLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  mentionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  mentionChip: {
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
  },
  mentionText: {
    fontSize: 12,
    color: COLORS.brandLight,
  },
  promptInput: {
    minHeight: 84,
    borderRadius: 12,
    padding: 12,
    backgroundColor: COLORS.bgApp,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    color: COLORS.textPrimary,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  tierStrip: {
    gap: 8,
  },
  tierCard: {
    width: 78,
    minHeight: 86,
    padding: 6,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  tierCardActive: {
    borderColor: COLORS.brand,
    backgroundColor: COLORS.brandGlow,
  },
  tierThumb: {
    width: 48,
    height: 48,
    borderRadius: RADII.chip,
  },
  tierLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  catStrip: {
    gap: 6,
  },
  catPill: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  catPillActive: {
    backgroundColor: COLORS.surfaceInk,
    borderColor: COLORS.surfaceInk,
  },
  catPillText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  catPillTextActive: {
    color: COLORS.textOnInk,
    fontWeight: '600',
  },
  lockDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.brand,
  },
  optGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optTile: {
    width: '31.5%',
    minHeight: 78,
    padding: 8,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  optTileSelected: {
    borderColor: COLORS.brand,
    backgroundColor: COLORS.brandGlow,
  },
  optLockBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: {
    width: 52,
    height: 28,
    borderRadius: RADII.chip,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  optName: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceCard,
    gap: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resetPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  resetText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  ctaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  diceBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trimCard: {
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 12,
  },
  trimTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  trimBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  trimPresetBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: RADII.chip,
    backgroundColor: COLORS.bgApp,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trimPresetActive: {
    backgroundColor: COLORS.surfaceInk,
    borderColor: COLORS.surfaceInk,
  },
  trimPresetText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  styleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  styleGridCard: {
    width: '48.5%',
    aspectRatio: 1,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  styleGridOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  styleGridLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});
