import { getMediaBaseUrl, getPublicAssetMarket } from '@/config/env';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { tActive } from '@/i18n/translate';
import { canUseFreeOnboardingSingleView, shouldShowDailyFreeStylingBadge, type AppBillingMe } from '@/domain/influencer/app-billing';
import { requiresLoginForAction } from '@/domain/influencer/auth-gate';
import { hasLiveImageModelQuote, isStylingCoveredByFreeBenefit } from '@/domain/influencer/balance-gate';
import { summarizeDiagnosticError } from '@/domain/influencer/error-observability';
import { filterIdentitiesForScope, isLiveAccountScope } from '@/domain/influencer/identity-scope';
import { buildAlbumImportedIdentity, validateAlbumIdentityCandidates } from '@/domain/influencer/identity-import';
import { normalizeIdentityName } from '@/domain/influencer/body-presets';
import { getStylingCategoryLabelLocalized } from '@/domain/influencer/styling-labels-en';
import { getIdentityModelMeta } from '@/domain/influencer/identity-design';
import { buildIdentityFromCompletedTask, normalizeGatewayTask, prependTaskToWorks } from '@/domain/influencer/live-adapters';
import { isLocalImportedTask } from '@/domain/influencer/local-works';
import { buildOptimisticStylingTask, buildScopedLocalUploadCacheKey, shouldEagerPreuploadLocalVideo } from '@/domain/influencer/optimistic-tasks';
import { isGatewayStaleReferenceImageError, isHttpSchemeUrl, isTemporaryGatewayUploadUrl, resolveReusableRemoteUrl } from '@/domain/influencer/remote-media-expiry';
import { DEFAULT_UPLOAD_CONCURRENCY, runWithConcurrencyLimit } from '@/domain/influencer/network-resilience';
import { publicStyleReferenceKey, type PublicStyleReference } from '@/domain/influencer/public-style-assets';
import { pinDefaultIdentityFirst } from '@/domain/influencer/remake-recipe';
import { createIdempotentRequestId } from '@/domain/influencer/request-id';
import { THREE_VIEW_LOCKED_ASPECT_RATIO, compileStylingRecipePrompt, compileStylingRequestPayload, getStylingCategoryLabel, getStylingOutputViewModeLabel, isSlotAllowedInThreeView, isStudioSheetViewMode, isVisualReferenceAccepted, quoteStylingGenerationCredits, resolveRetouchReferenceSlot, resolveStylingImageBudget, resolveStylingSupportedModes, resolveStylingTierSpec, validateStylingReadiness, type StylingOutputViewMode } from '@/domain/influencer/styling';
import type { IdentityAspectRatio, InfluencerTask, OptimisticSubmissionPhase, StreamerIdentity, StylingRefSlot, StylingReferenceInput } from '@/domain/influencer/types';
import { classifyTelemetryErrorCategory } from '@/domain/influencer/product-analytics';
import { captureProductEvent } from '@/services/analytics/product-analytics';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import { persistLocalIdentityImages, savePersistedIdentities } from '@/services/storage/identity-storage';
import { useAuthStore } from '../auth-store';
import { useToastStore } from '../toast-store';
import {
  type StylingHistoryEntry,
  type StylingSlice,
  type WorkbenchGet,
  type WorkbenchOptimisticHelpers,
  type WorkbenchSet,
} from './types';
import {
  localImageUploadCache,
  optimisticSubmissionJobs,
  bumpSyncTasksEpoch,
  getCurrentStorageScope,
  computeTaskLifecyclePatch,
  makeHexToken,
  uploadLocalOrAssetImageToGateway,
  uploadUpscaleLocalImageToGateway,
  uploadLocalVideoToGateway,
  isRefVideoReadyWithoutUpload,
  resolveAndUploadRefVideoToGateway,
  pickMockStylingResultAsset,
  resolveStylingSubjectItems,
  lookupIdentityRemoteExpiry,
  areStylingUploadsReadyInCache,
  doesOptimisticJobScopeMatch,
  ensureSufficientBalanceBeforeSubmit,
} from './runtime';

export function createStylingSlice(
  set: WorkbenchSet,
  get: WorkbenchGet,
  helpers: WorkbenchOptimisticHelpers,
): StylingSlice {
  const { applyOptimisticStatePatch, runOptimisticJob, dispatchOptimisticJob } = helpers;
  return {
  setDefaultIdentity(id) {
    const scope = getCurrentStorageScope();
    const target = get().identities.find((x) => x.id === id);
    if (!target) return;
    const pinned = pinDefaultIdentityFirst(get().identities, id);
    const nextIdentities = scope ? filterIdentitiesForScope(pinned, scope) : pinned;
    if (!nextIdentities.some((x) => x.id === id)) return;
    set({ identities: nextIdentities, defaultIdentityId: id, selectedIdentityId: id });
    void savePersistedIdentities(scope, nextIdentities, id);
    useToastStore.getState().show(tActive('store.wb.defaultSetNamed', { name: target.name }), 'success');
  },

  selectIdentityForRemake(id) {
    set({ selectedIdentityId: id });
  },

  prepareStudio(studioEntryMode, identityId, initialSubject) {
    set({
      studioEntryMode,
      studioPrefillIdentityId:
        studioEntryMode === 'prefill'
          ? (identityId ?? get().selectedIdentityId ?? get().defaultIdentityId)
          : null,
      studioInitialSubject: initialSubject ?? null,
    });
  },

  setStylingDraft(scope, data) {
    set({ stylingDraft: { scope, data } });
  },

  clearStylingDraft(scope) {
    set((state) => {
      if (!state.stylingDraft) return state;
      if (scope && state.stylingDraft.scope !== scope) return state;
      return { stylingDraft: null };
    });
  },

  clearStylingGeneration() {
    set({ stylingGeneration: null });
  },

  preuploadLocalImage(source, opts) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) {
      return Promise.resolve();
    }
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) {
      return Promise.resolve();
    }
    const cacheKey = buildScopedLocalUploadCacheKey(scope, source);
    if (!cacheKey) {
      return Promise.resolve();
    }
    return uploadLocalOrAssetImageToGateway({
      token: auth.token,
      source,
      tag: opts?.tag ?? 'styling-preupload',
      knownMeta: opts?.knownMeta,
      scope,
    }).then(
      () => undefined,
      (err) => {
        console.warn('[workbench] preuploadLocalImage failed', summarizeDiagnosticError(err));
      },
    );
  },

  preuploadLocalVideo(params) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    if (!params.force && !shouldEagerPreuploadLocalVideo(params.bytes)) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    if (!params.uri || params.uri.startsWith('mock://')) return;
    const activeToken = auth.token;
    void uploadLocalVideoToGateway({
      token: activeToken,
      uri: params.uri,
      fileName: params.fileName,
      container: params.container,
      knownBytes: params.bytes,
      knownMime: params.mimeType,
      maxBytes: params.maxBytes,
      sourcePlatform: params.sourcePlatform,
      scope,
    })
      .then((res) => {
        if (getCurrentStorageScope() !== scope || useAuthStore.getState().token !== activeToken) {
          return;
        }
        const latestSource = get().upscaleVideoSource;
        if (
          latestSource?.kind === 'local' &&
          latestSource.uri === params.uri &&
          !resolveReusableRemoteUrl({
            remoteUrl: latestSource.uploadedGatewayUrl,
            expiresAt: latestSource.uploadedGatewayUrlExpiresAt,
            hasLocalFallback: true,
          })
        ) {
          set({
            upscaleVideoSource: {
              ...latestSource,
              ...(res.bytes > 0 ? { bytes: res.bytes } : {}),
              mimeType: res.mimeType,
              uploadedGatewayUrl: res.fileUrl,
              ...(res.fileId ? { uploadedGatewayFileId: res.fileId } : {}),
              ...(res.expiresAt !== undefined
                ? { uploadedGatewayUrlExpiresAt: res.expiresAt }
                : {}),
            },
          });
        }
      })
      .catch((err) => {
        console.warn('[workbench] preuploadLocalVideo failed', summarizeDiagnosticError(err));
      });
  },

  preuploadRefVideo(refVideo, opts) {
    const auth = useAuthStore.getState();
    if (!refVideo || auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    if (!opts?.force && !shouldEagerPreuploadLocalVideo(refVideo.bytes)) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    if (refVideo.uri.startsWith('mock://') || isRefVideoReadyWithoutUpload(refVideo, scope)) {
      return;
    }
    const activeToken = auth.token;
    void resolveAndUploadRefVideoToGateway({
      token: activeToken,
      refVideo,
      scope,
    })
      .then((res) => {
        if (getCurrentStorageScope() !== scope || useAuthStore.getState().token !== activeToken) {
          return;
        }
        const latestRef = get().refVideo;
        if (
          latestRef &&
          latestRef.uri === refVideo.uri &&
          !resolveReusableRemoteUrl({
            remoteUrl: latestRef.uploadedGatewayUrl,
            expiresAt: latestRef.uploadedGatewayUrlExpiresAt,
            hasLocalFallback: true,
          })
        ) {
          set({
            refVideo: {
              ...latestRef,
              uri: res.normalized ? res.localUri : latestRef.uri,
              ...(res.bytes > 0 ? { bytes: res.bytes } : {}),
              mimeType: res.mimeType,
              uploadedGatewayUrl: res.fileUrl,
              normalizedVerified: true,
              ...(res.fileId ? { uploadedGatewayFileId: res.fileId } : {}),
              ...(res.expiresAt !== undefined
                ? { uploadedGatewayUrlExpiresAt: res.expiresAt }
                : {}),
            },
          });
        }
      })
      .catch((err) => {
        console.warn('[workbench] preuploadRefVideo failed', summarizeDiagnosticError(err));
      });
  },

  preuploadUpscaleImage(item, activeModel) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    if (
      resolveReusableRemoteUrl({
        remoteUrl: item.remoteUrl,
        expiresAt: item.remoteUrlExpiresAt,
        hasLocalFallback: true,
      }) ||
      typeof item.uri !== 'string' ||
      isHttpSchemeUrl(item.uri) ||
      item.uri.startsWith('mock://')
    ) {
      return;
    }
    const activeToken = auth.token;
    void uploadUpscaleLocalImageToGateway({
      token: activeToken,
      item,
      activeModel,
      tag: `upscale-img-pre-${Date.now()}`,
      scope,
    })
      .then((uploaded) => {
        if (getCurrentStorageScope() !== scope || useAuthStore.getState().token !== activeToken) {
          return;
        }
        const latestSource = get().upscaleImageSource;
        if (latestSource?.kind === 'local') {
          let changed = false;
          const nextItems = latestSource.items.map((entry) => {
            if (
              entry.uri === item.uri &&
              !resolveReusableRemoteUrl({
                remoteUrl: entry.remoteUrl,
                expiresAt: entry.remoteUrlExpiresAt,
                hasLocalFallback: true,
              })
            ) {
              changed = true;
              return {
                ...entry,
                remoteUrl: uploaded.url,
                ...(uploaded.expiresAt !== undefined
                  ? { remoteUrlExpiresAt: uploaded.expiresAt }
                  : {}),
              };
            }
            return entry;
          });
          if (changed) {
            set({
              upscaleImageSource: {
                kind: 'local',
                items: nextItems,
              },
            });
          }
        }
      })
      .catch((err) => {
        console.warn('[workbench] preuploadUpscaleImage failed', summarizeDiagnosticError(err));
      });
  },

  async generateStylingPreview(input, opts) {
    const auth = useAuthStore.getState();
    const resolvedSubjects = resolveStylingSubjectItems(input);
    if (
      resolvedSubjects.length === 0 ||
      (auth.dataMode === 'live' && resolvedSubjects.some((item) => typeof item.uri !== 'string'))
    ) {
      useToastStore.getState().show(tActive('styling.uploadSubjectFirst'), 'error');
      return false;
    }
    const primarySubject = resolvedSubjects[0];

    const caps = get().gatewayCapabilities.styling;
    const tierSpec = resolveStylingTierSpec(input.tierId, caps);
    const tierModelSpec = caps?.models?.find((m) => m.id === tierSpec.modelId);
    const retouchRefSlot = resolveRetouchReferenceSlot(auth.dataMode, caps);
    const retouchUploads =
      input.source === 'retouch' ? (input.retouchReferenceUploads ?? []) : [];
    const pricing = get().pricingConfig;
    const quoted = quoteStylingGenerationCredits({
      tierSpec,
      groupRatio: pricing.groupRatio,
      imageModelPricesUsd: get().imageModelPricesUsd,
      imageModelVersionPricesUsd: get().imageModelVersionPricesUsd,
    });

    const isStudioSheet = input.source !== 'retouch' && isStudioSheetViewMode(input.outputViewMode);
    const effectiveOutputViewMode: StylingOutputViewMode = isStudioSheet
      ? input.outputViewMode!
      : 'single';
    const sheetModeLabel = getStylingOutputViewModeLabel(effectiveOutputViewMode);
    const defaultSheetTitle =
      effectiveOutputViewMode === 'six_view'
        ? tActive('store.wb.sheetTitleSix')
        : tActive('store.wb.sheetTitleThree');
    const effectiveAspectRatio: IdentityAspectRatio = isStudioSheet
      ? THREE_VIEW_LOCKED_ASPECT_RATIO
      : input.aspectRatio;

    const preCheckRefs: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
    if (input.references) {
      for (const [slotKey, ref] of Object.entries(input.references)) {
        const slot = slotKey as StylingRefSlot;
        if (isStudioSheet && !isSlotAllowedInThreeView(slot)) continue;
        if (ref && isVisualReferenceAccepted(ref)) {
          preCheckRefs[slot] = ref;
        }
      }
    }
    if (retouchUploads.length === 0 && input.customUploadSlots) {
      for (const [slotKey, custom] of Object.entries(input.customUploadSlots)) {
        const slot = slotKey as StylingRefSlot;
        if (isStudioSheet && !isSlotAllowedInThreeView(slot)) continue;
        if (custom) {
          preCheckRefs[slot] = {
            slot,
            url: 'https://placeholder.invalid/ref.jpg',
          };
        }
      }
    }
    const preCheckRetouchRefs: StylingReferenceInput[] =
      input.source === 'retouch' && retouchUploads.length > 0
        ? retouchUploads.flatMap((item, idx): StylingReferenceInput[] => {
            if (item.publicAsset) {
              return [
                {
                  slot: item.publicAsset.usage,
                  url: typeof item.uri === 'string' ? item.uri : '',
                  market: getPublicAssetMarket(),
                  template_id: item.publicAsset.asset_id,
                  revision: item.publicAsset.revision,
                  variant: item.publicAsset.variant,
                  title: item.title || tActive('styling.cloudAssetDefault'),
                },
              ];
            }
            if (!retouchRefSlot) return [];
            return [
              {
                slot: retouchRefSlot,
                url: `https://placeholder.invalid/retouch-ref-${idx}.jpg`,
                title: item.title || tActive('styling.retouchRefDefault'),
              },
            ];
          })
        : [];
    const budget = resolveStylingImageBudget({
      mode: input.source === 'retouch' ? 'retouch' : 'styling',
      dataMode: auth.dataMode,
      capabilities: caps,
      modelSpec: tierModelSpec,
      subjectCount: resolvedSubjects.length,
      customUploadCount: Object.keys(preCheckRefs).length,
      retouchReferenceCount: preCheckRetouchRefs.length,
      hasRetouchRefSlot: Boolean(retouchRefSlot),
    });

    const preCheck =
      input.source === 'retouch' && budget.hasOverflow
        ? {
            ok: false as const,
            reason:
              !budget.retouchSupportsMultipleReferences && preCheckRetouchRefs.length > 1
                ? tActive('styling.retouchSingleRefError')
                : budget.retouchSupportsMultipleReferences &&
                    preCheckRetouchRefs.length > budget.maxRetouchReferences
                  ? tActive('styling.retouchMaxRefError', { max: budget.maxRetouchReferences })
                  : tActive('styling.totalLimitToast', { max: budget.maxTotalImages }),
          }
        : validateStylingReadiness({
            subjectCount: resolvedSubjects.length,
            activeReferenceCount:
              input.source === 'retouch'
                ? preCheckRetouchRefs.length
                : Object.keys(preCheckRefs).length,
            maxSubjectImages: budget.maxSubjectImages,
            maxTotalImages: budget.maxTotalImages,
            aspectRatio: effectiveAspectRatio,
            outputViewMode: effectiveOutputViewMode,
            locale: getActiveLocaleSnapshot(),
          });
    if (!preCheck.ok) {
      useToastStore.getState().show(preCheck.reason ?? tActive('styling.uploadSubjectFirst'), 'error');
      return false;
    }

    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    if (auth.dataMode === 'live') {
      if (!auth.token) {
        auth.openLoginGate('generate');
        return false;
      }
      if (get().gatewayCapabilities.creationEnabled === false) {
        useToastStore.getState().show(tActive('store.wb.creationDisabled'), 'error');
        return false;
      }
    }

    const rawTitle = (input.title || '').trim();
    const historyTitle = isStudioSheet
      ? rawTitle &&
        rawTitle !== '定制妆造' &&
        rawTitle !== '人物三视图' &&
        rawTitle !== '人物六视图' &&
        rawTitle !== 'Custom Look' &&
        rawTitle !== '3-View Sheet' &&
        rawTitle !== '6-View Sheet'
        ? `${rawTitle} ${sheetModeLabel}`
        : defaultSheetTitle
      : rawTitle || tActive('store.wb.newLookFallback');

    const hasExplicitQuote =
      auth.dataMode === 'mock' ||
      hasLiveImageModelQuote({
        modelId: tierSpec.modelId,
        modelVersion: tierSpec.modelVersion,
        resolution: tierSpec.resolution,
        pricingConfig: pricing,
        imageModelPricesUsd: get().imageModelPricesUsd,
        imageModelVersionPricesUsd: get().imageModelVersionPricesUsd,
      });
    const isCoveredByFreeBenefit = (billingMe: AppBillingMe | null) =>
      isStylingCoveredByFreeBenefit(billingMe, {
        outputViewMode: effectiveOutputViewMode,
        isOnboardingGuide: Boolean(input.autoSaveAsDefaultIdentity),
        modelId: tierSpec.modelId,
        resolution: tierSpec.resolution,
      });

    const balanceGate = await ensureSufficientBalanceBeforeSubmit({
      quotedCredits: quoted,
      hasExplicitQuote,
      paywallCredits: quoted,
      isCoveredByFreeBenefit,
      onResume: async () => {
        const ok = await get().generateStylingPreview(input, opts);
        if (ok) opts?.onRetrySubmitted?.();
      },
    });
    if (!balanceGate.ok) {
      return false;
    }

    const latestAuth = useAuthStore.getState();
    const useFreeOnboardingSingleView = Boolean(
      input.autoSaveAsDefaultIdentity &&
        effectiveOutputViewMode === 'single' &&
        canUseFreeOnboardingSingleView(latestAuth.billingMe, {
          outputViewMode: effectiveOutputViewMode,
          isOnboardingGuide: true,
          modelId: tierSpec.modelId,
          resolution: tierSpec.resolution,
        }),
    );

    if (latestAuth.dataMode === 'mock') {
      const dailyFree = shouldShowDailyFreeStylingBadge(latestAuth.billingMe, {
        modelId: tierSpec.modelId,
        resolution: tierSpec.resolution,
      });
      if (useFreeOnboardingSingleView && latestAuth.billingMe) {
        useAuthStore.setState({
          billingMe: {
            ...latestAuth.billingMe,
            onboarding: {
              free_multiview_2k_available: false,
              free_single_view_1k_available: false,
              status: 'consumed',
            },
          },
        });
      } else if (dailyFree.free && latestAuth.billingMe) {
        const nextUsed = latestAuth.billingMe.benefits.daily_styling_1k_used + 1;
        const nextRemaining = Math.max(
          0,
          latestAuth.billingMe.benefits.daily_styling_1k_limit - nextUsed,
        );
        useAuthStore.setState({
          billingMe: {
            ...latestAuth.billingMe,
            benefits: {
              ...latestAuth.billingMe.benefits,
              daily_styling_1k_used: nextUsed,
              daily_styling_1k_remaining: nextRemaining,
            },
          },
        });
      } else {
        useAuthStore.setState({
          rawQuota: Math.max(0, latestAuth.rawQuota - quoted * 50_000),
          credits: Math.max(0, Math.round((latestAuth.credits - quoted) * 100) / 100),
        });
      }

      if (input.autoSaveAsDefaultIdentity) {
        void get().analyzeLiveScreenshotAsync({});
      }

      const taskId = createIdempotentRequestId('styl', makeHexToken());
      const newTask = normalizeGatewayTask({
        task_id: taskId,
        kind: 'styling',
        status: 'running',
        progress: 25,
        title: historyTitle,
        image_uri: primarySubject.uri,
        input: {
          ...(input.source === 'retouch' || isStudioSheet ? { mode: 'retouch' as const } : {}),
          model: tierSpec.modelId,
          ...(tierSpec.modelVersion ? { model_version: tierSpec.modelVersion } : {}),
          resolution: tierSpec.resolution,
          aspect_ratio: effectiveAspectRatio,
          ...(input.framing && !isStudioSheet ? { framing: input.framing } : {}),
          ...(!isStudioSheet && input.presetId ? { preset_id: input.presetId } : {}),
          ...(input.prompt?.trim() ? { prompt: input.prompt.trim() } : {}),
        },
        params: [
          input.source === 'retouch'
            ? tActive('store.wb.retouchTaskTitle')
            : isStudioSheet
              ? sheetModeLabel
              : tActive('store.wb.stylingTaskTitle'),
          getIdentityModelMeta(tierSpec.modelId).label,
          tierSpec.modelVersion || '',
          tierSpec.resolution,
        ].filter(Boolean),
      });

      bumpSyncTasksEpoch();
      set((s) => ({
        works: prependTaskToWorks(s.works, newTask),
        worksFilter: 'all',
        stylingGeneration: null,
        localVideoMetaByTaskId: {
          ...s.localVideoMetaByTaskId,
          [taskId]: {
            title: historyTitle,
            cover: primarySubject.uri,
          },
        },
      }));
      useToastStore
        .getState()
        .show(
          input.source === 'retouch'
            ? tActive('store.wb.retouchSubmitted')
            : tActive('store.wb.stylingSubmitted'),
          'success',
        );

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 25);
        const done = nextProg >= 100;
        if (!done) {
          set((s) => ({
            works: s.works.map((w) =>
              w.task_id === taskId ? { ...w, progress: nextProg } : w,
            ),
          }));
          setTimeout(tick, 1600);
          return;
        }

        const resultAsset = pickMockStylingResultAsset(input);
        const newEntry: StylingHistoryEntry = {
          id: taskId,
          title: historyTitle,
          imageUri: resultAsset,
          subjectUri: primarySubject.uri,
          taskId,
          modelId: tierSpec.modelId,
          ...(tierSpec.modelVersion ? { modelVersion: tierSpec.modelVersion } : {}),
          resolution: tierSpec.resolution,
          aspectRatio: effectiveAspectRatio,
          ...(input.framing && !isStudioSheet ? { framing: input.framing } : {}),
          ...(!isStudioSheet && input.presetId ? { presetId: input.presetId } : {}),
          selection: input.selection,
          references: input.references ?? {},
          ...(input.prompt?.trim() ? { prompt: input.prompt.trim() } : {}),
        };
        const succeededTask: InfluencerTask = {
          ...current,
          progress: 100,
          status: 'succeeded',
          image_uri: resultAsset,
        };
        let savedIdentities: StreamerIdentity[] | null = null;
        let savedDefaultId: string | null = null;
        const prevWorksForLifecycle = get().works;
        const nextWorksList = prevWorksForLifecycle.map((w) =>
          w.task_id === taskId ? succeededTask : w,
        );
        const lifecyclePatch = computeTaskLifecyclePatch(prevWorksForLifecycle, nextWorksList, {
          token: null,
          scope: 'mock',
          prevRecentlyCompleted: get().recentlyCompletedTaskIds,
          suppressNotice: Boolean(input.autoSaveAsDefaultIdentity),
        });
        set((s) => {
          const nextWorks = s.works.map((w) =>
            w.task_id === taskId ? succeededTask : w,
          );
          const nextHistory = [
            newEntry,
            ...s.stylingHistory.filter((h) => h.id !== taskId),
          ].slice(0, 12);
          if (!input.autoSaveAsDefaultIdentity) {
            return {
              works: nextWorks,
              stylingHistory: nextHistory,
              ...lifecyclePatch,
            };
          }
          const existingIdentity = s.identities.find(
            (x) => x.id === `gw_${taskId}` || x.gatewayTaskId === taskId,
          );
          const identityRecord =
            existingIdentity ?? buildIdentityFromCompletedTask(succeededTask);
          if (!identityRecord) {
            return {
              works: nextWorks,
              stylingHistory: nextHistory,
              ...lifecyclePatch,
            };
          }
          const nextIdentities = pinDefaultIdentityFirst(
            existingIdentity ? s.identities : [identityRecord, ...s.identities],
            identityRecord.id,
          );
          savedIdentities = nextIdentities;
          savedDefaultId = identityRecord.id;
          return {
            works: nextWorks,
            stylingHistory: nextHistory,
            identities: nextIdentities,
            defaultIdentityId: identityRecord.id,
            selectedIdentityId: identityRecord.id,
            onboardingReadyIdentityId: identityRecord.id,
            ...lifecyclePatch,
          };
        });
        if (savedIdentities && savedDefaultId) {
          void savePersistedIdentities('mock', savedIdentities, savedDefaultId);
        }
      };
      setTimeout(tick, 1600);
      return true;
    }

    const activeToken = latestAuth.token;
    if (!activeToken) {
      latestAuth.openLoginGate('generate');
      return false;
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('styl', makeHexToken());
    const initialPhase: OptimisticSubmissionPhase = areStylingUploadsReadyInCache(input, startScope)
      ? 'creating'
      : 'uploading';
    const optimisticTask = buildOptimisticStylingTask({
      requestId,
      title: historyTitle,
      imageUri: input.subjectItems?.[0]?.uri ?? input.subjectUri,
      source: input.source,
      outputViewMode: effectiveOutputViewMode,
      modelId: tierSpec.modelId,
      modelLabel: getIdentityModelMeta(tierSpec.modelId).label,
      modelVersion: tierSpec.modelVersion,
      resolution: tierSpec.resolution,
      aspectRatio: effectiveAspectRatio,
      ...(input.framing && !isStudioSheet ? { framing: input.framing } : {}),
      presetId: isStudioSheet ? undefined : input.presetId,
      prompt: input.prompt?.trim() ?? '',
      initialPhase,
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'styling',
        scope: startScope,
        quotedCredits: quoted,
        fallbackErrorMessage: tActive('store.wb.stylingFailed'),
        isUploadsReady: (scope) =>
          areStylingUploadsReadyInCache(input, scope, get().identities),
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          const capsNow = get().gatewayCapabilities.styling;
          const tierSpecNow = resolveStylingTierSpec(input.tierId, capsNow);
          const tierModelSpecNow = capsNow?.models?.find((m) => m.id === tierSpecNow.modelId);
          const retouchSlotNow = resolveRetouchReferenceSlot(
            useAuthStore.getState().dataMode,
            capsNow,
          );
          const recipePresetNow = input.recipePresetId ?? input.presetId;

          const customEntries =
            retouchUploads.length === 0 && input.customUploadSlots
              ? Object.entries(input.customUploadSlots).filter(
                  (
                    entry,
                  ): entry is [
                    string,
                    NonNullable<(typeof input.customUploadSlots)[StylingRefSlot]>,
                  ] =>
                    Boolean(entry[1]) &&
                    (!isStudioSheet || isSlotAllowedInThreeView(entry[0] as StylingRefSlot)),
                )
              : [];

          const identitiesAtStart = get().identities;
          const subjectsPromise = runWithConcurrencyLimit(
            resolvedSubjects,
            DEFAULT_UPLOAD_CONCURRENCY,
            async (subject) => {
              const hasLocalFallback =
                typeof subject.uri === 'string' &&
                !isHttpSchemeUrl(subject.uri) &&
                !subject.uri.startsWith('mock://');
              const cachedExpiresAt = lookupIdentityRemoteExpiry(identitiesAtStart, subject);
              const reusableRemote = resolveReusableRemoteUrl({
                remoteUrl: subject.remoteUrl,
                expiresAt: cachedExpiresAt,
                hasLocalFallback,
              });
              if (reusableRemote) {
                return {
                  subject,
                  url: reusableRemote,
                  expiresAt: cachedExpiresAt,
                  freshlyUploaded: false,
                  hasLocalFallback,
                };
              }
              const uploaded = await uploadLocalOrAssetImageToGateway({
                token,
                source: subject.uri,
                tag: 'styling-subject',
                knownMeta: subject.meta,
                scope,
              });
              return {
                subject,
                url: uploaded?.url ?? '',
                expiresAt: uploaded?.expiresAt,
                freshlyUploaded: true,
                hasLocalFallback,
              };
            },
          );

          const refsPromise = runWithConcurrencyLimit(
            customEntries,
            DEFAULT_UPLOAD_CONCURRENCY,
            async ([slotKey, custom]) => {
              const slot = slotKey as StylingRefSlot;
              const uploaded = await uploadLocalOrAssetImageToGateway({
                token,
                source: custom.uri,
                tag: `styling-ref-${slot}`,
                knownMeta: { bytes: custom.bytes, mimeType: custom.mimeType },
                scope,
              });
              return { slot, uploadedRefUrl: uploaded?.url ?? null };
            },
          );

          const pinnedRetouchPublicRefs: PublicStyleReference[] =
            input.source === 'retouch'
              ? retouchUploads.flatMap((item) => (item.publicAsset ? [item.publicAsset] : []))
              : [];
          const retouchPublicResolvePromise =
            pinnedRetouchPublicRefs.length > 0
              ? gatewayApi.resolvePublicStyleReferences(pinnedRetouchPublicRefs)
              : Promise.resolve<ReadonlyMap<string, string>>(new Map());

          const localRetouchUploads =
            input.source === 'retouch'
              ? retouchUploads.flatMap((item, index) =>
                  item.publicAsset ? [] : [{ index, item }],
                )
              : [];
          const retouchRefsPromise =
            localRetouchUploads.length > 0 && retouchSlotNow
              ? runWithConcurrencyLimit(
                  localRetouchUploads,
                  DEFAULT_UPLOAD_CONCURRENCY,
                  async ({ index, item: custom }) => {
                    const uploaded = await uploadLocalOrAssetImageToGateway({
                      token,
                      source: custom.uri,
                      tag: `styling-ref-${retouchSlotNow}`,
                      knownMeta: { bytes: custom.bytes, mimeType: custom.mimeType },
                      scope,
                    });
                    return {
                      index,
                      uploadedRefUrl: uploaded?.url ?? null,
                    };
                  },
                )
              : Promise.resolve<{ index: number; uploadedRefUrl: string | null }[]>([]);

          const [
            uploadedSubjectEntries,
            uploadedSlots,
            uploadedRetouchPairs,
            resolvedPublicUrlMap,
          ] = await Promise.all([
            subjectsPromise,
            refsPromise,
            retouchRefsPromise,
            retouchPublicResolvePromise,
          ]);
          const uploadedSubjectUrls: string[] = [];
          for (const entry of uploadedSubjectEntries) {
            if (!entry.url) {
              throw new GatewayError(tActive('store.wb.subjectUploadFailed'));
            }
            uploadedSubjectUrls.push(entry.url);
          }

          const persistPrimarySubjectRemote = (primaryUrl: string, primaryExpiresAt?: number) => {
            if (
              typeof primarySubject.uri !== 'string' ||
              isHttpSchemeUrl(primarySubject.uri) ||
              !isJobActive()
            ) {
              return;
            }
            const persistScope = getCurrentStorageScope();
            const identitiesNow = get().identities;
            let changed = false;
            const nextIdentities = identitiesNow.map((x) => {
              if (x.shots.front !== primarySubject.uri && x.previewAsset !== primarySubject.uri) {
                return x;
              }
              const currentUrl = x.remoteShots?.front;
              const currentExpiry = x.remoteShotExpiresAt?.front;
              if (currentUrl === primaryUrl && currentExpiry === primaryExpiresAt) {
                return x;
              }
              changed = true;
              const nextRemoteShots = { ...x.remoteShots, front: primaryUrl };
              const nextRemoteShotExpiresAt = { ...x.remoteShotExpiresAt };
              if (primaryExpiresAt !== undefined) {
                nextRemoteShotExpiresAt.front = primaryExpiresAt;
              } else {
                delete nextRemoteShotExpiresAt.front;
              }
              return {
                ...x,
                remoteShots: nextRemoteShots,
                ...(Object.keys(nextRemoteShotExpiresAt).length > 0
                  ? { remoteShotExpiresAt: nextRemoteShotExpiresAt }
                  : {}),
              };
            });
            if (changed) {
              set({ identities: nextIdentities });
              if (isLiveAccountScope(persistScope)) {
                void savePersistedIdentities(persistScope, nextIdentities, get().defaultIdentityId);
              }
            }
          };

          persistPrimarySubjectRemote(
            uploadedSubjectEntries[0].url,
            uploadedSubjectEntries[0].expiresAt,
          );

          if (!isJobActive()) {
            return { created: null };
          }

          const resolvedRefs: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
          if (input.references) {
            for (const [slotKey, ref] of Object.entries(input.references)) {
              const slot = slotKey as StylingRefSlot;
              if (isStudioSheet && !isSlotAllowedInThreeView(slot)) continue;
              if (ref && isVisualReferenceAccepted(ref)) {
                resolvedRefs[slot] = ref;
              }
            }
          }
          for (const { slot, uploadedRefUrl } of uploadedSlots) {
            if (!uploadedRefUrl) {
              throw new GatewayError('参考图上传失败，请重新选择图片');
            }
            resolvedRefs[slot] = {
              slot,
              url: uploadedRefUrl,
              title:
                input.source === 'retouch'
                  ? tActive('styling.retouchRefDefault')
                  : tActive('styleDock.customLabel', {
                      dim: getStylingCategoryLabelLocalized(
                        slot,
                        getStylingCategoryLabel(slot),
                        getActiveLocaleSnapshot(),
                      ),
                    }),
            };
          }
          const uploadedRetouchRefs: StylingReferenceInput[] = [];
          if (input.source === 'retouch' && retouchUploads.length > 0) {
            const uploadedRetouchByIndex = new Map<number, string | null>(
              uploadedRetouchPairs.map((pair) => [pair.index, pair.uploadedRefUrl]),
            );
            for (const [index, item] of retouchUploads.entries()) {
              if (item.publicAsset) {
                const resolvedUrl = resolvedPublicUrlMap.get(
                  publicStyleReferenceKey(item.publicAsset),
                );
                if (!resolvedUrl) {
                  throw new GatewayError(tActive('store.wb.refUnavailable'));
                }
                uploadedRetouchRefs.push({
                  slot: item.publicAsset.usage,
                  url: resolvedUrl,
                  market: getPublicAssetMarket(),
                  template_id: item.publicAsset.asset_id,
                  revision: item.publicAsset.revision,
                  variant: item.publicAsset.variant,
                  title: item.title || tActive('styling.cloudAssetDefault'),
                });
                continue;
              }
              if (!retouchSlotNow) {
                throw new GatewayError(tActive('store.wb.refSlotDisabled'));
              }
              const uploadedRefUrl = uploadedRetouchByIndex.get(index);
              if (!uploadedRefUrl) {
                throw new GatewayError(tActive('store.wb.refUploadFailed'));
              }
              uploadedRetouchRefs.push({
                slot: retouchSlotNow,
                url: uploadedRefUrl,
                title: item.title || tActive('styling.retouchRefDefault'),
              });
            }
          }

          const budgetNow = resolveStylingImageBudget({
            mode: input.source === 'retouch' ? 'retouch' : 'styling',
            dataMode: useAuthStore.getState().dataMode,
            capabilities: capsNow,
            modelSpec: tierModelSpecNow,
            subjectCount: uploadedSubjectUrls.length,
            customUploadCount: Object.keys(resolvedRefs).length,
            retouchReferenceCount: uploadedRetouchRefs.length,
            hasRetouchRefSlot: Boolean(retouchSlotNow),
          });

          markCreating();

          const compiledPrompt = compileStylingRecipePrompt({
            source: input.source,
            outputViewMode: effectiveOutputViewMode,
            presetId: recipePresetNow,
            selection: input.selection,
            references: resolvedRefs,
            cloudArtStyle: input.cloudArtStyle,
            customUploadSlots: retouchUploads.length > 0 ? undefined : input.customUploadSlots,
            makeupIntensity: input.makeupIntensity,
            retouchReferenceCount: uploadedRetouchRefs.length,
            userPrompt: input.prompt,
            taxonomy: useAuthStore.getState().dataMode === 'live' ? capsNow?.taxonomy : undefined,
            preserveUnselectedOriginal: true,
          });

          const compileStylingPayloadForUrls = (subjectUrls: string[]) =>
            compileStylingRequestPayload({
              mediaBaseUrl: getMediaBaseUrl(),
              mode: input.source === 'retouch' ? 'retouch' : undefined,
              outputViewMode: effectiveOutputViewMode,
              subjectImages: subjectUrls,
              selection: input.selection,
              references: resolvedRefs,
              ...(uploadedRetouchRefs.length > 0 ? { retouchReferences: uploadedRetouchRefs } : {}),
              maxSubjectImages: budgetNow.maxSubjectImages,
              maxRetouchReferences: budgetNow.maxRetouchReferences,
              maxTotalImages: budgetNow.maxTotalImages,
              retouchSupportsMultipleReferences: budgetNow.retouchSupportsMultipleReferences,
              presetId: input.presetId,
              prompt: compiledPrompt,
              aspectRatio: effectiveAspectRatio,
              ...(input.framing && !isStudioSheet ? { framing: input.framing } : {}),
              modelId: tierSpecNow.modelId,
              modelVersion: tierSpecNow.modelVersion,
              resolution: tierSpecNow.resolution,
              taxonomy: capsNow?.taxonomy,
              models: capsNow?.models,
              supportedReferenceSlots:
                useAuthStore.getState().dataMode === 'live' ? capsNow?.referenceSlots : undefined,
              supportedModes: resolveStylingSupportedModes(
                useAuthStore.getState().dataMode,
                capsNow,
              ),
              locale: getActiveLocaleSnapshot(),
            });

          const compiled = compileStylingPayloadForUrls(uploadedSubjectUrls);
          if (!compiled.ok) {
            throw new GatewayError(compiled.reason);
          }

          const useFreeOnboardingSingleViewNow = Boolean(
            input.autoSaveAsDefaultIdentity &&
              effectiveOutputViewMode === 'single' &&
              canUseFreeOnboardingSingleView(useAuthStore.getState().billingMe, {
                outputViewMode: effectiveOutputViewMode,
                isOnboardingGuide: true,
                modelId: tierSpecNow.modelId,
                resolution: tierSpecNow.resolution,
              }),
          );

          let finalSubjectUrls = uploadedSubjectUrls;
          let created: InfluencerTask;
          const submitStartedAt = Date.now();
          const reportStylingFailed = (err: unknown) => {
            captureProductEvent('action_failed', {
              action: 'styling_submit',
              ...(err instanceof GatewayError ? { status_code: err.status } : {}),
              error_code: classifyTelemetryErrorCategory(err),
              duration_ms: Math.max(0, Date.now() - submitStartedAt),
            });
          };
          try {
            created = await gatewayApi.createStyling(token, {
              request_id: reqId,
              surface: 'app',
              ...(useFreeOnboardingSingleViewNow ? { use_free_onboarding_single_view: true } : {}),
              ...compiled.payload,
            });
          } catch (submitErr) {
            try {
              const staleSubjects = uploadedSubjectEntries.filter(
                (entry) =>
                  !entry.freshlyUploaded &&
                  entry.hasLocalFallback &&
                  isTemporaryGatewayUploadUrl(entry.url),
              );
              if (!isGatewayStaleReferenceImageError(submitErr) || staleSubjects.length === 0) {
                throw submitErr;
              }
              const healedEntries = await runWithConcurrencyLimit(
                uploadedSubjectEntries,
                DEFAULT_UPLOAD_CONCURRENCY,
                async (entry) => {
                  if (!staleSubjects.includes(entry)) {
                    return entry;
                  }
                  const reuploaded = await uploadLocalOrAssetImageToGateway({
                    token,
                    source: entry.subject.uri,
                    tag: 'styling-subject',
                    knownMeta: entry.subject.meta,
                    scope,
                    forceReupload: true,
                  });
                  if (!reuploaded?.url) {
                    throw submitErr;
                  }
                  return {
                    ...entry,
                    url: reuploaded.url,
                    expiresAt: reuploaded.expiresAt,
                    freshlyUploaded: true,
                  };
                },
              );
              finalSubjectUrls = healedEntries.map((entry) => entry.url);
              persistPrimarySubjectRemote(healedEntries[0].url, healedEntries[0].expiresAt);
              const retryCompiled = compileStylingPayloadForUrls(finalSubjectUrls);
              if (!retryCompiled.ok) {
                throw submitErr;
              }
              const retryRequestId = createIdempotentRequestId('styl', makeHexToken());
              created = await gatewayApi.createStyling(token, {
                request_id: retryRequestId,
                surface: 'app',
                ...(useFreeOnboardingSingleViewNow ? { use_free_onboarding_single_view: true } : {}),
                ...retryCompiled.payload,
              });
            } catch (finalErr) {
              reportStylingFailed(finalErr);
              throw finalErr;
            }
          }

          if (input.autoSaveAsDefaultIdentity && finalSubjectUrls[0] && isJobActive()) {
            void get().analyzeLiveScreenshotAsync({ remoteImageUrl: finalSubjectUrls[0] });
          }

          captureProductEvent('identity_creation_submitted', {
            tool: 'styling',
            model_id: tierSpecNow.modelId,
            resolution: tierSpecNow.resolution,
          });

          return {
            created,
            localMeta: {
              title: historyTitle,
              cover: primarySubject.uri,
            },
            extraSuccessState: {
              stylingGeneration: null,
              ...(input.autoSaveAsDefaultIdentity && created?.task_id
                ? {
                    pendingAutoDefaultIdentityTaskIds: {
                      ...get().pendingAutoDefaultIdentityTaskIds,
                      [created.task_id]: true,
                    },
                  }
                : {}),
            },
          };
        },
      },
      activeToken,
      { stylingGeneration: null },
    );

    return true;
  },

  async retryOptimisticTask(taskId) {
    const job = optimisticSubmissionJobs.get(taskId);
    if (!job) return false;
    const auth = useAuthStore.getState();
    const currentScope = getCurrentStorageScope();
    if (
      auth.dataMode !== 'live' ||
      !auth.token ||
      !doesOptimisticJobScopeMatch(job.scope, currentScope)
    ) {
      return false;
    }
    const existing = get().optimisticTasks.find((t) => t.task_id === taskId);
    if (!existing || existing.status === 'waiting') {
      return false;
    }
    const initialPhase: OptimisticSubmissionPhase = job.isUploadsReady(currentScope)
      ? 'creating'
      : 'uploading';
    applyOptimisticStatePatch(taskId, {
      taskPatch: {
        status: 'waiting',
        submission_phase: initialPhase,
        progress: initialPhase === 'creating' ? 24 : 10,
        fail_reason: undefined,
        needed_credits: undefined,
      },
      extraTransform: job.onRetryStart,
    });
    void runOptimisticJob(taskId, auth.token);
    return true;
  },

  commitStylingLook({ entryId, name, setAsDefault }) {
    const history = get().stylingHistory;
    const activeId = entryId ?? get().stylingGeneration?.activeHistoryId;
    const entry = history.find((h) => h.id === activeId) ?? history[0];
    if (!entry) return null;

    const finalName = (name ?? '').trim() || entry.title || tActive('store.wb.customIdentityName');
    const newId = entry.taskId ? `gw_${entry.taskId}` : `styl_${Date.now()}`;
    const identityRecord: StreamerIdentity = {
      id: newId,
      ...(entry.taskId ? { gatewayTaskId: entry.taskId } : {}),
      name: finalName,
      shotsCount: 1,
      has360: false,
      polishLevel: 'studio',
      polishLabel: tActive('store.wb.stylingTaskTitle'),
      makeupId: entry.modelId,
      makeupLabel: getIdentityModelMeta(entry.modelId).label,
      previewAsset: entry.imageUri,
      shots: { front: entry.imageUri },
      ...(entry.remoteUrl ? { remoteShots: { front: entry.remoteUrl } } : {}),
      sourceType: 'generated',
      viewMode: 'portrait',
      modelId: entry.modelId,
      ...(entry.prompt ? { prompt: entry.prompt } : {}),
      aspectRatio: entry.aspectRatio,
      ...(entry.framing ? { framing: entry.framing } : {}),
      resolution: entry.resolution,
      identityLock: true,
      isDemo: false,
    };

    const currentList = get().identities;
    const existingIdx = currentList.findIndex(
      (x) => x.id === newId || (entry.taskId && x.gatewayTaskId === entry.taskId),
    );
    const mergedIdentities =
      existingIdx >= 0
        ? currentList.map((x, idx) => (idx === existingIdx ? identityRecord : x))
        : [identityRecord, ...currentList];

    const scope = getCurrentStorageScope();
    const nextDefaultId = setAsDefault !== false ? newId : get().defaultIdentityId || newId;
    const nextIdentities = pinDefaultIdentityFirst(mergedIdentities, nextDefaultId);
    set({
      identities: nextIdentities,
      defaultIdentityId: nextDefaultId,
      selectedIdentityId: newId,
    });
    void savePersistedIdentities(scope, nextIdentities, nextDefaultId);
    useToastStore
      .getState()
      .show(
        setAsDefault !== false
          ? tActive('store.wb.savedIdentityDefault')
          : tActive('store.wb.savedIdentity'),
        'success',
      );
    return identityRecord;
  },

  renameIdentity(identityId, nextName) {
    const normalized = normalizeIdentityName(nextName);
    if (!normalized) {
      useToastStore.getState().show(tActive('store.wb.nameEmpty'), 'error');
      return false;
    }
    const currList = get().identities;
    if (!currList.some((x) => x.id === identityId)) {
      return false;
    }
    const nextList = currList.map((item) =>
      item.id === identityId ? { ...item, name: normalized } : item,
    );
    set({ identities: nextList });
    void savePersistedIdentities(
      getCurrentStorageScope(),
      nextList,
      get().defaultIdentityId || null,
    );
    return true;
  },

  saveTaskAsIdentity(taskId) {
    const task = get().works.find((w) => w.task_id === taskId);
    if (!task || isLocalImportedTask(task) || task.status !== 'succeeded' || !task.image_uri) {
      return null;
    }
    if (task.kind !== 'styling' && task.kind !== 'character') {
      return null;
    }

    const newId = `gw_${task.task_id}`;
    const currentList = get().identities;
    const existing = currentList.find(
      (x) => x.id === newId || x.gatewayTaskId === task.task_id,
    );
    if (existing) {
      const scope = getCurrentStorageScope();
      const nextIdentities = pinDefaultIdentityFirst(currentList, existing.id);
      set({
        identities: nextIdentities,
        defaultIdentityId: existing.id,
        selectedIdentityId: existing.id,
      });
      void savePersistedIdentities(scope, nextIdentities, existing.id);
      useToastStore.getState().show(tActive('store.wb.setDefaultInLibrary'), 'success');
      return existing;
    }

    const record = buildIdentityFromCompletedTask(task);
    if (!record) {
      return null;
    }

    const scope = getCurrentStorageScope();
    const nextIdentities = pinDefaultIdentityFirst([record, ...currentList], record.id);
    set({
      identities: nextIdentities,
      defaultIdentityId: record.id,
      selectedIdentityId: record.id,
    });
    void savePersistedIdentities(scope, nextIdentities, record.id);
    useToastStore.getState().show(tActive('store.wb.savedIdentityDefault'), 'success');
    return record;
  },

  async importAlbumIdentity(input) {
    const { accepted, firstError } = validateAlbumIdentityCandidates(input.photos);
    if (accepted.length === 0) {
      useToastStore.getState().show(firstError || tActive('store.wb.pickValidPhoto'), 'error');
      return null;
    }

    const startScope = getCurrentStorageScope();
    set({ submitting: true });
    try {
      const newId = `id_album_${Date.now()}_${makeHexToken().slice(0, 6)}`;
      const persistedPhotos = await persistLocalIdentityImages(newId, accepted);
      if (getCurrentStorageScope() !== startScope) {
        return null;
      }
      for (let i = 0; i < accepted.length; i += 1) {
        const fromUri = accepted[i]?.uri;
        const toUri = persistedPhotos[i]?.uri;
        if (fromUri && toUri && fromUri !== toUri) {
          const fromKey = buildScopedLocalUploadCacheKey(startScope, fromUri);
          const toKey = buildScopedLocalUploadCacheKey(startScope, toUri);
          if (fromKey && toKey) {
            localImageUploadCache.transferKey(fromKey, toKey);
          }
        }
      }
      const newIdentity = buildAlbumImportedIdentity({
        id: newId,
        name: input.name,
        existingNames: get().identities.map((x) => x.name),
        photos: persistedPhotos,
      });

      const scopedMerged = filterIdentitiesForScope(
        [newIdentity, ...get().identities],
        startScope,
      );
      const nextDefaultId =
        input.setAsDefault || !get().defaultIdentityId ? newId : get().defaultIdentityId;
      const nextIdentities = pinDefaultIdentityFirst(scopedMerged, nextDefaultId);
      const currSelected = get().selectedIdentityId;
      const nextSelectedId =
        input.selectForRemake || input.setAsDefault
          ? newId
          : currSelected === null
            ? null
            : currSelected || newId;

      set({
        identities: nextIdentities,
        defaultIdentityId: nextDefaultId,
        selectedIdentityId: nextSelectedId,
      });

      await savePersistedIdentities(startScope, nextIdentities, nextDefaultId);
      return newIdentity;
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : tActive('store.wb.importIdentityFailed'), 'error');
      return null;
    } finally {
      set({ submitting: false });
    }
  },

  };
}
