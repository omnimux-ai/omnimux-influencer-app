import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import type { DataMode } from '@/config/env';
import {
  DEFAULT_PRICING_CONFIG,
  buildStreamerCharacterSelection,
  extractGatewayPricing,
  mergeGatewayCharactersIntoIdentities,
  normalizeGatewayTask,
  type LivePricingConfig,
} from '@/domain/influencer/live-adapters';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import { quoteCharacterCredits, quoteVideoCredits } from '@/domain/influencer/pricing';
import {
  DEFAULT_STYLE_OVERRIDES,
  compileRemakePrompt,
  countIdentityShots,
  parseExtractLink,
  resolveRemakeMotionMode,
} from '@/domain/influencer/remake-recipe';
import { createIdempotentRequestId } from '@/domain/influencer/request-id';
import type {
  ExtractedVideoInfo,
  IdentityKind,
  IdentityShots,
  InfluencerTask,
  MediaVideoMeta,
  PolishLevel,
  ShotSlotId,
  StreamerIdentity,
  StyleDimensionId,
  StyleOverrides,
} from '@/domain/influencer/types';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { uploadLocalMediaToGateway } from '@/services/api/media-upload';
import {
  EXTRACT_COVERS,
  HERO_TEMPLATES,
  INITIAL_STARMIR_WORKS,
  POLISH_MODES,
  STUDIO_MAKEUPS,
  STYLE_PRESETS,
  createInitialIdentities,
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
const DEMO_WORK_IDS = new Set(['w1', 'w2', 'w3', 'w4']);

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
  remakeScrollTarget: RemakeScrollTarget;

  extractedVideo: ExtractedVideoInfo | null;

  worksFilter: WorksFilter;
  works: InfluencerTask[];
  submitting: boolean;
  syncingTasks: boolean;

  pricingConfig: LivePricingConfig;
  pendingMultiviewTaskIds: Record<string, boolean>;

  hydrateForSession: (mode: DataMode, token: string | null) => Promise<void>;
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
  submitRemakeGeneration: () => Promise<boolean>;

  extractVideoFromUrl: (rawUrl: string) => { ok: true; info: ExtractedVideoInfo } | { ok: false; reason: string };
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
  remakeScrollTarget: null,

  extractedVideo: null,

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

    set({
      identities: liveIdentities,
      defaultIdentityId: defId,
      selectedIdentityId: selId,
      refVideo: cleanRefVideo,
      works: onlyDemoWorks ? [] : existingWorks,
    });

    if (token) {
      await Promise.all([get().refreshLivePricing(), get().syncLiveTasks()]);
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
      set({ pricingConfig: extractGatewayPricing(pricingData, groupsData, optionsData) });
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
          fileSize: meta.bytes > 0 ? meta.bytes : 1,
        });
        remoteShots[slot] = uploaded.fileUrl;
      }

      const frontUrl = remoteShots.front;
      if (!frontUrl) {
        throw new GatewayError('Live 模式请上传真实正脸照片');
      }

      const charTask = await gatewayApi.createCharacter(auth.token, {
        request_id: createIdempotentRequestId('char', makeHexToken()),
        tier: 'normal',
        selection: buildStreamerCharacterSelection(input.polishLevel, input.makeupId),
        brief: '',
        image_url: frontUrl,
      });

      let triggeredMultiviewNow = false;
      const nextPendingMultiview = { ...get().pendingMultiviewTaskIds };
      if (input.enable360 && charTask.task_id) {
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

      const newId = charTask.task_id ? `gw_${charTask.task_id}` : `id_${Date.now()}`;
      const newIdentity: StreamerIdentity = {
        id: newId,
        gatewayTaskId: charTask.task_id,
        kind: 'self',
        name: finalName,
        shotsCount,
        has360: input.enable360 && triggeredMultiviewNow,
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
      await get().syncLiveTasks();

      if (input.enable360 && !triggeredMultiviewNow) {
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
    const needed = Math.round(quote?.credits ?? 35);
    const resolvedMode = resolveRemakeMotionMode(state.styleOverrides);

    const presetLabels: Partial<Record<StyleDimensionId, string>> = {};
    (Object.keys(STYLE_PRESETS) as StyleDimensionId[]).forEach((dim) => {
      const val = state.styleOverrides[dim];
      if (val && val !== 'follow') {
        const hit = STYLE_PRESETS[dim].find((x) => x.id === val);
        if (hit) presetLabels[dim] = hit.name;
      }
    });
    const compiledPrompt = compileRemakePrompt(activeIdentity, state.styleOverrides, presetLabels);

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
        status: resolvedMode === 'recreate' ? 'analyzing' : 'running',
        progress: 25,
        title: cleanTitle,
        mode: resolvedMode,
        duration_sec: state.refVideo.durationSec,
        image_uri: cover,
        params: [activeIdentity.name, '1080p', `${state.refVideo.durationSec} 秒`],
      };

      set({ works: [newTask, ...state.works] });
      useToastStore.getState().show('已加入生成队列', 'success');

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
                  status: done ? 'succeeded' : w.status === 'analyzing' && nextProg > 55 ? 'running' : w.status,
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

    if (state.refVideo.uri.startsWith('mock://')) {
      useToastStore.getState().show('Live 模式请从相册选取真实参考视频', 'error');
      return false;
    }

    set({ submitting: true });
    try {
      const uploadedImgs: string[] = [];
      const cachedRemoteShots: Partial<Record<ShotSlotId, string>> = {
        ...(activeIdentity.remoteShots ?? {}),
      };
      let updatedCache = false;

      for (const slot of ['front', 'half', 'full'] as ShotSlotId[]) {
        const cachedUrl = cachedRemoteShots[slot];
        if (cachedUrl && cachedUrl.startsWith('http')) {
          uploadedImgs.push(cachedUrl);
          continue;
        }
        const localSrc = activeIdentity.shots[slot];
        if (typeof localSrc !== 'string' || !localSrc) continue;
        if (localSrc.startsWith('http')) {
          cachedRemoteShots[slot] = localSrc;
          uploadedImgs.push(localSrc);
          continue;
        }
        if (localSrc.startsWith('mock://')) continue;

        const meta = await resolveLocalFileMeta({
          uri: localSrc,
          knownBytes: activeIdentity.shotMeta?.[slot]?.bytes,
          knownMime: activeIdentity.shotMeta?.[slot]?.mimeType,
          fallbackMime: 'image/jpeg',
        });
        if (meta.bytes > 0) {
          const check = validateImageCandidate(meta);
          if (!check.ok) {
            throw new GatewayError(check.reason || '形象图片校验失败');
          }
        }
        const ext = meta.mimeType === 'image/png' ? 'png' : meta.mimeType === 'image/webp' ? 'webp' : 'jpg';
        const uploaded = await uploadLocalMediaToGateway({
          token: auth.token,
          localUri: localSrc,
          fileName: `${activeIdentity.id}-${slot}.${ext}`,
          mimeType: meta.mimeType,
          fileSize: meta.bytes > 0 ? meta.bytes : 1,
        });
        cachedRemoteShots[slot] = uploaded.fileUrl;
        uploadedImgs.push(uploaded.fileUrl);
        updatedCache = true;
      }

      if (uploadedImgs.length === 0 && typeof activeIdentity.previewAsset === 'string') {
        if (activeIdentity.previewAsset.startsWith('http')) {
          uploadedImgs.push(activeIdentity.previewAsset);
        }
      }

      if (uploadedImgs.length === 0) {
        throw new GatewayError('Live 网关模式需先采集或建档真实本人形象');
      }

      if (updatedCache) {
        const nextIdentities = get().identities.map((x) =>
          x.id === activeIdentity.id ? { ...x, remoteShots: cachedRemoteShots } : x,
        );
        set({ identities: nextIdentities });
        void savePersistedIdentities(nextIdentities, get().defaultIdentityId);
      }

      let videoUrl = state.refVideo.uri;
      if (!videoUrl.startsWith('http')) {
        const videoMeta = await resolveLocalFileMeta({
          uri: videoUrl,
          knownBytes: state.refVideo.bytes,
          knownMime: state.refVideo.mimeType,
          fallbackMime: state.refVideo.container === 'mov' ? 'video/quicktime' : 'video/mp4',
        });
        const uploadedVid = await uploadLocalMediaToGateway({
          token: auth.token,
          localUri: videoUrl,
          fileName: state.refVideo.fileName,
          mimeType: videoMeta.mimeType,
          fileSize: videoMeta.bytes > 0 ? videoMeta.bytes : 1,
          purpose: 'influencer_reference_video',
        });
        videoUrl = uploadedVid.fileUrl;
      }

      if (resolvedMode === 'recreate') {
        const analysis = await gatewayApi.startRecreateAnalysis(auth.token, {
          video_url: videoUrl,
          image_urls: uploadedImgs,
          prompt: compiledPrompt,
          resolution: '1080p',
        });
        let finalPrompt = compiledPrompt;
        let durationSec = state.refVideo.durationSec;
        for (let i = 0; i < 30; i += 1) {
          await new Promise((r) => setTimeout(r, 1500));
          const polled = await gatewayApi.pollRecreateAnalysis(auth.token, analysis.task_id);
          if (polled.status === 'success' && polled.prompt) {
            finalPrompt = `${polled.prompt}\n${compiledPrompt}`;
            durationSec = polled.duration_sec ?? durationSec;
            break;
          }
          if (polled.status === 'failed') {
            throw new GatewayError(polled.message || '参考视频拆解失败');
          }
        }
        await gatewayApi.createVideo(auth.token, {
          request_id: createIdempotentRequestId('vid', makeHexToken()),
          mode: 'recreate',
          image_urls: uploadedImgs,
          prompt: finalPrompt,
          duration_sec: durationSec,
          resolution: '1080p',
        });
      } else {
        await gatewayApi.createVideo(auth.token, {
          request_id: createIdempotentRequestId('vid', makeHexToken()),
          mode: resolvedMode,
          image_urls: uploadedImgs,
          video_url: videoUrl,
          resolution: '1080p',
          prompt: compiledPrompt,
          duration_sec: state.refVideo.durationSec,
        });
      }

      await get().syncLiveTasks();
      useToastStore.getState().show('已提交至网关队列', 'success');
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

  extractVideoFromUrl(rawUrl) {
    const parsed = parseExtractLink(rawUrl);
    if (!parsed.ok) {
      return parsed;
    }
    const info: ExtractedVideoInfo = {
      url: rawUrl.trim(),
      platform: parsed.platform,
      title: parsed.title,
      durationSec: parsed.durationSec,
      coverAsset: EXTRACT_COVERS[parsed.presetKey],
      savedToAlbum: false,
    };
    set({ extractedVideo: info });
    useToastStore.getState().show('已提取无水印视频', 'success');
    return { ok: true, info };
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
      const normalized = (res.items ?? []).map(normalizeGatewayTask);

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
