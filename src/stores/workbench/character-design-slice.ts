import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { requiresLoginForAction } from '@/domain/influencer/auth-gate';
import {
  CN_CHARACTER_CLOUD_SLOTS,
  buildCnCharacterDesignPayload,
  isCnCloudRefVisualEligible,
  quoteCnCharacterDesignCredits,
  resolveCnCharacterDesignModel,
  type CnCharacterCloudSlot,
} from '@/domain/influencer/character-design-cn';
import {
  buildCharacterDesignPayload,
  quoteCharacterDesignCredits,
  type CharacterDesignDraftState,
} from '@/domain/influencer/character-design-state';
import { normalizeGatewayTask, prependTaskToWorks } from '@/domain/influencer/live-adapters';
import {
  buildOptimisticTask,
  buildScopedLocalUploadCacheKey,
} from '@/domain/influencer/optimistic-tasks';
import {
  PublicStyleCatalogError,
  publicStyleReferenceKey,
  type PublicStyleReference,
} from '@/domain/influencer/public-style-assets';
import {
  isGatewayStaleReferenceImageError,
  resolveReusableRemoteUrl,
} from '@/domain/influencer/remote-media-expiry';
import { createIdempotentRequestId } from '@/domain/influencer/request-id';
import type { InfluencerTask, OptimisticSubmissionPhase } from '@/domain/influencer/types';
import { tActive } from '@/i18n/translate';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import { useAuthStore } from '../auth-store';
import { useToastStore } from '../toast-store';
import {
  bumpSyncTasksEpoch,
  computeTaskLifecyclePatch,
  getCurrentStorageScope,
  localImageUploadCache,
  makeHexToken,
  uploadLocalOrAssetImageToGateway,
} from './runtime';
import type {
  CharacterDesignSlice,
  CharacterDesignSubmitInput,
  WorkbenchGet,
  WorkbenchOptimisticHelpers,
  WorkbenchSet,
} from './types';

function pickMockCharacterResultAsset(input: CharacterDesignSubmitInput): number {
  if (input.tier === 'cats') {
    return MEDIA_ASSETS.starmiroPetCat as number;
  }
  return MEDIA_ASSETS.starmiroModelBase as number;
}

function isRefPhotoReadyInCache(
  refPhoto: CharacterDesignDraftState['refPhoto'],
  scope: ReturnType<typeof getCurrentStorageScope>,
): boolean {
  if (!refPhoto) return true;
  if (typeof refPhoto.uri === 'string' && refPhoto.uri.startsWith('http')) {
    return true;
  }
  const reusable = resolveReusableRemoteUrl({
    remoteUrl: refPhoto.remoteUrl,
    expiresAt: refPhoto.remoteExpiresAt,
    hasLocalFallback: true,
  });
  if (reusable) return true;
  const key = buildScopedLocalUploadCacheKey(scope, refPhoto.uri);
  return Boolean(key && localImageUploadCache.peekResolved(key));
}

export function createCharacterDesignSlice(
  set: WorkbenchSet,
  get: WorkbenchGet,
  helpers: WorkbenchOptimisticHelpers,
): CharacterDesignSlice {
  const { dispatchOptimisticJob } = helpers;

  return {
    setCharacterDesignDraft(scope, data) {
      set({ characterDesignDraft: { scope, data } });
    },

    clearCharacterDesignDraft(scope) {
      set((state) => {
        if (!state.characterDesignDraft) return state;
        if (scope && state.characterDesignDraft.scope !== scope) return state;
        return { characterDesignDraft: null };
      });
    },

    setCharacterDesignActiveTaskId(taskId) {
      set({ characterDesignActiveTaskId: taskId });
    },

    async submitCharacterDesign(input) {
      const auth = useAuthStore.getState();
      if (requiresLoginForAction(auth)) {
        auth.openLoginGate('generate');
        return { ok: false, reason: 'login' };
      }

      const wbState = get();
      const cnModelSpec = input.cnDomestic
        ? resolveCnCharacterDesignModel(wbState.gatewayCapabilities.identityModels)
        : null;
      const quoted = input.cnDomestic
        ? quoteCnCharacterDesignCredits({
            dataMode: auth.dataMode,
            identityModels: wbState.gatewayCapabilities.identityModels,
            pricingConfig: wbState.pricingConfig,
            imageModelPricesUsd: wbState.imageModelPricesUsd,
            imageModelVersionPricesUsd: wbState.imageModelVersionPricesUsd,
          })
        : quoteCharacterDesignCredits({
            dataMode: auth.dataMode,
            pricingConfig: wbState.pricingConfig,
          });

      if (auth.credits < quoted) {
        auth.openPaywall(quoted, async () => {
          await get().submitCharacterDesign(input);
        });
        return { ok: false, reason: 'paywall' };
      }

      const title = input.title.trim() || tActive('charDesign.title');

      if (auth.dataMode === 'mock') {
        useAuthStore.setState({
          rawQuota: Math.max(0, auth.rawQuota - quoted * 50_000),
          credits: Math.max(0, Math.round((auth.credits - quoted) * 100) / 100),
        });

        const taskId = createIdempotentRequestId('char', makeHexToken());
        const coverAsset = input.refPhoto?.uri ?? pickMockCharacterResultAsset(input);
        const newTask = normalizeGatewayTask({
          task_id: taskId,
          kind: 'character',
          status: 'running',
          progress: 24,
          tier: input.tier,
          title,
          image_uri: coverAsset,
          multiview_status: 'none',
          input: {
            tier: input.tier,
            brief: '',
          },
        });

        bumpSyncTasksEpoch();
        set((s) => ({
          works: prependTaskToWorks(s.works, newTask),
          worksFilter: 'all',
          characterDesignActiveTaskId: taskId,
          localVideoMetaByTaskId: {
            ...s.localVideoMetaByTaskId,
            [taskId]: {
              title,
              cover: coverAsset,
            },
          },
        }));

        const tick = () => {
          if (getCurrentStorageScope() !== 'mock') return;
          const current = get().works.find((w) => w.task_id === taskId);
          if (!current || current.status === 'succeeded' || current.status === 'failed') return;
          const nextProg = Math.min(100, current.progress + 32);
          if (nextProg < 100) {
            set((s) => ({
              works: s.works.map((w) =>
                w.task_id === taskId ? { ...w, progress: nextProg } : w,
              ),
            }));
            setTimeout(tick, 450);
            return;
          }
          const resultAsset = input.refPhoto?.uri ?? pickMockCharacterResultAsset(input);
          const succeededTask: InfluencerTask = {
            ...current,
            progress: 100,
            status: 'succeeded',
            image_uri: resultAsset,
          };
          const prevWorks = get().works;
          const nextWorks = prevWorks.map((w) =>
            w.task_id === taskId ? succeededTask : w,
          );
          const lifecyclePatch = computeTaskLifecyclePatch(prevWorks, nextWorks, {
            token: null,
            scope: 'mock',
            prevRecentlyCompleted: get().recentlyCompletedTaskIds,
          });
          set({
            works: nextWorks,
            ...lifecyclePatch,
          });
        };
        setTimeout(tick, 450);
        return { ok: true, taskId };
      }

      const activeToken = auth.token;
      if (!activeToken) {
        auth.openLoginGate('generate');
        return { ok: false, reason: 'login' };
      }

      const caps = get().gatewayCapabilities;
      if (caps.creationEnabled === false || caps.characterAvailable === false) {
        useToastStore.getState().show(tActive('charDesign.serviceUnavailable'), 'error');
        return { ok: false, reason: 'unavailable' };
      }
      if (input.refPhoto && caps.referenceImageAvailable === false) {
        useToastStore.getState().show(tActive('charDesign.refUnavailable'), 'error');
        return { ok: false, reason: 'unavailable' };
      }

      const startScope = getCurrentStorageScope();
      const requestId = createIdempotentRequestId('char', makeHexToken());
      const initialPhase: OptimisticSubmissionPhase = isRefPhotoReadyInCache(
        input.refPhoto,
        startScope,
      )
        ? 'creating'
        : 'uploading';

      const optimisticTask = buildOptimisticTask({
        requestId,
        kind: 'character',
        title,
        ...(input.refPhoto?.uri !== undefined ? { imageUri: input.refPhoto.uri } : {}),
        credits: quoted,
        initialPhase,
        input: {
          tier: input.tier,
          brief: '',
        },
      });

      dispatchOptimisticJob(
        optimisticTask,
        {
          taskId: optimisticTask.task_id,
          requestId,
          kind: 'character',
          scope: startScope,
          quotedCredits: quoted,
          fallbackErrorMessage: tActive('charDesign.generateFailed'),
          isUploadsReady: (scope) => isRefPhotoReadyInCache(input.refPhoto, scope),
          execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
            let uploadedImageUrl: string | undefined;
            if (input.refPhoto) {
              const hasLocalFallback =
                typeof input.refPhoto.uri === 'string' &&
                !input.refPhoto.uri.startsWith('http') &&
                !input.refPhoto.uri.startsWith('mock://');
              const reusable = resolveReusableRemoteUrl({
                remoteUrl: input.refPhoto.remoteUrl,
                expiresAt: input.refPhoto.remoteExpiresAt,
                hasLocalFallback,
              });
              if (reusable) {
                uploadedImageUrl = reusable;
              } else {
                const uploaded = await uploadLocalOrAssetImageToGateway({
                  token,
                  source: input.refPhoto.uri,
                  tag: 'character-ref',
                  knownMeta: input.refPhoto.meta,
                  scope,
                });
                uploadedImageUrl = uploaded?.url;
              }
              if (!uploadedImageUrl) {
                throw new GatewayError(tActive('store.wb.subjectUploadFailed'));
              }
            }

            if (!isJobActive()) {
              return { created: null };
            }
            markCreating();

            let resolvedCloudUrls: Map<CnCharacterCloudSlot, string> | undefined;
            if (input.cnDomestic && !uploadedImageUrl && input.cloudRefs) {
              const pinnedItems: { slot: CnCharacterCloudSlot; ref: PublicStyleReference }[] = [];
              for (const slot of CN_CHARACTER_CLOUD_SLOTS) {
                const ref = input.cloudRefs[slot];
                if (
                  ref &&
                  ref.revision &&
                  ref.variant &&
                  ref.market &&
                  isCnCloudRefVisualEligible(ref)
                ) {
                  pinnedItems.push({
                    slot,
                    ref: {
                      asset_id: ref.assetId,
                      revision: ref.revision,
                      variant: ref.variant,
                      usage: slot,
                    },
                  });
                }
              }
              if (pinnedItems.length > 0) {
                const resolvedMap = await gatewayApi.resolvePublicStyleReferences(
                  pinnedItems.map((entry) => entry.ref),
                );
                resolvedCloudUrls = new Map<CnCharacterCloudSlot, string>();
                for (const entry of pinnedItems) {
                  const key = publicStyleReferenceKey(entry.ref);
                  const url = resolvedMap.get(key);
                  if (!url) {
                    throw new PublicStyleCatalogError();
                  }
                  resolvedCloudUrls.set(entry.slot, url);
                }
              }
            }

            if (!isJobActive()) {
              return { created: null };
            }

            const buildSubmitPayload = (reqKey: string, selfieUrl?: string) =>
              input.cnDomestic && cnModelSpec
                ? buildCnCharacterDesignPayload({
                    requestId: reqKey,
                    selection: input.selection,
                    cloudRefs: input.cloudRefs,
                    resolvedCloudUrls: selfieUrl ? undefined : resolvedCloudUrls,
                    uploadedSelfieUrl: selfieUrl,
                    modelSpec: cnModelSpec,
                    presetHint: input.presetHint,
                  })
                : buildCharacterDesignPayload(
                    reqKey,
                    { tier: input.tier, selection: input.selection },
                    selfieUrl,
                  );

            let created: InfluencerTask;
            try {
              created = await gatewayApi.createCharacter(
                token,
                buildSubmitPayload(reqId, uploadedImageUrl),
              );
            } catch (submitErr) {
              if (
                input.refPhoto &&
                typeof input.refPhoto.uri === 'string' &&
                !input.refPhoto.uri.startsWith('http') &&
                isGatewayStaleReferenceImageError(submitErr)
              ) {
                const reuploaded = await uploadLocalOrAssetImageToGateway({
                  token,
                  source: input.refPhoto.uri,
                  tag: 'character-ref',
                  knownMeta: input.refPhoto.meta,
                  scope,
                  forceReupload: true,
                });
                if (!reuploaded?.url) throw submitErr;
                const retryReqId = createIdempotentRequestId('char', makeHexToken());
                created = await gatewayApi.createCharacter(
                  token,
                  buildSubmitPayload(retryReqId, reuploaded.url),
                );
              } else {
                throw submitErr;
              }
            }

            return {
              created,
              localMeta: {
                title,
                ...(input.refPhoto?.uri !== undefined ? { cover: input.refPhoto.uri } : {}),
              },
              ...(created?.task_id
                ? { extraSuccessState: { characterDesignActiveTaskId: created.task_id } }
                : {}),
            };
          },
        },
        activeToken,
        { characterDesignActiveTaskId: optimisticTask.task_id },
      );

      return { ok: true, taskId: optimisticTask.task_id };
    },
  };
}
