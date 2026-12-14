import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { getApiBaseUrl, type DataMode } from '@/config/env';
import { mapExploreSnapshotToTemplates } from '@/domain/influencer/explore-adapter';
import {
  DEFAULT_PRICING_CONFIG,
  buildStreamerCharacterSelection,
  extractGatewayPricing,
  hydrateMultiviewTasks,
  isCharacterRouteUnavailableError,
  mergeGatewayCharactersIntoIdentities,
  mergeLocalVideoTaskMetadata,
  normalizeGatewayTask,
  parseGatewayCapabilities,
  shouldUseDirectPhotoIdentityFallback,
  type GatewayCapabilities,
  type LivePricingConfig,
} from '@/domain/influencer/live-adapters';
import { isDirectHttpMediaUrl, isOwnedGatewayReferenceUrl } from '@/domain/influencer/media-save';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import { quoteCharacterCredits, quoteVideoCredits } from '@/domain/influencer/pricing';
import {
  DEFAULT_STYLE_OVERRIDES,
  buildMotionReferencePlan,
  compileRemakePrompt,
  countIdentityShots,
  resolveRemakeMotionMode,
  type MotionStyleRefInput,
} from '@/domain/influencer/remake-recipe';
import {
  RESEARCH_PLATFORM_META,
  buildSafeVideoUploadFileName,
  classifyExtractUrl,
  formatResearchGatewayError,
  normalizeGatewayResearchVideo,
  validateExtractedVideoForRemake,
} from '@/domain/influencer/research-video';
import { createIdempotentRequestId } from '@/domain/influencer/request-id';
import type {
  ExtractedVideoInfo,
  IdentityKind,
  IdentityShots,
  InfluencerTask,
  MediaVideoMeta,
  PolishLevel,
  RefImageItem,
  ShotSlotId,
  StreamerIdentity,
  StyleDimensionId,
  StyleOverrides,
} from '@/domain/influencer/types';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import {
  resolveBundledAssetToLocalFile,
  resolveLocalFileMeta,
} from '@/services/api/media-probe';
import { uploadLocalMediaToGateway } from '@/services/api/media-upload';
import {
  downloadExtractedVideoToCache,
  type CachedExtractedVideo,
} from '@/services/api/research-media-service';
import {
  EXTRACT_COVERS,
  HERO_TEMPLATES,
  INITIAL_STARMIR_WORKS,
  POLISH_MODES,
  STUDIO_MAKEUPS,
  STYLE_PRESETS,
  createInitialIdentities,
  type HeroTemplateItem,
} from '@/services/api/starmiro-catalog';
import {
  loadPersistedIdentities,
  savePersistedIdentities,
} from '@/services/storage/identity-storage';
import { useAuthStore } from './auth-store';
import { useToastStore } from './toast-store';

export type WorksFilter = 'all' | 'character' | 'video' | 'running';
export type StudioEntryMode = 'fresh' | 'prefill';
export type RemakeScrollTarget = 'top' | 'style' | null;

const LOCK_360_CREDITS_FALLBACK = 4;
const DEFAULT_GATEWAY_CAPABILITIES: GatewayCapabilities = {
  creationEnabled: null,
  video1080pAvailable: null,
  characterAvailable: null,
  referenceImageAvailable: null,
  multiviewAvailable: null,
};
const DEMO_WORK_IDS = new Set(['w1', 'w2', 'w3', 'w4']);
const MAX_CUSTOM_REF_IMAGES = 3;
const uploadedStyleAssetUrlCache = new Map<number, string>();

export interface SaveIdentityInput {
  name: string;
  shots: IdentityShots;
  shotMeta?: Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>>;
  polishLevel: PolishLevel;
  makeupId: string;
  enable360: boolean;
  setAsDefault: boolean;
}

interface PrepareRemakeOpts {
  identityId?: string;
  video?: MediaVideoMeta;
  styleDim?: StyleDimensionId;
  scrollToStyle?: boolean;
}

interface WorkbenchState {
  identities: StreamerIdentity[];
  defaultIdentityId: string;
  selectedIdentityId: string;
  identityLibTab: IdentityKind;
  studioEntryMode: StudioEntryMode;

  refVideo: MediaVideoMeta | null;
  activeStyleDim: StyleDimensionId;
  styleOverrides: StyleOverrides;
  customRefImages: RefImageItem[];
  remakeScrollTarget: RemakeScrollTarget;

  liveExploreHero: HeroTemplateItem[];
  liveExploreTemplates: HeroTemplateItem[];
  loadingExplore: boolean;
  exploreLoaded: boolean;
  exploreError: boolean;
  gatewayCapabilities: GatewayCapabilities;
  localVideoMetaByTaskId: Record<string, { title: string; cover?: string | number }>;

  extractedVideo: ExtractedVideoInfo | null;
  extracting: boolean;

  worksFilter: WorksFilter;
  works: InfluencerTask[];
  submitting: boolean;
  syncingTasks: boolean;

  pricingConfig: LivePricingConfig;
  pendingMultiviewTaskIds: Record<string, boolean>;

  hydrateForSession: (mode: DataMode, token: string | null) => Promise<void>;
  loadLiveExplore: () => Promise<void>;
  refreshLivePricing: () => Promise<void>;

  setDefaultIdentity: (id: string) => void;
  selectIdentityForRemake: (id: string) => void;
  setIdentityLibTab: (tab: IdentityKind) => void;
  prepareStudio: (mode: StudioEntryMode) => void;
  saveNewIdentity: (input: SaveIdentityInput) => Promise<boolean>;

  prepareRemake: (opts?: PrepareRemakeOpts) => void;
  clearRemakeScrollTarget: () => void;
  setRefVideo: (video: MediaVideoMeta | null) => void;
  updateRefVideoDuration: (durationSec: number) => void;
  setActiveStyleDim: (dim: StyleDimensionId) => void;
  setStyleOverride: (dim: StyleDimensionId, presetId: string) => void;
  resetStyleOverrides: () => void;
  addCustomRefImage: (item: RefImageItem) => void;
  removeCustomRefImage: (id: string) => void;
  clearCustomRefImages: () => void;
  submitRemakeGeneration: () => Promise<boolean>;

  extractVideoFromUrl: (
    rawUrl: string,
    opts?: { quality?: string },
  ) => Promise<{ ok: true; info: ExtractedVideoInfo } | { ok: false; reason: string }>;
  selectExtractedVariant: (spec: string) => void;
  ensureExtractedVideoCached: () => Promise<CachedExtractedVideo>;
  handoffExtractedToRemake: () => Promise<{ ok: true } | { ok: false; reason: string }>;
  markExtractedSaved: (silent?: boolean) => void;
  clearExtractedVideo: () => void;

  setWorksFilter: (filter: WorksFilter) => void;
  generateMultiViewForTask: (taskId: string) => Promise<void>;
  deleteWork: (taskId: string) => void;
  syncLiveTasks: () => Promise<void>;
}

function makeHexToken(): string {
  const bytes = Crypto.getRandomBytes(6);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getDefaultRefVideo(): MediaVideoMeta {
  const first = HERO_TEMPLATES[0];
  return {
    uri: `mock://${first.id}.mp4`,
    fileName: first.title,
    container: 'mp4',
    durationSec: first.duration,
    rawDurationSec: first.duration,
    width: 1080,
    height: 1920,
    fps: 30,
    cover: first.coverAsset,
  };
}

function dedupeIdentities(list: StreamerIdentity[]): StreamerIdentity[] {
  const seen = new Set<string>();
  const result: StreamerIdentity[] = [];
  for (const item of list) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

export const useWorkbenchStore = create<WorkbenchState>((set, get) => ({
  identities: createInitialIdentities(),
  defaultIdentityId: 'id_knit',
  selectedIdentityId: 'id_knit',
  identityLibTab: 'self',
  studioEntryMode: 'fresh',

  refVideo: getDefaultRefVideo(),
  activeStyleDim: 'outfit',
  styleOverrides: { ...DEFAULT_STYLE_OVERRIDES },
  customRefImages: [],
  remakeScrollTarget: null,

  liveExploreHero: [],
  liveExploreTemplates: [],
  loadingExplore: false,
  exploreLoaded: false,
  exploreError: false,
  gatewayCapabilities: { ...DEFAULT_GATEWAY_CAPABILITIES },
  localVideoMetaByTaskId: {},

  extractedVideo: null,
  extracting: false,

  worksFilter: 'all',
  works: INITIAL_STARMIR_WORKS,
  submitting: false,
  syncingTasks: false,

  pricingConfig: DEFAULT_PRICING_CONFIG,
  pendingMultiviewTaskIds: {},

  async hydrateForSession(mode, token) {
    const persisted = await loadPersistedIdentities();
    const currentNonDemo = get().identities.filter((x) => !x.isDemo);

    if (mode === 'mock') {
      const merged = dedupeIdentities([
        ...persisted.identities,
        ...currentNonDemo,
        ...createInitialIdentities(),
      ]);
      const defId =
        persisted.defaultIdentityId && merged.some((x) => x.id === persisted.defaultIdentityId)
          ? persisted.defaultIdentityId
          : 'id_knit';
      const currSel = get().selectedIdentityId;
      const selId = merged.some((x) => x.id === currSel) ? currSel : defId;

      set({
        identities: merged,
        defaultIdentityId: defId,
        selectedIdentityId: selId,
        refVideo: get().refVideo ?? getDefaultRefVideo(),
        works: get().works.length > 0 ? get().works : INITIAL_STARMIR_WORKS,
        pricingConfig: DEFAULT_PRICING_CONFIG,
        exploreError: false,
        gatewayCapabilities: { ...DEFAULT_GATEWAY_CAPABILITIES },
        pendingMultiviewTaskIds: {},
      });
      return;
    }

    // Live Gateway Mode: strip mock:// artifacts and demo identities cleanly.
    const liveIdentities = dedupeIdentities([...persisted.identities, ...currentNonDemo]);
    const defId =
      persisted.defaultIdentityId && liveIdentities.some((x) => x.id === persisted.defaultIdentityId)
        ? persisted.defaultIdentityId
        : liveIdentities[0]?.id ?? '';
    const currSel = get().selectedIdentityId;
    const selId = liveIdentities.some((x) => x.id === currSel) ? currSel : defId;

    const currRefVideo = get().refVideo;
    const cleanRefVideo =
      currRefVideo && !currRefVideo.uri.startsWith('mock://') ? currRefVideo : null;

    const existingWorks = get().works;
    const onlyDemoWorks =
      existingWorks.length > 0 && existingWorks.every((w) => DEMO_WORK_IDS.has(w.task_id));
    const currExtracted = get().extractedVideo;

    set({
      identities: liveIdentities,
      defaultIdentityId: defId,
      selectedIdentityId: selId,
      refVideo: cleanRefVideo,
      extractedVideo: currExtracted?.isMock ? null : currExtracted,
      works: !token || onlyDemoWorks ? [] : existingWorks,
      localVideoMetaByTaskId: !token ? {} : get().localVideoMetaByTaskId,
    });

    const jobs: Promise<void>[] = [get().loadLiveExplore()];
    if (token) {
      jobs.push(get().refreshLivePricing(), get().syncLiveTasks());
    }
    await Promise.all(jobs);
  },

  async loadLiveExplore() {
    if (get().loadingExplore) return;
    set({ loadingExplore: true, exploreError: false });
    try {
      const token = useAuthStore.getState().token;
      const snapshot = await gatewayApi.fetchExplore('app', token);
      const { heroTemplates, allTemplates } = mapExploreSnapshotToTemplates(
        snapshot,
        getApiBaseUrl(),
      );
      set({
        liveExploreHero: heroTemplates,
        liveExploreTemplates: allTemplates,
        exploreLoaded: true,
        exploreError: false,
      });
    } catch {
      set({ exploreError: true });
    } finally {
      set({ loadingExplore: false });
    }
  },

  async refreshLivePricing() {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live') return;
    try {
      const [pricingRes, groupsRes, optionsRes] = await Promise.allSettled([
        gatewayApi.fetchPricing(auth.token),
        auth.token ? gatewayApi.fetchUserGroups(auth.token) : Promise.resolve(null),
        auth.token ? gatewayApi.fetchOptions(auth.token) : Promise.resolve(null),
      ]);
      const pricingData = pricingRes.status === 'fulfilled' ? pricingRes.value : null;
      const groupsData = groupsRes.status === 'fulfilled' ? groupsRes.value : null;
      const optionsData = optionsRes.status === 'fulfilled' ? optionsRes.value : null;
      set({
        pricingConfig: extractGatewayPricing(pricingData, groupsData, optionsData),
        gatewayCapabilities: parseGatewayCapabilities(optionsData),
      });
    } catch {
      // Keep safe defaults when pricing endpoints are temporarily unreachable.
    }
  },

  setDefaultIdentity(id) {
    const target = get().identities.find((x) => x.id === id);
    if (!target) return;
    set({ defaultIdentityId: id, selectedIdentityId: id });
    void savePersistedIdentities(get().identities, id);
    useToastStore.getState().show(`已将「${target.name}」设为默认`, 'success');
  },

  selectIdentityForRemake(id) {
    set({ selectedIdentityId: id });
  },

  setIdentityLibTab(identityLibTab) {
    set({ identityLibTab });
  },

  prepareStudio(studioEntryMode) {
    set({ studioEntryMode });
  },

  async saveNewIdentity(input) {
    if (!input.shots.front) {
      useToastStore.getState().show('请先采集正脸照片', 'error');
      return false;
    }

    const auth = useAuthStore.getState();
    if (auth.isGuest) {
      auth.openLoginGate(() => {
        void get().saveNewIdentity(input);
      });
      return false;
    }

    const pricing = get().pricingConfig;
    const charQuote = quoteCharacterCredits(pricing.characterUnitPriceUsd, pricing.groupRatio);
    const unitCredits = Math.round(charQuote?.credits ?? LOCK_360_CREDITS_FALLBACK);
    const cost = input.enable360 ? unitCredits : 0;

    const makeup = STUDIO_MAKEUPS.find((m) => m.id === input.makeupId) ?? STUDIO_MAKEUPS[0];
    const polish = POLISH_MODES.find((p) => p.value === input.polishLevel) ?? POLISH_MODES[1];
    const finalName = input.name.trim() || makeup.suggestName;
    const shotsCount = countIdentityShots(input.shots);
    const previewAsset = input.makeupId === 'raw' ? input.shots.front : makeup.asset;

    if (auth.dataMode === 'mock') {
      if (cost > 0 && auth.credits < cost) {
        auth.openPaywall(cost, async () => {
          await get().saveNewIdentity(input);
        });
        return false;
      }
      if (cost > 0) {
        useAuthStore.setState({
          rawQuota: Math.max(0, auth.rawQuota - cost * 50_000),
          credits: Math.max(0, Math.round((auth.credits - cost) * 100) / 100),
        });
      }

      const newId = `id_${Date.now()}`;
      const newIdentity: StreamerIdentity = {
        id: newId,
        kind: 'self',
        name: finalName,
        shotsCount,
        has360: input.enable360,
        polishLevel: polish.value,
        polishLabel: polish.label,
        makeupId: makeup.id,
        makeupLabel: makeup.name,
        previewAsset,
        shots: { ...input.shots },
        multiviewAsset: input.enable360 ? (MEDIA_ASSETS.starmiroMultiview360 as number) : undefined,
        isDemo: false,
      };

      const nextIdentities = [newIdentity, ...get().identities];
      const nextDefaultId = input.setAsDefault ? newId : get().defaultIdentityId;
      const nextWorks = input.enable360
        ? [
            {
              task_id: createIdempotentRequestId('char', makeHexToken()),
              kind: 'character' as const,
              status: 'succeeded' as const,
              progress: 100,
              title: `${finalName} 360°`,
              tier: 'normal' as const,
              image_uri: previewAsset,
              multiview_uri: MEDIA_ASSETS.starmiroMultiview360 as number,
              multiview_status: 'succeeded' as const,
              params: [polish.label, makeup.name, '360° 锁脸'],
            },
            ...get().works,
          ]
        : get().works;

      set({
        identities: nextIdentities,
        defaultIdentityId: nextDefaultId,
        selectedIdentityId: input.setAsDefault ? newId : get().selectedIdentityId,
        identityLibTab: 'self',
        works: nextWorks,
      });

      void savePersistedIdentities(nextIdentities, nextDefaultId);
      useToastStore
        .getState()
        .show(input.setAsDefault ? '已存入形象库并设为默认' : '已存入我的形象库', 'success');
      return true;
    }

    // Live Gateway Mode
    if (!auth.token) {
      auth.openLoginGate(() => {
        void get().saveNewIdentity(input);
      });
      return false;
    }

    if (typeof input.shots.front !== 'string') {
      useToastStore.getState().show('Live 模式请拍摄或从相册选取真实正脸照', 'error');
      return false;
    }

    set({ submitting: true });
    try {
      const remoteShots: Partial<Record<ShotSlotId, string>> = {};
      for (const slot of ['front', 'half', 'full'] as ShotSlotId[]) {
        const uri = input.shots[slot];
        if (typeof uri !== 'string' || !uri) continue;
        if (uri.startsWith('http')) {
          remoteShots[slot] = uri;
          continue;
        }
        if (uri.startsWith('mock://')) continue;
        const meta = await resolveLocalFileMeta({
          uri,
          knownBytes: input.shotMeta?.[slot]?.bytes,
          knownMime: input.shotMeta?.[slot]?.mimeType,
          fallbackMime: 'image/jpeg',
        });
        if (meta.bytes > 0) {
          const check = validateImageCandidate(meta);
          if (!check.ok) {
            throw new GatewayError(check.reason || '图片校验失败');
          }
        }
        const ext = meta.mimeType === 'image/png' ? 'png' : meta.mimeType === 'image/webp' ? 'webp' : 'jpg';
        const uploaded = await uploadLocalMediaToGateway({
          token: auth.token,
          localUri: uri,
          fileName: `${slot}-${Date.now()}.${ext}`,
          mimeType: meta.mimeType,
          fileSize: meta.bytes > 0 ? meta.bytes : undefined,
        });
        remoteShots[slot] = uploaded.fileUrl;
      }

      const frontUrl = remoteShots.front;
      if (!frontUrl) {
        throw new GatewayError('Live 模式请上传真实正脸照片');
      }

      const caps = get().gatewayCapabilities;
      let charTask: InfluencerTask | null = null;
      let usedDirectPhotoFallback = shouldUseDirectPhotoIdentityFallback(caps);

      if (!usedDirectPhotoFallback) {
        try {
          charTask = await gatewayApi.createCharacter(auth.token, {
            request_id: createIdempotentRequestId('char', makeHexToken()),
            tier: 'normal',
            selection: buildStreamerCharacterSelection(input.polishLevel, input.makeupId),
            brief: '',
            image_url: frontUrl,
          });
        } catch (charErr) {
          if (isCharacterRouteUnavailableError(charErr)) {
            usedDirectPhotoFallback = true;
          } else {
            throw charErr;
          }
        }
      }

      let triggeredMultiviewNow = false;
      const nextPendingMultiview = { ...get().pendingMultiviewTaskIds };
      if (
        !usedDirectPhotoFallback &&
        input.enable360 &&
        caps.multiviewAvailable !== false &&
        charTask?.task_id
      ) {
        if (charTask.status === 'succeeded') {
          await gatewayApi.createMultiView(
            auth.token,
            charTask.task_id,
            createIdempotentRequestId('mv', makeHexToken()),
          );
          triggeredMultiviewNow = true;
        } else {
          nextPendingMultiview[charTask.task_id] = true;
        }
      }

      const newId = charTask?.task_id ? `gw_${charTask.task_id}` : `id_${Date.now()}`;
      const newIdentity: StreamerIdentity = {
        id: newId,
        ...(charTask?.task_id ? { gatewayTaskId: charTask.task_id } : {}),
        kind: 'self',
        name: finalName,
        shotsCount,
        has360: !usedDirectPhotoFallback && input.enable360 && triggeredMultiviewNow,
        polishLevel: polish.value,
        polishLabel: polish.label,
        makeupId: makeup.id,
        makeupLabel: makeup.name,
        previewAsset: frontUrl,
        shots: { ...input.shots },
        shotMeta: input.shotMeta,
        remoteShots,
        isDemo: false,
      };

      const nextIdentities = [newIdentity, ...get().identities];
      const nextDefaultId = input.setAsDefault ? newId : get().defaultIdentityId || newId;

      set({
        identities: nextIdentities,
        defaultIdentityId: nextDefaultId,
        selectedIdentityId: input.setAsDefault ? newId : get().selectedIdentityId || newId,
        identityLibTab: 'self',
        pendingMultiviewTaskIds: nextPendingMultiview,
      });

      void savePersistedIdentities(nextIdentities, nextDefaultId);
      if (!usedDirectPhotoFallback) {
        await get().syncLiveTasks();
      }

      if (usedDirectPhotoFallback) {
        useToastStore
          .getState()
          .show(
            input.enable360
              ? '已保存实拍形象，云端定妆暂不可用'
              : input.setAsDefault
                ? '已存入形象库并设为默认'
                : '已存入我的形象库',
            'success',
          );
      } else if (input.enable360 && !triggeredMultiviewNow) {
        useToastStore.getState().show('角色建档已提交，完成后自动生成 360° 定妆', 'success');
      } else {
        useToastStore
          .getState()
          .show(input.setAsDefault ? '已存入形象库并设为默认' : '已存入我的形象库', 'success');
      }
      return true;
    } catch (err) {
      if (err instanceof GatewayError && err.isInsufficientCredits) {
        auth.openPaywall(Math.max(cost, unitCredits), async () => {
          await get().saveNewIdentity(input);
        });
        return false;
      }
      useToastStore.getState().show(err instanceof Error ? err.message : '保存形象失败', 'error');
      return false;
    } finally {
      set({ submitting: false });
    }
  },

  prepareRemake(opts = {}) {
    const state = get();
    const targetIdentityId = opts.identityId
      ?? (state.identities.some((x) => x.id === state.selectedIdentityId)
        ? state.selectedIdentityId
        : state.defaultIdentityId);
    set({
      selectedIdentityId: targetIdentityId,
      ...(opts.video ? { refVideo: opts.video } : {}),
      ...(opts.styleDim ? { activeStyleDim: opts.styleDim } : {}),
      remakeScrollTarget: opts.scrollToStyle ? 'style' : 'top',
    });
  },

  clearRemakeScrollTarget() {
    set({ remakeScrollTarget: null });
  },

  setRefVideo(refVideo) {
    set({ refVideo });
  },

  updateRefVideoDuration(durationSec) {
    const current = get().refVideo;
    if (!current) return;
    set({ refVideo: { ...current, durationSec } });
  },

  setActiveStyleDim(activeStyleDim) {
    set({ activeStyleDim });
  },

  setStyleOverride(dim, presetId) {
    set({
      styleOverrides: {
        ...get().styleOverrides,
        [dim]: presetId,
      },
    });
  },

  resetStyleOverrides() {
    set({ styleOverrides: { ...DEFAULT_STYLE_OVERRIDES } });
    useToastStore.getState().show('已重置为跟随原片', 'info');
  },

  addCustomRefImage(item) {
    const current = get().customRefImages;
    if (current.length >= MAX_CUSTOM_REF_IMAGES) {
      useToastStore.getState().show(`最多添加 ${MAX_CUSTOM_REF_IMAGES} 张自定义参考图`, 'info');
      return;
    }
    set({ customRefImages: [...current, item] });
    useToastStore.getState().show('已添加参考图', 'success');
  },

  removeCustomRefImage(id) {
    set({ customRefImages: get().customRefImages.filter((x) => x.id !== id) });
  },

  clearCustomRefImages() {
    set({ customRefImages: [] });
  },

  async submitRemakeGeneration() {
    const auth = useAuthStore.getState();
    if (auth.isGuest) {
      auth.openLoginGate(() => {
        void get().submitRemakeGeneration();
      });
      return false;
    }

    const state = get();
    const activeIdentity =
      state.identities.find((x) => x.id === state.selectedIdentityId) ??
      state.identities.find((x) => x.id === state.defaultIdentityId) ??
      state.identities[0];

    if (!activeIdentity) {
      useToastStore.getState().show('请先创建或选择出镜形象', 'error');
      return false;
    }
    if (!state.refVideo) {
      useToastStore.getState().show('请先选取参考视频', 'error');
      return false;
    }

    const pricing = state.pricingConfig;
    const quote = quoteVideoCredits(
      state.refVideo.durationSec,
      pricing.videoPricePerSecUsd,
      pricing.groupRatio,
    );
    const needed = Math.round(quote?.credits ?? 11);
    const resolvedMode = resolveRemakeMotionMode(state.styleOverrides);

    const presetLabels: Partial<Record<StyleDimensionId, string>> = {};
    const styleRefs: MotionStyleRefInput[] = [];
    (['outfit', 'scene', 'hair', 'style'] as StyleDimensionId[]).forEach((dim) => {
      const val = state.styleOverrides[dim];
      if (val && val !== 'follow') {
        const hit = STYLE_PRESETS[dim].find((x) => x.id === val);
        if (hit) {
          presetLabels[dim] = hit.name;
          if (typeof hit.asset === 'number') {
            styleRefs.push({ dim, label: hit.name, asset: hit.asset });
          }
        }
      }
    });

    const refPlan = buildMotionReferencePlan({
      identity: activeIdentity,
      styleRefs,
      customRefs: state.customRefImages,
    });

    if (auth.dataMode === 'mock') {
      if (auth.credits < needed) {
        auth.openPaywall(needed, async () => {
          await get().submitRemakeGeneration();
        });
        return false;
      }

      useAuthStore.setState({
        rawQuota: Math.max(0, auth.rawQuota - needed * 50_000),
        credits: Math.max(0, Math.round((auth.credits - needed) * 100) / 100),
      });

      const sceneAsset =
        state.styleOverrides.scene !== 'follow'
          ? STYLE_PRESETS.scene.find((x) => x.id === state.styleOverrides.scene)?.asset
          : undefined;
      const outfitAsset =
        state.styleOverrides.outfit !== 'follow'
          ? STYLE_PRESETS.outfit.find((x) => x.id === state.styleOverrides.outfit)?.asset
          : undefined;
      const cover = sceneAsset ?? outfitAsset ?? state.refVideo.cover ?? activeIdentity.previewAsset;

      const taskId = createIdempotentRequestId('vid', makeHexToken());
      const cleanTitle = state.refVideo.fileName.replace(/\.[^.]+$/, '') || activeIdentity.name;
      const newTask: InfluencerTask = {
        task_id: taskId,
        kind: 'video',
        status: 'running',
        progress: 25,
        title: cleanTitle,
        mode: resolvedMode,
        duration_sec: state.refVideo.durationSec,
        image_uri: cover,
        params: [activeIdentity.name, '深度动捕', '1080p', `${state.refVideo.durationSec} 秒`],
      };

      set({ works: [newTask, ...state.works] });
      useToastStore.getState().show('已加入深度复刻队列', 'success');

      const tick = () => {
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 38);
        const done = nextProg >= 100;
        set({
          works: get().works.map((w) =>
            w.task_id === taskId
              ? {
                  ...w,
                  progress: nextProg,
                  status: done ? 'succeeded' : w.status,
                }
              : w,
          ),
        });
        if (done) {
          useToastStore.getState().show(`「${newTask.title}」已生成完成`, 'success');
        } else {
          setTimeout(tick, 900);
        }
      };
      setTimeout(tick, 900);
      return true;
    }

    // Live Gateway Mode
    if (!auth.token) {
      auth.openLoginGate(() => {
        void get().submitRemakeGeneration();
      });
      return false;
    }

    if (state.gatewayCapabilities.creationEnabled === false) {
      useToastStore.getState().show('网关暂未开启移动端创建权限，请检查服务端配置', 'error');
      return false;
    }

    if (state.refVideo.uri.startsWith('mock://')) {
      useToastStore.getState().show('Live 模式请选取在线模板或相册参考视频', 'error');
      return false;
    }

    set({ submitting: true });
    try {
      const uploadedImgs: string[] = [];
      const uploadedRefs: { imageIndex: number; kind: 'identity' | 'style' | 'custom'; roleLabel: string; detail?: string }[] = [];
      const cachedRemoteShots: Partial<Record<ShotSlotId, string>> = {
        ...(activeIdentity.remoteShots ?? {}),
      };
      let updatedIdentityCache = false;
      let nextCustomRefs = [...state.customRefImages];
      let updatedCustomRefs = false;

      for (const planItem of refPlan) {
        let resolvedUrl = planItem.remoteUrl;

        if (!resolvedUrl && planItem.assetModule !== undefined) {
          resolvedUrl = uploadedStyleAssetUrlCache.get(planItem.assetModule);
          if (!resolvedUrl) {
            const bundled = await resolveBundledAssetToLocalFile(
              planItem.assetModule,
              planItem.fileName,
            );
            const uploaded = await uploadLocalMediaToGateway({
              token: auth.token,
              localUri: bundled.localUri,
              fileName: bundled.fileName,
              mimeType: bundled.mimeType,
            });
            resolvedUrl = uploaded.fileUrl;
            uploadedStyleAssetUrlCache.set(planItem.assetModule, resolvedUrl);
          }
        } else if (!resolvedUrl && planItem.localUri) {
          const meta = await resolveLocalFileMeta({
            uri: planItem.localUri,
            knownBytes: planItem.bytes,
            knownMime: planItem.mimeType,
            fallbackMime: 'image/jpeg',
          });
          if (meta.bytes > 0) {
            const check = validateImageCandidate(meta);
            if (!check.ok) {
              throw new GatewayError(check.reason || '参考图片校验失败');
            }
          }
          const ext = meta.mimeType === 'image/png' ? 'png' : meta.mimeType === 'image/webp' ? 'webp' : 'jpg';
          const uploaded = await uploadLocalMediaToGateway({
            token: auth.token,
            localUri: planItem.localUri,
            fileName: `${planItem.fileName}.${ext}`,
            mimeType: meta.mimeType,
            fileSize: meta.bytes > 0 ? meta.bytes : undefined,
          });
          resolvedUrl = uploaded.fileUrl;

          if (planItem.kind === 'identity' && planItem.slot) {
            cachedRemoteShots[planItem.slot] = resolvedUrl;
            updatedIdentityCache = true;
          } else if (planItem.kind === 'custom') {
            nextCustomRefs = nextCustomRefs.map((c) =>
              c.uri === planItem.localUri ? { ...c, remoteUrl: resolvedUrl } : c,
            );
            updatedCustomRefs = true;
          }
        }

        if (resolvedUrl) {
          uploadedImgs.push(resolvedUrl);
          uploadedRefs.push({
            imageIndex: uploadedImgs.length,
            kind: planItem.kind,
            roleLabel: planItem.roleLabel,
            detail: planItem.detail,
          });
        }
      }

      if (uploadedImgs.length === 0) {
        throw new GatewayError('Live 网关模式需先采集或建档真实本人形象');
      }

      if (updatedIdentityCache) {
        const nextIdentities = get().identities.map((x) =>
          x.id === activeIdentity.id ? { ...x, remoteShots: cachedRemoteShots } : x,
        );
        set({ identities: nextIdentities });
        void savePersistedIdentities(nextIdentities, get().defaultIdentityId);
      }

      if (updatedCustomRefs) {
        set({ customRefImages: nextCustomRefs });
      }

      let videoUrl = state.refVideo.uploadedGatewayUrl ?? '';
      if (!videoUrl) {
        if (
          state.refVideo.sourceKind === 'explore' ||
          state.refVideo.sourceKind === 'work' ||
          isOwnedGatewayReferenceUrl(state.refVideo.uri, getApiBaseUrl())
        ) {
          videoUrl = state.refVideo.uri;
        } else {
          let localVideoUri = state.refVideo.uri;
          let knownBytes = state.refVideo.bytes;
          let knownMime = state.refVideo.mimeType;

          if (isDirectHttpMediaUrl(localVideoUri)) {
            const downloaded = await downloadExtractedVideoToCache({
              downloadUrl: state.refVideo.downloadUrl || localVideoUri,
              expiresAt: state.refVideo.mediaExpiresAt,
              container: state.refVideo.container === 'mov' ? 'mov' : 'mp4',
              cacheKey: state.refVideo.sourcePlatform ?? 'ref',
            });
            localVideoUri = downloaded.localUri;
            knownBytes = downloaded.bytes;
            knownMime = downloaded.mimeType;
          }

          const videoMeta = await resolveLocalFileMeta({
            uri: localVideoUri,
            knownBytes,
            knownMime,
            fallbackMime: state.refVideo.container === 'mov' ? 'video/quicktime' : 'video/mp4',
          });
          if (videoMeta.bytes <= 0) {
            throw new GatewayError('无法读取参考视频文件，请重新提取或选取');
          }
          const safeFileName = buildSafeVideoUploadFileName(
            state.refVideo.fileName,
            state.refVideo.container === 'mov' ? 'mov' : 'mp4',
            state.refVideo.sourcePlatform,
          );
          const uploadedVid = await uploadLocalMediaToGateway({
            token: auth.token,
            localUri: localVideoUri,
            fileName: safeFileName,
            mimeType: videoMeta.mimeType,
            fileSize: videoMeta.bytes,
          });
          videoUrl = uploadedVid.fileUrl;

          const latestRef = get().refVideo;
          if (latestRef && latestRef.uri === state.refVideo.uri) {
            set({
              refVideo: {
                ...latestRef,
                uri: localVideoUri,
                bytes: videoMeta.bytes,
                mimeType: videoMeta.mimeType,
                uploadedGatewayUrl: videoUrl,
              },
            });
          }
        }
      }

      const finalMotionPrompt = compileRemakePrompt(
        activeIdentity,
        state.styleOverrides,
        presetLabels,
        uploadedRefs,
      );

      const created = await gatewayApi.createVideo(auth.token, {
        request_id: createIdempotentRequestId('vid', makeHexToken()),
        mode: resolvedMode,
        image_urls: uploadedImgs,
        video_url: videoUrl,
        resolution: '1080p',
        prompt: finalMotionPrompt,
      });

      const cleanTitle = state.refVideo.fileName.replace(/\.[^.]+$/, '') || activeIdentity.name;
      if (created?.task_id) {
        set({
          localVideoMetaByTaskId: {
            ...get().localVideoMetaByTaskId,
            [created.task_id]: {
              title: cleanTitle,
              cover: state.refVideo.cover ?? activeIdentity.previewAsset,
            },
          },
        });
      }

      await get().syncLiveTasks();
      void auth.refreshProfile();
      useToastStore.getState().show('已提交深度复刻任务', 'success');
      return true;
    } catch (err) {
      if (err instanceof GatewayError && err.isInsufficientCredits) {
        auth.openPaywall(needed, async () => {
          await get().submitRemakeGeneration();
        });
        return false;
      }
      useToastStore.getState().show(err instanceof Error ? err.message : '提交失败，请重试', 'error');
      return false;
    } finally {
      set({ submitting: false });
    }
  },

  async extractVideoFromUrl(rawUrl, opts) {
    const classified = classifyExtractUrl(rawUrl);
    if (!classified.ok) {
      return { ok: false, reason: classified.reason };
    }

    const auth = useAuthStore.getState();

    if (classified.kind === 'direct') {
      const meta = RESEARCH_PLATFORM_META.direct;
      const info: ExtractedVideoInfo = {
        id: `direct_${Date.now()}`,
        url: classified.url,
        canonicalUrl: classified.url,
        platformKey: 'direct',
        platform: meta.label,
        title: meta.mockTitle,
        durationSec: null,
        coverAsset: EXTRACT_COVERS[classified.presetKey],
        streamUrl: classified.url,
        downloadUrl: classified.url,
        selectedQuality: 'default',
        variants: [
          {
            spec: 'default',
            streamUrl: classified.url,
            downloadUrl: classified.url,
          },
        ],
        warnings: [],
        cachedLocalUris: {},
        savedToAlbum: false,
        isMock: false,
      };
      set({ extractedVideo: info });
      useToastStore.getState().show('已识别直链视频', 'success');
      return { ok: true, info };
    }

    if (auth.dataMode === 'mock') {
      const meta = RESEARCH_PLATFORM_META[classified.platform];
      const info: ExtractedVideoInfo = {
        id: `mock_${classified.platform}_${Date.now()}`,
        url: classified.url,
        canonicalUrl: classified.url,
        platformKey: classified.platform,
        platform: meta.label,
        title: meta.mockTitle,
        durationSec: meta.mockDurationSec,
        width: 1080,
        height: 1920,
        codec: 'h264',
        coverAsset: EXTRACT_COVERS[classified.presetKey],
        selectedQuality: '1080p',
        variants: [
          {
            spec: '1080p',
            width: 1080,
            height: 1920,
            codec: 'h264',
            streamUrl: `mock://extracted-${classified.platform}-1080p.mp4`,
            downloadUrl: `mock://extracted-${classified.platform}-1080p.mp4`,
          },
          {
            spec: '720p',
            width: 720,
            height: 1280,
            codec: 'h264',
            streamUrl: `mock://extracted-${classified.platform}-720p.mp4`,
            downloadUrl: `mock://extracted-${classified.platform}-720p.mp4`,
          },
        ],
        warnings: [],
        cachedLocalUris: {},
        savedToAlbum: false,
        isMock: true,
      };
      set({ extractedVideo: info });
      useToastStore.getState().show('已提取无水印视频', 'success');
      return { ok: true, info };
    }

    if (auth.isGuest || !auth.token) {
      auth.openLoginGate(() => {
        void get().extractVideoFromUrl(rawUrl, opts);
      });
      return { ok: false, reason: '' };
    }

    set({ extracting: true });
    try {
      const dto = await gatewayApi.extractResearchVideo(auth.token, {
        url: classified.url,
        quality: opts?.quality ?? 'highest',
      });
      const info = normalizeGatewayResearchVideo(
        dto,
        getApiBaseUrl(),
        classified.url,
        EXTRACT_COVERS[classified.presetKey],
      );
      set({ extractedVideo: info });
      void auth.refreshProfile();
      useToastStore.getState().show('已提取无水印视频', 'success');
      return { ok: true, info };
    } catch (err) {
      if (err instanceof GatewayError && err.isInsufficientCredits) {
        auth.openPaywall(1, async () => {
          await get().extractVideoFromUrl(rawUrl, opts);
        });
        return { ok: false, reason: '' };
      }
      const reason =
        err instanceof GatewayError
          ? formatResearchGatewayError(err)
          : err instanceof Error && err.message
            ? err.message
            : '视频提取失败，请稍后重试';
      useToastStore.getState().show(reason, 'error');
      return { ok: false, reason };
    } finally {
      set({ extracting: false });
    }
  },

  selectExtractedVariant(spec) {
    const curr = get().extractedVideo;
    if (!curr || curr.selectedQuality === spec) return;
    const hit = curr.variants.find((v) => v.spec === spec);
    if (!hit) return;
    set({
      extractedVideo: {
        ...curr,
        selectedQuality: hit.spec,
        width: hit.width ?? curr.width,
        height: hit.height ?? curr.height,
        codec: hit.codec ?? curr.codec,
        bitrateKbps: hit.bitrateKbps ?? curr.bitrateKbps,
        fileSizeBytes: hit.fileSizeBytes ?? curr.fileSizeBytes,
        streamUrl: hit.streamUrl,
        downloadUrl: hit.downloadUrl,
        savedToAlbum: false,
      },
    });
  },

  async ensureExtractedVideoCached() {
    const curr = get().extractedVideo;
    if (!curr) {
      throw new Error('请先提取视频');
    }
    if (curr.isMock) {
      throw new Error('演示模式暂无真实视频文件');
    }
    const spec = curr.selectedQuality || 'default';
    const existingUri = curr.cachedLocalUris?.[spec];
    const targetUrl = curr.downloadUrl || curr.streamUrl;
    if (!targetUrl) {
      throw new Error('视频下载地址不可用');
    }
    const container: 'mp4' | 'mov' =
      curr.platformKey === 'direct' && /\.mov(\?|#|$)/i.test(targetUrl) ? 'mov' : 'mp4';

    const cached = await downloadExtractedVideoToCache({
      downloadUrl: targetUrl,
      expiresAt: curr.platformKey === 'direct' ? undefined : curr.expiresAt,
      existingLocalUri: existingUri,
      container,
      cacheKey: `${curr.platformKey}-${curr.id}-${spec}`,
    });

    const latest = get().extractedVideo;
    if (latest && latest.id === curr.id) {
      set({
        extractedVideo: {
          ...latest,
          cachedLocalUris: {
            ...(latest.cachedLocalUris ?? {}),
            [spec]: cached.localUri,
          },
        },
      });
    }
    return cached;
  },

  async handoffExtractedToRemake() {
    const curr = get().extractedVideo;
    if (!curr) {
      return { ok: false, reason: '请先提取视频' };
    }
    const auth = useAuthStore.getState();
    const validation = validateExtractedVideoForRemake(curr, auth.dataMode);
    if (!validation.ok) {
      useToastStore.getState().show(validation.reason, 'error');
      return { ok: false, reason: validation.reason };
    }

    if (curr.isMock || auth.dataMode === 'mock') {
      get().prepareRemake({
        video: {
          uri: `mock://extracted-${curr.platformKey}-${curr.id}.mp4`,
          fileName: curr.title,
          container: 'mp4',
          durationSec: validation.effectiveDurationSec,
          rawDurationSec: curr.durationSec ?? validation.effectiveDurationSec,
          width: validation.effectiveWidth,
          height: validation.effectiveHeight,
          cover: curr.coverAsset,
          sourceUrl: curr.canonicalUrl,
          sourcePlatform: curr.platformKey,
          sourcePlatformLabel: curr.platform,
          sourceKind: 'mock',
        },
      });
      if (validation.needsTrimNotice) {
        useToastStore.getState().show('已截取前 30 秒参考片段进入爆款复刻', 'info');
      } else {
        useToastStore.getState().show('已将提取视频加入爆款复刻', 'success');
      }
      return { ok: true };
    }

    try {
      const cached = await get().ensureExtractedVideoCached();
      const container: 'mp4' | 'mov' = cached.mimeType === 'video/quicktime' ? 'mov' : 'mp4';
      get().prepareRemake({
        video: {
          uri: cached.localUri,
          fileName: curr.title,
          container,
          codec: curr.codec,
          durationSec: validation.effectiveDurationSec,
          rawDurationSec: curr.durationSec ?? validation.effectiveDurationSec,
          width: validation.effectiveWidth,
          height: validation.effectiveHeight,
          bytes: cached.bytes,
          mimeType: cached.mimeType,
          cover: curr.coverUrl ?? curr.coverAsset,
          sourceUrl: curr.canonicalUrl,
          sourcePlatform: curr.platformKey,
          sourcePlatformLabel: curr.platform,
          downloadUrl: curr.downloadUrl,
          mediaExpiresAt: curr.expiresAt,
          sourceKind: 'extract',
        },
      });
      useToastStore.getState().show('已将提取视频加入爆款复刻', 'success');
      return { ok: true };
    } catch (err) {
      const reason = err instanceof Error ? err.message : '准备参考视频失败，请重试';
      useToastStore.getState().show(reason, 'error');
      return { ok: false, reason };
    }
  },

  markExtractedSaved(silent = false) {
    const curr = get().extractedVideo;
    if (!curr) return;
    set({ extractedVideo: { ...curr, savedToAlbum: true } });
    if (!silent) {
      useToastStore.getState().show('已保存至系统相册', 'success');
    }
  },

  clearExtractedVideo() {
    set({ extractedVideo: null });
  },

  setWorksFilter(worksFilter) {
    set({ worksFilter });
  },

  async generateMultiViewForTask(taskId) {
    const auth = useAuthStore.getState();
    const pricing = get().pricingConfig;
    const lockCredits = Math.round(
      quoteCharacterCredits(pricing.characterUnitPriceUsd, pricing.groupRatio)?.credits ??
        LOCK_360_CREDITS_FALLBACK,
    );

    if (auth.dataMode === 'mock') {
      if (auth.credits < lockCredits) {
        auth.openPaywall(lockCredits, async () => {
          await get().generateMultiViewForTask(taskId);
        });
        return;
      }
      useAuthStore.setState({
        credits: auth.credits - lockCredits,
        rawQuota: Math.max(0, auth.rawQuota - lockCredits * 50_000),
      });
      set({
        works: get().works.map((w) =>
          w.task_id === taskId ? { ...w, multiview_status: 'running' } : w,
        ),
      });
      useToastStore.getState().show('360° 定妆图已加入队列', 'success');
      setTimeout(() => {
        set({
          works: get().works.map((w) =>
            w.task_id === taskId
              ? {
                  ...w,
                  multiview_status: 'succeeded',
                  multiview_uri: MEDIA_ASSETS.starmiroMultiview360 as number,
                }
              : w,
          ),
        });
        useToastStore.getState().show('360° 定妆图生成完成', 'success');
      }, 1500);
      return;
    }

    if (!auth.token) {
      auth.openLoginGate();
      return;
    }
    try {
      await gatewayApi.createMultiView(
        auth.token,
        taskId,
        createIdempotentRequestId('mv', makeHexToken()),
      );
      await get().syncLiveTasks();
      useToastStore.getState().show('360° 定妆图已提交', 'success');
    } catch (err) {
      if (err instanceof GatewayError && err.isInsufficientCredits) {
        auth.openPaywall(lockCredits, async () => {
          await get().generateMultiViewForTask(taskId);
        });
        return;
      }
      useToastStore.getState().show(err instanceof Error ? err.message : '生成失败', 'error');
    }
  },

  deleteWork(taskId) {
    const target = get().works.find((w) => w.task_id === taskId);
    if (target?.multiview_status === 'running') {
      useToastStore.getState().show('定妆图生成中，完成后再删除', 'error');
      return;
    }
    set({ works: get().works.filter((w) => w.task_id !== taskId) });
    useToastStore.getState().show('已删除作品', 'success');
  },

  async syncLiveTasks() {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || !auth.token) return;
    set({ syncingTasks: true });
    try {
      const res = await gatewayApi.listTasks(auth.token, 1, 30);
      const rawNormalized = (res.items ?? []).map(normalizeGatewayTask);
      const withMultiview = hydrateMultiviewTasks(rawNormalized);
      const normalized = mergeLocalVideoTaskMetadata(
        withMultiview,
        get().localVideoMetaByTaskId,
      );

      const mergedIdentities = mergeGatewayCharactersIntoIdentities(get().identities, normalized);
      const nextDefaultId =
        get().defaultIdentityId && mergedIdentities.some((x) => x.id === get().defaultIdentityId)
          ? get().defaultIdentityId
          : mergedIdentities[0]?.id ?? '';
      const nextSelectedId =
        get().selectedIdentityId && mergedIdentities.some((x) => x.id === get().selectedIdentityId)
          ? get().selectedIdentityId
          : nextDefaultId;

      const pendingMap = { ...get().pendingMultiviewTaskIds };
      const readyForMultiview: string[] = [];
      for (const task of normalized) {
        if (
          pendingMap[task.task_id] &&
          task.status === 'succeeded' &&
          task.multiview_status !== 'running' &&
          task.multiview_status !== 'succeeded'
        ) {
          delete pendingMap[task.task_id];
          readyForMultiview.push(task.task_id);
        } else if (pendingMap[task.task_id] && task.status === 'failed') {
          delete pendingMap[task.task_id];
        }
      }

      set({
        works: normalized,
        identities: mergedIdentities,
        defaultIdentityId: nextDefaultId,
        selectedIdentityId: nextSelectedId,
        pendingMultiviewTaskIds: pendingMap,
      });

      void savePersistedIdentities(mergedIdentities, nextDefaultId || null);

      for (const charTaskId of readyForMultiview) {
        void gatewayApi
          .createMultiView(auth.token, charTaskId, createIdempotentRequestId('mv', makeHexToken()))
          .then(() => {
            useToastStore.getState().show('已自动触发 360° 定妆图生成', 'success');
            return get().syncLiveTasks();
          })
          .catch(() => undefined);
      }
    } catch {
      // Best-effort polling; errors surface on direct user mutations.
    } finally {
      set({ syncingTasks: false });
    }
  },
}));
