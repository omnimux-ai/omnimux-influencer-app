import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { getApiBaseUrl, getMediaBaseUrl } from '@/config/env';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { tActive } from '@/i18n/translate';
import { type AppBillingMe } from '@/domain/influencer/app-billing';
import { isSessionExpiredError, requiresLoginForAction } from '@/domain/influencer/auth-gate';
import {
  isImageUpscaleCoveredByFreeBenefit,
  isMultiViewCoveredByFreeBenefit,
  normalizePaywallRequiredCredits,
} from '@/domain/influencer/balance-gate';
import { isLiveAccountScope, type IdentityStorageScope } from '@/domain/influencer/identity-scope';
import { areTaskListsEqual, hasActiveGatewayTasks, prependTaskToWorks } from '@/domain/influencer/live-adapters';
import { isLocalImportedTask } from '@/domain/influencer/local-works';
import { buildOptimisticTask, buildScopedLocalUploadCacheKey, buildScopedVideoSourceCacheKey, isOptimisticTask, isOptimisticTaskId } from '@/domain/influencer/optimistic-tasks';
import { isOwnedGatewayReferenceUrl } from '@/domain/influencer/media-save';
import { isHttpSchemeUrl, isPublicHttpsMediaUrl, resolveReusableRemoteUrl } from '@/domain/influencer/remote-media-expiry';
import { DEFAULT_UPLOAD_CONCURRENCY, addHiddenWorkId, runWithConcurrencyLimit } from '@/domain/influencer/network-resilience';
import { TASKS_PAGE_SIZE, computeTaskPageHasMore } from '@/domain/influencer/pagination';
import { RAW_QUOTA_PER_CREDIT, quoteCharacterCredits, rawQuotaToCredits } from '@/domain/influencer/pricing';
import { classifyTelemetryErrorCategory } from '@/domain/influencer/product-analytics';
import { captureProductEvent } from '@/services/analytics/product-analytics';
import { createIdempotentRequestId } from '@/domain/influencer/request-id';
import type { InfluencerTask } from '@/domain/influencer/types';
import {
  DEFAULT_IMAGE_UPSCALE_OPTIONS,
  DEFAULT_VIDEO_UPSCALE_OPTIONS,
  compileImageUpscaleRequest,
  compileVideoUpscaleRequest,
  getImageUpscaleModelLabel,
  getVideoUpscaleModelLabel,
  getVideoUpscaleSceneLabel,
  getVideoUpscaleStyleLabel,
  isVideoTaskKind,
  resolveActiveImageUpscaleModel,
  resolveActiveVideoUpscaleModel,
  quoteImageUpscaleCredits,
  quoteVideoUpscaleCredits,
  validateUpscaleImageCandidate,
} from '@/domain/influencer/upscale';
import { WORKS_VIEWPORT_WIFI_VIDEO_CACHE_LIMIT } from '@/domain/influencer/works-video-prewarm';
import { canAutoDownloadHeavyWorkVideo } from '@/services/media/network-cost';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import { saveHiddenWorkIds } from '@/services/storage/hidden-works-storage';
import { deletePersistedLocalWorkFiles, savePersistedLocalWorks } from '@/services/storage/local-works-storage';
import { attachCachedMediaToTasks, type WorkMediaCacheEntry } from '@/domain/influencer/work-media-cache';
import { shouldCoalesceFreshTaskSync, shouldSkipIdleTaskSync } from '@/domain/influencer/task-lifecycle';
import { deleteCachedWorkFiles, saveWorkMediaCacheManifest, scheduleSaveWorkMediaCacheManifest } from '@/services/storage/work-media-cache-storage';
import { useAuthStore } from '../auth-store';
import { useToastStore } from '../toast-store';
import {
  type WorkbenchGet,
  type WorkbenchOptimisticHelpers,
  type WorkbenchSet,
  type WorksUpscaleSlice,
} from './types';
import {
  wbRuntime,
  LOCK_360_CREDITS_FALLBACK,
  localImageUploadCache,
  localVideoUploadCache,
  optimisticSubmissionJobs,
  generatingMultiViewTaskIds,
  bumpSyncTasksEpoch,
  getCurrentStorageScope,
  computeTaskLifecyclePatch,
  reconcileLiveTaskPages,
  buildSnapshotSignature,
  clearWorkCacheFailureCooldown,
  deferWorkCacheTaskAfterPlayback,
  enqueueAutoCacheWorks,
  isWorkCachePausedForPlayback,
  makeHexToken,
  uploadUpscaleLocalImageToGateway,
  uploadLocalVideoToGateway,
  ensureSufficientBalanceBeforeSubmit,
} from './runtime';

export function createWorksUpscaleSlice(
  set: WorkbenchSet,
  get: WorkbenchGet,
  helpers: WorkbenchOptimisticHelpers,
): WorksUpscaleSlice {
  const { applyOptimisticStatePatch, dispatchOptimisticJob } = helpers;
  return {
  setWorksFilter(worksFilter) {
    set({ worksFilter });
  },

  prepareUpscaleVideo(source) {
    set({ upscaleVideoSource: source ?? null });
  },

  setUpscaleVideoSource(upscaleVideoSource) {
    set({ upscaleVideoSource });
  },

  prepareUpscaleImage(source) {
    set({ upscaleImageSource: source ?? null });
  },

  setUpscaleImageSource(upscaleImageSource) {
    set({ upscaleImageSource });
  },

  async submitVideoUpscale(form, opts) {
    const state = get();
    const source = state.upscaleVideoSource;
    if (!source) {
      useToastStore.getState().show(tActive('store.wb.addUpscaleVideoFirst'), 'error');
      return false;
    }

    const auth = useAuthStore.getState();
    const options =
      auth.dataMode === 'live'
        ? (state.gatewayCapabilities.videoUpscale ?? {
            ...DEFAULT_VIDEO_UPSCALE_OPTIONS,
            models: DEFAULT_VIDEO_UPSCALE_OPTIONS.models.map((m) => ({ ...m, available: false })),
          })
        : DEFAULT_VIDEO_UPSCALE_OPTIONS;
    const activeModel = resolveActiveVideoUpscaleModel(
      options.models,
      form.modelId,
      options.defaultModel,
    );

    const validationCompile = compileVideoUpscaleRequest({
      sourceTaskId: source.kind === 'task' ? source.taskId : undefined,
      videoUrl: source.kind === 'local' ? source.uri : undefined,
      model: activeModel,
      form,
      locale: getActiveLocaleSnapshot(),
    });
    if (!validationCompile.ok) {
      useToastStore.getState().show(validationCompile.message, 'error');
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
      if (state.gatewayCapabilities.creationEnabled === false) {
        useToastStore.getState().show(tActive('store.wb.creationDisabled'), 'error');
        return false;
      }
      if (state.gatewayCapabilities.videoUpscaleAvailable === false || !activeModel.available) {
        useToastStore.getState().show(tActive('store.wb.upscaleVideoUnavailable'), 'error');
        return false;
      }
      if (source.kind === 'local') {
        if (source.uri.startsWith('mock://')) {
          useToastStore.getState().show(tActive('store.wb.livePickRealVideo'), 'error');
          return false;
        }
        if (
          options.maxInputBytes > 0 &&
          typeof source.bytes === 'number' &&
          source.bytes > options.maxInputBytes
        ) {
          const mb = Math.max(1, Math.round(options.maxInputBytes / (1024 * 1024)));
          useToastStore.getState().show(tActive('store.wb.videoTooLarge', { mb }), 'error');
          return false;
        }
      }
    }

    const upscaleQuote = quoteVideoUpscaleCredits(activeModel, form, source);
    const paywallCredits = upscaleQuote ? normalizePaywallRequiredCredits(upscaleQuote.credits) : 0;
    const balanceGate = await ensureSufficientBalanceBeforeSubmit({
      quotedCredits: upscaleQuote?.credits ?? null,
      hasExplicitQuote: Boolean(upscaleQuote),
      paywallCredits,
      onResume: async () => {
        const ok = await get().submitVideoUpscale(form, opts);
        if (ok) opts?.onRetrySubmitted?.();
      },
    });
    if (!balanceGate.ok) {
      return false;
    }

    const latestAuth = useAuthStore.getState();

    if (latestAuth.dataMode === 'mock') {
      if (upscaleQuote && upscaleQuote.credits > 0) {
        const nextRawQuota = Math.max(
          0,
          latestAuth.rawQuota - Math.round(upscaleQuote.credits * RAW_QUOTA_PER_CREDIT),
        );
        useAuthStore.setState({
          rawQuota: nextRawQuota,
          credits: rawQuotaToCredits(nextRawQuota),
        });
      }
      const taskId = createIdempotentRequestId('up', makeHexToken());
      const rawTitle = source.kind === 'task' ? source.title : source.fileName;
      const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || tActive('store.wb.upscaleVideoTitle');
      const p = validationCompile.payload;
      const params = [
        getVideoUpscaleModelLabel(activeModel.id),
        p.resolution_limit ? tActive('store.wb.shortEdgePx', { px: p.resolution_limit }) : p.resolution ? p.resolution.toUpperCase() : '',
        p.fps ? `${p.fps} fps` : '',
        p.scene ? getVideoUpscaleSceneLabel(p.scene, getActiveLocaleSnapshot()) : '',
        p.enhance_style ? getVideoUpscaleStyleLabel(p.enhance_style, getActiveLocaleSnapshot()) : '',
      ].filter(Boolean);

      const newTask: InfluencerTask = {
        task_id: taskId,
        kind: 'video_upscale',
        status: 'running',
        progress: 25,
        title: cleanTitle,
        duration_sec: source.durationSec,
        image_uri: source.cover ?? (MEDIA_ASSETS.trendUrban as number),
        video_uri:
          source.kind === 'task' && source.videoUri
            ? source.videoUri
            : source.kind === 'local'
              ? source.uri
              : 'mock://upscale-result.mp4',
        params,
        input: { ...p },
      };

      bumpSyncTasksEpoch();
      set({
        works: prependTaskToWorks(get().works, newTask),
        worksFilter: 'all',
      });
      useToastStore.getState().show(tActive('store.wb.upscaleVideoQueued'), 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 38);
        const done = nextProg >= 100;
        const prevWorksForLifecycle = get().works;
        const nextWorks = prevWorksForLifecycle.map((w) =>
          w.task_id === taskId
            ? { ...w, progress: nextProg, status: done ? 'succeeded' : w.status }
            : w,
        );
        const lifecyclePatch = done
          ? computeTaskLifecyclePatch(prevWorksForLifecycle, nextWorks, {
              token: null,
              scope: 'mock',
              prevRecentlyCompleted: get().recentlyCompletedTaskIds,
            })
          : {};
        set({
          works: nextWorks,
          ...lifecyclePatch,
        });
        if (!done) {
          setTimeout(tick, 900);
        }
      };
      setTimeout(tick, 900);
      return true;
    }

    const activeToken = latestAuth.token;
    if (!activeToken) {
      latestAuth.openLoginGate('generate');
      return false;
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('up', makeHexToken());
    const rawTitle = source.kind === 'task' ? source.title : source.fileName;
    const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || tActive('store.wb.upscaleVideoTitle');
    const p = validationCompile.payload;
    const params = [
      getVideoUpscaleModelLabel(activeModel.id),
      p.resolution_limit ? tActive('store.wb.shortEdgePx', { px: p.resolution_limit }) : p.resolution ? p.resolution.toUpperCase() : '',
      p.fps ? `${p.fps} fps` : '',
      p.scene ? getVideoUpscaleSceneLabel(p.scene, getActiveLocaleSnapshot()) : '',
      p.enhance_style ? getVideoUpscaleStyleLabel(p.enhance_style, getActiveLocaleSnapshot()) : '',
    ].filter(Boolean);

    const isUploadsReady = (scope: IdentityStorageScope | null): boolean => {
      if (source.kind === 'task') return true;
      const hasLocalFallback =
        typeof source.uri === 'string' &&
        !isHttpSchemeUrl(source.uri) &&
        !source.uri.startsWith('mock://');
      if (
        resolveReusableRemoteUrl({
          remoteUrl: source.uploadedGatewayUrl,
          expiresAt: source.uploadedGatewayUrlExpiresAt,
          hasLocalFallback,
        }) ||
        isOwnedGatewayReferenceUrl(source.uri, getApiBaseUrl(), getMediaBaseUrl())
      ) {
        return true;
      }
      const key = buildScopedVideoSourceCacheKey(scope, source.uri);
      return Boolean(key && localVideoUploadCache.peekResolved(key));
    };

    const optimisticTask = buildOptimisticTask({
      requestId,
      kind: 'video_upscale',
      title: cleanTitle,
      ...(source.cover !== undefined ? { imageUri: source.cover } : {}),
      ...(source.durationSec !== undefined ? { durationSec: source.durationSec } : {}),
      ...(paywallCredits > 0 ? { credits: paywallCredits } : {}),
      initialPhase: isUploadsReady(startScope) ? 'creating' : 'uploading',
      input: { ...p },
      params,
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'video_upscale',
        scope: startScope,
        quotedCredits: paywallCredits,
        fallbackErrorMessage: tActive('store.wb.submitFailed'),
        isUploadsReady,
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          let sourceTaskId: string | undefined;
          let videoUrl: string | undefined;

          if (source.kind === 'task') {
            sourceTaskId = source.taskId;
          } else {
            const hasLocalFallback =
              typeof source.uri === 'string' &&
              !isHttpSchemeUrl(source.uri) &&
              !source.uri.startsWith('mock://');
            videoUrl = resolveReusableRemoteUrl({
              remoteUrl: source.uploadedGatewayUrl,
              expiresAt: source.uploadedGatewayUrlExpiresAt,
              hasLocalFallback,
            });
            if (!videoUrl) {
              const uploaded = await uploadLocalVideoToGateway({
                token,
                uri: source.uri,
                fileName: source.fileName,
                container: source.container,
                knownBytes: source.bytes,
                knownMime: source.mimeType,
                maxBytes: options.maxInputBytes,
                scope,
              });
              videoUrl = uploaded.fileUrl;

              if (isJobActive()) {
                const latestSource = get().upscaleVideoSource;
                if (
                  latestSource?.kind === 'local' &&
                  latestSource.uri === source.uri &&
                  (latestSource.uploadedGatewayUrl !== videoUrl ||
                    latestSource.uploadedGatewayUrlExpiresAt !== uploaded.expiresAt)
                ) {
                  set({
                    upscaleVideoSource: {
                      ...latestSource,
                      ...(uploaded.bytes > 0 ? { bytes: uploaded.bytes } : {}),
                      mimeType: uploaded.mimeType,
                      uploadedGatewayUrl: videoUrl,
                      ...(uploaded.expiresAt !== undefined
                        ? { uploadedGatewayUrlExpiresAt: uploaded.expiresAt }
                        : { uploadedGatewayUrlExpiresAt: undefined }),
                    },
                  });
                }
              }
            }
          }

          if (!isJobActive()) {
            return { created: null };
          }

          const compiled = compileVideoUpscaleRequest({
            sourceTaskId,
            videoUrl,
            model: activeModel,
            form,
            locale: getActiveLocaleSnapshot(),
          });
          if (!compiled.ok) {
            throw new GatewayError(compiled.message);
          }

          markCreating();

          const submitStartedAt = Date.now();
          let created: InfluencerTask;
          try {
            created = await gatewayApi.createUpscale(token, {
              request_id: reqId,
              ...compiled.payload,
            });
          } catch (submitErr) {
            captureProductEvent('action_failed', {
              action: 'upscale_video_submit',
              ...(submitErr instanceof GatewayError ? { status_code: submitErr.status } : {}),
              error_code: classifyTelemetryErrorCategory(submitErr),
              duration_ms: Math.max(0, Date.now() - submitStartedAt),
            });
            throw submitErr;
          }

          captureProductEvent('upscale_submitted', {
            media_type: 'video',
            target_spec: form.resolution,
          });

          return {
            created,
            localMeta: {
              title: cleanTitle,
              cover: source.cover,
            },
          };
        },
      },
      activeToken,
    );

    return true;
  },

  async submitImageUpscale(form, opts) {
    const state = get();
    const source = state.upscaleImageSource;
    if (!source || (source.kind === 'local' && source.items.length === 0)) {
      useToastStore.getState().show(tActive('store.wb.addUpscaleImageFirst'), 'error');
      return false;
    }

    const auth = useAuthStore.getState();
    const options =
      auth.dataMode === 'live'
        ? (state.gatewayCapabilities.imageUpscale ?? {
            ...DEFAULT_IMAGE_UPSCALE_OPTIONS,
            models: DEFAULT_IMAGE_UPSCALE_OPTIONS.models.map((m) => ({ ...m, available: false })),
          })
        : DEFAULT_IMAGE_UPSCALE_OPTIONS;
    const activeModel = resolveActiveImageUpscaleModel(
      options.models,
      form.modelId,
      options.defaultModel,
    );

    const validationCompile = compileImageUpscaleRequest({
      sourceTaskId: source.kind === 'task' ? source.taskId : undefined,
      imageUrls:
        source.kind === 'local'
          ? source.items.map((item) =>
              typeof item.uri === 'string' ? item.uri : `mock://asset-${item.id}.png`,
            )
          : undefined,
      model: activeModel,
      form,
      locale: getActiveLocaleSnapshot(),
    });
    if (!validationCompile.ok) {
      useToastStore.getState().show(validationCompile.message, 'error');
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
      if (state.gatewayCapabilities.creationEnabled === false) {
        useToastStore.getState().show(tActive('store.wb.creationDisabled'), 'error');
        return false;
      }
      if (state.gatewayCapabilities.imageUpscaleAvailable === false || !activeModel.available) {
        useToastStore.getState().show(tActive('store.wb.upscaleImageUnavailable'), 'error');
        return false;
      }
      if (source.kind === 'local') {
        for (const item of source.items) {
          if (typeof item.uri === 'string' && item.uri.startsWith('mock://')) {
            useToastStore.getState().show(tActive('store.wb.livePickRealImage'), 'error');
            return false;
          }
          if (
            !item.remoteUrl &&
            !(typeof item.uri === 'string' && isPublicHttpsMediaUrl(item.uri)) &&
            typeof item.uri !== 'string'
          ) {
            useToastStore.getState().show(tActive('store.wb.livePickImageFromAlbum'), 'error');
            return false;
          }
          if (!item.remoteUrl && !(typeof item.uri === 'string' && isPublicHttpsMediaUrl(item.uri))) {
            const preCheck = validateUpscaleImageCandidate(
              {
                fileNameOrUri: item.fileName || String(item.uri),
                mimeType: item.mimeType,
                bytes: item.bytes && item.bytes > 0 ? item.bytes : undefined,
                width: item.width,
                height: item.height,
              },
              activeModel,
              getActiveLocaleSnapshot(),
            );
            if (!preCheck.ok) {
              useToastStore.getState().show(preCheck.reason, 'error');
              return false;
            }
          }
        }
      }
    }

    const imageCount = source.kind === 'task' ? 1 : source.items.length;
    const upscaleQuote = quoteImageUpscaleCredits(activeModel, form, imageCount);
    const paywallCredits = upscaleQuote ? normalizePaywallRequiredCredits(upscaleQuote.credits) : 0;
    const isCoveredByFreeBenefit = (billingMe: AppBillingMe | null) =>
      isImageUpscaleCoveredByFreeBenefit(billingMe, activeModel.id);
    const balanceGate = await ensureSufficientBalanceBeforeSubmit({
      quotedCredits: upscaleQuote?.credits ?? null,
      hasExplicitQuote: Boolean(upscaleQuote),
      paywallCredits,
      isCoveredByFreeBenefit,
      onResume: async () => {
        const ok = await get().submitImageUpscale(form, opts);
        if (ok) opts?.onRetrySubmitted?.();
      },
    });
    if (!balanceGate.ok) {
      return false;
    }

    const latestAuth = useAuthStore.getState();
    const isFreeNow = isCoveredByFreeBenefit(latestAuth.billingMe);

    if (latestAuth.dataMode === 'mock') {
      if (isFreeNow && latestAuth.billingMe) {
        useAuthStore.setState({
          billingMe: {
            ...latestAuth.billingMe,
            benefits: {
              ...latestAuth.billingMe.benefits,
              image_upscale_daily_used: latestAuth.billingMe.benefits.image_upscale_daily_used + 1,
            },
          },
        });
      } else if (upscaleQuote && upscaleQuote.credits > 0) {
        const nextRawQuota = Math.max(
          0,
          latestAuth.rawQuota - Math.round(upscaleQuote.credits * RAW_QUOTA_PER_CREDIT),
        );
        useAuthStore.setState({
          rawQuota: nextRawQuota,
          credits: rawQuotaToCredits(nextRawQuota),
        });
      }
      const taskId = createIdempotentRequestId('up', makeHexToken());
      const rawTitle =
        source.kind === 'task'
          ? source.title
          : source.items.length > 1
            ? tActive('store.wb.batchUpscaleTitle', { count: source.items.length })
            : source.items[0].fileName;
      const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || tActive('store.wb.upscaleImageTitle');
      const p = validationCompile.payload;
      const params = [
        getImageUpscaleModelLabel(activeModel.id),
        activeModel.id === 'volc-image-upscale' ? tActive('store.wb.scale2x') : p.resolution || '',
        p.output_format ? p.output_format.toUpperCase() : '',
      ].filter(Boolean);

      const newTask: InfluencerTask = {
        task_id: taskId,
        kind: 'image_upscale',
        status: 'running',
        progress: 25,
        title: cleanTitle,
        image_uri:
          source.kind === 'task'
            ? source.imageUri
            : source.items[0].uri,
        params,
        input: { ...p },
      };

      bumpSyncTasksEpoch();
      set({
        works: prependTaskToWorks(get().works, newTask),
        worksFilter: 'all',
      });
      useToastStore.getState().show(tActive('store.wb.upscaleImageQueued'), 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 38);
        const done = nextProg >= 100;
        const prevWorksForLifecycle = get().works;
        const nextWorks = prevWorksForLifecycle.map((w) =>
          w.task_id === taskId
            ? { ...w, progress: nextProg, status: done ? 'succeeded' : w.status }
            : w,
        );
        const lifecyclePatch = done
          ? computeTaskLifecyclePatch(prevWorksForLifecycle, nextWorks, {
              token: null,
              scope: 'mock',
              prevRecentlyCompleted: get().recentlyCompletedTaskIds,
            })
          : {};
        set({
          works: nextWorks,
          ...lifecyclePatch,
        });
        if (!done) {
          setTimeout(tick, 900);
        }
      };
      setTimeout(tick, 900);
      return true;
    }

    const activeToken = latestAuth.token;
    if (!activeToken) {
      latestAuth.openLoginGate('generate');
      return false;
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('up', makeHexToken());
    const rawTitle =
      source.kind === 'task'
        ? source.title
        : source.items.length > 1
          ? tActive('store.wb.batchUpscaleTitle', { count: source.items.length })
          : source.items[0].fileName;
    const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || tActive('store.wb.upscaleImageTitle');
    const coverUri = source.kind === 'task' ? source.imageUri : source.items[0].uri;
    const p = validationCompile.payload;
    const params = [
      getImageUpscaleModelLabel(activeModel.id),
      activeModel.id === 'volc-image-upscale' ? tActive('store.wb.scale2x') : p.resolution || '',
      p.output_format ? p.output_format.toUpperCase() : '',
    ].filter(Boolean);

    const isUploadsReady = (scope: IdentityStorageScope | null): boolean => {
      if (source.kind === 'task') return true;
      return source.items.every((item) => {
        const hasLocalFallback =
          typeof item.uri === 'string' &&
          !isHttpSchemeUrl(item.uri) &&
          !item.uri.startsWith('mock://');
        if (
          resolveReusableRemoteUrl({
            remoteUrl: item.remoteUrl,
            expiresAt: item.remoteUrlExpiresAt,
            hasLocalFallback,
          })
        ) {
          return true;
        }
        if (typeof item.uri === 'string' && isPublicHttpsMediaUrl(item.uri)) return true;
        const key = buildScopedLocalUploadCacheKey(scope, item.uri);
        return Boolean(key && localImageUploadCache.peekResolved(key));
      });
    };

    const optimisticTask = buildOptimisticTask({
      requestId,
      kind: 'image_upscale',
      title: cleanTitle,
      imageUri: coverUri,
      ...(paywallCredits > 0 && !isFreeNow ? { credits: paywallCredits } : {}),
      initialPhase: isUploadsReady(startScope) ? 'creating' : 'uploading',
      input: { ...p },
      params,
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'image_upscale',
        scope: startScope,
        quotedCredits: isFreeNow ? 0 : paywallCredits,
        fallbackErrorMessage: tActive('store.wb.submitFailed'),
        isUploadsReady,
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          let sourceTaskId: string | undefined;
          let uploadedUrls: string[] | undefined;

          if (source.kind === 'task') {
            sourceTaskId = source.taskId;
          } else {
            const uploadBatchStamp = Date.now();
            const uploadedEntries = await runWithConcurrencyLimit(
              source.items,
              DEFAULT_UPLOAD_CONCURRENCY,
              async (item, index) => {
                const uploaded = await uploadUpscaleLocalImageToGateway({
                  token,
                  item,
                  activeModel,
                  tag: `upscale-img-${uploadBatchStamp}-${index}`,
                  scope,
                });
                return { uri: item.uri, url: uploaded.url, expiresAt: uploaded.expiresAt };
              },
            );
            uploadedUrls = uploadedEntries.map((entry) => entry.url);

            if (isJobActive()) {
              const latestSource = get().upscaleImageSource;
              if (latestSource?.kind === 'local') {
                const byUri = new Map(uploadedEntries.map((e) => [e.uri, e]));
                let changed = false;
                const nextItems = latestSource.items.map((item) => {
                  const hit = byUri.get(item.uri);
                  if (
                    hit &&
                    (item.remoteUrl !== hit.url || item.remoteUrlExpiresAt !== hit.expiresAt)
                  ) {
                    changed = true;
                    return {
                      ...item,
                      remoteUrl: hit.url,
                      ...(hit.expiresAt !== undefined
                        ? { remoteUrlExpiresAt: hit.expiresAt }
                        : { remoteUrlExpiresAt: undefined }),
                    };
                  }
                  return item;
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
            }
          }

          if (!isJobActive()) {
            return { created: null };
          }

          const compiled = compileImageUpscaleRequest({
            sourceTaskId,
            imageUrls: uploadedUrls,
            model: activeModel,
            form,
            locale: getActiveLocaleSnapshot(),
          });
          if (!compiled.ok) {
            throw new GatewayError(compiled.message);
          }

          markCreating();

          const submitStartedAt = Date.now();
          let created: InfluencerTask;
          try {
            created = await gatewayApi.createUpscale(token, {
              request_id: reqId,
              ...compiled.payload,
            });
          } catch (submitErr) {
            captureProductEvent('action_failed', {
              action: 'upscale_image_submit',
              ...(submitErr instanceof GatewayError ? { status_code: submitErr.status } : {}),
              error_code: classifyTelemetryErrorCategory(submitErr),
              duration_ms: Math.max(0, Date.now() - submitStartedAt),
            });
            throw submitErr;
          }

          captureProductEvent('upscale_submitted', {
            media_type: 'image',
            target_spec: form.resolution,
          });

          return {
            created,
            localMeta: {
              title: cleanTitle,
              cover: coverUri,
            },
          };
        },
      },
      activeToken,
    );

    return true;
  },

  async generateMultiViewForTask(taskId, opts) {
    const existingTarget = get().works.find((w) => w.task_id === taskId);
    const hasPendingOptimisticChild = Array.from(optimisticSubmissionJobs.values()).some(
      (job) => job.parentTaskId === taskId,
    );
    if (
      generatingMultiViewTaskIds.has(taskId) ||
      hasPendingOptimisticChild ||
      existingTarget?.multiview_status === 'running'
    ) {
      return { status: 'failed' };
    }
    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      if (!opts?.deferGate) {
        auth.openLoginGate('generate');
      }
      return { status: 'login_required', reason: 'generate' };
    }

    if (auth.dataMode === 'live') {
      if (!auth.token) {
        if (!opts?.deferGate) {
          auth.openLoginGate('generate');
        }
        return { status: 'login_required', reason: 'generate' };
      }
      if (get().gatewayCapabilities.creationEnabled === false) {
        useToastStore.getState().show(tActive('store.wb.creationDisabled'), 'error');
        return { status: 'failed' };
      }
    }

    const pricing = get().pricingConfig;
    const quote = quoteCharacterCredits(pricing.characterUnitPriceUsd, pricing.groupRatio);
    const hasExplicitQuote =
      auth.dataMode === 'mock' || (pricing.isLiveSynced && quote !== null);
    const exactCredits =
      auth.dataMode === 'mock'
        ? (quote?.credits ?? LOCK_360_CREDITS_FALLBACK)
        : (quote?.credits ?? null);
    const lockCredits = Math.round(exactCredits ?? LOCK_360_CREDITS_FALLBACK);

    const balanceGate = await ensureSufficientBalanceBeforeSubmit({
      quotedCredits: exactCredits,
      hasExplicitQuote,
      paywallCredits: exactCredits !== null ? Math.round(exactCredits) : null,
      isCoveredByFreeBenefit: isMultiViewCoveredByFreeBenefit,
      deferGate: opts?.deferGate,
      onResume: async () => {
        await get().generateMultiViewForTask(taskId);
      },
    });
    if (!balanceGate.ok) {
      if (balanceGate.reason === 'login') {
        return { status: 'login_required', reason: 'generate' };
      }
      if (balanceGate.reason === 'paywall') {
        return { status: 'paywall_required', requiredCredits: balanceGate.requiredCredits };
      }
      return { status: 'failed' };
    }

    const latestAuth = useAuthStore.getState();
    const isFreeNow = isMultiViewCoveredByFreeBenefit(latestAuth.billingMe);

    if (latestAuth.dataMode === 'mock') {
      if (isFreeNow && latestAuth.billingMe) {
        if (latestAuth.billingMe.onboarding.free_multiview_2k_available) {
          useAuthStore.setState({
            billingMe: {
              ...latestAuth.billingMe,
              onboarding: {
                ...latestAuth.billingMe.onboarding,
                free_multiview_2k_available: false,
                status: 'consumed',
              },
            },
          });
        } else {
          useAuthStore.setState({
            billingMe: {
              ...latestAuth.billingMe,
              benefits: {
                ...latestAuth.billingMe.benefits,
                quarterly_2k_multiview_remaining: Math.max(
                  0,
                  latestAuth.billingMe.benefits.quarterly_2k_multiview_remaining - 1,
                ),
              },
            },
          });
        }
      } else {
        useAuthStore.setState({
          credits: Math.max(0, latestAuth.credits - lockCredits),
          rawQuota: Math.max(0, latestAuth.rawQuota - lockCredits * 50_000),
        });
      }
      set({
        works: get().works.map((w) =>
          w.task_id === taskId ? { ...w, multiview_status: 'running' } : w,
        ),
        worksFilter: 'all',
      });
      useToastStore.getState().show(tActive('store.wb.mvQueued'), 'success');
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
        useToastStore.getState().show(tActive('store.wb.mvDone'), 'success');
      }, 1500);
      return { status: 'submitted' };
    }

    if (!latestAuth.token) {
      if (!opts?.deferGate) {
        latestAuth.openLoginGate('generate');
      }
      return { status: 'login_required', reason: 'generate' };
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('mv', makeHexToken());
    const mvTitle = `${existingTarget?.title || tActive('store.wb.signatureLook')} 360°`;
    const mvCover = existingTarget?.image_uri;
    const prevParentStatus = existingTarget?.multiview_status ?? 'none';

    const optimisticTask = buildOptimisticTask({
      requestId,
      kind: 'multiview',
      title: mvTitle,
      ...(mvCover !== undefined ? { imageUri: mvCover } : {}),
      parentTaskId: taskId,
      initialPhase: 'creating',
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'multiview',
        scope: startScope,
        quotedCredits: isFreeNow ? 0 : lockCredits,
        parentTaskId: taskId,
        fallbackErrorMessage: tActive('store.wb.generateFailed'),
        isUploadsReady: () => true,
        onRetryStart: (s) => {
          generatingMultiViewTaskIds.add(taskId);
          return {
            works: s.works.map((w) =>
              w.task_id === taskId ? { ...w, multiview_status: 'running' as const } : w,
            ),
          };
        },
        onRollback: (s) => {
          generatingMultiViewTaskIds.delete(taskId);
          return {
            works: s.works.map((w) =>
              w.task_id === taskId ? { ...w, multiview_status: prevParentStatus } : w,
            ),
          };
        },
        execute: async ({ token, requestId: reqId }) => {
          const submitStartedAt = Date.now();
          try {
            const created = await gatewayApi.createMultiView(token, taskId, reqId);
            captureProductEvent('identity_creation_submitted', {
              tool: 'multiview',
            });
            return {
              created,
              localMeta: {
                title: mvTitle,
                cover: mvCover,
              },
            };
          } catch (submitErr) {
            captureProductEvent('action_failed', {
              action: 'multiview_submit',
              ...(submitErr instanceof GatewayError ? { status_code: submitErr.status } : {}),
              error_code: classifyTelemetryErrorCategory(submitErr),
              duration_ms: Math.max(0, Date.now() - submitStartedAt),
            });
            throw submitErr;
          } finally {
            generatingMultiViewTaskIds.delete(taskId);
          }
        },
      },
      latestAuth.token,
    );

    return { status: 'submitted' };
  },

  deleteWork(taskId) {
    if (isOptimisticTaskId(taskId) || get().optimisticTasks.some((w) => w.task_id === taskId)) {
      const job = optimisticSubmissionJobs.get(taskId);
      optimisticSubmissionJobs.delete(taskId);
      applyOptimisticStatePatch(taskId, {
        remove: true,
        extraTransform: job?.onRollback,
      });
      useToastStore.getState().show(tActive('store.wb.deletedWork'), 'success');
      return;
    }
    const target = get().works.find((w) => w.task_id === taskId);
    if (target?.multiview_status === 'running') {
      useToastStore.getState().show(tActive('store.wb.mvDeleteBlocked'), 'error');
      return;
    }
    bumpSyncTasksEpoch();
    if (target && isLocalImportedTask(target)) {
      const scope = getCurrentStorageScope();
      const nextLocalWorks = get().localWorks.filter((w) => w.task_id !== taskId);
      const nextWorks = get().works.filter((w) => w.task_id !== taskId);
      set({ localWorks: nextLocalWorks, works: nextWorks });
      deletePersistedLocalWorkFiles(target);
      void savePersistedLocalWorks(scope, nextLocalWorks);
      useToastStore.getState().show(tActive('store.wb.deletedWork'), 'success');
      return;
    }
    wbRuntime.rawLiveTaskPages = wbRuntime.rawLiveTaskPages.map((page) => page.filter((w) => w.task_id !== taskId));
    const nextWorks = get().works.filter((w) => w.task_id !== taskId);
    if (useAuthStore.getState().dataMode === 'live') {
      const scope = getCurrentStorageScope();
      const nextHiddenIds = addHiddenWorkId(get().hiddenWorkIds, taskId);
      const prevEntries = get().workMediaCacheEntries;
      const targetEntry = prevEntries[taskId];
      let nextEntries = prevEntries;
      if (targetEntry) {
        const { [taskId]: _removed, ...restEntries } = prevEntries;
        nextEntries = restEntries;
        if (isLiveAccountScope(scope)) {
          const removedRecords = [
            targetEntry.video,
            targetEntry.image,
            targetEntry.multiview,
          ].filter((r): r is NonNullable<typeof r> => Boolean(r));
          deleteCachedWorkFiles(scope, removedRecords);
        }
      }
      wbRuntime.pendingWorkCacheQueue = wbRuntime.pendingWorkCacheQueue.filter((j) => j.taskId !== taskId);
      const { [taskId]: _removedMeta, ...remainingMeta } = get().localVideoMetaByTaskId;
      set({
        works: nextWorks,
        localVideoMetaByTaskId: remainingMeta,
        hiddenWorkIds: nextHiddenIds,
        ...(nextEntries !== prevEntries ? { workMediaCacheEntries: nextEntries } : {}),
      });
      void saveHiddenWorkIds(scope, nextHiddenIds);
      if (isLiveAccountScope(scope)) {
        wbRuntime.lastPersistedSnapshotKey = buildSnapshotSignature(nextWorks);
        void saveWorkMediaCacheManifest(scope, {
          version: 1,
          entries: nextEntries,
          cachedTasks: nextWorks,
          pendingTemplateMetadata: remainingMeta,
        });
      }
    } else {
      set({ works: nextWorks });
    }
    useToastStore.getState().show('已删除作品', 'success');
  },

  touchWorkMediaCache(taskId, opts) {
    wbRuntime.protectedPreviewTaskId = taskId;
    const task = get().works.find((w) => w.task_id === taskId);
    if (!task || isLocalImportedTask(task) || task.status !== 'succeeded') {
      return;
    }
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) {
      return;
    }
    clearWorkCacheFailureCooldown(scope, taskId);

    const prevEntries = get().workMediaCacheEntries;
    const existing = prevEntries[taskId];
    if (existing) {
      const now = Date.now();
      const touched: WorkMediaCacheEntry = {
        ...(existing.video ? { video: { ...existing.video, lastAccessedAt: now } } : {}),
        ...(existing.image ? { image: { ...existing.image, lastAccessedAt: now } } : {}),
        ...(existing.multiview
          ? { multiview: { ...existing.multiview, lastAccessedAt: now } }
          : {}),
      };
      const nextEntries = {
        ...prevEntries,
        [taskId]: touched,
      };
      set({ workMediaCacheEntries: nextEntries });
      scheduleSaveWorkMediaCacheManifest(scope, () => {
        const latest = get();
        return {
          version: 1,
          entries: latest.workMediaCacheEntries,
          cachedTasks: latest.works,
          pendingTemplateMetadata: latest.localVideoMetaByTaskId,
        };
      });
    }

    const hasCachedVideo =
      typeof task.cached_video_uri === 'string' &&
      task.cached_video_uri.trim().startsWith('file://');
    if (
      (opts?.deferDownload || isWorkCachePausedForPlayback()) &&
      isVideoTaskKind(task.kind) &&
      !hasCachedVideo
    ) {
      deferWorkCacheTaskAfterPlayback(taskId);
      return;
    }

    const auth = useAuthStore.getState();
    if (auth.dataMode === 'live' && auth.token) {
      enqueueAutoCacheWorks(scope, auth.token, [task], {
        priorityTaskIds: new Set([taskId]),
        bypassCooldown: true,
      });
    }
  },

  prewarmVisibleWorkVideos(taskIds) {
    if (taskIds.length === 0 || isWorkCachePausedForPlayback()) {
      return;
    }
    const auth = useAuthStore.getState();
    const scope = getCurrentStorageScope();
    if (
      auth.dataMode !== 'live' ||
      auth.isGuest ||
      !auth.token ||
      !isLiveAccountScope(scope) ||
      !canAutoDownloadHeavyWorkVideo()
    ) {
      return;
    }
    const uniqueIds: string[] = [];
    const seen = new Set<string>();
    for (const id of taskIds) {
      if (!id || seen.has(id)) continue;
      seen.add(id);
      uniqueIds.push(id);
      if (uniqueIds.length >= WORKS_VIEWPORT_WIFI_VIDEO_CACHE_LIMIT) break;
    }
    if (uniqueIds.length === 0) return;
    enqueueAutoCacheWorks(scope, auth.token, get().works, {
      viewportVideoTaskIds: new Set(uniqueIds),
    });
  },

  releaseProtectedWorkCache(taskId) {
    if (wbRuntime.protectedPreviewTaskId === taskId) {
      wbRuntime.protectedPreviewTaskId = null;
    }
  },

  invalidateWorkMediaCache(taskId, slot) {
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) {
      return;
    }
    clearWorkCacheFailureCooldown(scope, taskId);

    const prevEntries = get().workMediaCacheEntries;
    const existing = prevEntries[taskId];
    const removed = existing?.[slot];
    let nextEntries = prevEntries;

    if (existing && removed) {
      deleteCachedWorkFiles(scope, [removed]);
      const remaining: WorkMediaCacheEntry = { ...existing };
      delete remaining[slot];
      if (!remaining.video && !remaining.image && !remaining.multiview) {
        const { [taskId]: _drop, ...rest } = prevEntries;
        nextEntries = rest;
      } else {
        nextEntries = {
          ...prevEntries,
          [taskId]: remaining,
        };
      }
    }

    const nextWorks = attachCachedMediaToTasks(get().works, nextEntries);
    const worksChanged = !areTaskListsEqual(get().works, nextWorks);
    set({
      ...(nextEntries !== prevEntries ? { workMediaCacheEntries: nextEntries } : {}),
      ...(worksChanged ? { works: nextWorks } : {}),
    });

    wbRuntime.lastPersistedSnapshotKey = buildSnapshotSignature(nextWorks);
    void saveWorkMediaCacheManifest(scope, {
      version: 1,
      entries: nextEntries,
      cachedTasks: nextWorks,
      pendingTemplateMetadata: get().localVideoMetaByTaskId,
    });

    const targetTask = nextWorks.find((w) => w.task_id === taskId);
    const auth = useAuthStore.getState();
    if (targetTask && auth.dataMode === 'live' && auth.token) {
      enqueueAutoCacheWorks(scope, auth.token, [targetTask], {
        priorityTaskIds: new Set([taskId]),
        bypassCooldown: true,
      });
    }
  },

  async syncLiveTasks(opts) {
    const auth = useAuthStore.getState();
    const initialScope = getCurrentStorageScope();
    if (auth.dataMode !== 'live' || !auth.token || !isLiveAccountScope(initialScope)) return;

    const nowMs = Date.now();
    if (
      opts?.staleTimeMs &&
      shouldSkipIdleTaskSync({
        tasksLoadedOnce: get().tasksLoadedOnce,
        hasActiveTasks: hasActiveGatewayTasks(get().works),
        lastSyncAtMs: wbRuntime.lastTasksSyncAtMs,
        nowMs,
        staleTimeMs: opts.staleTimeMs,
      })
    ) {
      return;
    }

    if (
      opts?.fresh &&
      shouldCoalesceFreshTaskSync({
        lastFreshSyncAtMs: wbRuntime.lastFreshTasksSyncAtMs,
        nowMs,
        showLoading: opts.showLoading,
      })
    ) {
      return;
    }

    if (wbRuntime.syncLiveTasksInFlight) {
      await wbRuntime.syncLiveTasksInFlight;
      if (!opts?.fresh) {
        return;
      }
      if (
        shouldCoalesceFreshTaskSync({
          lastFreshSyncAtMs: wbRuntime.lastFreshTasksSyncAtMs,
          nowMs: Date.now(),
          showLoading: opts.showLoading,
        })
      ) {
        return;
      }
      const latestAuth = useAuthStore.getState();
      if (
        latestAuth.dataMode !== 'live' ||
        !latestAuth.token ||
        !isLiveAccountScope(getCurrentStorageScope())
      ) {
        return;
      }
    }

    const epoch = wbRuntime.syncLiveTasksEpoch;
    const latestAuth = useAuthStore.getState();
    const activeToken = latestAuth.token;
    const startScope = getCurrentStorageScope();
    if (latestAuth.dataMode !== 'live' || !activeToken || !isLiveAccountScope(startScope)) {
      return;
    }

    const shouldShowSyncing = !get().tasksLoadedOnce || Boolean(opts?.showLoading);

    const run = (async () => {
      if (shouldShowSyncing) {
        set({ syncingTasks: true });
      }
      try {
        const prevWorksAtStart = get().works;
        const prevActiveIds = new Set(
          prevWorksAtStart
            .filter((w) => !isOptimisticTask(w) && hasActiveGatewayTasks([w]))
            .map((w) => w.task_id),
        );
        const hadActiveBefore = prevActiveIds.size > 0;

        const res = await gatewayApi.listTasks(activeToken, 1, TASKS_PAGE_SIZE);
        if (
          epoch !== wbRuntime.syncLiveTasksEpoch ||
          useAuthStore.getState().dataMode !== 'live' ||
          useAuthStore.getState().token !== activeToken ||
          getCurrentStorageScope() !== startScope
        ) {
          return;
        }

        const page1Items = res.items ?? [];
        const resolvedPageSize =
          typeof res.page_size === 'number' && res.page_size > 0 ? res.page_size : TASKS_PAGE_SIZE;
        const page1HasMore = computeTaskPageHasMore({
          itemsCount: page1Items.length,
          total: res.total,
          page: res.page ?? 1,
          pageSize: resolvedPageSize,
        });

        let nextPage = 1;
        let nextHasMore = page1HasMore;
        const resetPagination = opts?.fresh || wbRuntime.rawLiveTaskPages.length <= 1 || !page1HasMore;
        if (resetPagination) {
          wbRuntime.rawLiveTaskPages = [page1Items];
        } else {
          wbRuntime.rawLiveTaskPages = [page1Items, ...wbRuntime.rawLiveTaskPages.slice(1)];
          nextPage = wbRuntime.rawLiveTaskPages.length;
          nextHasMore = computeTaskPageHasMore({
            itemsCount: wbRuntime.rawLiveTaskPages[nextPage - 1]?.length ?? 0,
            total: res.total,
            page: nextPage,
            pageSize: resolvedPageSize,
          });
        }

        const finishedAt = Date.now();
        wbRuntime.lastTasksSyncAtMs = finishedAt;
        if (opts?.fresh) {
          wbRuntime.lastFreshTasksSyncAtMs = finishedAt;
        }

        const nextTotal = typeof res.total === 'number' ? res.total : null;
        reconcileLiveTaskPages({
          get,
          set,
          startScope,
          activeToken,
          prevActiveIds,
          hadActiveBefore,
          extraUpdates: {
            tasksPage: nextPage,
            tasksTotal: nextTotal,
            tasksHasMore: nextHasMore,
            tasksConsecutiveSyncErrors: 0,
            ...(resetPagination ? { tasksLoadMoreError: null, loadingMoreTasks: false } : {}),
            ...(get().tasksSyncError !== null ? { tasksSyncError: null } : {}),
            ...(!get().tasksLoadedOnce ? { tasksLoadedOnce: true } : {}),
          },
          triggerAutoMultiview: true,
        });
      } catch (err) {
        if (
          epoch !== wbRuntime.syncLiveTasksEpoch ||
          useAuthStore.getState().dataMode !== 'live' ||
          useAuthStore.getState().token !== activeToken ||
          getCurrentStorageScope() !== startScope
        ) {
          return;
        }
        if (isSessionExpiredError(err)) {
          await useAuthStore.getState().handleSessionExpired({ deferGate: true });
          return;
        }
        set((s) => ({
          tasksSyncError: err instanceof Error ? err.message : tActive('store.wb.syncFailed'),
          tasksConsecutiveSyncErrors: s.tasksConsecutiveSyncErrors + 1,
        }));
      }
    })();

    wbRuntime.syncLiveTasksInFlight = run;
    try {
      await run;
    } finally {
      if (wbRuntime.syncLiveTasksInFlight === run) {
        wbRuntime.syncLiveTasksInFlight = null;
      }
      if (epoch === wbRuntime.syncLiveTasksEpoch && get().syncingTasks) {
        set({ syncingTasks: false });
      }
    }
  },

  async loadMoreLiveTasks() {
    const auth = useAuthStore.getState();
    const state = get();
    const startScope = getCurrentStorageScope();
    if (
      auth.dataMode !== 'live' ||
      !auth.token ||
      !isLiveAccountScope(startScope) ||
      !state.tasksLoadedOnce ||
      !state.tasksHasMore ||
      state.syncingTasks ||
      state.loadingMoreTasks ||
      wbRuntime.syncLiveTasksInFlight ||
      wbRuntime.loadMoreTasksInFlight
    ) {
      return;
    }

    const epoch = wbRuntime.syncLiveTasksEpoch;
    const activeToken = auth.token;
    const nextPage = Math.max(2, state.tasksPage + 1);

    const run = (async () => {
      set({ loadingMoreTasks: true, tasksLoadMoreError: null });
      try {
        const prevWorksAtStart = get().works;
        const prevActiveIds = new Set(
          prevWorksAtStart
            .filter((w) => !isOptimisticTask(w) && hasActiveGatewayTasks([w]))
            .map((w) => w.task_id),
        );
        const hadActiveBefore = prevActiveIds.size > 0;

        const res = await gatewayApi.listTasks(activeToken, nextPage, TASKS_PAGE_SIZE);
        if (
          epoch !== wbRuntime.syncLiveTasksEpoch ||
          useAuthStore.getState().dataMode !== 'live' ||
          useAuthStore.getState().token !== activeToken ||
          getCurrentStorageScope() !== startScope
        ) {
          return;
        }

        const incomingItems = res.items ?? [];
        const resolvedPageSize =
          typeof res.page_size === 'number' && res.page_size > 0 ? res.page_size : TASKS_PAGE_SIZE;
        const nextHasMore = computeTaskPageHasMore({
          itemsCount: incomingItems.length,
          total: res.total,
          page: res.page ?? nextPage,
          pageSize: resolvedPageSize,
        });

        if (incomingItems.length > 0) {
          const nextPages = [...wbRuntime.rawLiveTaskPages];
          nextPages[nextPage - 1] = incomingItems;
          wbRuntime.rawLiveTaskPages = nextPages;
        }

        reconcileLiveTaskPages({
          get,
          set,
          startScope,
          activeToken,
          prevActiveIds,
          hadActiveBefore,
          extraUpdates: {
            tasksPage: incomingItems.length > 0 ? nextPage : get().tasksPage,
            tasksTotal: typeof res.total === 'number' ? res.total : get().tasksTotal,
            tasksHasMore: nextHasMore,
            tasksLoadMoreError: null,
          },
          triggerAutoMultiview: false,
          alwaysPersistIfChanged: true,
        });
      } catch (err) {
        if (
          epoch !== wbRuntime.syncLiveTasksEpoch ||
          useAuthStore.getState().dataMode !== 'live' ||
          useAuthStore.getState().token !== activeToken ||
          getCurrentStorageScope() !== startScope
        ) {
          return;
        }
        if (isSessionExpiredError(err)) {
          await useAuthStore.getState().handleSessionExpired({ deferGate: true });
          return;
        }
        set({
          tasksLoadMoreError: err instanceof Error ? err.message : tActive('store.wb.loadMoreFailed'),
        });
      }
    })();

    wbRuntime.loadMoreTasksInFlight = run;
    try {
      await run;
    } finally {
      if (wbRuntime.loadMoreTasksInFlight === run) {
        wbRuntime.loadMoreTasksInFlight = null;
      }
      if (get().loadingMoreTasks && wbRuntime.loadMoreTasksInFlight === null) {
        set({ loadingMoreTasks: false });
      }
    }
  },

  acknowledgeCompletedTask(taskId) {
    if (!taskId) return;
    set((s) => {
      if (!(taskId in s.recentlyCompletedTaskIds)) return {};
      const next = { ...s.recentlyCompletedTaskIds };
      delete next[taskId];
      return { recentlyCompletedTaskIds: next };
    });
  },

  dismissTaskCompletionNotice() {
    if (!get().latestTaskCompletionNotice) return;
    set({ latestTaskCompletionNotice: null });
  },

  requestWorkPreview(taskId) {
    if (!taskId) return;
    set({ pendingPreviewTaskId: taskId });
  },

  consumePendingWorkPreview() {
    const id = get().pendingPreviewTaskId;
    if (!id) return null;
    set({ pendingPreviewTaskId: null });
    return id;
  },
  };
}
