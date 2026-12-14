import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useIsFocused, useRouter } from 'expo-router';
import { Camera } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import { quoteCharacterCredits } from '@/domain/influencer/pricing';
import type { IdentityShots, PolishLevel, ShotSlotId } from '@/domain/influencer/types';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { POLISH_MODES, SHOT_SLOTS, STUDIO_MAKEUPS } from '@/services/api/starmiro-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII } from '@/theme/tokens';

function ShotGuideSvg(props: { slotId: ShotSlotId; size?: number; color?: string }) {
  const size = props.size ?? 54;
  const color = props.color ?? 'rgba(255, 255, 255, 0.44)';
  if (props.slotId === 'front') {
    return (
      <Svg width={size} height={size * 1.15} viewBox="0 0 80 100">
        <Ellipse cx="40" cy="48" rx="24" ry="31" fill="none" stroke={color} strokeWidth={2} strokeDasharray="5 4" />
        <Path d="M18 90c4-11 14-15 22-15s18 4 22 15" fill="none" stroke={color} strokeWidth={1.8} strokeDasharray="4 4" strokeLinecap="round" />
      </Svg>
    );
  }
  if (props.slotId === 'half') {
    return (
      <Svg width={size} height={size * 1.15} viewBox="0 0 80 100">
        <Circle cx="40" cy="30" r="14" fill="none" stroke={color} strokeWidth={2} strokeDasharray="5 4" />
        <Path d="M14 92c3-24 12-34 26-34s23 10 26 34" fill="none" stroke={color} strokeWidth={2} strokeDasharray="5 4" strokeLinecap="round" />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size * 1.15} viewBox="0 0 80 100">
      <Circle cx="40" cy="16" r="9" fill="none" stroke={color} strokeWidth={1.9} strokeDasharray="4 3" />
      <Path d="M27 32c0-4 6-6 13-6s13 2 13 6l3 24-7 2 2 34H29l2-34-7-2 3-24Z" fill="none" stroke={color} strokeWidth={1.9} strokeDasharray="4 3" strokeLinejoin="round" />
    </Svg>
  );
}

export default function IdentityStudioModalScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const focused = useIsFocused();
  const showToast = useToastStore((s) => s.show);

  const dataMode = useAuthStore((s) => s.dataMode);
  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const studioEntryMode = useWorkbenchStore((s) => s.studioEntryMode);
  const pricingConfig = useWorkbenchStore((s) => s.pricingConfig);
  const gatewayCapabilities = useWorkbenchStore((s) => s.gatewayCapabilities);
  const submitting = useWorkbenchStore((s) => s.submitting);
  const saveNewIdentity = useWorkbenchStore((s) => s.saveNewIdentity);

  const prefillIdentity = useMemo(() => {
    if (studioEntryMode !== 'prefill') return null;
    return identities.find((x) => x.id === defaultIdentityId) ?? identities[0] ?? null;
  }, [studioEntryMode, identities, defaultIdentityId]);

  const [shots, setShots] = useState<IdentityShots>(() => {
    if (studioEntryMode !== 'prefill') return {};
    if (prefillIdentity?.shots?.front) {
      return { ...prefillIdentity.shots };
    }
    if (dataMode === 'live') return {};
    return {
      front: MEDIA_ASSETS.starmiroModelBase as number,
      half: MEDIA_ASSETS.starmiroHomeKnit as number,
      full: MEDIA_ASSETS.starmiroStreetOotd as number,
    };
  });
  const [shotMeta, setShotMeta] = useState<
    Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>>
  >({});
  const [polishLevel, setPolishLevel] = useState<PolishLevel>(
    () => (studioEntryMode === 'prefill' ? (prefillIdentity?.polishLevel ?? 'studio') : 'studio'),
  );
  const [makeupId, setMakeupId] = useState<string>(
    () => (studioEntryMode === 'prefill' ? (prefillIdentity?.makeupId ?? 'knit') : 'knit'),
  );
  const [compareRaw, setCompareRaw] = useState(false);
  const [enable360, setEnable360] = useState(true);
  const [setAsDefault, setSetAsDefault] = useState(true);
  const [nameInput, setNameInput] = useState<string>(
    () => (studioEntryMode === 'prefill' ? (prefillIdentity ? `${prefillIdentity.name}微调` : '开播新妆造') : '纯欲开播妆'),
  );
  const [nameTouched, setNameTouched] = useState(false);
  const [captureSlotId, setCaptureSlotId] = useState<ShotSlotId | null>(null);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const polishPanelYRef = useRef(0);

  useEffect(() => {
    if (!focused || studioEntryMode !== 'prefill') return;
    const timer = setTimeout(() => {
      if (polishPanelYRef.current > 0) {
        scrollRef.current?.scrollTo({ y: Math.max(0, polishPanelYRef.current - 12), animated: true });
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [focused, studioEntryMode]);

  const allShotsFilled = useMemo(
    () => SHOT_SLOTS.every((s) => Boolean(shots[s.id])),
    [shots],
  );
  const activePolish = useMemo(
    () => POLISH_MODES.find((p) => p.value === polishLevel) ?? POLISH_MODES[1],
    [polishLevel],
  );
  const activeMakeup = useMemo(
    () => STUDIO_MAKEUPS.find((m) => m.id === makeupId) ?? STUDIO_MAKEUPS[0],
    [makeupId],
  );
  const activeCaptureSlot = useMemo(
    () => SHOT_SLOTS.find((s) => s.id === captureSlotId) ?? null,
    [captureSlotId],
  );

  const toggleDemoShots = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    if (dataMode === 'live') {
      showToast('Live 模式请拍摄或从相册选取本人照片', 'info');
      return;
    }
    if (allShotsFilled) {
      setShots({});
      setShotMeta({});
    } else {
      const filled: IdentityShots = {};
      SHOT_SLOTS.forEach((s) => {
        filled[s.id] = s.demoAsset;
      });
      setShots(filled);
      setShotMeta({});
    }
  };

  const applyPickedPhotoAsset = async (
    slotId: ShotSlotId,
    asset: { uri: string; fileSize?: number; mimeType?: string },
    successText: string,
  ) => {
    const slotMetaInfo = await resolveLocalFileMeta({
      uri: asset.uri,
      knownBytes: asset.fileSize,
      knownMime: asset.mimeType,
      fallbackMime: 'image/jpeg',
    });
    if (slotMetaInfo.bytes > 0) {
      const check = validateImageCandidate(slotMetaInfo);
      if (!check.ok) {
        showToast(check.reason || '图片格式或大小不符合要求', 'error');
        return;
      }
    }
    setShots((prev) => ({ ...prev, [slotId]: asset.uri }));
    setShotMeta((prev) => ({
      ...prev,
      [slotId]: {
        bytes: slotMetaInfo.bytes > 0 ? slotMetaInfo.bytes : asset.fileSize,
        mimeType: slotMetaInfo.mimeType,
      },
    }));
    setCaptureSlotId(null);
    showToast(successText, 'success');
  };

  const handleAlbumPick = async (slotId: ShotSlotId) => {
    const slotMeta = SHOT_SLOTS.find((s) => s.id === slotId) ?? SHOT_SLOTS[0];
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
      });
      if (!res.canceled && res.assets[0]) {
        await applyPickedPhotoAsset(slotId, res.assets[0], `已选取${slotMeta.label}照`);
        return;
      }
    } catch {
      // Fallback to demo asset when native picker unavailable
    }
    if (dataMode === 'live') {
      showToast('Live 模式请在系统相册选取真实照片', 'info');
      return;
    }
    setShots((prev) => ({ ...prev, [slotId]: slotMeta.demoAsset }));
    setCaptureSlotId(null);
    showToast(`已选取${slotMeta.label}示例照`, 'info');
  };

  const handleCameraShot = async (slotId: ShotSlotId) => {
    const slotMeta = SHOT_SLOTS.find((s) => s.id === slotId) ?? SHOT_SLOTS[0];
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.granted) {
        const res = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.9,
        });
        if (!res.canceled && res.assets[0]) {
          await applyPickedPhotoAsset(slotId, res.assets[0], `已拍摄${slotMeta.label}照`);
          return;
        }
      }
    } catch {
      // Simulator or missing hardware camera fallback
    }
    if (dataMode === 'live') {
      showToast('相机不可用，请在真机拍照或改用相册选取', 'error');
      return;
    }
    setShots((prev) => ({ ...prev, [slotId]: slotMeta.demoAsset }));
    setCaptureSlotId(null);
    showToast(`已拍摄${slotMeta.label}照`, 'success');
  };

  const cloud360Available =
    dataMode === 'mock' ||
    (gatewayCapabilities.characterAvailable !== false &&
      gatewayCapabilities.referenceImageAvailable !== false &&
      gatewayCapabilities.multiviewAvailable !== false);
  const effectiveEnable360 = cloud360Available && enable360;

  const handleSave = async () => {
    const ok = await saveNewIdentity({
      name: nameInput,
      shots,
      shotMeta,
      polishLevel,
      makeupId,
      enable360: effectiveEnable360,
      setAsDefault,
    });
    if (ok) {
      router.replace('/identities');
    }
  };

  const unitCharCredits = Math.round(
    quoteCharacterCredits(pricingConfig.characterUnitPriceUsd, pricingConfig.groupRatio)?.credits ?? 4,
  );
  const cost = effectiveEnable360 ? unitCharCredits : 0;
  const previewSource = compareRaw
    ? shots.front
    : makeupId === 'raw'
      ? shots.front
      : activeMakeup.asset;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}
    >
      <OverlayHeader
        title="形象设计"
        leftKind="close"
        onLeftPress={() => router.back()}
        showCredits
        onCreditsPress={() => router.push('/recharge')}
      />

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Step 1: Capture Own Photos */}
        <View style={styles.panelCard}>
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>采集照片</Text>
            <Pressable
              accessibilityRole="button"
              onPress={toggleDemoShots}
              style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
            >
              <Text style={styles.headChipText}>{allShotsFilled ? '清空照片' : '示例照片'}</Text>
            </Pressable>
          </View>

          <View style={styles.captureGrid}>
            {SHOT_SLOTS.map((slot) => {
              const filledVal = shots[slot.id];
              const isFilled = Boolean(filledVal);
              const isReq = slot.id === 'front';
              return (
                <Pressable
                  key={slot.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${isFilled ? '重拍' : '采集'}${slot.label}`}
                  onPress={() => setCaptureSlotId(slot.id)}
                  style={({ pressed }) => [
                    styles.shotSlot,
                    isFilled && styles.shotSlotFilled,
                    pressed && styles.pressed,
                  ]}
                >
                  {isFilled && filledVal ? (
                    <Image
                      source={filledVal}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      contentPosition="top"
                    />
                  ) : (
                    <View style={styles.shotGuideCenter}>
                      <ShotGuideSvg slotId={slot.id} size={42} />
                      <Text style={styles.shotSlotTitle}>{slot.label}</Text>
                    </View>
                  )}

                  <View
                    style={[
                      styles.shotTagPill,
                      isReq && !isFilled && styles.shotTagPillRequired,
                    ]}
                  >
                    <Text
                      style={[
                        styles.shotTagText,
                        isReq && !isFilled && { color: COLORS.brandRose },
                      ]}
                    >
                      {slot.tag}
                    </Text>
                  </View>

                  {isFilled ? (
                    <View style={styles.shotFilledFooter}>
                      <Text style={styles.shotFilledText}>{slot.label}</Text>
                      <Text style={styles.shotFilledText}>重拍</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Step 2: Retouch & Makeup Styling */}
        <View
          onLayout={(e) => {
            polishPanelYRef.current = e.nativeEvent.layout.y;
          }}
          style={styles.panelCard}
        >
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>精修妆造</Text>
            <Text style={styles.panelHint}>{activePolish.label}</Text>
          </View>

          <View style={styles.previewBox}>
            {shots.front && previewSource ? (
              <>
                <Image
                  source={previewSource}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  contentPosition="top"
                />
                {!compareRaw && polishLevel === 'porcelain' ? (
                  <View pointerEvents="none" style={styles.porcelainTint} />
                ) : null}
                <View style={styles.previewBadgeTopLeft}>
                  <Text style={styles.previewBadgeText}>
                    {compareRaw ? '原始照片' : `精修效果 ${activePolish.label}`}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setCompareRaw((v) => !v)}
                  style={({ pressed }) => [
                    styles.compareBtn,
                    compareRaw && styles.compareBtnActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.compareBtnText, compareRaw && styles.compareBtnTextActive]}>
                    对比原图
                  </Text>
                </Pressable>
              </>
            ) : (
              <View style={styles.previewEmpty}>
                <Camera size={28} color={COLORS.textMuted} />
                <Text style={styles.panelHint}>请先采集正脸照片</Text>
              </View>
            )}
          </View>

          <SegmentedTrack<PolishLevel>
            value={polishLevel}
            onChange={(next) => {
              setPolishLevel(next);
              setCompareRaw(false);
            }}
            options={POLISH_MODES}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hStrip}
          >
            {STUDIO_MAKEUPS.map((m) => {
              const selected = m.id === makeupId;
              return (
                <Pressable
                  key={m.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    setMakeupId(m.id);
                    setCompareRaw(false);
                    if (!nameTouched) {
                      setNameInput(m.suggestName);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.makeupCard,
                    selected && styles.makeupCardSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <Image
                    source={m.asset}
                    style={styles.makeupImg}
                    contentFit="cover"
                    contentPosition="top"
                  />
                  <Text style={styles.makeupName} numberOfLines={1}>
                    {m.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={[styles.panelHead, { paddingTop: 4 }]}>
            <View style={styles.lockTitleRow}>
              <Text style={styles.panelTitle}>360° 锁脸定妆</Text>
              <View style={styles.rosePill}>
                <Text style={styles.rosePillText}>
                  {cloud360Available ? `✦ ${unitCharCredits}` : '暂不可用'}
                </Text>
              </View>
            </View>
            <Switch
              accessibilityLabel="360° 锁脸定妆"
              value={effectiveEnable360}
              disabled={!cloud360Available}
              onValueChange={setEnable360}
              trackColor={{ false: '#2B2B33', true: COLORS.brand }}
              thumbColor="#FFFFFF"
            />
          </View>

          {effectiveEnable360 ? (
            <View style={styles.multiviewBox}>
              <Image
                source={MEDIA_ASSETS.starmiroMultiview360 as number}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
              />
            </View>
          ) : null}
        </View>

        {/* Step 3: Name & Default Identity */}
        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>形象名称</Text>
          <TextInput
            value={nameInput}
            onChangeText={(txt) => {
              setNameTouched(true);
              setNameInput(txt);
            }}
            maxLength={16}
            placeholder="输入形象名称"
            placeholderTextColor={COLORS.textMuted}
            style={styles.textInput}
          />
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>设为默认形象</Text>
            <Switch
              accessibilityLabel="设为默认形象"
              value={setAsDefault}
              onValueChange={setSetAsDefault}
              trackColor={{ false: '#2B2B33', true: COLORS.brand }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        <InkButton
          label="存入形象库"
          trailingLabel={cost > 0 ? `✦ ${cost}` : '免费'}
          disabled={!shots.front}
          loading={submitting}
          onPress={() => void handleSave()}
          style={{ flex: 1 }}
        />
      </View>

      {/* Viewfinder Capture Sheet */}
      <BottomSheetModal
        visible={activeCaptureSlot !== null}
        title={activeCaptureSlot ? `拍摄${activeCaptureSlot.label}` : ''}
        onClose={() => setCaptureSlotId(null)}
        footer={
          activeCaptureSlot ? (
            <>
              <InkButton
                label="相册选取"
                variant="secondary"
                onPress={() => void handleAlbumPick(activeCaptureSlot.id)}
                style={{ flex: 1 }}
              />
              <InkButton
                label="立即拍照"
                onPress={() => void handleCameraShot(activeCaptureSlot.id)}
                style={{ flex: 1 }}
              />
            </>
          ) : undefined
        }
      >
        {activeCaptureSlot ? (
          <View style={styles.viewfinderBox}>
            <Image
              source={activeCaptureSlot.demoAsset}
              style={[StyleSheet.absoluteFill, { opacity: 0.42 }]}
              contentFit="cover"
              contentPosition="top"
            />
            <ShotGuideSvg
              slotId={activeCaptureSlot.id}
              size={156}
              color="rgba(255, 255, 255, 0.85)"
            />
            <View style={styles.viewfinderHint}>
              <Text style={styles.viewfinderHintText}>{activeCaptureSlot.hint}</Text>
            </View>
          </View>
        ) : null}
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
    gap: 12,
    paddingBottom: 28,
  },
  panelCard: {
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 10,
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
  captureGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  shotSlot: {
    flex: 1,
    aspectRatio: 3 / 4,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#101116',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shotSlotFilled: {
    borderStyle: 'solid',
    borderColor: COLORS.brandRoseBorder,
  },
  shotGuideCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  shotSlotTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  shotTagPill: {
    position: 'absolute',
    top: 6,
    left: 6,
    height: 20,
    paddingHorizontal: 7,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    justifyContent: 'center',
  },
  shotTagPillRequired: {
    borderColor: COLORS.brandRoseBorder,
  },
  shotTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  shotFilledFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 8,
    paddingVertical: 7,
    backgroundColor: 'rgba(9, 9, 11, 0.68)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shotFilledText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  previewBox: {
    height: 216,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: '#0B0C11',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  porcelainTint: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 245, 250, 0.08)',
  },
  previewEmpty: {
    alignItems: 'center',
    gap: 8,
  },
  previewBadgeTopLeft: {
    position: 'absolute',
    top: 10,
    left: 10,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
  },
  previewBadgeText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  compareBtn: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(18, 20, 26, 0.76)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    justifyContent: 'center',
  },
  compareBtnActive: {
    backgroundColor: COLORS.surfaceInk,
    borderColor: 'transparent',
  },
  compareBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  compareBtnTextActive: {
    color: COLORS.textOnInk,
  },
  hStrip: {
    gap: 10,
    paddingBottom: 2,
  },
  makeupCard: {
    width: 82,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
  },
  makeupCardSelected: {
    borderColor: COLORS.brandRose,
  },
  makeupImg: {
    width: 82,
    height: 98,
  },
  makeupName: {
    paddingVertical: 6,
    paddingHorizontal: 4,
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  lockTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
    fontVariant: ['tabular-nums'],
  },
  multiviewBox: {
    height: 188,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: COLORS.bgApp,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  textInput: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 16,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceCard,
    flexDirection: 'row',
  },
  viewfinderBox: {
    height: 248,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#090A0F',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewfinderHint: {
    position: 'absolute',
    bottom: 10,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
  },
  viewfinderHintText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
