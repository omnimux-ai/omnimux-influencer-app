import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import {
  applyLook,
  buildCharacterRequestPayload,
  canSubmitCharacter,
  pickOption,
  rollUnlocked,
  switchTier,
  type CharacterLookState,
} from '@/domain/influencer/look-ownership';
import { MAX_REFERENCE_IMAGES, validateImageCandidate } from '@/domain/influencer/media-validation';
import { quoteVideoCredits } from '@/domain/influencer/pricing';
import { createIdempotentRequestId } from '@/domain/influencer/request-id';
import type {
  CharacterTier,
  InfluencerTask,
  MediaVideoMeta,
  MotionMode,
  RefImageItem,
  Selection,
  WorkbenchSurface,
} from '@/domain/influencer/types';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import { uploadLocalMediaToGateway } from '@/services/api/media-upload';
import { INITIAL_MOCK_WORKS } from '@/services/api/mock-adapter';
import { useAuthStore } from './auth-store';
import { useToastStore } from './toast-store';

export type WorksFilter = 'all' | 'character' | 'video' | 'running';

const CHAR_UNIT_CREDITS = 4;
const VIDEO_UNIT_PRICE_USD = 0.35; // 3.5 credits/sec display quote in mock mode

interface WorkbenchState {
  surface: WorkbenchSurface;
  motionMode: MotionMode;
  refVideo: MediaVideoMeta | null;
  refImages: RefImageItem[];
  visualStyleId: string;
  promptEnabled: boolean;
  promptText: string;

  look: CharacterLookState;
  activeCategoryId: string;

  worksFilter: WorksFilter;
  works: InfluencerTask[];
  submitting: boolean;

  setSurface: (surface: WorkbenchSurface) => void;
  setMotionMode: (mode: MotionMode) => void;
  setRefVideo: (video: MediaVideoMeta | null) => void;
  updateRefVideoDuration: (durationSec: number) => void;
  addRefImage: (item: RefImageItem) => void;
  removeRefImage: (id: string) => void;
  setVisualStyleId: (styleId: string) => void;
  togglePrompt: () => void;
  setPromptText: (text: string) => void;
  appendMention: (tag: string) => void;

  setActiveCategoryId: (catId: string) => void;
  selectTier: (tier: CharacterTier) => void;
  pickCharacterOption: (categoryId: string, optionId: string) => void;
  applyPresetLook: (tier: CharacterTier, selection: Selection) => void;
  setCharacterStyleRef: (url?: string) => void;
  resetCharacterFeatures: () => void;
  rollCharacterFeatures: () => void;

  setWorksFilter: (filter: WorksFilter) => void;
  submitCurrentGeneration: () => Promise<boolean>;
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

export const useWorkbenchStore = create<WorkbenchState>((set, get) => ({
  surface: 'video',
  motionMode: 'motion',
  refVideo: {
    uri: 'mock://umbrella-transform.mp4',
    fileName: '雨伞变装运镜.mp4',
    container: 'mp4',
    durationSec: 10,
    rawDurationSec: 10,
    width: 1080,
    height: 1920,
    fps: 30,
    cover: MEDIA_ASSETS.motionUmbrella as number,
  },
  refImages: [
    {
      id: 'init-char-01',
      label: '自然女主播 01',
      uri: 'mock://preset-01.webp',
      localAsset: MEDIA_ASSETS.preset01 as number,
    },
  ],
  visualStyleId: 'orig',
  promptEnabled: false,
  promptText: '',

  look: {
    tier: 'normal',
    selection: {
      gender: ['female'],
      age: ['adult'],
      aesthetic: ['casual'],
    },
    locks: {},
  },
  activeCategoryId: 'gender',

  worksFilter: 'all',
  works: INITIAL_MOCK_WORKS,
  submitting: false,

  setSurface(surface) {
    set({ surface });
  },

  setMotionMode(motionMode) {
    set({ motionMode });
  },

  setRefVideo(refVideo) {
    set({ refVideo });
  },

  updateRefVideoDuration(durationSec) {
    const current = get().refVideo;
    if (!current) return;
    set({ refVideo: { ...current, durationSec } });
  },

  addRefImage(item) {
    const existing = get().refImages;
    if (existing.length >= MAX_REFERENCE_IMAGES) {
      useToastStore.getState().show('参考图片最多添加 10 张', 'error');
      return;
    }
    if (existing.some((x) => x.uri === item.uri)) {
      useToastStore.getState().show('该参考图片已添加', 'info');
      return;
    }
    if (item.bytes != null && item.mimeType) {
      const check = validateImageCandidate({ bytes: item.bytes, mimeType: item.mimeType });
      if (!check.ok) {
        useToastStore.getState().show(check.reason || '图片格式不符合要求', 'error');
        return;
      }
    }
    set({ refImages: [...existing, item] });
  },

  removeRefImage(id) {
    set({ refImages: get().refImages.filter((x) => x.id !== id) });
  },

  setVisualStyleId(visualStyleId) {
    set({ visualStyleId });
  },

  togglePrompt() {
    set({ promptEnabled: !get().promptEnabled });
  },

  setPromptText(promptText) {
    set({ promptText });
  },

  appendMention(tag) {
    const curr = get().promptText;
    set({ promptText: curr ? `${curr} ${tag} ` : `${tag} ` });
  },

  setActiveCategoryId(activeCategoryId) {
    set({ activeCategoryId });
  },

  selectTier(nextTier) {
    const { state, droppedCount } = switchTier(get().look, nextTier);
    const nextCat = nextTier === 'cats' || nextTier === 'dogs' ? 'animal_breed' : 'gender';
    set({ look: state, activeCategoryId: nextCat });
    if (droppedCount > 0) {
      useToastStore.getState().show(`已移除 ${droppedCount} 项不兼容特征`, 'info');
    }
  },

  pickCharacterOption(categoryId, optionId) {
    set({ look: pickOption(get().look, categoryId, optionId) });
  },

  applyPresetLook(tier, selection) {
    const nextLook = applyLook(tier, selection);
    const nextCat = tier === 'cats' || tier === 'dogs' ? 'animal_breed' : 'gender';
    set({
      look: nextLook,
      activeCategoryId: nextCat,
      surface: 'character',
    });
  },

  setCharacterStyleRef(url) {
    set({ look: { ...get().look, styleReferenceUrl: url } });
  },

  resetCharacterFeatures() {
    set({
      look: {
        ...get().look,
        selection: {},
        locks: {},
      },
    });
  },

  rollCharacterFeatures() {
    const { state, changedCategories } = rollUnlocked(get().look);
    if (changedCategories === 0) {
      useToastStore.getState().show('全部特征已锁定', 'info');
      return;
    }
    set({ look: state });
    useToastStore.getState().show('已随机未锁定特征', 'info');
  },

  setWorksFilter(worksFilter) {
    set({ worksFilter });
  },

  async submitCurrentGeneration() {
    const auth = useAuthStore.getState();
    if (auth.isGuest) {
      auth.openLoginGate(() => {
        void get().submitCurrentGeneration();
      });
      return false;
    }

    const state = get();
    const isVideo = state.surface === 'video';
    if (isVideo) {
      if (!state.refVideo) {
        useToastStore.getState().show('请先选取参考视频', 'error');
        return false;
      }
      if (state.refImages.length === 0) {
        useToastStore.getState().show('请至少添加 1 张参考图片', 'error');
        return false;
      }
    } else if (!canSubmitCharacter(state.look)) {
      useToastStore.getState().show('请至少选择 1 项特征或风格参考图', 'error');
      return false;
    }

    const quote = isVideo
      ? quoteVideoCredits(state.refVideo!.durationSec, VIDEO_UNIT_PRICE_USD, 1)
      : { usd: CHAR_UNIT_CREDITS / 10, credits: CHAR_UNIT_CREDITS };
    const needed = Math.round(quote?.credits ?? 40);

    if (auth.dataMode === 'mock') {
      if (auth.credits < needed) {
        auth.openPaywall(needed, async () => {
          await get().submitCurrentGeneration();
        });
        return false;
      }
      const nextRaw = auth.rawQuota - needed * 50_000;
      useAuthStore.setState({
        rawQuota: nextRaw,
        credits: Math.max(0, Math.round((auth.credits - needed) * 100) / 100),
      });

      const taskId = createIdempotentRequestId(isVideo ? 'vid' : 'char', makeHexToken());
      const newTask: InfluencerTask = isVideo
        ? {
            task_id: taskId,
            kind: 'video',
            status: state.motionMode === 'recreate' ? 'analyzing' : 'running',
            progress: 20,
            title: state.refVideo!.fileName.replace(/\.[^.]+$/, ''),
            mode: state.motionMode,
            duration_sec: state.refVideo!.durationSec,
            image_uri: state.refVideo!.cover ?? (MEDIA_ASSETS.motionUmbrella as number),
            params: [state.motionMode, '1080p', `${state.refVideo!.durationSec} 秒`],
          }
        : {
            task_id: taskId,
            kind: 'character',
            status: 'running',
            progress: 25,
            title: '新定制角色',
            tier: state.look.tier,
            image_uri:
              state.look.tier === 'cats'
                ? (MEDIA_ASSETS.tierCat as number)
                : state.look.tier === 'dogs'
                  ? (MEDIA_ASSETS.tierDog as number)
                  : (MEDIA_ASSETS.preset36 as number),
            multiview_status: 'none',
            params: Object.values(state.look.selection).flat(),
          };

      set({ works: [newTask, ...state.works] });
      useToastStore.getState().show('已加入生成队列', 'success');

      // Simulated background progress ticker for offline demonstration
      const tick = () => {
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 35);
        const done = nextProg >= 100;
        set({
          works: get().works.map((w) =>
            w.task_id === taskId
              ? {
                  ...w,
                  progress: nextProg,
                  status: done ? 'succeeded' : w.status === 'analyzing' && nextProg > 50 ? 'running' : w.status,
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
        void get().submitCurrentGeneration();
      });
      return false;
    }
    set({ submitting: true });
    try {
      if (isVideo) {
        const uploadedImgs: string[] = [];
        for (const img of state.refImages) {
          if (img.remoteUrl) {
            uploadedImgs.push(img.remoteUrl);
          } else if (img.uri.startsWith('http')) {
            uploadedImgs.push(img.uri);
          } else {
            const uploaded = await uploadLocalMediaToGateway({
              token: auth.token,
              localUri: img.uri,
              fileName: `${img.id}.jpg`,
              mimeType: img.mimeType ?? 'image/jpeg',
              fileSize: img.bytes ?? 512_000,
            });
            uploadedImgs.push(uploaded.fileUrl);
          }
        }

        let videoUrl = state.refVideo!.uri;
        if (!videoUrl.startsWith('http')) {
          const uploadedVid = await uploadLocalMediaToGateway({
            token: auth.token,
            localUri: videoUrl,
            fileName: state.refVideo!.fileName,
            mimeType: state.refVideo!.container === 'mov' ? 'video/quicktime' : 'video/mp4',
            fileSize: 4_000_000,
            purpose: 'influencer_reference_video',
          });
          videoUrl = uploadedVid.fileUrl;
        }

        const promptRaw = state.promptEnabled ? state.promptText.trim() : '';
        if (state.motionMode === 'recreate') {
          const analysis = await gatewayApi.startRecreateAnalysis(auth.token, {
            video_url: videoUrl,
            image_urls: uploadedImgs,
            prompt: promptRaw,
            resolution: '1080p',
          });
          let compiledPrompt = promptRaw || 'Recreate reference video narrative with subject images.';
          let durationSec = state.refVideo!.durationSec;
          for (let i = 0; i < 30; i += 1) {
            await new Promise((r) => setTimeout(r, 1500));
            const polled = await gatewayApi.pollRecreateAnalysis(auth.token, analysis.task_id);
            if (polled.status === 'success' && polled.prompt) {
              compiledPrompt = polled.prompt;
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
            prompt: compiledPrompt,
            duration_sec: durationSec,
            resolution: '1080p',
          });
        } else {
          await gatewayApi.createVideo(auth.token, {
            request_id: createIdempotentRequestId('vid', makeHexToken()),
            mode: state.motionMode,
            image_urls: uploadedImgs,
            video_url: videoUrl,
            resolution: '1080p',
            prompt: promptRaw,
          });
        }
      } else {
        const reqId = createIdempotentRequestId('char', makeHexToken());
        const payload = buildCharacterRequestPayload(reqId, state.look);
        await gatewayApi.createCharacter(auth.token, payload);
      }
      await get().syncLiveTasks();
      useToastStore.getState().show('已提交至网关队列', 'success');
      return true;
    } catch (err) {
      if (err instanceof GatewayError && err.isInsufficientCredits) {
        auth.openPaywall(needed, async () => {
          await get().submitCurrentGeneration();
        });
        return false;
      }
      const msg = err instanceof Error ? err.message : '提交失败，请重试';
      useToastStore.getState().show(msg, 'error');
      return false;
    } finally {
      set({ submitting: false });
    }
  },

  async generateMultiViewForTask(taskId) {
    const auth = useAuthStore.getState();
    if (auth.dataMode === 'mock') {
      if (auth.credits < CHAR_UNIT_CREDITS) {
        auth.openPaywall(CHAR_UNIT_CREDITS, async () => {
          await get().generateMultiViewForTask(taskId);
        });
        return;
      }
      useAuthStore.setState({
        credits: auth.credits - CHAR_UNIT_CREDITS,
        rawQuota: auth.rawQuota - CHAR_UNIT_CREDITS * 50_000,
      });
      set({
        works: get().works.map((w) =>
          w.task_id === taskId ? { ...w, multiview_status: 'running' } : w,
        ),
      });
      useToastStore.getState().show('多视角设定图已加入队列', 'success');
      setTimeout(() => {
        set({
          works: get().works.map((w) =>
            w.task_id === taskId
              ? {
                  ...w,
                  multiview_status: 'succeeded',
                  multiview_uri: MEDIA_ASSETS.preset01Sheet as number,
                }
              : w,
          ),
        });
        useToastStore.getState().show('多视角设定图生成完成', 'success');
      }, 1800);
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
      useToastStore.getState().show('多视角设定图已提交', 'success');
    } catch (err) {
      if (err instanceof GatewayError && err.isInsufficientCredits) {
        auth.openPaywall(CHAR_UNIT_CREDITS, async () => {
          await get().generateMultiViewForTask(taskId);
        });
        return;
      }
      useToastStore.getState().show(err instanceof Error ? err.message : '派生失败', 'error');
    }
  },

  deleteWork(taskId) {
    const target = get().works.find((w) => w.task_id === taskId);
    if (target?.multiview_status === 'running') {
      useToastStore.getState().show('多视角设定图生成中，完成后再删除', 'error');
      return;
    }
    set({ works: get().works.filter((w) => w.task_id !== taskId) });
    useToastStore.getState().show('已删除作品', 'success');
  },

  async syncLiveTasks() {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || !auth.token) return;
    try {
      const res = await gatewayApi.listTasks(auth.token, 1, 30);
      set({ works: res.items });
    } catch {
      // Best-effort polling; errors surface on direct user mutations.
    }
  },
}));
