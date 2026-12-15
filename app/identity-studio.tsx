import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import {
  AlertCircle,
  Camera,
  Check,
  Gem,
  Maximize2,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import {
  StylingWorkbench,
  type StylingWorkbenchHandle,
} from '@/components/identity/StylingWorkbench';
import type { IdentityStudioMode } from '@/domain/influencer/styling';
import {
  DEFAULT_IDENTITY_VIEW_MODE,
  IDENTITY_FRAMINGS,
  IDENTITY_PORTRAIT_RATIOS,
  IDENTITY_PROMPT_PRESETS,
  IDENTITY_RESOLUTION_LABELS,
  IDENTITY_VIEW_MODES,
  applyIdentityPromptPreset,
  countCapturedShots,
  getViewModeSpec,
  isIdentityDesignReady,
  pickDefaultIdentityModel,
  quoteIdentityGenerationCredits,
  resolveDefaultResolutionForSelection,
  resolveSelectableIdentityModels,
  suggestIdentityName,
} from '@/domain/influencer/identity-design';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import type {
  IdentityAspectRatio,
  IdentityFraming,
  IdentityKind,
  IdentityModelVersion,
  IdentityResolution,
  IdentityShots,
  IdentityViewMode,
  ShotSlotId,
} from '@/domain/influencer/types';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { SHOT_SLOTS } from '@/services/api/starmiro-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

function formatCredits(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function ratioToNumeric(ratio: IdentityAspectRatio): number {
  if (ratio === '9:16') return 9 / 16;
  if (ratio === '3:4') return 3 / 4;
  if (ratio === '1:1') return 1;
  return 16 / 9;
}

function ShotGuideSvg(props: { slotId: ShotSlotId; size?: number; color?: string }) {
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
  if (props.slotId === 'half') {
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
  if (props.slotId === 'side_full') {
    return (
      <Svg width={size} height={size * 1.15} viewBox="0 0 80 100">
        <Path
          d="M42 10c6 0 11 4 11 9s-2 7-5 8l3 2c4 1 6 5 6 10l-1 18-5 2v32H34V61l-5-4V36c0-6 4-10 8-11-3-2-4-5-4-8 0-4 4-7 9-7Z"
          fill="none"
          stroke={color}
          strokeWidth={1.9}
          strokeDasharray="4 3"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size * 1.15} viewBox="0 0 80 100">
      <Circle
        cx="40"
        cy="16"
        r="9"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeDasharray="4 3"
      />
      <Path
        d="M27 32c0-4 6-6 13-6s13 2 13 6l3 24-7 2 2 34H29l2-34-7-2 3-24Z"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeDasharray="4 3"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ViewModeWireframeSvg(props: {
  mode: IdentityViewMode;
  active?: boolean;
  width?: number;
  height?: number;
}) {
  const w = props.width ?? 48;
  const h = props.height ?? 28;
  const stroke = props.active ? COLORS.brandRose : 'rgba(255, 255, 255, 0.5)';
  const fill = props.active ? 'rgba(244, 162, 184, 0.14)' : 'rgba(255, 255, 255, 0.05)';

  if (props.mode === 'dual_sheet') {
    return (
      <Svg width={w} height={h} viewBox="0 0 48 28">
        <Rect x={2} y={2} width={20} height={24} rx={3} fill={fill} stroke={stroke} strokeWidth={1.4} />
        <Rect x={26} y={2} width={20} height={24} rx={3} fill={fill} stroke={stroke} strokeWidth={1.4} />
      </Svg>
    );
  }
  if (props.mode === 'portrait') {
    return (
      <Svg width={w} height={h} viewBox="0 0 48 28">
        <Rect x={14} y={2} width={20} height={24} rx={3} fill={fill} stroke={stroke} strokeWidth={1.4} />
        <Circle cx={24} cy={10} r={3.5} fill="none" stroke={stroke} strokeWidth={1.2} />
        <Path d="M18 22c1-4 3.5-5.5 6-5.5s5 1.5 6 5.5" fill="none" stroke={stroke} strokeWidth={1.2} />
      </Svg>
    );
  }
  if (props.mode === 'turnaround_3') {
    return (
      <Svg width={w} height={h} viewBox="0 0 48 28">
        <Rect x={2} y={2} width={13} height={24} rx={2.5} fill={fill} stroke={stroke} strokeWidth={1.3} />
        <Rect x={17.5} y={2} width={13} height={24} rx={2.5} fill={fill} stroke={stroke} strokeWidth={1.3} />
        <Rect x={33} y={2} width={13} height={24} rx={2.5} fill={fill} stroke={stroke} strokeWidth={1.3} />
      </Svg>
    );
  }
  if (props.mode === 'expression_4') {
    return (
      <Svg width={w} height={h} viewBox="0 0 48 28">
        <Rect x={11} y={2} width={12} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.3} />
        <Rect x={25} y={2} width={12} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.3} />
        <Rect x={11} y={15} width={12} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.3} />
        <Rect x={25} y={15} width={12} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.3} />
      </Svg>
    );
  }
  return (
    <Svg width={w} height={h} viewBox="0 0 48 28">
      <Rect x={2} y={2} width={9.5} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.2} />
      <Rect x={13.5} y={2} width={9.5} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.2} />
      <Rect x={25} y={2} width={9.5} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.2} />
      <Rect x={36.5} y={2} width={9.5} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.2} />
      <Rect x={2} y={15} width={9.5} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.2} />
      <Rect x={13.5} y={15} width={9.5} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.2} />
      <Rect x={25} y={15} width={9.5} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.2} />
      <Rect x={36.5} y={15} width={9.5} height={11} rx={2} fill={fill} stroke={stroke} strokeWidth={1.2} />
    </Svg>
  );
}

export default function IdentityStudioModalScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const showToast = useToastStore((s) => s.show);

  const dataMode = useAuthStore((s) => s.dataMode);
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
  const generateIdentityPreview = useWorkbenchStore((s) => s.generateIdentityPreview);
  const commitGeneratedIdentity = useWorkbenchStore((s) => s.commitGeneratedIdentity);
  const saveNewIdentity = useWorkbenchStore((s) => s.saveNewIdentity);

  const prefillIdentity = useMemo(() => {
    if (studioEntryMode !== 'prefill') return null;
    const targetId = studioPrefillIdentityId ?? defaultIdentityId;
    return identities.find((x) => x.id === targetId) ?? identities[0] ?? null;
  }, [studioEntryMode, studioPrefillIdentityId, identities, defaultIdentityId]);

  const [studioMode, setStudioMode] = useState<IdentityStudioMode>(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.viewMode && prefillIdentity.viewMode !== 'portrait'
      ? 'character'
      : 'styling',
  );
  const stylingWorkbenchRef = useRef<StylingWorkbenchHandle>(null);
  const characterScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [stylingResultMode, setStylingResultMode] = useState(false);

  const [viewMode, setViewMode] = useState<IdentityViewMode>(() =>
    studioEntryMode === 'prefill'
      ? (prefillIdentity?.viewMode ?? DEFAULT_IDENTITY_VIEW_MODE)
      : DEFAULT_IDENTITY_VIEW_MODE,
  );
  const [portraitRatio, setPortraitRatio] = useState<IdentityAspectRatio>(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.viewMode === 'portrait' && prefillIdentity.aspectRatio
      ? prefillIdentity.aspectRatio
      : '3:4',
  );
  const [framing, setFraming] = useState<IdentityFraming>(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.framing
      ? prefillIdentity.framing
      : 'half_body',
  );
  const [prompt, setPrompt] = useState<string>(() =>
    studioEntryMode === 'prefill' ? (prefillIdentity?.prompt ?? '') : '',
  );
  const [shots, setShots] = useState<IdentityShots>(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.shots
      ? { ...prefillIdentity.shots }
      : {},
  );
  const [remoteShots, setRemoteShots] = useState<Partial<Record<ShotSlotId, string>>>(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.remoteShots
      ? { ...prefillIdentity.remoteShots }
      : {},
  );
  const [shotMeta, setShotMeta] = useState<
    Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>>
  >(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.shotMeta
      ? { ...prefillIdentity.shotMeta }
      : {},
  );
  const [identityLock, setIdentityLock] = useState<boolean>(() =>
    studioEntryMode === 'prefill' && typeof prefillIdentity?.identityLock === 'boolean'
      ? prefillIdentity.identityLock
      : true,
  );
  const [modelId, setModelId] = useState<string>(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.modelId
      ? prefillIdentity.modelId
      : 'nano-banana-3',
  );
  const [modelVersion, setModelVersion] = useState<IdentityModelVersion>('flare');
  const [resolution, setResolution] = useState<IdentityResolution>(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.resolution
      ? prefillIdentity.resolution
      : getViewModeSpec(
          studioEntryMode === 'prefill'
            ? (prefillIdentity?.viewMode ?? DEFAULT_IDENTITY_VIEW_MODE)
            : DEFAULT_IDENTITY_VIEW_MODE,
        ).defaultResolution,
  );
  const [kind, setKind] = useState<IdentityKind>(() =>
    studioEntryMode === 'prefill' && prefillIdentity?.kind ? prefillIdentity.kind : 'self',
  );
  const [nameInput, setNameInput] = useState<string>(() =>
    studioEntryMode === 'prefill' && prefillIdentity
      ? `${prefillIdentity.name}微调`
      : '',
  );
  const [captureSlotId, setCaptureSlotId] = useState<ShotSlotId | null>(null);
  const [fullscreenPreviewOpen, setFullscreenPreviewOpen] = useState(false);

  useEffect(() => {
    return () => {
      clearStudioGeneration();
    };
  }, [clearStudioGeneration]);

  const refCount = useMemo(() => countCapturedShots(shots), [shots]);

  const selectableModels = useMemo(
    () =>
      resolveSelectableIdentityModels({
        gatewayModels: gatewayCapabilities.identityModels,
        refCount,
        viewMode,
      }),
    [gatewayCapabilities.identityModels, refCount, viewMode],
  );

  const selectedModel = useMemo(
    () => pickDefaultIdentityModel(selectableModels, modelId),
    [selectableModels, modelId],
  );
  const effectiveModelId = selectedModel?.id ?? modelId;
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
        : (selectedModel?.defaultVersion ?? availableModelVersions[0])
      : undefined;

  const activeViewSpec = useMemo(() => getViewModeSpec(viewMode), [viewMode]);
  const activeAspectRatio: IdentityAspectRatio =
    viewMode === 'portrait' ? portraitRatio : activeViewSpec.defaultRatio;

  const availableResolutions = useMemo(() => {
    const base = selectedModel?.resolutions ?? ['1K', '2K'];
    return base.length > 0 ? base : (['1K', '2K'] as IdentityResolution[]);
  }, [selectedModel]);

  const effectiveResolution = useMemo<IdentityResolution>(
    () =>
      availableResolutions.includes(resolution)
        ? resolution
        : resolveDefaultResolutionForSelection(viewMode, selectedModel),
    [availableResolutions, resolution, viewMode, selectedModel],
  );

  const visiblePromptPresets = useMemo(
    () =>
      IDENTITY_PROMPT_PRESETS.filter(
        (preset) => preset.kind === 'persona' || viewMode === 'portrait',
      ),
    [viewMode],
  );

  const generationCredits = useMemo(
    () =>
      quoteIdentityGenerationCredits({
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

  const namePlaceholder = useMemo(
    () =>
      suggestIdentityName({
        viewMode,
        prompt,
        identityLock,
        hasRefs: refCount > 0,
      }),
    [viewMode, prompt, identityLock, refCount],
  );

  const canGenerate =
    isIdentityDesignReady({ prompt, shots }) && Boolean(selectedModel?.eligible);
  const allShotsFilled = useMemo(() => SHOT_SLOTS.every((s) => Boolean(shots[s.id])), [shots]);
  const activeCaptureSlot = useMemo(
    () => SHOT_SLOTS.find((s) => s.id === captureSlotId) ?? null,
    [captureSlotId],
  );
  const hasFrontShot = Boolean(shots.front);
  const isGeneratingPreview =
    studioGeneration?.status === 'uploading' ||
    studioGeneration?.status === 'generating';
  const isBusy = submitting || isGeneratingPreview;
  const hasSucceededPreview =
    studioGeneration?.status === 'succeeded' && Boolean(studioGeneration.imageUri);
  const showGenerationStage =
    hasSucceededPreview ||
    isGeneratingPreview ||
    studioGeneration?.status === 'failed';

  useEffect(() => {
    if (showGenerationStage && studioMode === 'character') {
      characterScrollRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [showGenerationStage, studioMode]);

  const handleSelectViewMode = (nextMode: IdentityViewMode) => {
    void Haptics.selectionAsync().catch(() => undefined);
    if (studioGeneration) {
      clearStudioGeneration();
    }
    setViewMode(nextMode);
    const nextModels = resolveSelectableIdentityModels({
      gatewayModels: gatewayCapabilities.identityModels,
      refCount,
      viewMode: nextMode,
    });
    const nextModel = pickDefaultIdentityModel(nextModels, modelId);
    if (nextModel && nextModel.id !== modelId) {
      setModelId(nextModel.id);
    }
    setResolution(resolveDefaultResolutionForSelection(nextMode, nextModel));
  };

  const handleSelectModel = (nextModelId: string) => {
    const target = selectableModels.find((m) => m.id === nextModelId);
    if (!target || !target.eligible) return;
    void Haptics.selectionAsync().catch(() => undefined);
    setModelId(target.id);
    if (!target.resolutions.includes(effectiveResolution)) {
      setResolution(resolveDefaultResolutionForSelection(viewMode, target));
    }
  };

  const applyPickedPhotoAsset = async (
    slotId: ShotSlotId,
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
    setShots((prev) => ({ ...prev, [slotId]: asset.uri }));
    setRemoteShots((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    setShotMeta((prev) => ({
      ...prev,
      [slotId]: {
        bytes: slotMetaInfo.bytes > 0 ? slotMetaInfo.bytes : asset.fileSize,
        mimeType: slotMetaInfo.mimeType,
      },
    }));
    setCaptureSlotId(null);
  };

  const handleAlbumPick = async (slotId: ShotSlotId) => {
    const slotMetaInfo = SHOT_SLOTS.find((s) => s.id === slotId) ?? SHOT_SLOTS[0];
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (res.canceled) {
        return;
      }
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
    setShots((prev) => ({ ...prev, [slotId]: slotMetaInfo.demoAsset }));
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

  const handleCameraShot = async (slotId: ShotSlotId) => {
    const slotMetaInfo = SHOT_SLOTS.find((s) => s.id === slotId) ?? SHOT_SLOTS[0];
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
    setShots((prev) => ({ ...prev, [slotId]: slotMetaInfo.demoAsset }));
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
    if (allShotsFilled) {
      setShots({});
      setRemoteShots({});
      setShotMeta({});
    } else {
      const filled: IdentityShots = {};
      SHOT_SLOTS.forEach((s) => {
        filled[s.id] = s.demoAsset;
      });
      setShots(filled);
      setRemoteShots({});
      setShotMeta({});
    }
  };

  const handleGenerate = async () => {
    await generateIdentityPreview({
      viewMode,
      modelId: effectiveModelId,
      ...(effectiveModelVersion ? { modelVersion: effectiveModelVersion } : {}),
      prompt,
      aspectRatio: activeAspectRatio,
      ...(viewMode === 'portrait' ? { framing } : {}),
      resolution: effectiveResolution,
      identityLock,
      shots,
      remoteShots,
      shotMeta,
    });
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
      name: nameInput,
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
        title="形象设计"
        leftKind="back"
        onLeftPress={() => {
          clearStudioGeneration();
          router.back();
        }}
        showCredits
        onCreditsPress={() => router.push('/recharge')}
        rightAccessory={
          studioMode === 'styling' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => stylingWorkbenchRef.current?.handleHeaderAction()}
              style={({ pressed }) => [
                stylingResultMode ? styles.headerSoftPill : styles.headerInkPill,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={
                  stylingResultMode ? styles.headerSoftPillText : styles.headerInkPillText
                }
              >
                {stylingResultMode ? '继续微调' : '生成'}
              </Text>
            </Pressable>
          ) : undefined
        }
      />

      <View style={styles.modeTrackWrap}>
        <SegmentedTrack<IdentityStudioMode>
          value={studioMode}
          onChange={setStudioMode}
          options={[
            { value: 'styling', label: '真人妆造' },
            { value: 'character', label: '多视角建模' },
          ]}
        />
      </View>

      <View style={[styles.flex1, studioMode !== 'styling' && styles.hidden]}>
        <StylingWorkbench
          key={dataMode}
          active={studioMode === 'styling'}
          workbenchRef={stylingWorkbenchRef}
          onResultModeChange={setStylingResultMode}
        />
      </View>

      {studioMode === 'character' ? (
        <>
          <ScrollView
            ref={characterScrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
        {/* Top Stage: Generation Progress / Failure / Rendered Preview */}
        {showGenerationStage ? (
          <View style={styles.stagePanel}>
            <View style={styles.stageFrame}>
              <View
                style={[
                  styles.stageCanvas,
                  ratioToNumeric(activeAspectRatio) >= 1.5
                    ? styles.stageCanvasWide
                    : styles.stageCanvasTall,
                  { aspectRatio: ratioToNumeric(activeAspectRatio) },
                ]}
              >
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

        {/* Section 1: Optional 4-Angle Photo Reference / Real Photo Capture */}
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
                  {allShotsFilled ? '清空' : '填入示例'}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.shotRowsWrap}>
            {[SHOT_SLOTS.slice(0, 2), SHOT_SLOTS.slice(2, 4)].map((row, rowIdx) => (
              <View key={rowIdx} style={styles.shotRow}>
                {row.map((slot) => {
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
            ))}
          </View>

          {refCount > 0 ? (
            <SegmentedTrack<'lock' | 'style'>
              value={identityLock ? 'lock' : 'style'}
              onChange={(val) => setIdentityLock(val === 'lock')}
              options={[
                { value: 'lock', label: '锁本人脸' },
                { value: 'style', label: '仅参考风格' },
              ]}
            />
          ) : null}
        </View>

        {/* Section 2: 5 View Modes */}
        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>视图模式</Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hStrip}
          >
            {IDENTITY_VIEW_MODES.map((mode) => {
              const selected = mode.id === viewMode;
              return (
                <Pressable
                  key={mode.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => handleSelectViewMode(mode.id)}
                  style={({ pressed }) => [
                    styles.viewModeCard,
                    selected && styles.viewModeCardSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <ViewModeWireframeSvg mode={mode.id} active={selected} />
                  <Text
                    style={[
                      styles.viewModeLabel,
                      selected && styles.viewModeLabelSelected,
                    ]}
                    numberOfLines={1}
                  >
                    {mode.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {viewMode === 'portrait' ? (
            <View style={styles.portraitControls}>
              <SegmentedTrack<IdentityAspectRatio>
                value={portraitRatio}
                onChange={(nextRatio) => {
                  if (studioGeneration) clearStudioGeneration();
                  setPortraitRatio(nextRatio);
                }}
                options={IDENTITY_PORTRAIT_RATIOS.map((r) => ({
                  value: r.value,
                  label: r.label,
                }))}
              />
              <SegmentedTrack<IdentityFraming>
                value={framing}
                onChange={setFraming}
                options={IDENTITY_FRAMINGS.map((f) => ({
                  value: f.value,
                  label: f.label,
                }))}
              />
            </View>
          ) : null}
        </View>

        {/* Section 3: Identity Prompt & Thumbnail Presets */}
        <View style={styles.panelCard}>
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>形象描述</Text>
            {prompt.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空描述"
                onPress={() => setPrompt('')}
                style={styles.clearLink}
              >
                <Text style={styles.clearLinkText}>清空</Text>
              </Pressable>
            ) : null}
          </View>

          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            placeholder="描述外貌气质、发型穿搭或设定风格"
            placeholderTextColor={COLORS.textMuted}
            multiline
            numberOfLines={3}
            maxLength={4000}
            textAlignVertical="top"
            style={styles.promptInput}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.presetRail}
          >
            {visiblePromptPresets.map((preset) => {
              const active = prompt.includes(preset.snippet);
              return (
                <Pressable
                  key={preset.id}
                  accessibilityRole="button"
                  accessibilityLabel={preset.label}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    setPrompt((prev) => applyIdentityPromptPreset(prev, preset.id));
                  }}
                  style={({ pressed }) => [
                    styles.presetCard,
                    pressed && styles.pressed,
                  ]}
                >
                  <View
                    style={[
                      styles.presetThumb,
                      active && styles.presetThumbSelected,
                    ]}
                  >
                    <Image
                      source={MEDIA_ASSETS[preset.previewAssetKey] as number}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      contentPosition="top"
                    />
                    {active ? (
                      <View style={styles.presetCheckBadge}>
                        <Check size={12} color={COLORS.textOnBrand} />
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.presetLabel,
                      active && styles.presetLabelSelected,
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

        {/* Section 4: Image Model & Resolution */}
        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>生图模型</Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hStrip}
          >
            {selectableModels.map((item) => {
              const selected = item.id === effectiveModelId;
              const priceCredits = quoteIdentityGenerationCredits({
                modelId: item.id,
                modelVersion: item.id === effectiveModelId ? effectiveModelVersion : item.defaultVersion,
                resolution: item.resolutions.includes(effectiveResolution)
                  ? effectiveResolution
                  : item.defaultResolution,
                groupRatio: pricingConfig.groupRatio,
                imageModelPricesUsd,
                imageModelVersionPricesUsd,
                characterUnitPriceUsd: pricingConfig.characterUnitPriceUsd,
              });
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: !item.eligible }}
                  disabled={!item.eligible}
                  onPress={() => handleSelectModel(item.id)}
                  style={({ pressed }) => [
                    styles.modelCard,
                    selected && styles.modelCardSelected,
                    !item.eligible && styles.modelCardDisabled,
                    pressed && item.eligible && styles.pressed,
                  ]}
                >
                  <View style={styles.modelTopRow}>
                    <Text
                      style={[
                        styles.modelLabel,
                        selected && styles.modelLabelSelected,
                      ]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  </View>
                  <View style={styles.modelBottomRow}>
                    {!item.eligible ? (
                      <Text style={styles.modelTag} numberOfLines={1}>
                        {item.disabledReason || '不可用'}
                      </Text>
                    ) : (
                      <View style={styles.modelPriceRow}>
                        <Gem size={11} color={COLORS.brandRose} />
                        <Text style={styles.modelPrice}>{formatCredits(priceCredits)}</Text>
                      </View>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          {availableModelVersions.length > 1 && effectiveModelVersion ? (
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

        {/* Section 5: Archive Meta */}
        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>形象归档</Text>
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
              trailingLabel={formatCredits(generationCredits)}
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
              label="生成形象"
              trailingIcon={<Gem size={13} color={COLORS.textOnInk} />}
              trailingLabel={formatCredits(generationCredits)}
              icon={<Sparkles size={14} color={COLORS.textOnInk} />}
              variant="primary"
              loading={isBusy}
              disabled={!canGenerate}
              onPress={() => void handleGenerate()}
              style={{ flex: 1.3 }}
            />
          </>
        ) : (
          <InkButton
            label="生成形象"
            trailingIcon={<Gem size={13} color={COLORS.textOnInk} />}
            trailingLabel={formatCredits(generationCredits)}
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
        title={activeCaptureSlot ? `采集${activeCaptureSlot.label}照` : '采集参考照'}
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
                  <Text style={styles.removeBtnText}>移除此视角</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </BottomSheetModal>

      {/* Fullscreen Generated Preview Modal */}
      <Modal
        visible={fullscreenPreviewOpen && hasSucceededPreview}
        transparent
        animationType="fade"
        onRequestClose={() => setFullscreenPreviewOpen(false)}
      >
        <View style={styles.fullscreenModalBg}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭全屏预览"
            onPress={() => setFullscreenPreviewOpen(false)}
            style={[styles.fullscreenCloseBtn, { top: Math.max(insets.top + 10, 20) }]}
          >
            <X size={22} color={COLORS.textPrimary} />
          </Pressable>
          {studioGeneration?.imageUri ? (
            <View style={styles.fullscreenImageFrame}>
              <AmbientMediaImage
                source={studioGeneration.imageUri}
                fit="ambient-contain"
                blurRadius={20}
              />
            </View>
          ) : null}
        </View>
      </Modal>
        </>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  flex1: {
    flex: 1,
  },
  hidden: {
    display: 'none',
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
    maxWidth: '100%',
    maxHeight: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#101014',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageCanvasWide: {
    width: '100%',
  },
  stageCanvasTall: {
    height: '100%',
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
    minHeight: 34,
    paddingHorizontal: 12,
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
  clearLink: {
    minHeight: 28,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  clearLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  promptInput: {
    minHeight: 82,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 15,
    lineHeight: 21,
  },
  presetRail: {
    gap: 10,
  },
  presetCard: {
    width: 82,
    alignItems: 'center',
    gap: 5,
  },
  presetThumb: {
    width: 82,
    height: 98,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 2,
    borderColor: COLORS.borderLight,
    position: 'relative',
  },
  presetThumbSelected: {
    borderColor: COLORS.brand,
  },
  presetCheckBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 20,
    height: 20,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  presetLabelSelected: {
    color: COLORS.brandLight,
    fontWeight: '600',
  },
  hStrip: {
    gap: 10,
  },
  viewModeCard: {
    width: 86,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    gap: 5,
  },
  viewModeCardSelected: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRose,
  },
  viewModeLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  viewModeLabelSelected: {
    color: COLORS.brandRose,
  },
  portraitControls: {
    gap: 8,
  },
  demoLink: {
    minHeight: 28,
    paddingHorizontal: 10,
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
  modelCard: {
    minWidth: 118,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 6,
  },
  modelCardSelected: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRose,
  },
  modelCardDisabled: {
    opacity: 0.45,
  },
  modelTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modelLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  modelLabelSelected: {
    color: COLORS.brandRose,
  },
  modelBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  modelTag: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  modelPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  modelPrice: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.brandRose,
    fontVariant: ['tabular-nums'],
  },
  textInput: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 15,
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
  fullscreenModalBg: {
    flex: 1,
    backgroundColor: 'rgba(9, 9, 11, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  fullscreenCloseBtn: {
    position: 'absolute',
    right: 16,
    zIndex: 10,
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.glassButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenImageFrame: {
    width: '100%',
    ...(Platform.OS === 'web' ? { maxWidth: 430 } : null),
    height: '82%',
    borderRadius: RADII.media,
    overflow: 'hidden',
    position: 'relative',
  },
  modeTrackWrap: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 2,
    backgroundColor: COLORS.bgApp,
  },
  headerInkPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 16,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInkPillText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textOnInk,
  },
  headerSoftPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSoftPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
