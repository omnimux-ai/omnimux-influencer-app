import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';
import { getApiBaseUrl, getAppEdition, getPublicAssetMarket, type DataMode } from '@/config/env';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { tActive } from '@/i18n/translate';
import { isSessionExpiredError, requiresLoginForAction } from '@/domain/influencer/auth-gate';
import { shouldSkipEagerPreuploadForLowBalance } from '@/domain/influencer/balance-gate';
import { summarizeDiagnosticError } from '@/domain/influencer/error-observability';
import { isLiveAccountScope, type IdentityStorageScope } from '@/domain/influencer/identity-scope';
import { normalizeGatewayTask, prependTaskToWorks, resolvePreferredVideoResolution } from '@/domain/influencer/live-adapters';
import { LOCAL_WORK_TASK_PREFIX, buildLocalImportedWorkTask, extractDirectVideoTitleFromUrl, isLocalImportedTask, resolveNextWorksFilterAfterImport, sanitizeImportedWorkTitle } from '@/domain/influencer/local-works';
import { buildOptimisticTask, buildScopedLocalUploadCacheKey, buildScopedVideoSourceCacheKey, isOptimisticTask, mergeWorksWithOptimisticTasks } from '@/domain/influencer/optimistic-tasks';
import { buildLinkImportTelemetryHeaders, buildSourceImportIdField, extractReportableRejectedUrl, mapClassifyErrorToTelemetryCode } from '@/domain/influencer/link-telemetry';
import { isGatewayStaleReferenceImageError, isHttpSchemeUrl, isTemporaryGatewayUploadUrl, resolveReusableRemoteUrl } from '@/domain/influencer/remote-media-expiry';
import { collectProbeableFileIds, replaceStyleHistoryItemMedia, resolveAssetAvailability, resolveAssetFileId, resolveStyleHistoryEffectiveMedia, type GatewayFileStatusEntry } from '@/domain/influencer/asset-availability';
import { checkLocalUriExists } from '@/services/storage/local-file-exists';
import { DEFAULT_UPLOAD_CONCURRENCY, runWithConcurrencyLimit } from '@/domain/influencer/network-resilience';
import { CREDITS_PER_USD, RAW_QUOTA_PER_USD, normalizeBillableVideoDurationSec, quoteRemakeVideoCredits, quoteRemakeVideoTierCredits } from '@/domain/influencer/pricing';
import { PUBLIC_STYLE_USAGE, PublicStyleCatalogError, publicStyleReferenceKey } from '@/domain/influencer/public-style-assets';
import { buildRemakeQualityTierOptions, isVideoQualityTierAvailable, isVideoResolutionAvailable } from '@/domain/influencer/remake-quality';
import { STYLE_DIMENSION_ORDER, syncStyleSelectionOrder, updateStyleSelectionOrder } from '@/domain/influencer/remake-style-dock';
import { CUSTOM_STYLE_OVERRIDE_ID, DEFAULT_STYLE_OVERRIDES, FOLLOW_STYLE_OVERRIDE_ID, REMAKE_CUSTOM_MAX_IMAGES, REMAKE_CUSTOM_PROMPT_MAX_LENGTH, applyStyleCustomImage, applyStyleOverrideState, buildMotionImageTags, buildMotionReferencePlan, compileRemakePrompt, countOmittedCustomRefImages, motionCatalogRequests, motionPromptReferences, prepareRemakeStyleReferences, removeStyleCustomImageState, resolveActiveRemakeIdentity, resolveNextSelectedIdentityId, resolveRemakeMotionMode, type MotionImageRefPlanItem } from '@/domain/influencer/remake-recipe';
import { RESEARCH_PLATFORM_META, applySelectedExtractedVariant, buildSafeVideoUploadFileName, classifyExtractUrl, formatResearchGatewayError, isResearchMediaExpired, normalizeGatewayResearchVideo, validateExtractedVideoForRemake } from '@/domain/influencer/research-video';
import { createIdempotentRequestId } from '@/domain/influencer/request-id';
import { STYLE_EXTRACT_DIM_META, STYLE_EXTRACT_UNIT_USD, computeNextExtractPollDelayMs, isRemakeSubmitBlockedByStyleExtracts, isStyleExtractActiveStatus, quoteStyleExtractCredits, resolveActiveCustomRefMedia } from '@/domain/influencer/style-extract';
import { MAX_STYLE_REF_HISTORY_PER_DIM, buildRefImageFromStyleHistory, buildStyleExtractRecordFromHistory, collectStyleRefHistoryPersistedFileNames, collectStyleRefHistoryUris, createStyleRefHistoryId, getStyleRefHistoryDefaultLabel, isStyleRefHistoryId, patchStyleReferenceHistoryItem, removeStyleReferenceHistoryItemFromMap, upsertStyleReferenceHistoryItem } from '@/domain/influencer/style-reference-history';
import { filterStyleDefaultsForScope, getStyleDefaultHistoryId, isHistoryItemDefault, resolveDefaultStyleEntryFromActive, type StyleDefaultsByDim } from '@/domain/influencer/style-defaults';
import type { ExtractedVideoInfo, InfluencerTask, RefImageItem, ShotSlotId, StyleCustomImages, StyleDimensionId, StyleExtractRecord, StyleOverrides, StyleReferenceHistoryByDim, StyleReferenceHistoryItem, VideoGenerationResolution, VideoQualityTier } from '@/domain/influencer/types';
import { classifyTelemetryErrorCategory } from '@/domain/influencer/product-analytics';
import { captureProductEvent } from '@/services/analytics/product-analytics';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { uploadLocalMediaToGateway } from '@/services/api/media-upload';
import { isGatewayVideoTimelineOrContainerError, shouldCheckLocalVideoForNormalization } from '@/domain/influencer/video-container-check';
import { cleanupCapturedFrameFile } from '@/services/media/video-frame-capture';
import { isVideoNormalizerAvailable, normalizeReferenceVideoForGateway } from '@/services/media/video-normalizer';
import { downloadExtractedVideoToCache } from '@/services/api/research-media-service';
import { EXTRACT_COVERS, STYLE_PRESETS } from '@/services/api/starmiro-catalog';
import { savePersistedIdentities } from '@/services/storage/identity-storage';
import { cleanupTempLocalFile, deletePersistedLocalWorkFiles, downloadAndPersistLocalWorkCover, persistLocalWorkMediaFile, savePersistedLocalWorks } from '@/services/storage/local-works-storage';
import { deletePersistedStyleReferenceFiles, persistStyleReferenceFile, savePersistedStyleReferenceHistory } from '@/services/storage/style-reference-history-storage';
import { savePersistedStyleDefaults } from '@/services/storage/style-defaults-storage';
import { useAuthStore } from '../auth-store';
import { useToastStore } from '../toast-store';
import {
  type RemakeSlice,
  type WorkbenchGet,
  type WorkbenchOptimisticHelpers,
  type WorkbenchSet,
} from './types';
import {
  wbRuntime,
  localImageUploadCache,
  localVideoUploadCache,
  CLOUD_FILE_PROBE_THROTTLE_MS,
  inFlightHistoryPreuploads,
  activeStyleExtractTokens,
  reportBlindSpotLinkImport,
  collectStyleSnapshotUris,
  cleanupStyleUriIfUnprotected,
  cancelStyleExtractRun,
  cancelAllStyleExtractRuns,
  resolveMockStyleExtractUri,
  scheduleStyleExtractTimer,
  bumpSyncTasksEpoch,
  getCurrentStorageScope,
  computeTaskLifecyclePatch,
  scheduleDebouncedStyleHistorySave,
  makeHexToken,
  uploadLocalOrAssetImageToGateway,
  isRefVideoReadyWithoutUpload,
  resolveAndUploadRefVideoToGateway,
  ensureSufficientBalanceBeforeSubmit,
} from './runtime';

export function createRemakeSlice(
  set: WorkbenchSet,
  get: WorkbenchGet,
  helpers: WorkbenchOptimisticHelpers,
): RemakeSlice {
  const { applyOptimisticStatePatch, dispatchOptimisticJob, persistStyleHistoryRecordAsync } = helpers;
  return {
  prepareRemake(opts = {}) {
    void get().ensureDeferredHydration();
    const state = get();
    const targetIdentityId =
      opts.identityId ??
      resolveNextSelectedIdentityId(
        state.identities,
        state.selectedIdentityId,
        state.defaultIdentityId,
      );
    set({
      selectedIdentityId: targetIdentityId,
      ...(opts.video ? { refVideo: opts.video } : {}),
      ...(opts.styleDim ? { activeStyleDim: opts.styleDim } : {}),
      remakeScrollTarget: opts.scrollToStyle ? 'style' : 'top',
      remakeAutoOpenPicker: opts.openVideoPicker ?? !opts.video,
    });
    if (opts.video && !opts.video.normalizedVerified && shouldCheckLocalVideoForNormalization(opts.video.uri)) {
      const targetVideo = opts.video;
      const targetScope = getCurrentStorageScope();
      const seq = ++wbRuntime.refVideoBgNormalizeSeq;
      void normalizeReferenceVideoForGateway({
        localUri: targetVideo.uri,
        fileName: targetVideo.fileName,
        mimeType: targetVideo.mimeType,
        bytes: targetVideo.bytes,
      })
        .then((normalized) => {
          if (seq !== wbRuntime.refVideoBgNormalizeSeq || getCurrentStorageScope() !== targetScope) {
            return;
          }
          const curr = get().refVideo;
          if (!curr || curr.uri !== targetVideo.uri) return;
          set({
            refVideo: {
              ...curr,
              uri: normalized.uri,
              fileName: normalized.fileName,
              container: normalized.container,
              mimeType: normalized.mimeType,
              ...(normalized.bytes && normalized.bytes > 0 ? { bytes: normalized.bytes } : {}),
              normalizedVerified: true,
            },
          });
        })
        .catch((err) => {
          console.warn(
            '[remake] background video normalization failed',
            summarizeDiagnosticError(err),
          );
        });
    }
  },

  clearRemakeScrollTarget() {
    set({ remakeScrollTarget: null });
  },

  clearRemakeAutoOpenPicker() {
    set({ remakeAutoOpenPicker: false });
  },

  setRefVideo(refVideo) {
    set({ refVideo });
    const seq = ++wbRuntime.refVideoBgNormalizeSeq;
    if (refVideo && !refVideo.normalizedVerified && shouldCheckLocalVideoForNormalization(refVideo.uri)) {
      const targetScope = getCurrentStorageScope();
      void normalizeReferenceVideoForGateway({
        localUri: refVideo.uri,
        fileName: refVideo.fileName,
        mimeType: refVideo.mimeType,
        bytes: refVideo.bytes,
      })
        .then((normalized) => {
          if (seq !== wbRuntime.refVideoBgNormalizeSeq || getCurrentStorageScope() !== targetScope) {
            return;
          }
          const curr = get().refVideo;
          if (!curr || curr.uri !== refVideo.uri) return;
          set({
            refVideo: {
              ...curr,
              uri: normalized.uri,
              fileName: normalized.fileName,
              container: normalized.container,
              mimeType: normalized.mimeType,
              ...(normalized.bytes && normalized.bytes > 0 ? { bytes: normalized.bytes } : {}),
              normalizedVerified: true,
            },
          });
        })
        .catch((err) => {
          console.warn(
            '[remake] background video normalization failed',
            summarizeDiagnosticError(err),
          );
        });
    }
  },

  commitPickedRefVideoFromSearch(video) {
    set((state) => ({
      refVideo: video,
      remakeAutoOpenPicker: false,
      remakeSearchPickSeq: state.remakeSearchPickSeq + 1,
    }));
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
    const prevRec = get().styleExtracts[dim];
    const prevCustom = get().styleCustomImages[dim];
    const isFollow = presetId === FOLLOW_STYLE_OVERRIDE_ID;
    const shouldClearExtract =
      presetId !== CUSTOM_STYLE_OVERRIDE_ID &&
      (isFollow ||
        isStyleExtractActiveStatus(prevRec?.status) ||
        prevRec?.status === 'failed');
    if (shouldClearExtract) {
      cancelStyleExtractRun(dim, isFollow ? prevRec?.sourceUri : null);
    }
    if (isFollow && prevCustom?.uri && prevCustom.uri !== prevRec?.sourceUri) {
      cleanupStyleUriIfUnprotected(prevCustom.uri);
    }
    set((state) => {
      const selections = { ...state.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...state.publicStyleAssets };
      delete nextAssets[dim];
      const nextExtracts = { ...state.styleExtracts };
      if (shouldClearExtract) {
        delete nextExtracts[dim];
      }
      const applied = applyStyleOverrideState(state.styleOverrides, state.styleCustomImages, dim, presetId);
      return {
        ...applied,
        styleExtracts: nextExtracts,
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleSelectionOrder: updateStyleSelectionOrder(
          state.styleSelectionOrder,
          dim,
          !isFollow,
        ),
      };
    });
  },

  setPublicStyleSelection(dim, selection, asset) {
    if (selection.market !== getPublicAssetMarket() || selection.ref.usage !== PUBLIC_STYLE_USAGE[dim]) return;
    const prevRec = get().styleExtracts[dim];
    if (isStyleExtractActiveStatus(prevRec?.status) || prevRec?.status === 'failed') {
      cancelStyleExtractRun(dim);
    }
    set((state) => {
      const nextExtracts = { ...state.styleExtracts };
      if (isStyleExtractActiveStatus(prevRec?.status) || prevRec?.status === 'failed') {
        delete nextExtracts[dim];
      }
      const nextAssets = { ...state.publicStyleAssets };
      if (asset) {
        nextAssets[dim] = asset;
      } else {
        delete nextAssets[dim];
      }
      return {
        styleOverrides: { ...state.styleOverrides, [dim]: publicStyleReferenceKey(selection.ref) },
        publicStyleSelections: { ...state.publicStyleSelections, [dim]: selection },
        publicStyleAssets: nextAssets,
        styleExtracts: nextExtracts,
        styleSelectionOrder: updateStyleSelectionOrder(state.styleSelectionOrder, dim, true),
      };
    });
  },

  resetStyleOverrides() {
    cancelAllStyleExtractRuns(get().styleExtracts, get().styleCustomImages);
    set({
      styleOverrides: { ...DEFAULT_STYLE_OVERRIDES },
      styleCustomImages: {},
      styleExtracts: {},
      publicStyleSelections: {},
      publicStyleAssets: {},
      styleSelectionOrder: [],
      remakeCustomPrompt: '',
      remakeCustomImages: [],
    });
  },

  setRemakeCustomDraft(draft) {
    const nextPrompt = draft.prompt.trim().slice(0, REMAKE_CUSTOM_PROMPT_MAX_LENGTH);
    const seenUris = new Set<string>();
    const nextImages: RefImageItem[] = [];
    for (const item of draft.images) {
      const cleanUri = item.uri.trim();
      if (!cleanUri || seenUris.has(cleanUri)) continue;
      seenUris.add(cleanUri);
      nextImages.push({
        ...item,
        uri: cleanUri,
        label: item.label || tActive('remakeSheet.customRefLabel'),
      });
      if (nextImages.length >= REMAKE_CUSTOM_MAX_IMAGES) break;
    }
    set({
      remakeCustomPrompt: nextPrompt,
      remakeCustomImages: nextImages,
    });
  },

  clearRemakeCustomDraft() {
    set({
      remakeCustomPrompt: '',
      remakeCustomImages: [],
    });
  },

  pinStyleSessionSnapshot(snapshot) {
    wbRuntime.protectedStyleSessionUris = collectStyleSnapshotUris(snapshot);
  },

  releaseStyleSessionSnapshot() {
    const previouslyProtected = wbRuntime.protectedStyleSessionUris;
    wbRuntime.protectedStyleSessionUris = new Set();
    if (previouslyProtected.size === 0) return;
    const curr = get();
    const activeUris = collectStyleSnapshotUris({
      styleOverrides: curr.styleOverrides,
      publicStyleSelections: curr.publicStyleSelections,
      publicStyleAssets: curr.publicStyleAssets,
      styleCustomImages: curr.styleCustomImages,
      styleExtracts: curr.styleExtracts,
      styleSelectionOrder: curr.styleSelectionOrder,
      remakeCustomPrompt: curr.remakeCustomPrompt,
      remakeCustomImages: curr.remakeCustomImages,
    });
    const historyUris = collectStyleRefHistoryUris(curr.styleReferenceHistory);
    for (const uri of previouslyProtected) {
      if (!activeUris.has(uri) && !historyUris.has(uri)) {
        cleanupCapturedFrameFile(uri);
      }
    }
  },

  restoreStyleSessionSnapshot(snapshot) {
    wbRuntime.protectedStyleSessionUris = new Set();
    const curr = get();
    const historyUris = collectStyleRefHistoryUris(curr.styleReferenceHistory);
    const snapshotUris = collectStyleSnapshotUris(snapshot);
    const nextOverrides: StyleOverrides = { ...snapshot.styleOverrides };
    const nextCustomImages: StyleCustomImages = { ...snapshot.styleCustomImages };
    const nextExtracts: Partial<Record<StyleDimensionId, StyleExtractRecord>> = {
      ...snapshot.styleExtracts,
    };

    for (const dim of STYLE_DIMENSION_ORDER) {
      const snapCustom = nextCustomImages[dim];
      if (
        nextOverrides[dim] === CUSTOM_STYLE_OVERRIDE_ID &&
        isStyleRefHistoryId(snapCustom?.id) &&
        !(curr.styleReferenceHistory[dim] ?? []).some((item) => item.id === snapCustom?.id)
      ) {
        nextOverrides[dim] = FOLLOW_STYLE_OVERRIDE_ID;
        delete nextCustomImages[dim];
        delete nextExtracts[dim];
      }

      const currRec = curr.styleExtracts[dim];
      const snapRec = nextExtracts[dim];
      if (currRec && currRec.requestId !== snapRec?.requestId) {
        const discardUri =
          currRec.sourceUri &&
          !snapshotUris.has(currRec.sourceUri) &&
          !historyUris.has(currRec.sourceUri)
            ? currRec.sourceUri
            : null;
        cancelStyleExtractRun(dim, discardUri);
      }
      const currCustom = curr.styleCustomImages[dim];
      if (
        currCustom?.uri &&
        !snapshotUris.has(currCustom.uri) &&
        !historyUris.has(currCustom.uri)
      ) {
        cleanupCapturedFrameFile(currCustom.uri);
      }
    }

    set({
      styleOverrides: nextOverrides,
      publicStyleSelections: { ...snapshot.publicStyleSelections },
      publicStyleAssets: { ...snapshot.publicStyleAssets },
      styleCustomImages: nextCustomImages,
      styleExtracts: nextExtracts,
      styleSelectionOrder: syncStyleSelectionOrder(
        snapshot.styleSelectionOrder,
        nextOverrides,
        nextCustomImages,
        nextExtracts,
      ),
      ...(snapshot.remakeCustomPrompt !== undefined
        ? { remakeCustomPrompt: snapshot.remakeCustomPrompt }
        : {}),
      ...(snapshot.remakeCustomImages !== undefined
        ? { remakeCustomImages: snapshot.remakeCustomImages.map((img) => ({ ...img })) }
        : {}),
    });
  },

  setStyleCustomImage(dim, item) {
    set((state) => {
      const selections = { ...state.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...state.publicStyleAssets };
      delete nextAssets[dim];
      return {
        ...applyStyleCustomImage(state.styleOverrides, state.styleCustomImages, dim, item),
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleSelectionOrder: updateStyleSelectionOrder(state.styleSelectionOrder, dim, true),
      };
    });
  },

  removeStyleCustomImage(dim) {
    const prevRec = get().styleExtracts[dim];
    const prevCustom = get().styleCustomImages[dim];
    cancelStyleExtractRun(dim, prevRec?.sourceUri);
    if (prevCustom?.uri && prevCustom.uri !== prevRec?.sourceUri) {
      cleanupStyleUriIfUnprotected(prevCustom.uri);
    }
    set((state) => {
      const nextExtracts = { ...state.styleExtracts };
      delete nextExtracts[dim];
      const removed = removeStyleCustomImageState(state.styleOverrides, state.styleCustomImages, dim);
      return {
        ...removed,
        styleExtracts: nextExtracts,
        styleSelectionOrder: syncStyleSelectionOrder(
          state.styleSelectionOrder,
          removed.styleOverrides,
          removed.styleCustomImages,
          nextExtracts,
        ),
      };
    });
  },

  selectStyleReferenceHistoryItem(dim, historyId) {
    const targetItem = (get().styleReferenceHistory[dim] ?? []).find(
      (entry) => entry.id === historyId,
    );
    if (!targetItem) return;

    const prevRec = get().styleExtracts[dim];
    if (isStyleExtractActiveStatus(prevRec?.status) || prevRec?.status === 'failed') {
      cancelStyleExtractRun(dim);
    }

    const customItem = buildRefImageFromStyleHistory(targetItem);
    const extractRecord = buildStyleExtractRecordFromHistory(targetItem);
    const now = Date.now();
    const persistScope = getCurrentStorageScope();

    set((state) => {
      const selections = { ...state.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...state.publicStyleAssets };
      delete nextAssets[dim];
      const nextHistory = patchStyleReferenceHistoryItem(
        state.styleReferenceHistory,
        dim,
        historyId,
        (entry) => ({ ...entry, lastUsedAt: now }),
      );
      return {
        ...applyStyleCustomImage(state.styleOverrides, state.styleCustomImages, dim, customItem),
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleExtracts: {
          ...state.styleExtracts,
          [dim]: extractRecord,
        },
        styleReferenceHistory: nextHistory,
        styleSelectionOrder: updateStyleSelectionOrder(state.styleSelectionOrder, dim, true),
      };
    });

    scheduleDebouncedStyleHistorySave(persistScope);
    const liveAuth = useAuthStore.getState();
    if (liveAuth.dataMode === 'live' && !liveAuth.isGuest && liveAuth.token) {
      get().preuploadStyleHistoryItem(dim, historyId);
    }
  },

  async probeRemakeCloudFiles(opts) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    const now = Date.now();
    if (!opts?.force && wbRuntime.lastCloudFileProbeAt > 0 && now - wbRuntime.lastCloudFileProbeAt < CLOUD_FILE_PROBE_THROTTLE_MS) {
      return;
    }
    const state = get();
    const candidates: { remoteFileId?: string | null; remoteUrl?: string | null }[] = [];
    const activeIdentity = state.identities.find((x) => x.id === state.selectedIdentityId);
    if (activeIdentity?.remoteShots) {
      for (const slot of ['front', 'half', 'full', 'side_full'] as ShotSlotId[]) {
        const url = activeIdentity.remoteShots[slot];
        const fid = activeIdentity.remoteShotFileIds?.[slot];
        if (url || fid) {
          candidates.push({ remoteFileId: fid, remoteUrl: url });
        }
      }
    }
    if (state.refVideo?.uploadedGatewayUrl || state.refVideo?.uploadedGatewayFileId) {
      candidates.push({
        remoteFileId: state.refVideo.uploadedGatewayFileId,
        remoteUrl: state.refVideo.uploadedGatewayUrl,
      });
    }
    for (const dim of STYLE_DIMENSION_ORDER) {
      const custom = state.styleCustomImages[dim];
      if (custom) {
        candidates.push({ remoteFileId: custom.remoteFileId, remoteUrl: custom.remoteUrl });
      }
      for (const h of state.styleReferenceHistory[dim] ?? []) {
        const eff = resolveStyleHistoryEffectiveMedia(h);
        if (eff.remoteFileId || eff.remoteUrl) {
          candidates.push({ remoteFileId: eff.remoteFileId, remoteUrl: eff.remoteUrl });
        }
      }
    }
    for (const img of state.remakeCustomImages) {
      if (img.remoteFileId || img.remoteUrl) {
        candidates.push({ remoteFileId: img.remoteFileId, remoteUrl: img.remoteUrl });
      }
    }
    const fileIds = collectProbeableFileIds(candidates);
    if (fileIds.length === 0) return;

    const reqEpoch = ++wbRuntime.cloudFileProbeEpoch;
    wbRuntime.lastCloudFileProbeAt = now;
    const activeToken = auth.token;
    let probeMap: Record<string, GatewayFileStatusEntry>;
    try {
      probeMap = await gatewayApi.checkFilesStatus(activeToken, fileIds);
    } catch (err) {
      wbRuntime.lastCloudFileProbeAt = 0;
      console.warn('[remake] probeRemakeCloudFiles failed', {
        fileCount: fileIds.length,
        ...summarizeDiagnosticError(err),
      });
      return;
    }
    const latestAuth = useAuthStore.getState();
    if (
      reqEpoch !== wbRuntime.cloudFileProbeEpoch ||
      latestAuth.dataMode !== 'live' ||
      latestAuth.token !== activeToken ||
      getCurrentStorageScope() !== scope
    ) {
      return;
    }
    if (Object.keys(probeMap).length === 0) return;

    let historyChanged = false;
    let identitiesChanged = false;
    let customChanged = false;
    let refVideoChanged = false;
    let remakeCustomChanged = false;

    const curr = get();
    const nextCloudMap: Record<string, GatewayFileStatusEntry> = {
      ...curr.cloudFileStatusMap,
      ...probeMap,
    };

    const nextStyleHistory: StyleReferenceHistoryByDim = {
      outfit: [...curr.styleReferenceHistory.outfit],
      hair: [...curr.styleReferenceHistory.hair],
      accessory: [...curr.styleReferenceHistory.accessory],
      scene: [...curr.styleReferenceHistory.scene],
    };
    const nextStyleCustomImages: StyleCustomImages = { ...curr.styleCustomImages };
    const dimsToPreupload: { dim: StyleDimensionId; historyId: string }[] = [];

    for (const dim of STYLE_DIMENSION_ORDER) {
      nextStyleHistory[dim] = nextStyleHistory[dim].map((entry) => {
        const eff = resolveStyleHistoryEffectiveMedia(entry);
        const fid = eff.remoteFileId;
        const probe = fid ? probeMap[fid] : undefined;
        if (!probe) return entry;
        if (probe.status === 'active') {
          if (probe.expiresAt && probe.expiresAt !== eff.remoteUrlExpiresAt) {
            historyChanged = true;
            return {
              ...entry,
              remoteUrlExpiresAt: probe.expiresAt,
              ...(eff.isExtractedActive
                ? { extractedRemoteUrlExpiresAt: probe.expiresAt }
                : { sourceRemoteUrlExpiresAt: probe.expiresAt }),
            };
          }
          return entry;
        }
        const hasLocal = checkLocalUriExists(eff.uri);
        if (hasLocal && eff.remoteUrl) {
          historyChanged = true;
          const cleaned: StyleReferenceHistoryItem = {
            ...entry,
            ...(eff.isExtractedActive
              ? {
                  extractedRemoteUrl: undefined,
                  extractedRemoteFileId: undefined,
                  extractedRemoteUrlExpiresAt: undefined,
                }
              : {
                  sourceRemoteUrl: undefined,
                  sourceRemoteFileId: undefined,
                  sourceRemoteUrlExpiresAt: undefined,
                }),
            remoteUrl: undefined,
            remoteFileId: undefined,
            remoteUrlExpiresAt: undefined,
          };
          if (
            curr.styleOverrides[dim] === CUSTOM_STYLE_OVERRIDE_ID &&
            curr.styleCustomImages[dim]?.id === entry.id
          ) {
            dimsToPreupload.push({ dim, historyId: entry.id });
          }
          return cleaned;
        }
        return entry;
      });

      const custom = nextStyleCustomImages[dim];
      if (custom) {
        const fid = resolveAssetFileId(custom.remoteFileId, custom.remoteUrl);
        const probe = fid ? probeMap[fid] : undefined;
        if (probe) {
          if (probe.status === 'active' && probe.expiresAt && probe.expiresAt !== custom.remoteUrlExpiresAt) {
            nextStyleCustomImages[dim] = { ...custom, remoteUrlExpiresAt: probe.expiresAt };
            customChanged = true;
          } else if (probe.status !== 'active' && checkLocalUriExists(custom.uri) && custom.remoteUrl) {
            nextStyleCustomImages[dim] = {
              ...custom,
              remoteUrl: undefined,
              remoteFileId: undefined,
              remoteUrlExpiresAt: undefined,
            };
            customChanged = true;
          }
        }
      }
    }

    const nextIdentities = curr.identities.map((identity) => {
      if (!identity.remoteShots) return identity;
      let changed = false;
      const nextRemoteShots = { ...identity.remoteShots };
      const nextRemoteShotFileIds = { ...(identity.remoteShotFileIds ?? {}) };
      const nextRemoteShotExpiresAt = { ...(identity.remoteShotExpiresAt ?? {}) };
      for (const slot of ['front', 'half', 'full', 'side_full'] as ShotSlotId[]) {
        const url = nextRemoteShots[slot];
        const fid = resolveAssetFileId(nextRemoteShotFileIds[slot], url);
        const probe = fid ? probeMap[fid] : undefined;
        if (!probe) continue;
        if (probe.status === 'active') {
          if (probe.expiresAt && probe.expiresAt !== nextRemoteShotExpiresAt[slot]) {
            nextRemoteShotExpiresAt[slot] = probe.expiresAt;
            changed = true;
          }
        } else if (checkLocalUriExists(identity.shots[slot]) && url) {
          delete nextRemoteShots[slot];
          delete nextRemoteShotFileIds[slot];
          delete nextRemoteShotExpiresAt[slot];
          changed = true;
        }
      }
      if (!changed) return identity;
      identitiesChanged = true;
      return {
        ...identity,
        remoteShots: nextRemoteShots,
        remoteShotFileIds: nextRemoteShotFileIds,
        remoteShotExpiresAt: nextRemoteShotExpiresAt,
      };
    });

    let nextRefVideo = curr.refVideo;
    if (nextRefVideo) {
      const fid = resolveAssetFileId(nextRefVideo.uploadedGatewayFileId, nextRefVideo.uploadedGatewayUrl);
      const probe = fid ? probeMap[fid] : undefined;
      if (probe) {
        if (probe.status === 'active' && probe.expiresAt && probe.expiresAt !== nextRefVideo.uploadedGatewayUrlExpiresAt) {
          nextRefVideo = { ...nextRefVideo, uploadedGatewayUrlExpiresAt: probe.expiresAt };
          refVideoChanged = true;
        } else if (probe.status !== 'active' && checkLocalUriExists(nextRefVideo.uri) && nextRefVideo.uploadedGatewayUrl) {
          nextRefVideo = {
            ...nextRefVideo,
            uploadedGatewayUrl: undefined,
            uploadedGatewayFileId: undefined,
            uploadedGatewayUrlExpiresAt: undefined,
          };
          refVideoChanged = true;
        }
      }
    }

    const nextRemakeCustomImages = curr.remakeCustomImages.map((img) => {
      const fid = resolveAssetFileId(img.remoteFileId, img.remoteUrl);
      const probe = fid ? probeMap[fid] : undefined;
      if (!probe) return img;
      if (probe.status === 'active' && probe.expiresAt && probe.expiresAt !== img.remoteUrlExpiresAt) {
        remakeCustomChanged = true;
        return { ...img, remoteUrlExpiresAt: probe.expiresAt };
      }
      if (probe.status !== 'active' && checkLocalUriExists(img.uri) && img.remoteUrl) {
        remakeCustomChanged = true;
        return { ...img, remoteUrl: undefined, remoteFileId: undefined, remoteUrlExpiresAt: undefined };
      }
      return img;
    });

    set({
      cloudFileStatusMap: nextCloudMap,
      ...(historyChanged ? { styleReferenceHistory: nextStyleHistory } : {}),
      ...(customChanged ? { styleCustomImages: nextStyleCustomImages } : {}),
      ...(identitiesChanged ? { identities: nextIdentities } : {}),
      ...(refVideoChanged ? { refVideo: nextRefVideo } : {}),
      ...(remakeCustomChanged ? { remakeCustomImages: nextRemakeCustomImages } : {}),
    });

    if (historyChanged) {
      void savePersistedStyleReferenceHistory(scope, nextStyleHistory);
    }
    if (identitiesChanged) {
      void savePersistedIdentities(scope, nextIdentities, curr.defaultIdentityId);
    }
    for (const entry of dimsToPreupload) {
      get().preuploadStyleHistoryItem(entry.dim, entry.historyId);
    }
  },

  preuploadStyleHistoryItem(dim, historyId) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    const item = (get().styleReferenceHistory[dim] ?? []).find((entry) => entry.id === historyId);
    if (!item) return;
    const eff = resolveStyleHistoryEffectiveMedia(item);
    const hasLocal = checkLocalUriExists(eff.uri);
    const probe = eff.remoteFileId ? get().cloudFileStatusMap[eff.remoteFileId] : undefined;
    const state = resolveAssetAvailability({
      remoteUrl: eff.remoteUrl,
      remoteFileId: eff.remoteFileId,
      remoteUrlExpiresAt: eff.remoteUrlExpiresAt,
      hasLocalFile: hasLocal,
      cloudProbe: probe,
    });
    if (state !== 'local_recoverable' || !hasLocal) return;
    const syncKey = `history:${dim}:${historyId}`;
    if (inFlightHistoryPreuploads.has(syncKey)) return;
    inFlightHistoryPreuploads.add(syncKey);
    const activeToken = auth.token;
    set((curr) => ({ syncingAssetKeys: { ...curr.syncingAssetKeys, [syncKey]: true } }));

    void uploadLocalOrAssetImageToGateway({
      token: activeToken,
      source: eff.uri,
      tag: `style-${dim}-pre`,
      knownMeta: {
        bytes: eff.isExtractedActive ? undefined : item.sourceBytes ?? item.bytes,
        mimeType: eff.isExtractedActive ? 'image/png' : item.sourceMimeType ?? item.mimeType,
      },
      scope,
    })
      .then((uploaded) => {
        if (!uploaded?.url || getCurrentStorageScope() !== scope || useAuthStore.getState().token !== activeToken) {
          return;
        }
        const curr = get();
        const nextHistory = patchStyleReferenceHistoryItem(
          curr.styleReferenceHistory,
          dim,
          historyId,
          (entry) => ({
            ...entry,
            remoteUrl: uploaded.url,
            ...(uploaded.fileId ? { remoteFileId: uploaded.fileId } : { remoteFileId: undefined }),
            ...(uploaded.expiresAt !== undefined
              ? { remoteUrlExpiresAt: uploaded.expiresAt }
              : { remoteUrlExpiresAt: undefined }),
            ...(eff.isExtractedActive
              ? {
                  extractedRemoteUrl: uploaded.url,
                  ...(uploaded.fileId
                    ? { extractedRemoteFileId: uploaded.fileId }
                    : { extractedRemoteFileId: undefined }),
                  ...(uploaded.expiresAt !== undefined
                    ? { extractedRemoteUrlExpiresAt: uploaded.expiresAt }
                    : { extractedRemoteUrlExpiresAt: undefined }),
                }
              : {
                  sourceRemoteUrl: uploaded.url,
                  ...(uploaded.fileId
                    ? { sourceRemoteFileId: uploaded.fileId }
                    : { sourceRemoteFileId: undefined }),
                  ...(uploaded.expiresAt !== undefined
                    ? { sourceRemoteUrlExpiresAt: uploaded.expiresAt }
                    : { sourceRemoteUrlExpiresAt: undefined }),
                }),
          }),
        );
        const activeCustom = curr.styleCustomImages[dim];
        const nextCustom =
          activeCustom?.id === historyId
            ? {
                ...curr.styleCustomImages,
                [dim]: {
                  ...activeCustom,
                  remoteUrl: uploaded.url,
                  ...(uploaded.fileId ? { remoteFileId: uploaded.fileId } : { remoteFileId: undefined }),
                  ...(uploaded.expiresAt !== undefined
                    ? { remoteUrlExpiresAt: uploaded.expiresAt }
                    : { remoteUrlExpiresAt: undefined }),
                },
              }
            : curr.styleCustomImages;
        const nextCloudMap = uploaded.fileId
          ? {
              ...curr.cloudFileStatusMap,
              [uploaded.fileId]: {
                status: 'active' as const,
                retentionClass: 'reusable_image' as const,
                ...(uploaded.expiresAt !== undefined ? { expiresAt: uploaded.expiresAt } : {}),
                checkedAt: Date.now(),
              },
            }
          : curr.cloudFileStatusMap;
        set({
          styleReferenceHistory: nextHistory,
          styleCustomImages: nextCustom,
          cloudFileStatusMap: nextCloudMap,
        });
        void savePersistedStyleReferenceHistory(scope, nextHistory);
      })
      .catch(() => {
        if (!checkLocalUriExists(eff.uri) && eff.remoteFileId) {
          set((curr) => ({
            cloudFileStatusMap: {
              ...curr.cloudFileStatusMap,
              [eff.remoteFileId!]: { status: 'missing', checkedAt: Date.now() },
            },
          }));
        }
      })
      .finally(() => {
        inFlightHistoryPreuploads.delete(syncKey);
        set((curr) => {
          if (!curr.syncingAssetKeys[syncKey]) return {};
          const next = { ...curr.syncingAssetKeys };
          delete next[syncKey];
          return { syncingAssetKeys: next };
        });
      });
  },

  preuploadRemakeLocalAssets() {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    const state = get();
    const qualityOptions = buildRemakeQualityTierOptions({
      durationSec: state.refVideo?.durationSec,
      dataMode: 'live',
      pricingConfig: state.pricingConfig,
      videoQualityTierPricesUsd: state.videoQualityTierPricesUsd,
      videoResolutionPricesUsd: state.videoResolutionPricesUsd,
      capabilities: state.gatewayCapabilities,
    });
    const availableOptions = qualityOptions.filter((option) => option.available);
    if (
      availableOptions.length > 0 &&
      availableOptions.every((option) => option.exactCredits !== null && option.exactCredits > 0)
    ) {
      const minRequiredCredits = Math.min(
        ...availableOptions.map((option) => option.exactCredits!),
      );
      if (
        shouldSkipEagerPreuploadForLowBalance({
          dataMode: auth.dataMode,
          balanceSynced: auth.balanceSynced,
          availableCredits: auth.credits,
          hasExplicitQuote: state.pricingConfig.isLiveSynced,
          minRequiredCredits,
        })
      ) {
        return;
      }
    }
    if (state.refVideo) {
      get().preuploadRefVideo(state.refVideo);
    }
    const activeIdentity = state.identities.find((x) => x.id === state.selectedIdentityId);
    if (activeIdentity) {
      for (const slot of ['front', 'half', 'full', 'side_full'] as ShotSlotId[]) {
        const localSrc = activeIdentity.shots[slot];
        const url = activeIdentity.remoteShots?.[slot];
        const fid = activeIdentity.remoteShotFileIds?.[slot];
        const probe = fid ? state.cloudFileStatusMap[fid] : undefined;
        if (
          localSrc &&
          checkLocalUriExists(localSrc) &&
          resolveAssetAvailability({
            remoteUrl: url,
            remoteFileId: fid,
            remoteUrlExpiresAt: activeIdentity.remoteShotExpiresAt?.[slot],
            hasLocalFile: true,
            cloudProbe: probe,
          }) === 'local_recoverable'
        ) {
          get().preuploadLocalImage(localSrc, {
            tag: `identity-${slot}-pre`,
            knownMeta: activeIdentity.shotMeta?.[slot],
          });
        }
      }
    }
    for (const dim of STYLE_DIMENSION_ORDER) {
      if (state.styleOverrides[dim] !== CUSTOM_STYLE_OVERRIDE_ID) continue;
      const custom = state.styleCustomImages[dim];
      if (!custom) continue;
      if (isStyleRefHistoryId(custom.id)) {
        get().preuploadStyleHistoryItem(dim, custom.id);
      } else if (checkLocalUriExists(custom.uri)) {
        get().preuploadLocalImage(custom.uri, {
          tag: `style-${dim}-pre`,
          knownMeta: { bytes: custom.bytes, mimeType: custom.mimeType },
        });
      }
    }
    for (const img of state.remakeCustomImages) {
      if (
        checkLocalUriExists(img.uri) &&
        !resolveReusableRemoteUrl({
          remoteUrl: img.remoteUrl,
          expiresAt: img.remoteUrlExpiresAt,
          hasLocalFallback: true,
        })
      ) {
        get().preuploadLocalImage(img.uri, {
          tag: `remake-custom-pre`,
          knownMeta: { bytes: img.bytes, mimeType: img.mimeType },
        });
      }
    }
  },

  async replaceArchivedStyleHistoryItem(dim, historyId, picked) {
    const scope = getCurrentStorageScope();
    const existing = (get().styleReferenceHistory[dim] ?? []).find((entry) => entry.id === historyId);
    if (!existing) return;
    const persistedUri = await persistStyleReferenceFile({
      itemId: historyId,
      role: 'src',
      sourceUri: picked.uri,
      mimeType: picked.mimeType,
    });
    const nextItem = replaceStyleHistoryItemMedia(existing, {
      uri: persistedUri,
      mimeType: picked.mimeType,
      bytes: picked.bytes,
      nowMs: Date.now(),
    });
    const nextCustomItem = buildRefImageFromStyleHistory(nextItem);
    const nextExtractRec = buildStyleExtractRecordFromHistory(nextItem);
    set((curr) => {
      const nextHistory = patchStyleReferenceHistoryItem(
        curr.styleReferenceHistory,
        dim,
        historyId,
        () => nextItem,
      );
      const nextCloud = { ...curr.cloudFileStatusMap };
      const oldEff = resolveStyleHistoryEffectiveMedia(existing);
      if (oldEff.remoteFileId) {
        delete nextCloud[oldEff.remoteFileId];
      }
      const nextSelections = { ...curr.publicStyleSelections };
      delete nextSelections[dim];
      const nextAssets = { ...curr.publicStyleAssets };
      delete nextAssets[dim];
      return {
        ...applyStyleCustomImage(curr.styleOverrides, curr.styleCustomImages, dim, nextCustomItem),
        publicStyleSelections: nextSelections,
        publicStyleAssets: nextAssets,
        styleExtracts: { ...curr.styleExtracts, [dim]: nextExtractRec },
        styleReferenceHistory: nextHistory,
        cloudFileStatusMap: nextCloud,
        styleSelectionOrder: updateStyleSelectionOrder(curr.styleSelectionOrder, dim, true),
      };
    });
    await savePersistedStyleReferenceHistory(scope, get().styleReferenceHistory);
    get().preuploadStyleHistoryItem(dim, historyId);
  },

  switchArchivedStyleHistoryToOriginal(dim, historyId) {
    const scope = getCurrentStorageScope();
    const existing = (get().styleReferenceHistory[dim] ?? []).find((entry) => entry.id === historyId);
    if (!existing || !checkLocalUriExists(existing.sourceUri)) return;
    const updated: StyleReferenceHistoryItem = {
      ...existing,
      viewMode: 'original',
      uri: existing.sourceUri,
      remoteUrl: existing.sourceRemoteUrl,
      remoteFileId: existing.sourceRemoteFileId,
      remoteUrlExpiresAt: existing.sourceRemoteUrlExpiresAt,
      lastUsedAt: Date.now(),
    };
    const nextCustomItem = buildRefImageFromStyleHistory(updated);
    const nextExtractRec = buildStyleExtractRecordFromHistory(updated);
    set((curr) => ({
      ...applyStyleCustomImage(curr.styleOverrides, curr.styleCustomImages, dim, nextCustomItem),
      styleExtracts: { ...curr.styleExtracts, [dim]: nextExtractRec },
      styleReferenceHistory: patchStyleReferenceHistoryItem(
        curr.styleReferenceHistory,
        dim,
        historyId,
        () => updated,
      ),
      styleSelectionOrder: updateStyleSelectionOrder(curr.styleSelectionOrder, dim, true),
    }));
    void savePersistedStyleReferenceHistory(scope, get().styleReferenceHistory);
    get().preuploadStyleHistoryItem(dim, historyId);
  },

  replaceArchivedCustomImage(imageId, picked) {
    set((curr) => {
      const target = curr.remakeCustomImages.find((img) => img.id === imageId);
      const nextCloud = { ...curr.cloudFileStatusMap };
      const oldFid = target ? resolveAssetFileId(target.remoteFileId, target.remoteUrl) : undefined;
      if (oldFid) delete nextCloud[oldFid];
      return {
        cloudFileStatusMap: nextCloud,
        remakeCustomImages: curr.remakeCustomImages.map((img) =>
          img.id === imageId
            ? {
                id: img.id,
                label: img.label,
                uri: picked.uri,
                ...(picked.mimeType ? { mimeType: picked.mimeType } : {}),
                ...(picked.bytes && picked.bytes > 0 ? { bytes: picked.bytes } : {}),
              }
            : img,
        ),
      };
    });
    get().preuploadLocalImage(picked.uri, {
      tag: 'remake-custom-pre',
      knownMeta: { bytes: picked.bytes, mimeType: picked.mimeType },
    });
  },

  removeStyleReferenceHistoryItem(dim, historyId) {
    const persistScope = getCurrentStorageScope();
    let removedEntry: StyleReferenceHistoryItem | null = null;
    let nextHistorySnapshot: StyleReferenceHistoryByDim | null = null;
    let defaultsCleared = false;
    let nextDefaultsSnapshot: StyleDefaultsByDim | null = null;

    set((state) => {
      const removed = removeStyleReferenceHistoryItemFromMap(
        state.styleReferenceHistory,
        dim,
        historyId,
      );
      if (!removed.removedItem) return {};
      removedEntry = removed.removedItem;
      nextHistorySnapshot = removed.nextHistory;

      let nextDefaults = state.styleDefaults;
      if (isHistoryItemDefault(state.styleDefaults[dim], historyId)) {
        nextDefaults = { ...state.styleDefaults };
        delete nextDefaults[dim];
        defaultsCleared = true;
        nextDefaultsSnapshot = nextDefaults;
      }

      const isActiveCustom =
        state.styleOverrides[dim] === CUSTOM_STYLE_OVERRIDE_ID &&
        state.styleCustomImages[dim]?.id === historyId;
      if (!isActiveCustom) {
        return {
          styleReferenceHistory: removed.nextHistory,
          ...(defaultsCleared ? { styleDefaults: nextDefaults } : {}),
        };
      }

      const nextExtracts = { ...state.styleExtracts };
      delete nextExtracts[dim];
      const cleared = removeStyleCustomImageState(
        state.styleOverrides,
        state.styleCustomImages,
        dim,
      );
      return {
        ...cleared,
        styleExtracts: nextExtracts,
        styleReferenceHistory: removed.nextHistory,
        ...(defaultsCleared ? { styleDefaults: nextDefaults } : {}),
        styleSelectionOrder: syncStyleSelectionOrder(
          state.styleSelectionOrder,
          cleared.styleOverrides,
          cleared.styleCustomImages,
          nextExtracts,
        ),
      };
    });

    if (!removedEntry || !nextHistorySnapshot) return;
    const latestHistory = nextHistorySnapshot;
    void savePersistedStyleReferenceHistory(persistScope, latestHistory);
    if (defaultsCleared && nextDefaultsSnapshot) {
      void savePersistedStyleDefaults(persistScope, nextDefaultsSnapshot);
    }
    deletePersistedStyleReferenceFiles(
      [removedEntry],
      collectStyleRefHistoryPersistedFileNames(latestHistory),
    );
  },

  setStyleDefault(dim, entry, opts) {
    const persistScope = getCurrentStorageScope();
    const scoped = filterStyleDefaultsForScope(
      { [dim]: entry },
      persistScope,
      getPublicAssetMarket(),
    )[dim];
    if (!scoped) return;

    const current = get();
    if (scoped.kind === 'history') {
      const exists = (current.styleReferenceHistory[dim] ?? []).some(
        (item) => item.id === scoped.historyId,
      );
      if (!exists) return;
    } else if (scoped.kind === 'mock') {
      const exists = (STYLE_PRESETS[dim] ?? []).some(
        (preset) => preset.id === scoped.presetId && preset.id !== FOLLOW_STYLE_OVERRIDE_ID,
      );
      if (!exists) return;
    }

    const nextDefaults: StyleDefaultsByDim = {
      ...current.styleDefaults,
      [dim]: scoped,
    };
    set({ styleDefaults: nextDefaults });
    void savePersistedStyleDefaults(persistScope, nextDefaults);

    if (opts?.select !== false) {
      if (scoped.kind === 'history') {
        get().selectStyleReferenceHistoryItem(dim, scoped.historyId);
      } else if (scoped.kind === 'mock') {
        get().setStyleOverride(dim, scoped.presetId);
      } else if (scoped.kind === 'public') {
        get().setPublicStyleSelection(dim, scoped.selection, scoped.asset);
      }
    }
  },

  setActiveStyleAsDefault(dim) {
    const state = get();
    const mode = useAuthStore.getState().dataMode;
    const entry = resolveDefaultStyleEntryFromActive({
      dim,
      mode,
      overrideId: state.styleOverrides[dim],
      customImage: state.styleCustomImages[dim] ?? null,
      publicSelection: state.publicStyleSelections[dim] ?? null,
      publicAsset: state.publicStyleAssets[dim] ?? null,
      historyItems: state.styleReferenceHistory[dim] ?? [],
      expectedMarket: getPublicAssetMarket(),
    });
    if (!entry) return;
    get().setStyleDefault(dim, entry, { select: false });
  },

  clearStyleDefault(dim) {
    const persistScope = getCurrentStorageScope();
    const current = get().styleDefaults;
    if (!current[dim]) return;
    const nextDefaults: StyleDefaultsByDim = { ...current };
    delete nextDefaults[dim];
    set({ styleDefaults: nextDefaults });
    void savePersistedStyleDefaults(persistScope, nextDefaults);
  },

  applyStyleDirectImage(dim, input) {
    const prevRec = get().styleExtracts[dim];
    cancelStyleExtractRun(
      dim,
      prevRec?.sourceUri && prevRec.sourceUri !== input.uri ? prevRec.sourceUri : null,
    );
    const now = Date.now();
    const persistScope = getCurrentStorageScope();
    const candidateItem: StyleReferenceHistoryItem = {
      id: createStyleRefHistoryId(dim, makeHexToken()),
      dim,
      label: getStyleRefHistoryDefaultLabel(dim, { hasExtracted: false, viewMode: 'original' }),
      sourceKind: input.sourceKind,
      uri: input.uri,
      ...(input.remoteUrl ? { remoteUrl: input.remoteUrl } : {}),
      ...(input.remoteUrl && input.remoteUrlExpiresAt !== undefined
        ? { remoteUrlExpiresAt: input.remoteUrlExpiresAt }
        : {}),
      ...(input.mimeType ? { mimeType: input.mimeType } : {}),
      ...(input.bytes !== undefined ? { bytes: input.bytes } : {}),
      sourceUri: input.uri,
      ...(input.remoteUrl ? { sourceRemoteUrl: input.remoteUrl } : {}),
      ...(input.remoteUrl && input.remoteUrlExpiresAt !== undefined
        ? { sourceRemoteUrlExpiresAt: input.remoteUrlExpiresAt }
        : {}),
      ...(input.mimeType ? { sourceMimeType: input.mimeType } : {}),
      ...(input.bytes !== undefined ? { sourceBytes: input.bytes } : {}),
      ...(input.sourceTimeSec !== undefined ? { sourceTimeSec: input.sourceTimeSec } : {}),
      ...(input.sourceDurationSec !== undefined ? { sourceDurationSec: input.sourceDurationSec } : {}),
      ...(input.sourceAspectRatio ? { sourceAspectRatio: input.sourceAspectRatio } : {}),
      viewMode: 'original',
      createdAt: now,
      lastUsedAt: now,
    };

    let storedItemForPersist: StyleReferenceHistoryItem | null = null;
    let evictedForPersist: StyleReferenceHistoryItem[] = [];

    set((state) => {
      const upserted = upsertStyleReferenceHistoryItem(
        state.styleReferenceHistory,
        candidateItem,
        MAX_STYLE_REF_HISTORY_PER_DIM,
        getStyleDefaultHistoryId(state.styleDefaults[dim]),
      );
      storedItemForPersist = upserted.storedItem;
      evictedForPersist = upserted.evictedItems;

      const customItem = buildRefImageFromStyleHistory(upserted.storedItem);
      const nextRecord = buildStyleExtractRecordFromHistory(upserted.storedItem);
      const selections = { ...state.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...state.publicStyleAssets };
      delete nextAssets[dim];
      return {
        ...applyStyleCustomImage(state.styleOverrides, state.styleCustomImages, dim, customItem),
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleExtracts: {
          ...state.styleExtracts,
          [dim]: nextRecord,
        },
        styleReferenceHistory: upserted.nextHistory,
        styleSelectionOrder: updateStyleSelectionOrder(state.styleSelectionOrder, dim, true),
      };
    });

    if (storedItemForPersist) {
      void persistStyleHistoryRecordAsync(
        persistScope,
        dim,
        storedItemForPersist,
        evictedForPersist,
      );
    }
  },

  async startStyleElementExtract(dim, input, opts) {
    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const state = get();
    if (auth.dataMode === 'live' && !auth.token) {
      auth.openLoginGate('generate');
      return false;
    }
    if (auth.dataMode === 'live' && state.gatewayCapabilities.styleExtractAvailable === false) {
      useToastStore.getState().show(tActive('store.wb.extractUnavailable'), 'error');
      return false;
    }

    const cost = quoteStyleExtractCredits(
      state.gatewayCapabilities.styleExtract?.unitPriceUsd ?? STYLE_EXTRACT_UNIT_USD,
      state.pricingConfig.groupRatio,
      state.gatewayCapabilities.styleExtract?.creditsPerExtract,
    );
    const hasExplicitQuote =
      auth.dataMode === 'mock' ||
      state.pricingConfig.isLiveSynced ||
      (typeof state.gatewayCapabilities.styleExtract?.creditsPerExtract === 'number' &&
        state.gatewayCapabilities.styleExtract.creditsPerExtract > 0) ||
      (typeof state.gatewayCapabilities.styleExtract?.unitPriceUsd === 'number' &&
        state.gatewayCapabilities.styleExtract.unitPriceUsd > 0);
    const balanceGate = await ensureSufficientBalanceBeforeSubmit({
      quotedCredits: cost,
      hasExplicitQuote,
      paywallCredits: cost,
      onResume: async () => {
        const ok = await get().startStyleElementExtract(dim, input, opts);
        if (ok) opts?.onRetrySubmitted?.();
      },
    });
    if (!balanceGate.ok) {
      return false;
    }

    const latestAuth = useAuthStore.getState();
    const activeToken = latestAuth.token;
    if (latestAuth.dataMode === 'live' && !activeToken) {
      latestAuth.openLoginGate('generate');
      return false;
    }

    const prevRec = state.styleExtracts[dim];
    cancelStyleExtractRun(
      dim,
      prevRec?.sourceUri && prevRec.sourceUri !== input.uri ? prevRec.sourceUri : null,
    );
    const runToken = ++wbRuntime.styleExtractRunSeq;
    activeStyleExtractTokens.set(dim, runToken);

    const requestId = createIdempotentRequestId('styl', `${dim}${makeHexToken()}`);
    const startRecord: StyleExtractRecord = {
      dim,
      status: 'submitting',
      progress: 8,
      sourceKind: input.sourceKind,
      sourceLabel: input.label,
      sourceUri: input.uri,
      sourceTimeSec: input.sourceTimeSec,
      sourceDurationSec: input.sourceDurationSec,
      sourceAspectRatio: input.sourceAspectRatio,
      sourceMimeType: input.mimeType,
      sourceBytes: input.bytes,
      sourceRemoteUrl: input.remoteUrl,
      ...(input.remoteUrl && input.remoteUrlExpiresAt !== undefined
        ? { sourceRemoteUrlExpiresAt: input.remoteUrlExpiresAt }
        : {}),
      requestId,
      viewMode: 'extracted',
      creditsCost: cost,
      updatedAt: Date.now(),
    };

    set((curr) => {
      const selections = { ...curr.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...curr.publicStyleAssets };
      delete nextAssets[dim];
      const nextCustomImages = { ...curr.styleCustomImages };
      delete nextCustomImages[dim];
      return {
        styleOverrides: {
          ...curr.styleOverrides,
          [dim]: CUSTOM_STYLE_OVERRIDE_ID,
        },
        styleCustomImages: nextCustomImages,
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleExtracts: {
          ...curr.styleExtracts,
          [dim]: startRecord,
        },
        styleSelectionOrder: updateStyleSelectionOrder(curr.styleSelectionOrder, dim, true),
      };
    });

    const isRunActive = (expectedMode: DataMode) =>
      activeStyleExtractTokens.get(dim) === runToken &&
      useAuthStore.getState().dataMode === expectedMode &&
      (expectedMode === 'mock' || useAuthStore.getState().token === activeToken);

    const patchRecord = (patch: Partial<StyleExtractRecord>) => {
      set((curr) => {
        const currentRec = curr.styleExtracts[dim];
        if (!currentRec || currentRec.requestId !== requestId) return {};
        return {
          styleExtracts: {
            ...curr.styleExtracts,
            [dim]: {
              ...currentRec,
              ...patch,
              updatedAt: Date.now(),
            },
          },
        };
      });
    };

    if (latestAuth.dataMode === 'mock') {
      const stages: [number, number][] = [
        [650, 34],
        [650, 68],
        [650, 88],
      ];
      const runMockStage = (stageIdx: number) => {
        if (!isRunActive('mock')) return;
        if (stageIdx < stages.length) {
          const [delay, pct] = stages[stageIdx];
          patchRecord({ status: 'running', progress: pct });
          scheduleStyleExtractTimer(dim, delay, () => runMockStage(stageIdx + 1));
          return;
        }
        void resolveMockStyleExtractUri(dim, input.uri).then((extractedUri) => {
          if (!isRunActive('mock')) return;
          activeStyleExtractTokens.delete(dim);
          const latestAuth = useAuthStore.getState();
          const rawCost = Math.round(cost * (RAW_QUOTA_PER_USD / CREDITS_PER_USD));
          useAuthStore.setState({
            rawQuota: Math.max(0, latestAuth.rawQuota - rawCost),
            credits: Math.max(0, Math.round((latestAuth.credits - cost) * 100) / 100),
          });
          const persistScope = getCurrentStorageScope();
          let storedItemForPersist: StyleReferenceHistoryItem | null = null;
          let evictedForPersist: StyleReferenceHistoryItem[] = [];
          set((curr) => {
            const existing = curr.styleExtracts[dim];
            if (!existing || existing.requestId !== requestId) return {};
            const now = Date.now();
            const completedRecord: StyleExtractRecord = {
              ...existing,
              status: 'succeeded',
              progress: 100,
              extractedUri,
              viewMode: 'extracted',
              errorMessage: undefined,
              updatedAt: now,
            };
            const media = resolveActiveCustomRefMedia({ record: completedRecord });
            const resolvedUri = media?.uri || extractedUri;
            const candidateItem: StyleReferenceHistoryItem = {
              id: createStyleRefHistoryId(dim, makeHexToken()),
              dim,
              label: getStyleRefHistoryDefaultLabel(dim, {
                hasExtracted: true,
                viewMode: 'extracted',
              }),
              sourceKind: existing.sourceKind,
              uri: resolvedUri,
              ...(media?.mimeType ? { mimeType: media.mimeType } : {}),
              sourceUri: existing.sourceUri,
              ...(existing.sourceRemoteUrl ? { sourceRemoteUrl: existing.sourceRemoteUrl } : {}),
              ...(existing.sourceRemoteUrl && existing.sourceRemoteUrlExpiresAt !== undefined
                ? { sourceRemoteUrlExpiresAt: existing.sourceRemoteUrlExpiresAt }
                : {}),
              ...(existing.sourceMimeType ? { sourceMimeType: existing.sourceMimeType } : {}),
              ...(existing.sourceBytes !== undefined ? { sourceBytes: existing.sourceBytes } : {}),
              ...(existing.sourceTimeSec !== undefined ? { sourceTimeSec: existing.sourceTimeSec } : {}),
              ...(existing.sourceDurationSec !== undefined
                ? { sourceDurationSec: existing.sourceDurationSec }
                : {}),
              ...(existing.sourceAspectRatio
                ? { sourceAspectRatio: existing.sourceAspectRatio }
                : {}),
              extractedUri,
              viewMode: 'extracted',
              createdAt: now,
              lastUsedAt: now,
            };
            const upserted = upsertStyleReferenceHistoryItem(
              curr.styleReferenceHistory,
              candidateItem,
              MAX_STYLE_REF_HISTORY_PER_DIM,
              getStyleDefaultHistoryId(curr.styleDefaults[dim]),
            );
            storedItemForPersist = upserted.storedItem;
            evictedForPersist = upserted.evictedItems;
            const customItem: RefImageItem = {
              id: upserted.storedItem.id,
              dim,
              label: upserted.storedItem.label,
              uri: resolvedUri,
              mimeType: media?.mimeType,
            };
            return {
              ...applyStyleCustomImage(curr.styleOverrides, curr.styleCustomImages, dim, customItem),
              styleExtracts: {
                ...curr.styleExtracts,
                [dim]: completedRecord,
              },
              styleReferenceHistory: upserted.nextHistory,
            };
          });
          if (storedItemForPersist) {
            void persistStyleHistoryRecordAsync(
              persistScope,
              dim,
              storedItemForPersist,
              evictedForPersist,
            );
          }
        });
      };

      scheduleStyleExtractTimer(dim, 450, () => runMockStage(0));
      return true;
    }

    // Live Gateway Mode
    void (async () => {
      try {
        const token = activeToken as string;
        const hasLocalFallback =
          typeof input.uri === 'string' &&
          !isHttpSchemeUrl(input.uri) &&
          !input.uri.startsWith('mock://');
        const reusableRemote = resolveReusableRemoteUrl({
          remoteUrl: input.remoteUrl,
          expiresAt: input.remoteUrlExpiresAt,
          hasLocalFallback,
        });
        const uploadedSource = reusableRemote
          ? { url: reusableRemote, expiresAt: input.remoteUrlExpiresAt }
          : await uploadLocalOrAssetImageToGateway({
              token,
              source: input.uri,
              tag: `style-extract-${dim}`,
              knownMeta: {
                bytes: input.bytes,
                mimeType: input.mimeType,
              },
            });
        const remoteSourceUrl = uploadedSource?.url;

        if (!remoteSourceUrl) {
          throw new GatewayError(tActive('store.wb.extractUploadFailed'));
        }
        if (!isRunActive('live')) return;

        patchRecord({
          status: 'running',
          progress: 24,
          sourceRemoteUrl: remoteSourceUrl,
          ...(uploadedSource.expiresAt !== undefined
            ? { sourceRemoteUrlExpiresAt: uploadedSource.expiresAt }
            : {}),
        });

        const created = await gatewayApi.createStyleExtract(token, {
          request_id: requestId,
          dimension: dim,
          image_url: remoteSourceUrl,
          source_kind: input.sourceKind,
          ...(typeof input.sourceTimeSec === 'number'
            ? { source_time_sec: input.sourceTimeSec }
            : {}),
          surface: 'app',
        });

        if (!isRunActive('live')) return;

        const finishSuccess = (rawTask: InfluencerTask) => {
          const normalizedTask = normalizeGatewayTask(rawTask);
          const resultUrl =
            typeof normalizedTask.image_uri === 'string' && normalizedTask.image_uri
              ? normalizedTask.image_uri
              : '';
          if (!resultUrl) {
            throw new GatewayError(tActive('store.wb.extractNoImage'));
          }
          activeStyleExtractTokens.delete(dim);
          const persistScope = getCurrentStorageScope();
          let storedItemForPersist: StyleReferenceHistoryItem | null = null;
          let evictedForPersist: StyleReferenceHistoryItem[] = [];
          set((curr) => {
            const existing = curr.styleExtracts[dim];
            if (!existing || existing.requestId !== requestId) return {};
            const now = Date.now();
            const completedRecord: StyleExtractRecord = {
              ...existing,
              taskId: normalizedTask.task_id || existing.taskId,
              status: 'succeeded',
              progress: 100,
              extractedUri: resultUrl,
              extractedRemoteUrl: resultUrl,
              viewMode: 'extracted',
              errorMessage: undefined,
              updatedAt: now,
            };
            const candidateItem: StyleReferenceHistoryItem = {
              id: createStyleRefHistoryId(dim, makeHexToken()),
              dim,
              label: getStyleRefHistoryDefaultLabel(dim, {
                hasExtracted: true,
                viewMode: 'extracted',
              }),
              sourceKind: existing.sourceKind,
              uri: resultUrl,
              remoteUrl: resultUrl,
              mimeType: 'image/png',
              sourceUri: existing.sourceUri,
              ...(existing.sourceRemoteUrl ? { sourceRemoteUrl: existing.sourceRemoteUrl } : {}),
              ...(existing.sourceRemoteUrl && existing.sourceRemoteUrlExpiresAt !== undefined
                ? { sourceRemoteUrlExpiresAt: existing.sourceRemoteUrlExpiresAt }
                : {}),
              ...(existing.sourceMimeType ? { sourceMimeType: existing.sourceMimeType } : {}),
              ...(existing.sourceBytes !== undefined ? { sourceBytes: existing.sourceBytes } : {}),
              ...(existing.sourceTimeSec !== undefined ? { sourceTimeSec: existing.sourceTimeSec } : {}),
              ...(existing.sourceDurationSec !== undefined
                ? { sourceDurationSec: existing.sourceDurationSec }
                : {}),
              ...(existing.sourceAspectRatio
                ? { sourceAspectRatio: existing.sourceAspectRatio }
                : {}),
              extractedUri: resultUrl,
              extractedRemoteUrl: resultUrl,
              ...(normalizedTask.task_id || existing.taskId
                ? { extractTaskId: normalizedTask.task_id || existing.taskId }
                : {}),
              viewMode: 'extracted',
              createdAt: now,
              lastUsedAt: now,
            };
            const upserted = upsertStyleReferenceHistoryItem(
              curr.styleReferenceHistory,
              candidateItem,
              MAX_STYLE_REF_HISTORY_PER_DIM,
              getStyleDefaultHistoryId(curr.styleDefaults[dim]),
            );
            storedItemForPersist = upserted.storedItem;
            evictedForPersist = upserted.evictedItems;
            const customItem: RefImageItem = {
              id: upserted.storedItem.id,
              dim,
              label: upserted.storedItem.label,
              uri: resultUrl,
              remoteUrl: resultUrl,
              mimeType: 'image/png',
            };
            return {
              ...applyStyleCustomImage(curr.styleOverrides, curr.styleCustomImages, dim, customItem),
              styleExtracts: {
                ...curr.styleExtracts,
                [dim]: completedRecord,
              },
              styleReferenceHistory: upserted.nextHistory,
            };
          });
          if (storedItemForPersist) {
            void persistStyleHistoryRecordAsync(
              persistScope,
              dim,
              storedItemForPersist,
              evictedForPersist,
            );
          }
          void useAuthStore.getState().refreshProfile();
        };

        const finishFailure = (message: string) => {
          activeStyleExtractTokens.delete(dim);
          patchRecord({
            status: 'failed',
            progress: 0,
            errorMessage: message,
          });
          useToastStore.getState().show(message, 'error');
        };

        patchRecord({
          taskId: created.task_id,
          status: 'running',
          progress: Math.max(28, Math.min(92, created.progress || 28)),
        });

        if (created.status === 'succeeded') {
          finishSuccess(created);
          return;
        }
        if (created.status === 'failed' || created.status === 'failed_credits') {
          finishFailure(created.fail_reason || tActive('store.wb.extractFailed'));
          return;
        }

        const MAX_POLL_ATTEMPTS = 24;
        const pollNext = (attempt: number, retryAfterSec?: number) => {
          if (!isRunActive('live')) return;
          if (attempt > MAX_POLL_ATTEMPTS) {
            finishFailure(tActive('store.wb.extractTimeout'));
            return;
          }
          const delayMs = computeNextExtractPollDelayMs(attempt, retryAfterSec);
          scheduleStyleExtractTimer(dim, delayMs, () => {
            if (!isRunActive('live')) return;
            const runPollAttempt = () => {
              if (!isRunActive('live')) return;
              void gatewayApi
                .getRequestStatus(token, requestId)
                .then((polled) => {
                  if (!isRunActive('live')) return;
                  if (polled.status === 'succeeded') {
                    finishSuccess(polled);
                    return;
                  }
                  if (polled.status === 'failed' || polled.status === 'failed_credits') {
                    finishFailure(
                      polled.fail_reason ||
                        (polled.status === 'failed_credits'
                          ? tActive('store.wb.extractLowCredits')
                          : tActive('store.wb.extractFailed')),
                    );
                    return;
                  }
                  const nextPct =
                    typeof polled.progress === 'number' && polled.progress > 0
                      ? Math.min(95, Math.max(32, polled.progress))
                      : Math.min(92, 32 + attempt * 8);
                  patchRecord({ status: 'running', progress: nextPct });
                  pollNext(attempt + 1);
                })
                .catch((err) => {
                  if (!isRunActive('live')) return;
                  if (isSessionExpiredError(err)) {
                    activeStyleExtractTokens.delete(dim);
                    void useAuthStore.getState().handleSessionExpired();
                    patchRecord({
                      status: 'failed',
                      progress: 0,
                      errorMessage: tActive('store.wb.extractSessionExpired'),
                    });
                    return;
                  }
                  if (err instanceof GatewayError && err.status === 429) {
                    pollNext(attempt + 1, err.retryAfterSec);
                    return;
                  }
                  if (attempt <= 3) {
                    pollNext(attempt + 1);
                    return;
                  }
                  finishFailure(
                    err instanceof Error ? err.message : tActive('store.wb.extractPollFailed'),
                  );
                });
            };
            if (
              AppState.currentState === 'background' ||
              AppState.currentState === 'inactive'
            ) {
              const sub = AppState.addEventListener('change', (nextState) => {
                if (nextState !== 'background' && nextState !== 'inactive') {
                  sub.remove();
                  if (isRunActive('live')) {
                    runPollAttempt();
                  }
                } else if (!isRunActive('live')) {
                  sub.remove();
                }
              });
              return;
            }
            runPollAttempt();
          });
        };

        pollNext(1);
      } catch (err) {
        if (!isRunActive('live')) return;
        activeStyleExtractTokens.delete(dim);
        if (isSessionExpiredError(err)) {
          void useAuthStore.getState().handleSessionExpired();
          patchRecord({
            status: 'failed',
            progress: 0,
            errorMessage: '登录已失效，请重新登录后重试',
          });
          return;
        }
        const message =
          err instanceof GatewayError && err.isInsufficientCredits
            ? tActive('store.wb.extractLowCreditsHint')
            : err instanceof Error
              ? err.message
              : tActive('store.wb.extractFailed');
        patchRecord({
          status: 'failed',
          progress: 0,
          errorMessage: message,
        });
        useToastStore.getState().show(message, 'error');
      }
    })();

    return true;
  },

  setStyleExtractViewMode(dim, viewMode) {
    set((curr) => {
      const existing = curr.styleExtracts[dim];
      if (!existing) return {};
      return {
        styleExtracts: {
          ...curr.styleExtracts,
          [dim]: {
            ...existing,
            viewMode,
            updatedAt: Date.now(),
          },
        },
      };
    });
  },

  commitStyleExtractMode(dim, viewMode) {
    const persistScope = getCurrentStorageScope();
    let historyChanged = false;
    set((curr) => {
      const existing = curr.styleExtracts[dim];
      if (!existing) return {};
      const now = Date.now();
      const nextRecord: StyleExtractRecord = {
        ...existing,
        viewMode,
        updatedAt: now,
      };
      const media = resolveActiveCustomRefMedia({
        record: nextRecord,
        customImage: curr.styleCustomImages[dim],
      });
      if (!media?.uri) {
        return {
          styleExtracts: {
            ...curr.styleExtracts,
            [dim]: nextRecord,
          },
        };
      }
      const activeId = curr.styleCustomImages[dim]?.id || existing.requestId || `custom-${dim}`;
      const hasExtracted = Boolean(nextRecord.extractedUri || nextRecord.extractedRemoteUrl);
      const nextLabel = isStyleRefHistoryId(activeId)
        ? getStyleRefHistoryDefaultLabel(dim, { hasExtracted, viewMode })
        : (media.label || STYLE_EXTRACT_DIM_META[dim].resultLabel);
      const nextCustomItem: RefImageItem = {
        id: activeId,
        dim,
        label: nextLabel,
        uri: media.uri,
        remoteUrl: media.remoteUrl,
        ...(media.remoteUrl && media.remoteUrlExpiresAt !== undefined
          ? { remoteUrlExpiresAt: media.remoteUrlExpiresAt }
          : {}),
        mimeType: media.mimeType,
        bytes: media.bytes,
      };
      const nextHistory = isStyleRefHistoryId(activeId)
        ? patchStyleReferenceHistoryItem(
            curr.styleReferenceHistory,
            dim,
            activeId,
            (entry) => ({
              ...entry,
              label: nextLabel,
              uri: media.uri,
              ...(media.remoteUrl ? { remoteUrl: media.remoteUrl } : { remoteUrl: undefined }),
              ...(media.remoteUrl && media.remoteUrlExpiresAt !== undefined
                ? { remoteUrlExpiresAt: media.remoteUrlExpiresAt }
                : { remoteUrlExpiresAt: undefined }),
              ...(media.mimeType ? { mimeType: media.mimeType } : {}),
              ...(media.bytes !== undefined ? { bytes: media.bytes } : {}),
              viewMode,
              lastUsedAt: now,
            }),
          )
        : curr.styleReferenceHistory;
      historyChanged = nextHistory !== curr.styleReferenceHistory;
      const selections = { ...curr.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...curr.publicStyleAssets };
      delete nextAssets[dim];
      return {
        ...applyStyleCustomImage(curr.styleOverrides, curr.styleCustomImages, dim, nextCustomItem),
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleExtracts: {
          ...curr.styleExtracts,
          [dim]: nextRecord,
        },
        styleReferenceHistory: nextHistory,
        styleSelectionOrder: updateStyleSelectionOrder(curr.styleSelectionOrder, dim, true),
      };
    });
    if (historyChanged) {
      scheduleDebouncedStyleHistorySave(persistScope);
    }
  },

  async submitRemakeGeneration(opts) {
    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const state = get();
    const activeIdentity = resolveActiveRemakeIdentity(
      state.identities,
      state.selectedIdentityId,
      state.defaultIdentityId,
    );

    if (!activeIdentity) {
      useToastStore.getState().show(tActive('store.wb.selectIdentityFirst'), 'error');
      return false;
    }
    if (!state.refVideo) {
      useToastStore.getState().show(tActive('store.wb.selectRefVideoFirst'), 'error');
      return false;
    }

    const extractGate = isRemakeSubmitBlockedByStyleExtracts({
      overrides: state.styleOverrides,
      styleExtracts: state.styleExtracts,
      customImages: state.styleCustomImages,
    });
    if (extractGate.blocked) {
      const dimLabel = extractGate.activeDim
        ? STYLE_EXTRACT_DIM_META[extractGate.activeDim].label
        : tActive('store.wb.styleFallback');
      useToastStore
        .getState()
        .show(
          extractGate.reason === 'failed'
            ? tActive('store.wb.dimRefFailed', { dim: dimLabel })
            : tActive('store.wb.dimRefPending', { dim: dimLabel }),
          'error',
        );
      return false;
    }

    const billableDuration = normalizeBillableVideoDurationSec(state.refVideo.durationSec);
    const hasQualityTiers = Boolean(
      state.gatewayCapabilities.videoQualityTiers &&
        Object.keys(state.gatewayCapabilities.videoQualityTiers).length > 0,
    );
    let targetResolution: VideoGenerationResolution;
    let targetQualityTier: VideoQualityTier | undefined;
    if (auth.dataMode === 'mock') {
      targetQualityTier = opts?.qualityTier ?? (opts?.resolution ? undefined : 'fast');
      targetResolution = targetQualityTier ? '720p' : (opts?.resolution ?? '720p');
    } else {
      if (!auth.token) {
        auth.openLoginGate('generate');
        return false;
      }
      if (state.gatewayCapabilities.creationEnabled === false) {
        useToastStore.getState().show(tActive('store.wb.creationDisabled'), 'error');
        return false;
      }
      if (opts?.qualityTier) {
        if (
          !isVideoQualityTierAvailable(
            opts.qualityTier,
            'live',
            state.gatewayCapabilities,
          )
        ) {
          useToastStore.getState().show(tActive('store.wb.qualityUnavailable'), 'error');
          return false;
        }
        targetResolution = '720p';
        if (hasQualityTiers) {
          targetQualityTier = opts.qualityTier;
        }
      } else if (opts?.resolution) {
        if (!isVideoResolutionAvailable(opts.resolution, 'live', state.gatewayCapabilities)) {
          useToastStore.getState().show(tActive('store.wb.qualityUnavailable'), 'error');
          return false;
        }
        targetResolution = opts.resolution;
      } else {
        const preferred = resolvePreferredVideoResolution(state.gatewayCapabilities);
        if (!preferred) {
          useToastStore.getState().show(tActive('store.wb.videoChannelUnavailable'), 'error');
          return false;
        }
        targetResolution = preferred;
      }
    }

    const pricing = state.pricingConfig;
    const tierQuote = targetQualityTier
      ? quoteRemakeVideoTierCredits({
          durationSec: billableDuration,
          tier: targetQualityTier,
          dataMode: auth.dataMode,
          pricingConfig: pricing,
          videoQualityTierPricesUsd: state.videoQualityTierPricesUsd,
          videoResolutionPricesUsd: state.videoResolutionPricesUsd,
        })
      : null;
    const quote =
      tierQuote ??
      quoteRemakeVideoCredits({
        durationSec: billableDuration,
        resolution: targetResolution,
        dataMode: auth.dataMode,
        pricingConfig: pricing,
        videoResolutionPricesUsd: state.videoResolutionPricesUsd,
      });
    const needed =
      auth.dataMode === 'mock' ? (quote?.displayCredits ?? 21) : (quote?.displayCredits ?? 0);
    const resolvedMode = resolveRemakeMotionMode(state.styleOverrides);

    const { presetLabels, styleRefs, unavailableDims } = prepareRemakeStyleReferences({
      mode: auth.dataMode,
      overrides: state.styleOverrides,
      customImages: state.styleCustomImages,
      publicSelections: state.publicStyleSelections,
      publicAssets: state.publicStyleAssets,
      mockPresets: STYLE_PRESETS,
    });
    if (unavailableDims.length) {
      useToastStore.getState().show(tActive('store.wb.repickStyleRef'), 'error');
      return false;
    }

    const refPlan = buildMotionReferencePlan({
      identity: activeIdentity,
      styleRefs,
      customRefs: state.remakeCustomImages,
    });
    if (countOmittedCustomRefImages({ plan: refPlan, customRefs: state.remakeCustomImages }) > 0) {
      useToastStore.getState().show(tActive('store.wb.refLimit10'), 'error');
      return false;
    }

    if (auth.dataMode === 'live') {
      if (state.refVideo.uri.startsWith('mock://')) {
        useToastStore.getState().show(tActive('store.wb.livePickRefVideo'), 'error');
        return false;
      }
      if (!refPlan.some((item) => item.kind === 'identity' && (item.localUri || item.remoteUrl))) {
        useToastStore.getState().show(tActive('store.wb.createIdentityFirst'), 'error');
        return false;
      }
    }

    const hasExplicitQuote =
      auth.dataMode === 'mock' || (state.pricingConfig.isLiveSynced && quote !== null);
    const quotedExact =
      auth.dataMode === 'mock' ? (quote?.credits ?? 21) : (quote?.credits ?? null);
    const paywallDisplay =
      auth.dataMode === 'mock' ? (quote?.displayCredits ?? 21) : (quote?.displayCredits ?? null);
    const balanceGate = await ensureSufficientBalanceBeforeSubmit({
      quotedCredits: quotedExact,
      hasExplicitQuote,
      paywallCredits: paywallDisplay,
      onResume: async () => {
        const ok = await get().submitRemakeGeneration(opts);
        if (ok) opts?.onRetrySubmitted?.();
      },
    });
    if (!balanceGate.ok) {
      return false;
    }

    const latestAuth = useAuthStore.getState();

    const exploreTemplate = state.refVideo.exploreTemplate;

    if (latestAuth.dataMode === 'mock') {
      useAuthStore.setState({
        rawQuota: Math.max(0, latestAuth.rawQuota - needed * 50_000),
        credits: Math.max(0, Math.round((latestAuth.credits - needed) * 100) / 100),
      });

      const sceneAsset =
        state.styleOverrides.scene === CUSTOM_STYLE_OVERRIDE_ID
          ? state.styleCustomImages.scene?.uri
          : state.styleOverrides.scene !== FOLLOW_STYLE_OVERRIDE_ID
            ? STYLE_PRESETS.scene.find((x) => x.id === state.styleOverrides.scene)?.asset
            : undefined;
      const outfitAsset =
        state.styleOverrides.outfit === CUSTOM_STYLE_OVERRIDE_ID
          ? state.styleCustomImages.outfit?.uri
          : state.styleOverrides.outfit !== FOLLOW_STYLE_OVERRIDE_ID
            ? STYLE_PRESETS.outfit.find((x) => x.id === state.styleOverrides.outfit)?.asset
            : undefined;
      const cover =
        sceneAsset ??
        outfitAsset ??
        state.refVideo.cover ??
        state.remakeCustomImages[0]?.uri ??
        activeIdentity.previewAsset;
      const mockPrompt = compileRemakePrompt(
        state.styleOverrides,
        presetLabels,
        refPlan,
        state.remakeCustomPrompt,
      );

      const taskId = createIdempotentRequestId('vid', makeHexToken());
      const cleanTitle = state.refVideo.fileName.replace(/\.[^.]+$/, '') || activeIdentity.name;
      const newTask: InfluencerTask = {
        task_id: taskId,
        kind: 'video',
        status: 'running',
        progress: 25,
        title: cleanTitle,
        ...(exploreTemplate ? { exploreTemplate } : {}),
        mode: resolvedMode,
        duration_sec: billableDuration,
        credits: needed,
        image_uri: cover,
        input: {
          mode: resolvedMode,
          resolution: targetResolution,
          ...(targetQualityTier ? { quality_tier: targetQualityTier } : {}),
          duration_sec: billableDuration,
          ...(mockPrompt ? { prompt: mockPrompt } : {}),
        },
        params: [
          activeIdentity.name,
          tActive('store.wb.motionLabel'),
          targetQualityTier === 'fast'
            ? tActive('store.wb.tier720Fast')
            : targetQualityTier === 'pro'
              ? tActive('store.wb.tier720Pro')
              : targetResolution,
          tActive('remakeSheet.durationSec', { sec: billableDuration }),
        ],
      };

      bumpSyncTasksEpoch();
      set({
        works: prependTaskToWorks(get().works, newTask),
        worksFilter: 'all',
      });
      useToastStore.getState().show(tActive('store.wb.remakeQueued'), 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 38);
        const done = nextProg >= 100;
        const prevWorksForLifecycle = get().works;
        const nextWorks = prevWorksForLifecycle.map((w) =>
          w.task_id === taskId
            ? {
                ...w,
                progress: nextProg,
                status: done ? 'succeeded' : w.status,
              }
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

    // Live Gateway Mode
    const activeToken = latestAuth.token;
    const startScope = getCurrentStorageScope();
    if (!activeToken) {
      latestAuth.openLoginGate('generate');
      return false;
    }

    const snapshotIdentity = activeIdentity;
    const snapshotRefVideo = state.refVideo;
    const snapshotOverrides = { ...state.styleOverrides };
    const snapshotPresetLabels = { ...presetLabels };
    const snapshotCustomPrompt = state.remakeCustomPrompt;
    const snapshotRefPlan = refPlan;
    const snapshotSourceImportId = snapshotRefVideo.sourceImportId;
    const snapshotRecTraceId = snapshotRefVideo.recTraceId?.trim() || undefined;

    const cleanTitle =
      snapshotRefVideo.fileName.replace(/\.[^.]+$/, '') || snapshotIdentity.name;
    const localCover =
      snapshotRefVideo.cover ?? state.remakeCustomImages[0]?.uri ?? snapshotIdentity.previewAsset;
    const requestId = createIdempotentRequestId('vid', makeHexToken());

    const isUploadsReady = (scope: IdentityStorageScope | null): boolean => {
      const imagesReady = snapshotRefPlan.every((planItem) => {
        if (planItem.catalogUses?.length) return true;
        if (
          resolveReusableRemoteUrl({
            remoteUrl: planItem.remoteUrl,
            expiresAt: planItem.remoteUrlExpiresAt,
            hasLocalFallback: Boolean(planItem.localUri),
          })
        ) {
          return true;
        }
        if (!planItem.localUri) return true;
        const key = buildScopedLocalUploadCacheKey(scope, planItem.localUri);
        return Boolean(key && localImageUploadCache.peekResolved(key));
      });
      return imagesReady && isRefVideoReadyWithoutUpload(snapshotRefVideo, scope);
    };

    const optimisticTask = buildOptimisticTask({
      requestId,
      kind: 'video',
      title: cleanTitle,
      ...(localCover !== undefined ? { imageUri: localCover } : {}),
      mode: resolvedMode,
      durationSec: billableDuration,
      credits: needed,
      initialPhase: isUploadsReady(startScope) ? 'creating' : 'uploading',
      input: {
        mode: resolvedMode,
        resolution: targetResolution,
        ...(targetQualityTier ? { quality_tier: targetQualityTier } : {}),
        duration_sec: billableDuration,
      },
      params: [
        snapshotIdentity.name,
        tActive('store.wb.motionLabel'),
        targetQualityTier === 'fast'
          ? tActive('store.wb.tier720Fast')
          : targetQualityTier === 'pro'
            ? tActive('store.wb.tier720Pro')
            : targetResolution,
        tActive('remakeSheet.durationSec', { sec: billableDuration }),
      ],
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'video',
        scope: startScope,
        quotedCredits: needed,
        fallbackErrorMessage: tActive('store.wb.submitFailed'),
        isUploadsReady,
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          type ResolvedPlanEntry = {
            planItem: MotionImageRefPlanItem;
            resolvedUrl?: string;
            resolvedFileId?: string;
            resolvedExpiresAt?: number;
            freshlyUploaded: boolean;
            identityCacheUpdate?: {
              slot: ShotSlotId;
              url: string;
              fileId?: string;
              expiresAt?: number;
            };
            styleCustomCacheUpdate?: {
              dim: StyleDimensionId;
              localUri: string;
              url: string;
              fileId?: string;
              expiresAt?: number;
            };
            customRefCacheUpdate?: {
              customId?: string;
              localUri: string;
              url: string;
              fileId?: string;
              expiresAt?: number;
            };
          };

          const catalogRequests = motionCatalogRequests(snapshotRefPlan);
          const publicUrlsPromise = catalogRequests.length
            ? gatewayApi.resolvePublicStyleReferences(catalogRequests)
            : Promise.resolve(new Map<string, string>());
          const resolveImagesPromise = Promise.all([
            publicUrlsPromise,
            runWithConcurrencyLimit(
              snapshotRefPlan,
              DEFAULT_UPLOAD_CONCURRENCY,
              async (planItem): Promise<ResolvedPlanEntry> => {
                let resolvedUrl = resolveReusableRemoteUrl({
                  remoteUrl: planItem.remoteUrl,
                  expiresAt: planItem.remoteUrlExpiresAt,
                  hasLocalFallback: Boolean(planItem.localUri),
                });
                let resolvedExpiresAt = resolvedUrl ? planItem.remoteUrlExpiresAt : undefined;
                let freshlyUploaded = false;
                let identityCacheUpdate: ResolvedPlanEntry['identityCacheUpdate'];
                let styleCustomCacheUpdate: ResolvedPlanEntry['styleCustomCacheUpdate'];
                let customRefCacheUpdate: ResolvedPlanEntry['customRefCacheUpdate'];

                const catalogRef = planItem.catalogUses?.[0]?.ref;
                if (catalogRef) {
                  const publicUrls = await publicUrlsPromise;
                  resolvedUrl = publicUrls.get(publicStyleReferenceKey(catalogRef));
                  if (!resolvedUrl) {
                    throw new PublicStyleCatalogError();
                  }
                  resolvedExpiresAt = undefined;
                } else if (!resolvedUrl && planItem.localUri) {
                  const uploaded = await uploadLocalOrAssetImageToGateway({
                    token,
                    source: planItem.localUri,
                    tag: planItem.fileName,
                    knownMeta: {
                      bytes: planItem.bytes,
                      mimeType: planItem.mimeType,
                    },
                    scope,
                  });
                  if (!uploaded?.url) {
                    throw new GatewayError(tActive('store.wb.refUploadFailed'));
                  }
                  resolvedUrl = uploaded.url;
                  resolvedExpiresAt = uploaded.expiresAt;
                  freshlyUploaded = true;

                  if (planItem.kind === 'identity' && planItem.slot) {
                    identityCacheUpdate = {
                      slot: planItem.slot,
                      url: resolvedUrl,
                      ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
                      expiresAt: resolvedExpiresAt,
                    };
                  } else if (planItem.kind === 'style' && planItem.dim) {
                    styleCustomCacheUpdate = {
                      dim: planItem.dim,
                      localUri: planItem.localUri,
                      url: resolvedUrl,
                      ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
                      expiresAt: resolvedExpiresAt,
                    };
                  } else if (planItem.kind === 'custom' && !planItem.dim) {
                    customRefCacheUpdate = {
                      customId: planItem.customId,
                      localUri: planItem.localUri,
                      url: resolvedUrl,
                      ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
                      expiresAt: resolvedExpiresAt,
                    };
                  }
                }

                return {
                  planItem,
                  resolvedUrl,
                  ...(freshlyUploaded ? {} : {}),
                  resolvedExpiresAt,
                  freshlyUploaded,
                  identityCacheUpdate,
                  styleCustomCacheUpdate,
                  customRefCacheUpdate,
                };
              },
            ),
          ]).then(([, entries]) => entries);

          let lastNormalizePct = -1;
          const resolveVideoPromise = resolveAndUploadRefVideoToGateway({
            token,
            refVideo: snapshotRefVideo,
            scope,
            onNormalizeProgress: (pct) => {
              if (!isJobActive() || pct <= lastNormalizePct) return;
              lastNormalizePct = pct;
              applyOptimisticStatePatch(optimisticTask.task_id, {
                taskPatch: {
                  submission_phase: 'uploading',
                  progress: pct,
                },
              });
            },
          });

          let [resolvedEntries, resolvedVideo] = await Promise.all([
            resolveImagesPromise,
            resolveVideoPromise,
          ]);

          if (!isJobActive()) {
            return { created: null };
          }

          const persistResolvedPlanCaches = (entries: ResolvedPlanEntry[]) => {
            if (!isJobActive()) return;
            const cachedRemoteShots: Partial<Record<ShotSlotId, string>> = {
              ...(snapshotIdentity.remoteShots ?? {}),
            };
            const cachedRemoteShotFileIds: Partial<Record<ShotSlotId, string>> = {
              ...(snapshotIdentity.remoteShotFileIds ?? {}),
            };
            const cachedRemoteShotExpiresAt: Partial<Record<ShotSlotId, number>> = {
              ...(snapshotIdentity.remoteShotExpiresAt ?? {}),
            };
            let updatedIdentityCache = false;
            const pendingStyleCacheUpdates: {
              dim: StyleDimensionId;
              localUri: string;
              url: string;
              fileId?: string;
              expiresAt?: number;
            }[] = [];
            const pendingCustomRefCacheUpdates: {
              customId?: string;
              localUri: string;
              url: string;
              fileId?: string;
              expiresAt?: number;
            }[] = [];

            for (const entry of entries) {
              if (entry.identityCacheUpdate) {
                cachedRemoteShots[entry.identityCacheUpdate.slot] = entry.identityCacheUpdate.url;
                if (entry.identityCacheUpdate.fileId) {
                  cachedRemoteShotFileIds[entry.identityCacheUpdate.slot] =
                    entry.identityCacheUpdate.fileId;
                } else {
                  delete cachedRemoteShotFileIds[entry.identityCacheUpdate.slot];
                }
                if (entry.identityCacheUpdate.expiresAt !== undefined) {
                  cachedRemoteShotExpiresAt[entry.identityCacheUpdate.slot] =
                    entry.identityCacheUpdate.expiresAt;
                } else {
                  delete cachedRemoteShotExpiresAt[entry.identityCacheUpdate.slot];
                }
                updatedIdentityCache = true;
              }
              if (entry.styleCustomCacheUpdate) {
                pendingStyleCacheUpdates.push(entry.styleCustomCacheUpdate);
              }
              if (entry.customRefCacheUpdate) {
                pendingCustomRefCacheUpdates.push(entry.customRefCacheUpdate);
              }
            }

            if (updatedIdentityCache) {
              const persistScope = getCurrentStorageScope();
              const identitiesNow = get().identities;
              const targetIdentity = identitiesNow.find((x) => x.id === snapshotIdentity.id);
              if (targetIdentity) {
                const mergedShots = { ...(targetIdentity.remoteShots ?? {}), ...cachedRemoteShots };
                const mergedShotFileIds = {
                  ...(targetIdentity.remoteShotFileIds ?? {}),
                  ...cachedRemoteShotFileIds,
                };
                const mergedShotExpiresAt = {
                  ...(targetIdentity.remoteShotExpiresAt ?? {}),
                  ...cachedRemoteShotExpiresAt,
                };
                const nextIdentities = identitiesNow.map((x) =>
                  x.id === snapshotIdentity.id
                    ? {
                        ...x,
                        remoteShots: mergedShots,
                        ...(Object.keys(mergedShotFileIds).length > 0
                          ? { remoteShotFileIds: mergedShotFileIds }
                          : {}),
                        ...(Object.keys(mergedShotExpiresAt).length > 0
                          ? { remoteShotExpiresAt: mergedShotExpiresAt }
                          : {}),
                      }
                    : x,
                );
                set({ identities: nextIdentities });
                if (persistScope) {
                  void savePersistedIdentities(persistScope, nextIdentities, get().defaultIdentityId);
                }
              }
            }

            if (pendingStyleCacheUpdates.length > 0) {
              const currentStyleImages = get().styleCustomImages;
              let styleUpdated = false;
              let historyRemoteUpdated = false;
              const nextStyleCustomImages: StyleCustomImages = { ...currentStyleImages };
              let nextStyleHistory = get().styleReferenceHistory;
              for (const { dim, localUri, url, fileId, expiresAt } of pendingStyleCacheUpdates) {
                const existingCustom = nextStyleCustomImages[dim];
                if (
                  existingCustom &&
                  existingCustom.uri === localUri &&
                  (existingCustom.remoteUrl !== url ||
                    existingCustom.remoteFileId !== fileId ||
                    existingCustom.remoteUrlExpiresAt !== expiresAt)
                ) {
                  nextStyleCustomImages[dim] = {
                    ...existingCustom,
                    remoteUrl: url,
                    ...(fileId ? { remoteFileId: fileId } : { remoteFileId: undefined }),
                    ...(expiresAt !== undefined
                      ? { remoteUrlExpiresAt: expiresAt }
                      : { remoteUrlExpiresAt: undefined }),
                  };
                  styleUpdated = true;
                  if (isStyleRefHistoryId(existingCustom.id)) {
                    const patched = patchStyleReferenceHistoryItem(
                      nextStyleHistory,
                      dim,
                      existingCustom.id,
                      (entry) => ({
                        ...entry,
                        remoteUrl: url,
                        ...(fileId ? { remoteFileId: fileId } : { remoteFileId: undefined }),
                        ...(expiresAt !== undefined
                          ? { remoteUrlExpiresAt: expiresAt }
                          : { remoteUrlExpiresAt: undefined }),
                        ...(entry.viewMode === 'original'
                          ? {
                              sourceRemoteUrl: url,
                              ...(fileId
                                ? { sourceRemoteFileId: fileId }
                                : { sourceRemoteFileId: undefined }),
                              ...(expiresAt !== undefined
                                ? { sourceRemoteUrlExpiresAt: expiresAt }
                                : { sourceRemoteUrlExpiresAt: undefined }),
                            }
                          : {
                              extractedRemoteUrl: url,
                              ...(fileId
                                ? { extractedRemoteFileId: fileId }
                                : { extractedRemoteFileId: undefined }),
                              ...(expiresAt !== undefined
                                ? { extractedRemoteUrlExpiresAt: expiresAt }
                                : { extractedRemoteUrlExpiresAt: undefined }),
                            }),
                      }),
                    );
                    if (patched !== nextStyleHistory) {
                      nextStyleHistory = patched;
                      historyRemoteUpdated = true;
                    }
                  }
                }
              }
              if (styleUpdated) {
                set({
                  styleCustomImages: nextStyleCustomImages,
                  ...(historyRemoteUpdated ? { styleReferenceHistory: nextStyleHistory } : {}),
                });
                if (historyRemoteUpdated) {
                  void savePersistedStyleReferenceHistory(getCurrentStorageScope(), nextStyleHistory);
                }
              }
            }

            if (pendingCustomRefCacheUpdates.length > 0) {
              let changedCustomRefs = false;
              const nextCustomRefs = get().remakeCustomImages.map((img) => {
                const hit = pendingCustomRefCacheUpdates.find(
                  (u) => (u.customId ? u.customId === img.id : true) && u.localUri === img.uri,
                );
                if (
                  !hit ||
                  (img.remoteUrl === hit.url &&
                    img.remoteFileId === hit.fileId &&
                    img.remoteUrlExpiresAt === hit.expiresAt)
                ) {
                  return img;
                }
                changedCustomRefs = true;
                return {
                  ...img,
                  remoteUrl: hit.url,
                  ...(hit.fileId ? { remoteFileId: hit.fileId } : { remoteFileId: undefined }),
                  ...(hit.expiresAt !== undefined
                    ? { remoteUrlExpiresAt: hit.expiresAt }
                    : { remoteUrlExpiresAt: undefined }),
                };
              });
              if (changedCustomRefs) {
                set({ remakeCustomImages: nextCustomRefs });
              }
            }
          };

          const assembleVideoPayload = (
            entries: ResolvedPlanEntry[],
            videoFileUrl: string,
          ) => {
            const uploadedImgs: string[] = [];
            const uploadedRefs: { item: MotionImageRefPlanItem; imageIndex: number }[] = [];
            for (const entry of entries) {
              if (entry.resolvedUrl) {
                let index = uploadedImgs.indexOf(entry.resolvedUrl);
                if (index < 0) index = uploadedImgs.push(entry.resolvedUrl) - 1;
                uploadedRefs.push({ item: entry.planItem, imageIndex: index + 1 });
              }
            }
            if (uploadedImgs.length === 0) {
              throw new GatewayError(tActive('store.wb.subjectUploadFailed'));
            }
            const finalMotionPrompt = compileRemakePrompt(
              snapshotOverrides,
              snapshotPresetLabels,
              motionPromptReferences(uploadedRefs),
              snapshotCustomPrompt,
            );
            const videoCaps = get().gatewayCapabilities;
            const imageTags = buildMotionImageTags(
              uploadedRefs,
              uploadedImgs.length,
              videoCaps.videoMaxImageTagCharacters,
            );
            const sendImageTags =
              videoCaps.videoSupportsImageTags === true &&
              imageTags.length === uploadedImgs.length &&
              imageTags.length > 0;
            const liveSourceImportId =
              get().refVideo?.uri === snapshotRefVideo.uri
                ? get().refVideo?.sourceImportId
                : undefined;

            return {
              mode: resolvedMode,
              image_urls: uploadedImgs,
              ...(sendImageTags ? { image_tags: imageTags } : {}),
              video_url: videoFileUrl,
              resolution: targetResolution,
              ...(targetQualityTier ? { quality_tier: targetQualityTier } : {}),
              ...(finalMotionPrompt ? { prompt: finalMotionPrompt } : {}),
              ...buildSourceImportIdField(liveSourceImportId ?? snapshotSourceImportId),
              ...(snapshotRecTraceId ? { rec_trace_id: snapshotRecTraceId } : {}),
            };
          };

          persistResolvedPlanCaches(resolvedEntries);
          const latestRef = get().refVideo;
          if (
            latestRef &&
            latestRef.uri === snapshotRefVideo.uri &&
            (latestRef.uploadedGatewayUrl !== resolvedVideo.fileUrl ||
              latestRef.uploadedGatewayFileId !== resolvedVideo.fileId ||
              latestRef.uploadedGatewayUrlExpiresAt !== resolvedVideo.expiresAt)
          ) {
            set({
              refVideo: {
                ...latestRef,
                uri: resolvedVideo.normalized ? resolvedVideo.localUri : latestRef.uri,
                ...(resolvedVideo.bytes > 0 ? { bytes: resolvedVideo.bytes } : {}),
                mimeType: resolvedVideo.mimeType,
                uploadedGatewayUrl: resolvedVideo.fileUrl,
                ...(resolvedVideo.fileId
                  ? { uploadedGatewayFileId: resolvedVideo.fileId }
                  : { uploadedGatewayFileId: undefined }),
                ...(resolvedVideo.expiresAt !== undefined
                  ? { uploadedGatewayUrlExpiresAt: resolvedVideo.expiresAt }
                  : { uploadedGatewayUrlExpiresAt: undefined }),
              },
            });
          }

          markCreating();

          let baseCreatePayload = assembleVideoPayload(resolvedEntries, resolvedVideo.fileUrl);

          let created: InfluencerTask;
          const submitStartedAt = Date.now();
          const reportRemakeFailed = (err: unknown) => {
            captureProductEvent('action_failed', {
              action: 'remake_submit',
              ...(err instanceof GatewayError ? { status_code: err.status } : {}),
              error_code: classifyTelemetryErrorCategory(err),
              duration_ms: Math.max(0, Date.now() - submitStartedAt),
            });
          };
          try {
            created = await gatewayApi.createVideo(token, {
              request_id: reqId,
              ...baseCreatePayload,
            });
          } catch (submitErr) {
            try {
              const staleImageEntries = resolvedEntries.filter(
                (entry) =>
                  !entry.freshlyUploaded &&
                  !entry.planItem.catalogUses?.length &&
                  entry.resolvedUrl &&
                  isTemporaryGatewayUploadUrl(entry.resolvedUrl) &&
                  entry.planItem.localUri,
              );
              if (isGatewayStaleReferenceImageError(submitErr) && staleImageEntries.length > 0) {
                const healedEntries = await runWithConcurrencyLimit(
                  resolvedEntries,
                  DEFAULT_UPLOAD_CONCURRENCY,
                  async (entry): Promise<ResolvedPlanEntry> => {
                    if (!staleImageEntries.includes(entry) || !entry.planItem.localUri) {
                      return entry;
                    }
                    const uploaded = await uploadLocalOrAssetImageToGateway({
                      token,
                      source: entry.planItem.localUri,
                      tag: entry.planItem.fileName,
                      knownMeta: {
                        bytes: entry.planItem.bytes,
                        mimeType: entry.planItem.mimeType,
                      },
                      scope,
                      forceReupload: true,
                    });
                    if (!uploaded?.url) {
                      throw submitErr;
                    }
                    return {
                      planItem: entry.planItem,
                      resolvedUrl: uploaded.url,
                      resolvedExpiresAt: uploaded.expiresAt,
                      freshlyUploaded: true,
                      ...(entry.planItem.kind === 'identity' && entry.planItem.slot
                        ? {
                            identityCacheUpdate: {
                              slot: entry.planItem.slot,
                              url: uploaded.url,
                              expiresAt: uploaded.expiresAt,
                            },
                          }
                        : entry.planItem.kind === 'style' && entry.planItem.dim
                          ? {
                              styleCustomCacheUpdate: {
                                dim: entry.planItem.dim,
                                localUri: entry.planItem.localUri,
                                url: uploaded.url,
                                expiresAt: uploaded.expiresAt,
                              },
                            }
                          : entry.planItem.kind === 'custom' && !entry.planItem.dim
                            ? {
                                customRefCacheUpdate: {
                                  customId: entry.planItem.customId,
                                  localUri: entry.planItem.localUri,
                                  url: uploaded.url,
                                  expiresAt: uploaded.expiresAt,
                                },
                              }
                            : {}),
                    };
                  },
                );
                resolvedEntries = healedEntries;
                persistResolvedPlanCaches(resolvedEntries);
                baseCreatePayload = assembleVideoPayload(resolvedEntries, resolvedVideo.fileUrl);
                const retryRequestId = createIdempotentRequestId('vid', makeHexToken());
                created = await gatewayApi.createVideo(token, {
                  request_id: retryRequestId,
                  ...baseCreatePayload,
                });
              } else {
                const canSelfHealVideo =
                  isGatewayVideoTimelineOrContainerError(submitErr) &&
                  isVideoNormalizerAvailable() &&
                  !resolvedVideo.normalized;
                if (!canSelfHealVideo) {
                  throw submitErr;
                }
                const sourceLocalUri = shouldCheckLocalVideoForNormalization(resolvedVideo.localUri)
                  ? resolvedVideo.localUri
                  : (
                      await downloadExtractedVideoToCache({
                        downloadUrl: resolvedVideo.fileUrl,
                        container: snapshotRefVideo.container === 'mov' ? 'mov' : 'mp4',
                        cacheKey: 'heal',
                      })
                    ).localUri;
                const healed = await normalizeReferenceVideoForGateway({
                  localUri: sourceLocalUri,
                  fileName: snapshotRefVideo.fileName,
                  mimeType: resolvedVideo.mimeType,
                  bytes: resolvedVideo.bytes,
                  force: true,
                });
                const healedMeta = await resolveLocalFileMeta({
                  uri: healed.uri,
                  knownBytes: healed.bytes,
                  knownMime: healed.mimeType,
                  fallbackMime: 'video/mp4',
                });
                if (healedMeta.bytes <= 0) {
                  throw submitErr;
                }
                const healedFileName = buildSafeVideoUploadFileName(
                  healed.fileName,
                  'mp4',
                  snapshotRefVideo.sourcePlatform,
                );
                const healedUpload = await uploadLocalMediaToGateway({
                  token,
                  localUri: healed.uri,
                  fileName: healedFileName,
                  mimeType: 'video/mp4',
                  fileSize: healedMeta.bytes,
                });
                if (!healedUpload.fileUrl) {
                  throw submitErr;
                }
                const latestAfterHeal = get().refVideo;
                if (
                  isJobActive() &&
                  latestAfterHeal &&
                  latestAfterHeal.uri === snapshotRefVideo.uri
                ) {
                  set({
                    refVideo: {
                      ...latestAfterHeal,
                      uri: healed.uri,
                      container: 'mp4',
                      bytes: healedMeta.bytes,
                      mimeType: 'video/mp4',
                      uploadedGatewayUrl: healedUpload.fileUrl,
                      ...(healedUpload.fileId
                        ? { uploadedGatewayFileId: healedUpload.fileId }
                        : { uploadedGatewayFileId: undefined }),
                      ...(healedUpload.expiresAt !== undefined
                        ? { uploadedGatewayUrlExpiresAt: healedUpload.expiresAt }
                        : { uploadedGatewayUrlExpiresAt: undefined }),
                    },
                  });
                }
                const healCacheKey = buildScopedVideoSourceCacheKey(scope, snapshotRefVideo.uri);
                if (healCacheKey) {
                  localVideoUploadCache.setResolved(healCacheKey, {
                    url: healedUpload.fileUrl,
                    ...(healedUpload.fileId ? { fileId: healedUpload.fileId } : {}),
                    expiresAt: healedUpload.expiresAt,
                  });
                }
                const retryRequestId = createIdempotentRequestId('vid', makeHexToken());
                created = await gatewayApi.createVideo(token, {
                  ...baseCreatePayload,
                  request_id: retryRequestId,
                  video_url: healedUpload.fileUrl,
                });
              }
            } catch (finalErr) {
              reportRemakeFailed(finalErr);
              throw finalErr;
            }
          }

          captureProductEvent('remake_submitted', {
            resolution: targetResolution,
            quality_tier: targetQualityTier ?? 'standard',
            duration_sec: billableDuration,
            ref_source: exploreTemplate
              ? 'template'
              : snapshotSourceImportId
                ? 'link_import'
                : 'local_album',
          });

          return {
            created,
            localMeta: {
              title: cleanTitle,
              cover: localCover,
              ...(exploreTemplate ? { exploreTemplate } : {}),
            },
          };
        },
      },
      activeToken,
    );

    return true;
  },

  async extractVideoFromUrl(rawUrl, opts) {
    set({ extractError: null });
    const silent = opts?.silent ?? false;
    const classified = classifyExtractUrl(rawUrl, {
      locale: getActiveLocaleSnapshot(),
      edition: getAppEdition(),
    });
    if (!classified.ok) {
      const neutralReason =
        classified.code === 'empty'
          ? tActive('store.wb.enterVideoUrl')
          : classified.code === 'photo_post'
            ? tActive('store.wb.photoPostUnsupported')
            : tActive('store.wb.unsupportedLink');
      set({ extractError: neutralReason });
      const rejectCode = mapClassifyErrorToTelemetryCode(classified.code);
      const cleanRejectedUrl = extractReportableRejectedUrl(rawUrl);
      if (rejectCode && cleanRejectedUrl) {
        void reportBlindSpotLinkImport({
          entry_point: 'client_rejected',
          url: cleanRejectedUrl,
          error_code: rejectCode,
        });
      }
      return { ok: false, reason: neutralReason };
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
      const cleanDirectUrl = extractReportableRejectedUrl(classified.url);
      if (cleanDirectUrl) {
        void reportBlindSpotLinkImport({
          entry_point: 'direct_imported',
          url: cleanDirectUrl,
          platform: 'direct',
        }).then((importId) => {
          if (!importId) return;
          const currState = get();
          if (currState.extractedVideo?.id === info.id) {
            set({ extractedVideo: { ...currState.extractedVideo, importId } });
          }
          if (
            currState.refVideo?.sourceUrl === classified.url &&
            !currState.refVideo.sourceImportId
          ) {
            set({ refVideo: { ...currState.refVideo, sourceImportId: importId } });
          }
        });
      }
      if (!silent) {
        useToastStore.getState().show(tActive('store.wb.linkImported'), 'success');
      }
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
      if (!silent) {
        useToastStore.getState().show(tActive('store.wb.linkImported'), 'success');
      }
      return { ok: true, info };
    }

    if (requiresLoginForAction(auth) || !auth.token) {
      auth.openLoginGate('generate');
      return { ok: false, reason: '' };
    }

    set({ extracting: true });
    try {
      const dto = await gatewayApi.extractResearchVideo(
        auth.token,
        {
          url: classified.url,
          quality: opts?.quality ?? 'highest',
        },
        buildLinkImportTelemetryHeaders({
          clientSurface: Platform.OS,
          appVersion: Constants.expoConfig?.version ?? '1.0.0',
        }),
      );
      const info = normalizeGatewayResearchVideo(
        dto,
        getApiBaseUrl(),
        classified.url,
        EXTRACT_COVERS[classified.presetKey],
      );
      set({ extractedVideo: info });
      void auth.refreshProfile();
      if (!silent) {
        useToastStore.getState().show(tActive('store.wb.linkImported'), 'success');
      }
      return { ok: true, info };
    } catch (err) {
      if (isSessionExpiredError(err)) {
        set({ extractError: null });
        await auth.handleSessionExpired();
        return { ok: false, reason: '' };
      }
      if (err instanceof GatewayError && err.isInsufficientCredits) {
        auth.openPaywall(1, async () => {
          if (opts?.onRetryAfterPaywall) {
            await opts.onRetryAfterPaywall();
          } else if (silent) {
            await get().importReferenceLinkToRemake(rawUrl);
          } else {
            await get().extractVideoFromUrl(rawUrl, opts);
          }
        });
        return { ok: false, reason: '' };
      }
      const reason =
        err instanceof GatewayError
          ? formatResearchGatewayError(err, {
              locale: getActiveLocaleSnapshot(),
              edition: getAppEdition(),
            })
          : err instanceof Error && err.message
            ? err.message
            : tActive('store.wb.linkImportFailed');
      set({ extractError: reason });
      if (!silent) {
        useToastStore.getState().show(reason, 'error');
      }
      return { ok: false, reason };
    } finally {
      set({ extracting: false });
    }
  },

  async importReferenceLinkToRemake(rawUrl) {
    const res = await get().extractVideoFromUrl(rawUrl, { silent: true });
    if (!res.ok) {
      return { ok: false, reason: res.reason };
    }
    const handoff = await get().handoffExtractedToRemake({ silent: true });
    set({ extractedVideo: null, extractError: null });
    if (!handoff.ok) {
      return { ok: false, reason: handoff.reason };
    }
    return { ok: true };
  },

  async importStyleReferenceVideoFromLink(rawUrl) {
    const res = await get().extractVideoFromUrl(rawUrl, {
      silent: true,
      onRetryAfterPaywall: async () => undefined,
    });
    set({ extractedVideo: null, extractError: null });
    if (!res.ok) {
      return { ok: false, reason: res.reason };
    }

    const info = res.info;
    const auth = useAuthStore.getState();
    const durationSec = info.durationSec && info.durationSec > 0 ? info.durationSec : 12;

    if (info.isMock || (auth.dataMode === 'mock' && info.platformKey !== 'direct')) {
      return {
        ok: true,
        video: {
          uri: `mock://style-link-${info.platformKey}-${info.id}.mp4`,
          fileName: info.title,
          durationSec,
          cover: info.coverAsset,
          isRealVideo: false,
        },
      };
    }

    if (info.platformKey !== 'direct' && isResearchMediaExpired(info.expiresAt)) {
      return { ok: false, reason: tActive('store.wb.extractLinkExpired') };
    }

    const targetUrl = info.downloadUrl || info.streamUrl;
    if (!targetUrl) {
      return { ok: false, reason: tActive('store.wb.videoUrlUnavailable') };
    }

    const container: 'mp4' | 'mov' =
      info.platformKey === 'direct' && /\.mov(\?|#|$)/i.test(targetUrl) ? 'mov' : 'mp4';

    try {
      const cached = await downloadExtractedVideoToCache({
        downloadUrl: targetUrl,
        expiresAt: info.platformKey === 'direct' ? undefined : info.expiresAt,
        container,
        cacheKey: `style-${info.platformKey}-${info.id}`,
      });
      return {
        ok: true,
        video: {
          uri: cached.localUri,
          fileName: info.title,
          durationSec,
          cover: info.coverUrl ?? info.coverAsset,
          isRealVideo: true,
          ...(Platform.OS !== 'web' && cached.localUri.startsWith('file://')
            ? { tempCacheUri: cached.localUri }
            : {}),
        },
      };
    } catch (err) {
      return {
        ok: false,
        reason: err instanceof Error && err.message ? err.message : tActive('store.wb.prepareRefFailed'),
      };
    }
  },

  async importWorkFromLink(rawUrl) {
    const startScope = getCurrentStorageScope();
    const res = await get().extractVideoFromUrl(rawUrl, {
      silent: true,
      onRetryAfterPaywall: async () => {
        await get().importWorkFromLink(rawUrl);
      },
    });
    if (!res.ok) {
      set({ extractedVideo: null });
      return { ok: false, reason: res.reason };
    }

    const info = res.info;
    const auth = useAuthStore.getState();

    try {
      const taskId = `${LOCAL_WORK_TASK_PREFIX}${makeHexToken()}`;
      let task: InfluencerTask;

      if (info.isMock || (auth.dataMode === 'mock' && info.platformKey !== 'direct')) {
        const presetKey = RESEARCH_PLATFORM_META[info.platformKey].presetKey;
        task = buildLocalImportedWorkTask({
          taskId,
          mediaType: 'video',
          importSource: 'link',
          title: sanitizeImportedWorkTitle(info.title, 'link', 'video', info.platform),
          videoUri: `mock://local-import-${info.platformKey}-${taskId}.mp4`,
          imageUri: info.coverAsset,
          durationSec: info.durationSec ?? undefined,
          width: info.width ?? 1080,
          height: info.height ?? 1920,
          sourceUrl: info.canonicalUrl,
          sourcePlatform: info.platformKey,
          sourceImportId: info.importId,
          platformLabel: info.platform,
          mockCoverKey: presetKey,
        });
      } else {
        if (info.platformKey !== 'direct' && isResearchMediaExpired(info.expiresAt)) {
          return { ok: false, reason: tActive('store.wb.extractLinkExpired') };
        }
        const targetUrl = info.downloadUrl || info.streamUrl;
        if (!targetUrl) {
          return { ok: false, reason: tActive('store.wb.videoUrlUnavailable') };
        }
        const container: 'mp4' | 'mov' =
          info.platformKey === 'direct' && /\.mov(\?|#|$)/i.test(targetUrl) ? 'mov' : 'mp4';

        const cached = await downloadExtractedVideoToCache({
          downloadUrl: targetUrl,
          expiresAt: info.platformKey === 'direct' ? undefined : info.expiresAt,
          container,
          cacheKey: `${info.platformKey}-${info.id}`,
        });

        let persistedVideoUri = cached.localUri;
        try {
          persistedVideoUri = await persistLocalWorkMediaFile({
            taskId,
            sourceUri: cached.localUri,
            mediaType: 'video',
            mimeType: cached.mimeType,
            fileName: `${taskId}.${container}`,
          });
        } finally {
          if (cached.localUri !== persistedVideoUri) {
            cleanupTempLocalFile(cached.localUri);
          }
        }

        const persistedCoverUri = await downloadAndPersistLocalWorkCover({
          taskId,
          coverUrl: info.coverUrl,
          expiresAt: info.platformKey === 'direct' ? undefined : info.expiresAt,
        });

        const resolvedTitle =
          info.platformKey === 'direct'
            ? extractDirectVideoTitleFromUrl(info.canonicalUrl)
            : sanitizeImportedWorkTitle(info.title, 'link', 'video', info.platform);

        task = buildLocalImportedWorkTask({
          taskId,
          mediaType: 'video',
          importSource: 'link',
          title: resolvedTitle,
          videoUri: persistedVideoUri,
          imageUri: persistedCoverUri,
          durationSec: info.durationSec ?? undefined,
          width: info.width,
          height: info.height,
          bytes: cached.bytes > 0 ? cached.bytes : info.fileSizeBytes,
          mimeType: cached.mimeType,
          sourceUrl: info.canonicalUrl,
          sourcePlatform: info.platformKey,
          sourceImportId: info.importId,
          platformLabel: info.platform,
        });
      }

      if (getCurrentStorageScope() !== startScope) {
        deletePersistedLocalWorkFiles(task);
        return { ok: false, reason: tActive('store.wb.accountChangedReimport') };
      }

      bumpSyncTasksEpoch();
      let nextLocalSnapshot: InfluencerTask[] = [];
      set((s) => {
        const nextLocal = [task, ...s.localWorks.filter((w) => w.task_id !== task.task_id)];
        nextLocalSnapshot = nextLocal;
        const nonLocal = s.works.filter((w) => !isLocalImportedTask(w) && !isOptimisticTask(w));
        return {
          localWorks: nextLocal,
          works: mergeWorksWithOptimisticTasks(s.optimisticTasks, nextLocal, nonLocal),
          worksFilter: resolveNextWorksFilterAfterImport(s.worksFilter, [task]),
        };
      });
      void savePersistedLocalWorks(startScope, nextLocalSnapshot);
      return { ok: true, task };
    } catch (err) {
      return {
        ok: false,
        reason: err instanceof Error && err.message ? err.message : tActive('store.wb.linkImportFailed'),
      };
    } finally {
      set({ extractedVideo: null, extractError: null });
    }
  },

  async importWorksFromAlbum(items) {
    if (items.length === 0) {
      return { ok: false, reason: tActive('store.wb.pickMediaToImport') };
    }

    const startScope = getCurrentStorageScope();
    const baseNow = Date.now();
    const createdTasks: InfluencerTask[] = [];

    try {
      const copied = await runWithConcurrencyLimit(items, DEFAULT_UPLOAD_CONCURRENCY, async (item, idx) => {
        const taskId = `${LOCAL_WORK_TASK_PREFIX}${makeHexToken()}`;
        const persistedUri = await persistLocalWorkMediaFile({
          taskId,
          sourceUri: item.uri,
          mediaType: item.mediaType,
          mimeType: item.mimeType,
          fileName: item.fileName,
        });

        return buildLocalImportedWorkTask({
          taskId,
          mediaType: item.mediaType,
          importSource: 'album',
          title: sanitizeImportedWorkTitle(item.fileName, 'album', item.mediaType),
          ...(item.mediaType === 'video'
            ? { videoUri: persistedUri, durationSec: item.durationSec }
            : { imageUri: persistedUri }),
          width: item.width,
          height: item.height,
          bytes: item.bytes > 0 ? item.bytes : undefined,
          mimeType: item.mimeType,
          createdAt: baseNow - idx,
        });
      });
      createdTasks.push(...copied);

      if (getCurrentStorageScope() !== startScope) {
        for (const task of createdTasks) {
          deletePersistedLocalWorkFiles(task);
        }
        return { ok: false, reason: tActive('store.wb.accountChangedReimport') };
      }

      const createdIds = new Set(createdTasks.map((t) => t.task_id));
      bumpSyncTasksEpoch();
      let nextLocalSnapshot: InfluencerTask[] = [];
      set((s) => {
        const nextLocal = [
          ...createdTasks,
          ...s.localWorks.filter((w) => !createdIds.has(w.task_id)),
        ];
        nextLocalSnapshot = nextLocal;
        const nonLocal = s.works.filter((w) => !isLocalImportedTask(w) && !isOptimisticTask(w));
        return {
          localWorks: nextLocal,
          works: mergeWorksWithOptimisticTasks(s.optimisticTasks, nextLocal, nonLocal),
          worksFilter: resolveNextWorksFilterAfterImport(s.worksFilter, createdTasks),
        };
      });
      void savePersistedLocalWorks(startScope, nextLocalSnapshot);
      return { ok: true, tasks: createdTasks };
    } catch (err) {
      for (const task of createdTasks) {
        deletePersistedLocalWorkFiles(task);
      }
      return {
        ok: false,
        reason: err instanceof Error && err.message ? err.message : tActive('store.wb.albumImportFailed'),
      };
    }
  },

  selectExtractedVariant(spec) {
    const curr = get().extractedVideo;
    if (!curr) return;
    const next = applySelectedExtractedVariant(curr, spec);
    if (next === curr) return;
    set({ extractedVideo: next });
  },

  async ensureExtractedVideoCached() {
    const curr = get().extractedVideo;
    if (!curr) {
      throw new Error(tActive('store.wb.importLinkFirst'));
    }
    if (curr.isMock) {
      throw new Error(tActive('store.wb.mockNoVideoFile'));
    }
    const spec = curr.selectedQuality || 'default';
    const existingUri = curr.cachedLocalUris?.[spec];
    const targetUrl = curr.downloadUrl || curr.streamUrl;
    if (!targetUrl) {
      throw new Error(tActive('store.wb.videoUrlUnavailable'));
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

  async handoffExtractedToRemake(opts) {
    const curr = get().extractedVideo;
    const silent = opts?.silent ?? false;
    if (!curr) {
      return { ok: false, reason: tActive('store.wb.importLinkFirst') };
    }
    const auth = useAuthStore.getState();
    const validation = validateExtractedVideoForRemake(
      curr,
      auth.dataMode,
      Date.now(),
      getActiveLocaleSnapshot(),
    );
    if (!validation.ok) {
      if (!silent) {
        useToastStore.getState().show(validation.reason, 'error');
      }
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
        useToastStore.getState().show(tActive('store.wb.trimmed30s'), 'info');
      } else {
        useToastStore.getState().show(tActive('store.wb.videoImported'), 'success');
      }
      return { ok: true };
    }

    try {
      const cached = await get().ensureExtractedVideoCached();
      const latestExtracted = get().extractedVideo;
      const resolvedImportId =
        latestExtracted?.id === curr.id
          ? (latestExtracted.importId ?? curr.importId)
          : curr.importId;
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
          sourceImportId: resolvedImportId,
          sourceKind: 'extract',
        },
      });
      useToastStore.getState().show('已导入参考视频', 'success');
      return { ok: true };
    } catch (err) {
      const reason = err instanceof Error ? err.message : tActive('store.wb.prepareRefFailed');
      if (!silent) {
        useToastStore.getState().show(reason, 'error');
      }
      return { ok: false, reason };
    }
  },

  markExtractedSaved(silent = false) {
    const curr = get().extractedVideo;
    if (!curr) return;
    set({ extractedVideo: { ...curr, savedToAlbum: true } });
    if (!silent) {
      useToastStore.getState().show(tActive('store.wb.savedToAlbum'), 'success');
    }
  },

  clearExtractedVideo() {
    set({ extractedVideo: null, extractError: null });
  },

  clearExtractError() {
    set({ extractError: null });
  },

  };
}
