import * as ImagePicker from 'expo-image-picker';
import { useIsFocused, useRouter } from 'expo-router';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react';
import { BackHandler, Platform, View } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { useLikenessConsentGate } from '@/components/ui/LikenessConsentSheet';
import { useActiveTasksPolling } from '@/components/ui/useActiveTasksPolling';
import { useMediaSaveAction } from '@/components/ui/useMediaSaveAction';
import { getApiBaseUrl } from '@/config/env';
import {
  applyCharacterDesignPreset,
  buildCharacterDesignTaskTitle,
  canSubmitCharacterDesign,
  clearCharacterDesignCategory,
  createInitialCharacterDesignState,
  quoteCharacterDesignCredits,
  rollUnlockedCharacterDesign,
  switchCharacterDesignTier,
  toggleCharacterDesignLock,
  toggleCharacterDesignOption,
  type CharacterDesignDraftState,
} from '@/domain/influencer/character-design-state';
import { BUNDLED_CHARACTER_DESIGN_ASSET_KEYS } from '@/assets/character-design-media';
import { scheduleImagePrefetch } from '@/services/media/image-prefetch-scheduler';
import {
  extractCharacterDesignBundledKey,
  getCharacterCategoryLabel,
  getCharacterPresetName,
  getCharacterTierLabel,
  getOrderedCategoriesForCharacterTier,
  type CharacterDesignCategory,
  type CharacterDesignOption,
  type CharacterDesignPreset,
} from '@/domain/influencer/character-design-taxonomy';
import { resolveIdentityStorageScope } from '@/domain/influencer/identity-scope';
import { resolveTaskSaveTarget } from '@/domain/influencer/media-save';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import { isTaskPendingCompletion } from '@/domain/influencer/task-lifecycle';
import type { CharacterTier } from '@/domain/influencer/types';
import { useLocale, useT } from '@/i18n';
import { pickValidatedAlbumImages } from '@/services/api/album-picker';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { useCharacterTaxonomyQuery } from '@/services/api/queries/useCharacterTaxonomyQuery';
import { optimizeLocalImageForUpload } from '@/services/media/image-upload-optimizer';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { CharacterDesignDock } from './CharacterDesignDock';
import { CHARACTER_DESIGN_TIER_TAB_ID } from './CharacterDesignHelpers';
import {
  CharacterDesignSheets,
  type CharacterDesignSheetKind,
} from './CharacterDesignSheets';
import {
  CharacterDesignStage,
  type SelectedTraitEntry,
} from './CharacterDesignStage';
import { characterDesignStyles as styles } from './styles';

export interface CharacterDesignWorkbenchHandle {
  handleHeaderAction: () => void;
  handleBackPress: () => boolean;
}

export interface CharacterDesignWorkbenchProps {
  workbenchRef?: Ref<CharacterDesignWorkbenchHandle>;
  onResultModeChange?: (isResultMode: boolean) => void;
}

export function CharacterDesignWorkbench({
  workbenchRef,
  onResultModeChange,
}: CharacterDesignWorkbenchProps) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const focused = useIsFocused();
  const showToast = useToastStore((s) => s.show);

  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const token = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);
  const storageScope =
    resolveIdentityStorageScope({ dataMode, isGuest, token, accountKey }) ?? 'guest';

  const works = useWorkbenchStore((s) => s.works);
  const pricingConfig = useWorkbenchStore((s) => s.pricingConfig);
  const gatewayCapabilities = useWorkbenchStore((s) => s.gatewayCapabilities);
  const activeTaskId = useWorkbenchStore((s) => s.characterDesignActiveTaskId);
  const setCharacterDesignDraft = useWorkbenchStore((s) => s.setCharacterDesignDraft);
  const setCharacterDesignActiveTaskId = useWorkbenchStore(
    (s) => s.setCharacterDesignActiveTaskId,
  );
  const submitCharacterDesign = useWorkbenchStore((s) => s.submitCharacterDesign);
  const saveTaskAsIdentity = useWorkbenchStore((s) => s.saveTaskAsIdentity);
  const generateMultiViewForTask = useWorkbenchStore((s) => s.generateMultiViewForTask);
  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);
  const refreshLivePricing = useWorkbenchStore((s) => s.refreshLivePricing);

  const { taxonomy } = useCharacterTaxonomyQuery();
  const likenessConsent = useLikenessConsentGate();

  const [draft, setDraft] = useState<CharacterDesignDraftState>(() => {
    const stored = useWorkbenchStore.getState().characterDesignDraft;
    if (stored && stored.scope === storageScope) {
      return stored.data;
    }
    return createInitialCharacterDesignState(taxonomy);
  });
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  const commitDraft = useCallback((next: CharacterDesignDraftState) => {
    draftRef.current = next;
    setDraft(next);
  }, []);
  const [activeCatId, setActiveCatId] = useState<string | null>(
    CHARACTER_DESIGN_TIER_TAB_ID,
  );
  const [previewTarget, setPreviewTarget] = useState<{
    catId: string;
    optId: string;
  } | null>(null);
  const [activeSheet, setActiveSheet] = useState<CharacterDesignSheetKind>(null);
  const [resultView, setResultView] = useState<'single' | 'multiview'>('single');
  const [savedIdentityTaskId, setSavedIdentityTaskId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeTask = useMemo(
    () => (activeTaskId ? works.find((w) => w.task_id === activeTaskId) ?? null : null),
    [activeTaskId, works],
  );
  const isGenerating = Boolean(activeTask && isTaskPendingCompletion(activeTask));
  const isFailed = Boolean(
    activeTask &&
      (activeTask.status === 'failed' || activeTask.status === 'failed_credits'),
  );
  const isResultMode = Boolean(activeTask && activeTask.status === 'succeeded');
  const multiviewRunning = activeTask?.multiview_status === 'running';
  const savedToIdentities = Boolean(
    activeTask && savedIdentityTaskId === activeTask.task_id,
  );

  const saveAction = useMediaSaveAction({
    targetKey: activeTask
      ? `${activeTask.task_id}:${resultView}`
      : null,
  });

  useEffect(() => {
    onResultModeChange?.(isResultMode);
  }, [isResultMode, onResultModeChange]);

  useEffect(() => {
    setCharacterDesignDraft(storageScope, draft);
  }, [draft, setCharacterDesignDraft, storageScope]);

  useEffect(() => {
    if (dataMode === 'live') {
      void refreshLivePricing();
    }
  }, [dataMode, refreshLivePricing]);

  const handleSyncLiveTasks = useCallback(
    (opts?: { fresh?: boolean; staleTimeMs?: number }) =>
      useWorkbenchStore.getState().syncLiveTasks(opts),
    [],
  );

  useActiveTasksPolling({
    enabled: focused && dataMode === 'live' && !isGuest,
    hasActiveTasks: isGenerating || multiviewRunning,
    intervalMs: 2500,
    onSync: handleSyncLiveTasks,
  });

  const orderedCategories = useMemo(
    () => getOrderedCategoriesForCharacterTier(draft.tier, taxonomy),
    [draft.tier, taxonomy],
  );

  const bundledAssetKeySet = useMemo(
    () => new Set(BUNDLED_CHARACTER_DESIGN_ASSET_KEYS),
    [],
  );

  useEffect(() => {
    const activeIdx =
      activeCatId && activeCatId !== CHARACTER_DESIGN_TIER_TAB_ID
        ? orderedCategories.findIndex((c) => c.id === activeCatId)
        : 0;
    const startIdx = Math.max(0, activeIdx);
    const windowCats = orderedCategories.slice(startIdx, startIdx + 3);
    const remoteUrls: string[] = [];
    for (const cat of windowCats) {
      for (const opt of cat.options) {
        if (!opt.imageUrl) continue;
        const key = extractCharacterDesignBundledKey(opt.imageUrl);
        if (!key || !bundledAssetKeySet.has(key)) {
          remoteUrls.push(opt.imageUrl);
        }
      }
    }
    if (remoteUrls.length > 0) {
      scheduleImagePrefetch(remoteUrls, { priority: 'adjacent', limit: 16 });
    }
  }, [activeCatId, bundledAssetKeySet, orderedCategories]);

  const selectedEntries = useMemo<SelectedTraitEntry[]>(() => {
    const entries: SelectedTraitEntry[] = [];
    for (const cat of orderedCategories) {
      const vals = draft.selection[cat.id];
      if (!vals?.length) continue;
      for (const vid of vals) {
        const opt = cat.options.find((o) => o.id === vid);
        if (opt) entries.push({ cat, opt });
      }
    }
    return entries;
  }, [draft.selection, orderedCategories]);

  const previewCategory = useMemo(
    () =>
      previewTarget
        ? orderedCategories.find((c) => c.id === previewTarget.catId) ?? null
        : null,
    [orderedCategories, previewTarget],
  );
  const previewOption = useMemo(
    () =>
      previewCategory && previewTarget
        ? previewCategory.options.find((o) => o.id === previewTarget.optId) ?? null
        : null,
    [previewCategory, previewTarget],
  );

  const quotedCredits = useMemo(
    () => quoteCharacterDesignCredits({ dataMode, pricingConfig }),
    [dataMode, pricingConfig],
  );

  const handleSwitchTier = useCallback(
    (nextTier: CharacterTier) => {
      const { state: next, droppedCount } = switchCharacterDesignTier(
        draftRef.current,
        nextTier,
        taxonomy,
      );
      commitDraft(next);
      if (droppedCount > 0) {
        const tierMeta = taxonomy.tiers.find((item) => item.id === nextTier);
        const tierLabel = tierMeta
          ? getCharacterTierLabel(tierMeta, locale)
          : nextTier;
        showToast(
          t('charDesign.tierSwitchedDropped', {
            tier: tierLabel,
            count: droppedCount,
          }),
          'info',
        );
      }
      setPreviewTarget(null);
      setActiveCatId((curr) => {
        if (!curr || curr === CHARACTER_DESIGN_TIER_TAB_ID) return curr;
        const nextCats = getOrderedCategoriesForCharacterTier(nextTier, taxonomy);
        return nextCats.some((c) => c.id === curr)
          ? curr
          : CHARACTER_DESIGN_TIER_TAB_ID;
      });
    },
    [commitDraft, locale, showToast, t, taxonomy],
  );

  const handleToggleOption = useCallback(
    (cat: CharacterDesignCategory, opt: CharacterDesignOption) => {
      const res = toggleCharacterDesignOption(
        draftRef.current,
        cat.id,
        opt.id,
        taxonomy,
      );
      commitDraft(res.state);
      if (res.replacedOldest) {
        showToast(
          t('charDesign.maxReplaced', {
            label: getCharacterCategoryLabel(cat, locale),
            max: cat.max,
          }),
          'info',
        );
      }
      if (cat.kind === 'media' && opt.imageUrl) {
        setPreviewTarget({ catId: cat.id, optId: opt.id });
      }
    },
    [commitDraft, locale, showToast, t, taxonomy],
  );

  const handleTogglePreviewOption = useCallback(
    (catId: string, optId: string) => {
      const cat = orderedCategories.find((c) => c.id === catId);
      const opt = cat?.options.find((o) => o.id === optId);
      if (!cat || !opt) return;
      handleToggleOption(cat, opt);
    },
    [handleToggleOption, orderedCategories],
  );

  const handleClearCategory = useCallback(
    (catId: string) => {
      commitDraft(clearCharacterDesignCategory(draftRef.current, catId));
      setPreviewTarget((curr) => (curr?.catId === catId ? null : curr));
    },
    [commitDraft],
  );

  const handleToggleLock = useCallback(
    (catId: string) => {
      commitDraft(toggleCharacterDesignLock(draftRef.current, catId));
    },
    [commitDraft],
  );

  const handleRandomize = useCallback(() => {
    const { state: next, changedCategories } = rollUnlockedCharacterDesign(
      draftRef.current,
      taxonomy,
    );
    if (changedCategories === 0) {
      showToast(t('charDesign.allLockedToast'), 'info');
      return;
    }
    commitDraft(next);
    showToast(t('charDesign.rolledToast', { count: changedCategories }), 'info');
    setPreviewTarget(null);
  }, [commitDraft, showToast, t, taxonomy]);

  const handleResetAll = useCallback(() => {
    commitDraft({
      tier: draftRef.current.tier,
      selection: {},
      locks: {},
      refPhoto: null,
    });
    setPreviewTarget(null);
    showToast(t('charDesign.resetToast'), 'info');
  }, [commitDraft, showToast, t]);

  const handleApplyPreset = useCallback(
    (preset: CharacterDesignPreset) => {
      const next = applyCharacterDesignPreset(preset, taxonomy);
      commitDraft(next);
      setPreviewTarget(null);
      setActiveSheet(null);
      setActiveCatId((curr) => {
        if (!curr || curr === CHARACTER_DESIGN_TIER_TAB_ID) return curr;
        const cats = getOrderedCategoriesForCharacterTier(next.tier, taxonomy);
        return cats.some((c) => c.id === curr)
          ? curr
          : CHARACTER_DESIGN_TIER_TAB_ID;
      });
      showToast(
        t('charDesign.presetApplied', {
          name: getCharacterPresetName(preset, locale),
        }),
        'info',
      );
    },
    [commitDraft, locale, showToast, t, taxonomy],
  );

  const handlePickFromAlbum = useCallback(() => {
    likenessConsent.ensureConsent(() => {
      void (async () => {
        const picked = await pickValidatedAlbumImages({ limit: 1 });
        if (picked.status === 'canceled') return;
        if (picked.status === 'error') {
          showToast(picked.reason || t('common.loadFailed'), 'error');
          return;
        }
        const first = picked.images[0];
        if (!first) {
          showToast(picked.firstError || t('common.loadFailed'), 'error');
          return;
        }
        commitDraft({
          ...draftRef.current,
          refPhoto: {
            uri: first.uri,
            meta: { bytes: first.bytes, mimeType: first.mimeType },
          },
        });
        setPreviewTarget(null);
        setActiveSheet(null);
        showToast(t('charDesign.refLoaded'), 'success');
      })();
    });
  }, [commitDraft, likenessConsent, showToast, t]);

  const handleTakePhoto = useCallback(() => {
    likenessConsent.ensureConsent(() => {
      void (async () => {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showToast(t('charDesign.cameraPermissionDenied'), 'error');
          return;
        }
        const res = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.9,
        });
        if (res.canceled || !res.assets?.[0]) return;
        const asset = res.assets[0];
        const meta = await resolveLocalFileMeta({
          uri: asset.uri,
          knownBytes: asset.fileSize,
          knownMime: asset.mimeType,
          fallbackMime: 'image/jpeg',
        });
        const optimized = await optimizeLocalImageForUpload({
          uri: asset.uri,
          bytes: meta.bytes > 0 ? meta.bytes : (asset.fileSize ?? undefined),
          mimeType: meta.mimeType,
          width: asset.width > 0 ? asset.width : undefined,
          height: asset.height > 0 ? asset.height : undefined,
        });
        const effectiveBytes =
          optimized.bytes ?? (meta.bytes > 0 ? meta.bytes : (asset.fileSize ?? 0));
        const validation = validateImageCandidate({
          bytes: effectiveBytes,
          mimeType: optimized.mimeType,
        });
        if (!validation.ok) {
          showToast(validation.reason || t('common.loadFailed'), 'error');
          return;
        }
        commitDraft({
          ...draftRef.current,
          refPhoto: {
            uri: optimized.uri,
            meta: { bytes: effectiveBytes, mimeType: optimized.mimeType },
          },
        });
        setPreviewTarget(null);
        setActiveSheet(null);
        showToast(t('charDesign.refLoaded'), 'success');
      })();
    });
  }, [commitDraft, likenessConsent, showToast, t]);

  const handleLoadSampleRef = useCallback(() => {
    commitDraft({
      ...draftRef.current,
      refPhoto: {
        uri: MEDIA_ASSETS.starmiroModelBase as number,
      },
    });
    setPreviewTarget(null);
    setActiveSheet(null);
    showToast(t('charDesign.sampleRefLoaded'), 'info');
  }, [commitDraft, showToast, t]);

  const handleRemoveRefPhoto = useCallback(() => {
    commitDraft({ ...draftRef.current, refPhoto: null });
    showToast(t('charDesign.refRemoved'), 'info');
  }, [commitDraft, showToast, t]);

  const submitGuardRef = useRef(false);
  const handleConfirmGenerate = useCallback(async () => {
    if (submitGuardRef.current || submitting) return;
    submitGuardRef.current = true;
    setSubmitting(true);
    try {
      const title = buildCharacterDesignTaskTitle(draft, taxonomy, locale);
      const res = await submitCharacterDesign({
        tier: draft.tier,
        selection: draft.selection,
        refPhoto: draft.refPhoto,
        title,
      });
      if (res.ok) {
        setActiveSheet(null);
        setPreviewTarget(null);
        setResultView('single');
        setSavedIdentityTaskId(null);
      }
    } finally {
      submitGuardRef.current = false;
      setSubmitting(false);
    }
  }, [draft, locale, submitCharacterDesign, submitting, taxonomy]);

  const handleBackToEdit = useCallback(() => {
    setCharacterDesignActiveTaskId(null);
    setResultView('single');
  }, [setCharacterDesignActiveTaskId]);

  const handleHeaderAction = useCallback(() => {
    if (isResultMode) {
      handleBackToEdit();
      return;
    }
    if (!canSubmitCharacterDesign(draft, taxonomy)) {
      showToast(t('charDesign.needTraitOrRef'), 'info');
      return;
    }
    setActiveSheet('confirm');
  }, [draft, handleBackToEdit, isResultMode, showToast, t, taxonomy]);

  const handleBackPress = useCallback(() => {
    if (activeSheet) {
      setActiveSheet(null);
      return true;
    }
    if (isResultMode) {
      handleBackToEdit();
      return true;
    }
    if (previewTarget) {
      setPreviewTarget(null);
      return true;
    }
    return false;
  }, [activeSheet, handleBackToEdit, isResultMode, previewTarget]);

  useImperativeHandle(
    workbenchRef,
    () => ({
      handleHeaderAction,
      handleBackPress,
    }),
    [handleBackPress, handleHeaderAction],
  );

  useEffect(() => {
    if (Platform.OS !== 'android' || !focused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBackPress);
    return () => sub.remove();
  }, [focused, handleBackPress]);

  const ensureSavedIdentity = useCallback(() => {
    if (!activeTask) return null;
    const saved = saveTaskAsIdentity(activeTask.task_id);
    if (saved) setSavedIdentityTaskId(activeTask.task_id);
    return saved;
  }, [activeTask, saveTaskAsIdentity]);

  const handleGoRemake = useCallback(() => {
    const saved = ensureSavedIdentity();
    if (saved) {
      prepareRemake({ identityId: saved.id });
    } else {
      prepareRemake();
    }
    router.push('/remake');
  }, [ensureSavedIdentity, prepareRemake, router]);

  const handleGoStyling = useCallback(() => {
    const saved = ensureSavedIdentity();
    if (saved) {
      prepareStudio('prefill', saved.id);
    } else if (activeTask?.image_uri) {
      prepareStudio('fresh', undefined, { uri: activeTask.image_uri });
    } else {
      prepareStudio('fresh');
    }
    router.push('/identity-studio');
  }, [activeTask, ensureSavedIdentity, prepareStudio, router]);

  const handleSavePhoto = useCallback(() => {
    if (!activeTask) return;
    void saveAction.runSave(
      () => resolveTaskSaveTarget(activeTask, resultView === 'multiview'),
      token,
    );
  }, [activeTask, resultView, saveAction, token]);

  const handleGenerateMultiview = useCallback(() => {
    if (!activeTask) return;
    if (dataMode === 'live' && gatewayCapabilities.multiviewAvailable === false) {
      showToast(t('charDesign.multiviewUnavailable'), 'error');
      return;
    }
    void generateMultiViewForTask(activeTask.task_id);
  }, [
    activeTask,
    dataMode,
    gatewayCapabilities.multiviewAvailable,
    generateMultiViewForTask,
    showToast,
    t,
  ]);

  return (
    <View style={styles.root}>
      <CharacterDesignStage
        accent={accent}
        t={t}
        locale={locale}
        apiBaseUrl={getApiBaseUrl()}
        draft={draft}
        taxonomy={taxonomy}
        firstCategoryId={orderedCategories[0]?.id ?? CHARACTER_DESIGN_TIER_TAB_ID}
        selectedEntries={selectedEntries}
        previewTarget={previewTarget}
        previewCategory={previewCategory}
        previewOption={previewOption}
        isResultMode={isResultMode}
        resultView={resultView}
        activeTask={activeTask}
        isGenerating={isGenerating}
        isFailed={isFailed}
        multiviewRunning={multiviewRunning}
        onClosePreview={() => setPreviewTarget(null)}
        onTogglePreviewOption={handleTogglePreviewOption}
        onOpenPhotoSheet={() => setActiveSheet('photo')}
        onRemoveRefPhoto={handleRemoveRefPhoto}
        onRandomize={handleRandomize}
        onOpenPresets={() => setActiveSheet('presets')}
        onResetAll={handleResetAll}
        onJumpCategory={(catId) => {
          setPreviewTarget(null);
          setActiveCatId(catId);
        }}
        onOpenSummary={() => setActiveSheet('summary')}
        onRetryGenerate={() => void handleConfirmGenerate()}
        onBackToEdit={handleBackToEdit}
        onGenerateMultiview={handleGenerateMultiview}
      />

      <CharacterDesignDock
        accent={accent}
        t={t}
        locale={locale}
        taxonomy={taxonomy}
        orderedCategories={orderedCategories}
        draft={draft}
        activeCatId={activeCatId}
        isResultMode={isResultMode}
        resultView={resultView}
        savedToIdentities={savedToIdentities}
        saveLabel={saveAction.label}
        saveBusy={saveAction.busy}
        onSelectCategoryTab={(catId) => {
          setActiveCatId((curr) => (curr === catId ? null : catId));
          if (catId === CHARACTER_DESIGN_TIER_TAB_ID) setPreviewTarget(null);
        }}
        onSwitchTier={handleSwitchTier}
        onToggleOption={handleToggleOption}
        onClearCategory={handleClearCategory}
        onToggleLock={handleToggleLock}
        onChangeResultView={setResultView}
        onSaveToIdentities={() => void ensureSavedIdentity()}
        onGoRemake={handleGoRemake}
        onGoStyling={handleGoStyling}
        onSavePhoto={handleSavePhoto}
      />

      <CharacterDesignSheets
        accent={accent}
        t={t}
        locale={locale}
        dataMode={dataMode}
        taxonomy={taxonomy}
        orderedCategories={orderedCategories}
        draft={draft}
        selectedEntries={selectedEntries}
        activeSheet={activeSheet}
        quotedCredits={quotedCredits}
        submitting={submitting}
        likenessConsentSheet={likenessConsent.sheet}
        onClose={() => setActiveSheet(null)}
        onJumpCategory={(catId) => {
          setPreviewTarget(null);
          setActiveCatId(catId);
        }}
        onToggleLock={handleToggleLock}
        onClearCategory={handleClearCategory}
        onResetAll={handleResetAll}
        onConfirmGenerate={() => void handleConfirmGenerate()}
        onPickFromAlbum={handlePickFromAlbum}
        onTakePhoto={handleTakePhoto}
        onLoadSampleRef={handleLoadSampleRef}
        onRemoveRefPhoto={handleRemoveRefPhoto}
        onApplyPreset={handleApplyPreset}
      />
    </View>
  );
}
