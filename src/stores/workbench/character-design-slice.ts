import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { requiresLoginForAction } from '@/domain/influencer/auth-gate';
import { hasLiveImageModelQuote } from '@/domain/influencer/balance-gate';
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
  isHttpSchemeUrl,
  isPublicHttpsMediaUrl,
  resolveReusableRemoteUrl,
} from '@/domain/influencer/remote-media-expiry';
import { classifyTelemetryErrorCategory } from '@/domain/influencer/product-analytics';
import { captureProductEvent } from '@/services/analytics/product-analytics';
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
  ensureSufficientBalanceBeforeSubmit,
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
  if (typeof refPhoto.uri === 'string' && isPublicHttpsMediaUrl(refPhoto.uri)) {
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

    async submitCharacterDesign(input, opts) {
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

      if (auth.dataMode === 'live') {
        if (!auth.token) {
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
      }

      const hasExplicitQuote =
        auth.dataMode === 'mock'
          ? true
          : input.cnDomestic && cnModelSpec
            ? hasLiveImageModelQuote({
                modelId: cnModelSpec.modelId,
                modelVersion: cnModelSpec.modelVersion,
                resolution: cnModelSpec.resolution,
                pricingConfig: wbState.pricingConfig,
                imageModelPricesUsd: wbState.imageModelPricesUsd,
                imageModelVersionPricesUsd: wbState.imageModelVersionPricesUsd,
              })
            : wbState.pricingConfig.isLiveSynced && wbState.pricingConfig.characterUnitPriceUsd > 0;

      const balanceGate = await ensureSufficientBalanceBeforeSubmit({
        quotedCredits: quoted,
        hasExplicitQuote,
        paywallCredits: quoted,
        onResume: async () => {
          const retried = await get().submitCharacterDesign(input, opts);
          if (retried.ok) {
            opts?.onRetrySubmitted?.();
          }
        },
      });
      if (!balanceGate.ok) {
        if (balanceGate.reason === 'login') {
          return { ok: false, reason: 'login' };
        }
        if (balanceGate.reason === 'paywall') {
          return { ok: false, reason: 'paywall' };
        }
        return { ok: false, reason: 'unavailable' };
      }

      const latestAuth = useAuthStore.getState();
      const title = input.title.trim() || tActive('charDesign.title');

      if (latestAuth.dataMode === 'mock') {
        useAuthStore.setState({
          rawQuota: Math.max(0, latestAuth.rawQuota - quoted * 50_000),
          credits: Math.max(0, Math.round((latestAuth.credits - quoted) * 100) / 100),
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

      const activeToken = latestAuth.token;
      if (!activeToken) {
        latestAuth.openLoginGate('generate');
        return { ok: false, reason: 'login' };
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
                !isHttpSchemeUrl(input.refPhoto.uri) &&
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
            const submitStartedAt = Date.now();
            const reportCharacterFailed = (err: unknown) => {
              captureProductEvent('action_failed', {
                action: 'character_design_submit',
                ...(typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
                  ? { status_code: (err as { status: number }).status }
                  : {}),
                error_code: classifyTelemetryErrorCategory(err),
                duration_ms: Math.max(0, Date.now() - submitStartedAt),
              });
            };
            try {
              created = await gatewayApi.createCharacter(
                token,
                buildSubmitPayload(reqId, uploadedImageUrl),
              );
            } catch (submitErr) {
              try {
                if (
                  input.refPhoto &&
                  typeof input.refPhoto.uri === 'string' &&
                  !isHttpSchemeUrl(input.refPhoto.uri) &&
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
              } catch (finalErr) {
                reportCharacterFailed(finalErr);
                throw finalErr;
              }
            }

            captureProductEvent('identity_creation_submitted', {
              tool: 'character_design',
              ...(cnModelSpec?.modelId ? { model_id: cnModelSpec.modelId } : {}),
              ...(cnModelSpec?.resolution ? { resolution: cnModelSpec.resolution } : {}),
            });

            return {
              created,
              localMeta: {
                title,
                ...(input.refPhoto?.uri !== undefined ? { cover: input.refPhoto.uri } : {}),
              },
            };
          },
        },
        activeToken,
      );

      return { ok: true, taskId: optimisticTask.task_id };
    },
  };
}
