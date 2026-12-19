import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertCircle,
  Camera,
  Gem,
  Maximize2,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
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
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { FullscreenImageViewer } from '@/components/ui/FullscreenImageViewer';
import { InkButton } from '@/components/ui/InkButton';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { useSafeBack } from '@/components/ui/useSafeBack';
import { canUseFreeOnboardingMultiview } from '@/domain/influencer/app-billing';
import {
  DEFAULT_IDENTITY_MODEL_ID,
  IDENTITY_RESOLUTION_LABELS,
  pickDefaultIdentityModel,
  resolveSelectableIdentityModels,
} from '@/domain/influencer/identity-design';
import {
  DEFAULT_FEMALE_BODY_PRESET_ID,
  DEFAULT_MODULE_MODEL_VERSION,
  DEFAULT_MODULE_RESOLUTION,
  FEMALE_BODY_PRESETS,
  quoteIdentityModuleCredits,
  suggestModuleName,
} from '@/domain/influencer/identity-module';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import type {
  FemaleBodyPresetId,
  IdentityKind,
  IdentityModelVersion,
  IdentityResolution,
  IdentityShots,
  ShotSlotId,
} from '@/domain/influencer/types';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { SHOT_SLOTS } from '@/services/api/starmiro-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

type ModuleCaptureSlotId = 'front' | 'half';

interface ModuleCaptureSlotDef {
  id: ModuleCaptureSlotId;
  label: string;
  demoAsset: number;
}

const MODULE_CAPTURE_SLOTS: readonly ModuleCaptureSlotDef[] = [
  {
    id: 'front',
    label: '正脸参考',
    demoAsset: SHOT_SLOTS.find((s) => s.id === 'front')?.demoAsset ?? (MEDIA_ASSETS.starmiroModelBase as number),
  },
  {
    id: 'half',
    label: '辅助参考',
    demoAsset: SHOT_SLOTS.find((s) => s.id === 'half')?.demoAsset ?? (MEDIA_ASSETS.starmiroHomeKnit as number),
  },
];

function formatCredits(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function ShotGuideSvg(props: { slotId: ModuleCaptureSlotId; size?: number; color?: string }) {
  const size = props.size ?? 52;
  const color = props.color ?? 'rgba(255, 255, 255, 0.44)';
  if (props.slotId === 'front') {
    return (
      <Svg width={size} height={size * 1.15} viewBox="0 0 80 100">
        <Ellipse
          cx="40"
          cy="48"
          rx="23"
          ry="30"
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeDasharray="5 4"
        />
        <Path
          d="M18 90c4-11 14-15 22-15s18 4 22 15"
          fill="none"
          stroke={color}
          strokeWidth={1.8}
          strokeDasharray="4 4"
          strokeLinecap="round"
        />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size * 1.15} viewBox="0 0 80 100">
      <Circle
        cx="40"
        cy="30"
        r="14"
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeDasharray="5 4"
      />
      <Path
        d="M14 92c3-24 12-34 26-34s23 10 26 34"
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeDasharray="5 4"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export default function MultiviewModelingScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { onboardingFree } = useLocalSearchParams<{ onboardingFree?: string }>();
  const goBack = useSafeBack('/');
  const showToast = useToastStore((s) => s.show);

  const dataMode = useAuthStore((s) => s.dataMode);
  const billingMe = useAuthStore((s) => s.billingMe);
  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const studioEntryMode = useWorkbenchStore((s) => s.studioEntryMode);
  const studioPrefillIdentityId = useWorkbenchStore((s) => s.studioPrefillIdentityId);
  const studioGeneration = useWorkbenchStore((s) => s.studioGeneration);
  const pricingConfig = useWorkbenchStore((s) => s.pricingConfig);
  const imageModelPricesUsd = useWorkbenchStore((s) => s.imageModelPricesUsd);
  const imageModelVersionPricesUsd = useWorkbenchStore((s) => s.imageModelVersionPricesUsd);
  const gatewayCapabilities = useWorkbenchStore((s) => s.gatewayCapabilities);
  const submitting = useWorkbenchStore((s) => s.submitting);

  const clearStudioGeneration = useWorkbenchStore((s) => s.clearStudioGeneration);
  const preuploadLocalImage = useWorkbenchStore((s) => s.preuploadLocalImage);
  const generateIdentityPreview = useWorkbenchStore((s) => s.generateIdentityPreview);
  const createIdentityModule = useWorkbenchStore((s) => s.createIdentityModule);
  const commitGeneratedIdentity = useWorkbenchStore((s) => s.commitGeneratedIdentity);
  const saveNewIdentity = useWorkbenchStore((s) => s.saveNewIdentity);

  const prefillIdentity = useMemo(() => {
    if (studioEntryMode !== 'prefill') return null;
    const targetId = studioPrefillIdentityId ?? defaultIdentityId;
    return identities.find((x) => x.id === targetId) ?? identities[0] ?? null;
  }, [studioEntryMode, studioPrefillIdentityId, identities, defaultIdentityId]);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const identitySubmitGuardRef = useRef(false);
  const [dispatchingSubmit, setDispatchingSubmit] = useState(false);

  const shouldPresetOnboardingFree =
    onboardingFree === '1' &&
    Boolean(billingMe?.enabled && billingMe.onboarding.free_multiview_2k_available);

  const [shots, setShots] = useState<IdentityShots>(() => {
    if (studioEntryMode !== 'prefill' || !prefillIdentity) return {};
    const front = prefillIdentity.module?.sourceFrontUri ?? prefillIdentity.shots.front;
    const half = prefillIdentity.module?.sourceExtraUri ?? prefillIdentity.shots.half;
    return {
      ...(front ? { front } : {}),
      ...(half ? { half } : {}),
    };
  });
  const [remoteShots, setRemoteShots] = useState<Partial<Record<ShotSlotId, string>>>(() => {
    if (studioEntryMode !== 'prefill' || !prefillIdentity) return {};
    const front = prefillIdentity.module?.sourceFrontRemoteUrl ?? prefillIdentity.remoteShots?.front;
    const half = prefillIdentity.module?.sourceExtraRemoteUrl ?? prefillIdentity.remoteShots?.half;
    return {
      ...(front ? { front } : {}),
      ...(half ? { half } : {}),
    };
  });
  const [shotMeta, setShotMeta] = useState<
    Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>>
  >(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.shotMeta
      ? { ...prefillIdentity.shotMeta }
      : {},
  );

  const [bodyPresetId, setBodyPresetId] = useState<FemaleBodyPresetId>(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.module?.bodyPresetId
      ? prefillIdentity.module.bodyPresetId
      : DEFAULT_FEMALE_BODY_PRESET_ID,
  );
  const [modelVersion, setModelVersion] = useState<IdentityModelVersion>(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.module?.modelVersion
      ? prefillIdentity.module.modelVersion
      : DEFAULT_MODULE_MODEL_VERSION,
  );
  const [resolution, setResolution] = useState<IdentityResolution>(() =>
    shouldPresetOnboardingFree
      ? '2K'
      : studioEntryMode === 'prefill' && prefillIdentity?.module?.resolution
        ? prefillIdentity.module.resolution
        : DEFAULT_MODULE_RESOLUTION,
  );
  const [kind, setKind] = useState<IdentityKind>(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.kind ? prefillIdentity.kind : 'self',
  );
  const [nameInput, setNameInput] = useState<string>(() =>
    studioEntryMode === 'prefill' && prefillIdentity
      ? `${prefillIdentity.name}新模组`
      : '',
  );
  const [captureSlotId, setCaptureSlotId] = useState<ModuleCaptureSlotId | null>(null);
  const [fullscreenPreviewOpen, setFullscreenPreviewOpen] = useState(false);

  useEffect(() => {
    return () => {
      clearStudioGeneration();
    };
  }, [clearStudioGeneration]);

  const refCount = useMemo(
    () => (shots.front ? 1 : 0) + (shots.half ? 1 : 0),
    [shots.front, shots.half],
  );

  const selectableModels = useMemo(
    () =>
      resolveSelectableIdentityModels({
        gatewayModels: gatewayCapabilities.identityModels,
        refCount: Math.max(1, refCount),
        viewMode: 'portrait',
      }),
    [gatewayCapabilities.identityModels, refCount],
  );

  const selectedModel = useMemo(
    () => pickDefaultIdentityModel(selectableModels, DEFAULT_IDENTITY_MODEL_ID),
    [selectableModels],
  );
  const effectiveModelId = selectedModel?.id ?? DEFAULT_IDENTITY_MODEL_ID;
  const availableModelVersions = useMemo(() => {
    const versions = selectedModel?.versions ?? [];
    if (versions.length > 0) return versions;
    return effectiveModelId === 'gpt-image-2.6'
      ? (['flare', 'sunburst'] as IdentityModelVersion[])
      : ([] as IdentityModelVersion[]);
  }, [effectiveModelId, selectedModel?.versions]);
  const effectiveModelVersion =
    availableModelVersions.length > 0
      ? availableModelVersions.includes(modelVersion)
        ? modelVersion
        : availableModelVersions.includes(DEFAULT_MODULE_MODEL_VERSION)
          ? DEFAULT_MODULE_MODEL_VERSION
          : (selectedModel?.defaultVersion ?? availableModelVersions[0])
      : DEFAULT_MODULE_MODEL_VERSION;

  const availableResolutions = useMemo(() => {
    const base = selectedModel?.resolutions ?? ['1K', '2K'];
    return base.length > 0 ? base : (['1K', '2K'] as IdentityResolution[]);
  }, [selectedModel]);

  const effectiveResolution = useMemo<IdentityResolution>(
    () =>
      availableResolutions.includes(resolution)
        ? resolution
        : availableResolutions.includes(DEFAULT_MODULE_RESOLUTION)
          ? DEFAULT_MODULE_RESOLUTION
          : availableResolutions[0],
    [availableResolutions, resolution],
  );

  const moduleCredits = useMemo(
    () =>
      quoteIdentityModuleCredits({
        modelId: effectiveModelId,
        modelVersion: effectiveModelVersion,
        resolution: effectiveResolution,
        groupRatio: pricingConfig.groupRatio,
        imageModelPricesUsd,
        imageModelVersionPricesUsd,
        characterUnitPriceUsd: pricingConfig.characterUnitPriceUsd,
      }),
    [
      effectiveModelId,
      effectiveModelVersion,
      effectiveResolution,
      pricingConfig.groupRatio,
      imageModelPricesUsd,
      imageModelVersionPricesUsd,
      pricingConfig.characterUnitPriceUsd,
    ],
  );

  const existingNames = useMemo(() => identities.map((x) => x.name), [identities]);
  const namePlaceholder = useMemo(
    () => suggestModuleName(bodyPresetId, existingNames),
    [bodyPresetId, existingNames],
  );

  const isFreeOnboardingActive = useMemo(
    () =>
      shouldPresetOnboardingFree &&
      Boolean(shots.front) &&
      canUseFreeOnboardingMultiview(billingMe, {
        modelId: effectiveModelId,
        modelVersion: effectiveModelVersion,
        resolution: effectiveResolution,
        viewMode: 'turnaround_3',
      }),
    [
      billingMe,
      effectiveModelId,
      effectiveModelVersion,
      effectiveResolution,
      shouldPresetOnboardingFree,
      shots.front,
    ],
  );

  const hasFrontShot = Boolean(shots.front);
  const allSlotsFilled = Boolean(shots.front && shots.half);
  const canGenerate = hasFrontShot && (selectedModel ? selectedModel.eligible : true);
  const activeCaptureSlot = useMemo(
    () => MODULE_CAPTURE_SLOTS.find((s) => s.id === captureSlotId) ?? null,
    [captureSlotId],
  );
  const isGeneratingPreview =
    studioGeneration?.status === 'uploading' ||
    studioGeneration?.status === 'generating';
  const isBusy = dispatchingSubmit || submitting || isGeneratingPreview;
  const hasSucceededPreview =
    studioGeneration?.status === 'succeeded' && Boolean(studioGeneration.imageUri);
  const showGenerationStage =
    hasSucceededPreview ||
    isGeneratingPreview ||
    studioGeneration?.status === 'failed';

  useEffect(() => {
    if (showGenerationStage) {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [showGenerationStage]);

  useEffect(() => {
    if (dataMode !== 'live') return;
    for (const slot of ['front', 'half'] as const) {
      const raw = shots[slot];
      if (typeof raw === 'string' && !remoteShots[slot]) {
        preuploadLocalImage(raw, {
          tag: `studio-${slot}`,
          knownMeta: shotMeta[slot],
        });
      }
    }
  }, [dataMode, preuploadLocalImage, remoteShots, shotMeta, shots]);

  const applyPickedPhotoAsset = async (
    slotId: ModuleCaptureSlotId,
    asset: { uri: string; fileSize?: number; mimeType?: string },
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
    const nextMeta = {
      bytes: slotMetaInfo.bytes > 0 ? slotMetaInfo.bytes : asset.fileSize,
      mimeType: slotMetaInfo.mimeType,
    };
    if (dataMode === 'live') {
      preuploadLocalImage(asset.uri, {
        tag: `studio-${slotId}`,
        knownMeta: nextMeta,
      });
    }
    setShots((prev) => ({ ...prev, [slotId]: asset.uri }));
    setRemoteShots((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    setShotMeta((prev) => ({
      ...prev,
      [slotId]: nextMeta,
    }));
    setCaptureSlotId(null);
  };

  const handleAlbumPick = async (slotId: ModuleCaptureSlotId) => {
    const slotDef = MODULE_CAPTURE_SLOTS.find((s) => s.id === slotId) ?? MODULE_CAPTURE_SLOTS[0];
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (res.canceled) return;
      if (res.assets[0]) {
        await applyPickedPhotoAsset(slotId, res.assets[0]);
        return;
      }
    } catch {
      // Fallback handled below
    }
    if (dataMode === 'live') {
      showToast('Live 模式请在系统相册选取真实照片', 'info');
      return;
    }
    setShots((prev) => ({ ...prev, [slotId]: slotDef.demoAsset }));
    setRemoteShots((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    setShotMeta((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    setCaptureSlotId(null);
  };

  const handleCameraShot = async (slotId: ModuleCaptureSlotId) => {
    const slotDef = MODULE_CAPTURE_SLOTS.find((s) => s.id === slotId) ?? MODULE_CAPTURE_SLOTS[0];
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.granted) {
        const res = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.9,
        });
        if (!res.canceled && res.assets[0]) {
          await applyPickedPhotoAsset(slotId, res.assets[0]);
          return;
        }
      }
    } catch {
      // Simulator fallback below
    }
    if (dataMode === 'live') {
      showToast('相机不可用，请在真机拍照或改用相册选取', 'error');
      return;
    }
    setShots((prev) => ({ ...prev, [slotId]: slotDef.demoAsset }));
    setRemoteShots((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    setShotMeta((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    setCaptureSlotId(null);
  };

  const toggleDemoShots = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    if (dataMode === 'live') {
      showToast('Live 模式请拍摄或从相册选取本人照片', 'info');
      return;
    }
    if (allSlotsFilled) {
      setShots({});
      setRemoteShots({});
      setShotMeta({});
    } else {
      setShots({
        front: MODULE_CAPTURE_SLOTS[0].demoAsset,
        half: MODULE_CAPTURE_SLOTS[1].demoAsset,
      });
      setRemoteShots({});
      setShotMeta({});
    }
  };

  const handleGenerate = async () => {
    if (!shots.front || identitySubmitGuardRef.current || isGeneratingPreview) return;
    identitySubmitGuardRef.current = true;
    setDispatchingSubmit(true);
    try {
      if (isFreeOnboardingActive) {
        const ok = await generateIdentityPreview(
          {
            viewMode: 'turnaround_3',
            modelId: effectiveModelId,
            modelVersion: effectiveModelVersion,
            prompt: '',
            aspectRatio: '16:9',
            resolution: effectiveResolution,
            identityLock: true,
            shots,
            remoteShots,
            shotMeta,
            title: nameInput.trim() || namePlaceholder,
            kind,
            useFreeOnboardingMultiview: true,
          },
          { onRetrySubmitted: () => router.dismissTo('/works') },
        );
        if (ok) {
          router.dismissTo('/works');
        }
        return;
      }

      const ok = await createIdentityModule(
        {
          name: nameInput.trim() || namePlaceholder,
          kind,
          bodyPresetId,
          modelId: effectiveModelId,
          modelVersion: effectiveModelVersion,
          resolution: effectiveResolution,
          frontUri: shots.front,
          frontRemoteUrl: remoteShots.front,
          frontMeta: shotMeta.front,
          extraUri: shots.half,
          extraRemoteUrl: remoteShots.half,
          extraMeta: shotMeta.half,
          setAsDefault: true,
        },
        { onRetrySubmitted: () => router.dismissTo('/works') },
      );
      if (ok) {
        router.dismissTo('/works');
      }
    } finally {
      identitySubmitGuardRef.current = false;
      setDispatchingSubmit(false);
    }
  };

  const handleCommitGenerated = () => {
    const saved = commitGeneratedIdentity({
      name: nameInput.trim() || namePlaceholder,
      kind,
      setAsDefault: true,
    });
    if (saved) {
      router.replace('/identities');
    }
  };

  const handleDirectPhotoSave = async () => {
    const ok = await saveNewIdentity({
      name: nameInput.trim() || namePlaceholder,
      kind,
      shots,
      shotMeta,
      setAsDefault: true,
    });
    if (ok) {
      router.replace('/identities');
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}
    >
      <OverlayHeader
        title="形象建模"
        leftKind="back"
        onLeftPress={() => {
          clearStudioGeneration();
          goBack();
        }}
        showCredits
        onCreditsPress={() => router.push('/recharge')}
      />

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {showGenerationStage ? (
          <View style={styles.stagePanel}>
            <View style={styles.stageFrame}>
              <View style={[styles.stageCanvas, { aspectRatio: 16 / 9 }]}>
                {hasSucceededPreview && studioGeneration?.imageUri ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="放大查看生成形象"
                    onPress={() => setFullscreenPreviewOpen(true)}
                    style={StyleSheet.absoluteFill}
                  >
                    <AmbientMediaImage
                      source={studioGeneration.imageUri}
                      fit="ambient-contain"
                      blurRadius={16}
                    />
                    <View style={styles.zoomBadge}>
                      <Maximize2 size={13} color={COLORS.textPrimary} />
                    </View>
                  </Pressable>
                ) : isGeneratingPreview ? (
                  <View style={styles.stageOverlayContent}>
                    <ActivityIndicator size="small" color={COLORS.brandRose} />
                    <Text style={styles.stageStatusText}>
                      {studioGeneration?.status === 'uploading'
                        ? '上传参考照中'
                        : `生成形象中 ${studioGeneration?.progress ?? 20}%`}
                    </Text>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${Math.max(12, studioGeneration?.progress ?? 12)}%` },
                        ]}
                      />
                    </View>
                  </View>
                ) : (
                  <View style={styles.stageOverlayContent}>
                    <AlertCircle size={22} color={COLORS.error} />
                    <Text style={styles.stageErrorText} numberOfLines={2}>
                      {studioGeneration?.error || '生成未完成'}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void handleGenerate()}
                      style={styles.retryPill}
                    >
                      <RotateCcw size={13} color={COLORS.textPrimary} />
                      <Text style={styles.retryPillText}>重试</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </View>
          </View>
        ) : null}

        {/* Section 1: 采集照片 */}
        <View style={styles.panelCard}>
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>采集照片</Text>
            {dataMode === 'mock' ? (
              <Pressable
                accessibilityRole="button"
                onPress={toggleDemoShots}
                style={styles.demoLink}
              >
                <Text style={styles.demoLinkText}>
                  {allSlotsFilled ? '清空' : '填入示例'}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.shotRowsWrap}>
            <View style={styles.shotRow}>
              {MODULE_CAPTURE_SLOTS.map((slot) => {
                const captured = shots[slot.id];
                return (
                  <Pressable
                    key={slot.id}
                    accessibilityRole="button"
                    accessibilityLabel={`采集${slot.label}`}
                    onPress={() => setCaptureSlotId(slot.id)}
                    style={({ pressed }) => [
                      styles.shotCard,
                      captured ? styles.shotCardFilled : null,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.shotMediaArea}>
                      {captured ? (
                        <MediaSlotPreview imageSource={captured} emptyKind="image" />
                      ) : (
                        <ShotGuideSvg slotId={slot.id} />
                      )}
                    </View>
                    <View style={styles.shotBottomBar}>
                      <Text style={styles.shotLabel} numberOfLines={1}>
                        {slot.label}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* Section 2: 身材标尺 */}
        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>身材标尺</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hStrip}
          >
            {FEMALE_BODY_PRESETS.map((preset) => {
              const selected = preset.id === bodyPresetId;
              return (
                <Pressable
                  key={preset.id}
                  accessibilityRole="button"
                  accessibilityLabel={preset.label}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    setBodyPresetId(preset.id);
                  }}
                  style={({ pressed }) => [
                    styles.bodyPresetCard,
                    selected && styles.bodyPresetCardSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.bodyPresetThumb}>
                    <AmbientMediaImage
                      source={MEDIA_ASSETS[preset.bodyAssetKey] as number}
                      fit="ambient-contain"
                      studioBackgroundColor="#FFFFFF"
                      loadingPlaceholder="none"
                    />
                  </View>
                  <Text
                    style={[
                      styles.bodyPresetLabel,
                      selected && styles.bodyPresetLabelSelected,
                    ]}
                    numberOfLines={1}
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Section 3: 出图规格 */}
        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>出图规格</Text>
          {availableModelVersions.length > 1 ? (
            <SegmentedTrack<IdentityModelVersion>
              value={effectiveModelVersion}
              onChange={setModelVersion}
              options={[
                { value: 'flare', label: '标准版 Flare' },
                { value: 'sunburst', label: '精修版 Sunburst' },
              ]}
            />
          ) : null}
          {availableResolutions.length > 1 ? (
            <SegmentedTrack<IdentityResolution>
              value={effectiveResolution}
              onChange={setResolution}
              options={availableResolutions.map((res) => ({
                value: res,
                label: IDENTITY_RESOLUTION_LABELS[res],
              }))}
            />
          ) : null}
        </View>

        {/* Section 4: 模组归档 */}
        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>模组归档</Text>
          <SegmentedTrack<IdentityKind>
            value={kind}
            onChange={setKind}
            options={[
              { value: 'self', label: '本人形象' },
              { value: 'virtual', label: '虚拟分身' },
            ]}
          />
          <TextInput
            value={nameInput}
            onChangeText={setNameInput}
            placeholder={namePlaceholder}
            placeholderTextColor={COLORS.textMuted}
            style={styles.textInput}
            maxLength={24}
          />
        </View>
      </ScrollView>

      {/* Dual-Track Footer */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        {hasSucceededPreview ? (
          <>
            <InkButton
              label="换一版"
              trailingIcon={<Gem size={13} color={COLORS.textPrimary} />}
              trailingLabel={formatCredits(moduleCredits)}
              variant="secondary"
              disabled={isBusy || !canGenerate}
              onPress={() => void handleGenerate()}
              style={{ flex: 1 }}
            />
            <InkButton
              label="存入形象库"
              variant="primary"
              disabled={isBusy}
              onPress={handleCommitGenerated}
              style={{ flex: 1.25 }}
            />
          </>
        ) : hasFrontShot ? (
          <>
            <InkButton
              label="仅存实拍"
              variant="secondary"
              disabled={isBusy}
              onPress={() => void handleDirectPhotoSave()}
              style={{ flex: 1 }}
            />
            <InkButton
              label="生成形象模组"
              trailingIcon={
                isFreeOnboardingActive ? undefined : (
                  <Gem size={13} color={COLORS.textOnInk} />
                )
              }
              trailingLabel={isFreeOnboardingActive ? '本次免费' : formatCredits(moduleCredits)}
              icon={<Sparkles size={14} color={COLORS.textOnInk} />}
              variant="primary"
              loading={isBusy}
              disabled={!canGenerate}
              onPress={() => void handleGenerate()}
              style={{ flex: 1.45 }}
            />
          </>
        ) : (
          <InkButton
            label="生成形象模组"
            trailingIcon={
              isFreeOnboardingActive ? undefined : (
                <Gem size={13} color={COLORS.textOnInk} />
              )
            }
            trailingLabel={isFreeOnboardingActive ? '本次免费' : formatCredits(moduleCredits)}
            icon={<Sparkles size={15} color={COLORS.textOnInk} />}
            variant="primary"
            loading={isBusy}
            disabled={!canGenerate}
            onPress={() => void handleGenerate()}
            style={{ flex: 1 }}
          />
        )}
      </View>

      {/* Shot Capture Sheet */}
      <BottomSheetModal
        visible={activeCaptureSlot !== null}
        title={activeCaptureSlot ? `采集${activeCaptureSlot.label}` : '采集参考照'}
        presentation="overlay"
        onClose={() => setCaptureSlotId(null)}
      >
        {activeCaptureSlot ? (
          <View style={styles.captureBody}>
            <View style={styles.viewfinderBox}>
              {shots[activeCaptureSlot.id] ? (
                <MediaSlotPreview
                  imageSource={shots[activeCaptureSlot.id]}
                  emptyKind="image"
                />
              ) : (
                <ShotGuideSvg
                  slotId={activeCaptureSlot.id}
                  size={132}
                  color={COLORS.brandRose}
                />
              )}
            </View>

            <View style={styles.captureActions}>
              <InkButton
                label="立即拍照"
                icon={<Camera size={16} color={COLORS.textOnInk} />}
                onPress={() => void handleCameraShot(activeCaptureSlot.id)}
              />
              <InkButton
                label="从相册选取"
                variant="secondary"
                onPress={() => void handleAlbumPick(activeCaptureSlot.id)}
              />
              {shots[activeCaptureSlot.id] ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const targetSlot = activeCaptureSlot.id;
                    setShots((prev) => {
                      const next = { ...prev };
                      delete next[targetSlot];
                      return next;
                    });
                    setRemoteShots((prev) => {
                      const next = { ...prev };
                      delete next[targetSlot];
                      return next;
                    });
                    setShotMeta((prev) => {
                      const next = { ...prev };
                      delete next[targetSlot];
                      return next;
                    });
                    setCaptureSlotId(null);
                  }}
                  style={styles.removeBtn}
                >
                  <Trash2 size={14} color={COLORS.error} />
                  <Text style={styles.removeBtnText}>移除此照片</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </BottomSheetModal>

      {/* Fullscreen Generated Preview Modal */}
      <FullscreenImageViewer
        visible={fullscreenPreviewOpen && hasSucceededPreview}
        source={studioGeneration?.imageUri ?? null}
        aspectRatio={16 / 9}
        title="形象预览"
        presentation="modal"
        onClose={() => setFullscreenPreviewOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 12,
  },
  stagePanel: {
    padding: 12,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 10,
  },
  stageFrame: {
    height: 214,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bgApp,
    borderRadius: 14,
    padding: 10,
  },
  stageCanvas: {
    width: '100%',
    maxWidth: '100%',
    maxHeight: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageOverlayContent: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  stageStatusText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    width: 140,
    height: 4,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.pill,
    backgroundColor: COLORS.brand,
  },
  stageErrorText: {
    fontSize: 12,
    color: COLORS.error,
    textAlign: 'center',
  },
  retryPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retryPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  zoomBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 28,
    height: 28,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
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
    gap: 8,
  },
  panelTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  hStrip: {
    gap: 10,
  },
  bodyPresetCard: {
    width: 98,
    minHeight: TOUCH_TARGET_MIN,
    padding: 6,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    gap: 6,
  },
  bodyPresetCardSelected: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRose,
  },
  bodyPresetThumb: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  bodyPresetLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  bodyPresetLabelSelected: {
    color: COLORS.brandRose,
  },
  demoLink: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.brandRoseBg,
    borderWidth: 1,
    borderColor: COLORS.brandRoseBorder,
    justifyContent: 'center',
  },
  demoLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.brandRose,
  },
  shotRowsWrap: {
    gap: 10,
  },
  shotRow: {
    flexDirection: 'row',
    gap: 10,
  },
  shotCard: {
    flex: 1,
    aspectRatio: 4 / 5,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  shotCardFilled: {
    borderStyle: 'solid',
    borderColor: COLORS.brandRoseBorder,
  },
  shotMediaArea: {
    flex: 1,
    width: '100%',
    minHeight: 0,
    position: 'relative',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shotBottomBar: {
    width: '100%',
    paddingVertical: 7,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(9, 9, 11, 0.72)',
    alignItems: 'center',
  },
  shotLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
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
    backgroundColor: COLORS.bgApp,
    flexDirection: 'row',
    gap: 10,
  },
  captureBody: {
    gap: 12,
  },
  viewfinderBox: {
    height: 248,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: COLORS.bgApp,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureActions: {
    gap: 10,
  },
  removeBtn: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    backgroundColor: 'rgba(248, 113, 113, 0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  removeBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.error,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
