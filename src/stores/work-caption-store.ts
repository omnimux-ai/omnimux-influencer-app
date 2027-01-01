import { useEffect, useMemo, useSyncExternalStore } from 'react';
import * as Crypto from 'expo-crypto';
import { getAppEdition } from '@/config/env';
import type { AppEdition } from '@/domain/influencer/app-edition';
import { isLiveAccountScope, resolveIdentityStorageScope, type IdentityStorageScope } from '@/domain/influencer/identity-scope';
import { isLocalImportedTask } from '@/domain/influencer/local-works';
import type { InfluencerTask } from '@/domain/influencer/types';
import { buildWorkCaptions, canWriteWorkCaption } from '@/domain/influencer/work-caption';
import { captionSourceTemplate, matchCaptionCategory } from '@/domain/influencer/work-caption-match';
import {
  createWorkCaptionEditor,
  EMPTY_WORK_CAPTION_SNAPSHOT,
  getWorkCaptionStorageKey,
  type WorkCaptionGeneration,
} from '@/domain/influencer/work-caption-draft';
import { gatewayApi, GatewayError } from '@/services/api/gateway-client';
import { HERO_TEMPLATES, VIDEO_REF_TEMPLATES } from '@/services/api/starmiro-catalog';
import { loadWorkCaptionDraft, saveWorkCaptionDraft } from '@/services/storage/work-caption-storage';
import { useAuthStore } from './auth-store';
import { useWorkbenchStore } from './workbench-store';

type CaptionEditor = ReturnType<typeof createWorkCaptionEditor>;

const editors = new Map<string, CaptionEditor>();
const MAX_RECENT_EDITORS = 16;

function pruneInactiveEditors() {
  for (const [key, editor] of editors) {
    if (editors.size <= MAX_RECENT_EDITORS) return;
    if (!editor.canEvict()) continue;
    editors.delete(key);
    editor.dispose();
  }
}
const MOCK_TEMPLATE_IDS = new Set([...VIDEO_REF_TEMPLATES, ...HERO_TEMPLATES].map((template) => template.id));
const readEmpty = () => EMPTY_WORK_CAPTION_SNAPSHOT;
const subscribeEmpty = () => () => undefined;
const noAction = () => undefined;
const noAsyncAction = () => Promise.resolve();

useAuthStore.subscribe((next, previous) => {
  if (
    next.dataMode === previous.dataMode &&
    next.token === previous.token &&
    next.accountKey === previous.accountKey &&
    next.isGuest === previous.isGuest
  ) return;

  for (const editor of editors.values()) editor.dispose();
  editors.clear();
});

function mockCaptionVariants(task: InfluencerTask) {
  const works = useWorkbenchStore.getState().works;
  const current = works.find((work) => work.task_id === task.task_id) ?? task;
  const source = captionSourceTemplate(current, works);
  if (!source || !MOCK_TEMPLATE_IDS.has(source.id)) return [];
  const category = matchCaptionCategory(current, works);
  return category ? buildWorkCaptions(category, source.title, 'douyin', current.task_id) : [];
}

function classifyGenerationError(error: unknown): WorkCaptionGeneration {
  if (!(error instanceof GatewayError)) return { error: 'unavailable', retrySameRequest: true };
  switch (error.code) {
    case 'caption_source_missing': return { error: 'missing_source' };
    case 'caption_generation_failed': return { error: 'failed' };
    case 'caption_revision_conflict': return { error: 'revision_conflict' };
    case 'caption_in_progress': return { error: 'in_progress', retrySameRequest: true };
    case 'caption_request_expired': return { error: 'expired' };
    default: return { error: 'unavailable', retrySameRequest: true };
  }
}

function getEditor(edition: AppEdition, scope: IdentityStorageScope, task: InfluencerTask, token: string | null): CaptionEditor | null {
  let key: string;
  try {
    key = getWorkCaptionStorageKey(edition, scope, task.task_id);
  } catch {
    return null;
  }
  const existing = editors.get(key);
  if (existing) return existing;
  const isLocal = isLocalImportedTask(task);
  const editor = createWorkCaptionEditor({
    loadDraft: () => loadWorkCaptionDraft(edition, scope, task.task_id),
    saveDraft: (draft) => saveWorkCaptionDraft(edition, scope, task.task_id, draft),
    async checkAvailability(signal) {
      if (isLocal) return false;
      if (scope === 'mock') return mockCaptionVariants(task).length > 0;
      return isLiveAccountScope(scope) && token
        ? gatewayApi.getWorkCaptionAvailability(token, task.task_id, signal)
        : false;
    },
    async generate(request, signal) {
      if (isLocal) return { error: 'missing_source' };
      if (scope === 'mock') {
        const variants = mockCaptionVariants(task);
        if (!variants.length) return { error: 'missing_source' };
        const revision = (request.previousRevision ?? 0) + 1;
        return { caption: variants[(revision - 1) % variants.length].body, revision };
      }
      if (!isLiveAccountScope(scope) || !token) return { error: 'unavailable' };
      try {
        return await gatewayApi.generateWorkCaption(token, task.task_id, request, signal);
      } catch (error) {
        return classifyGenerationError(error);
      }
    },
    newRequestId: () => Crypto.randomUUID(),
    now: Date.now,
  });
  editors.set(key, editor);
  return editor;
}

export function useWorkCaption(task: InfluencerTask | null) {
  const edition = getAppEdition();
  const dataMode = useAuthStore((state) => state.dataMode);
  const isGuest = useAuthStore((state) => state.isGuest);
  const accountKey = useAuthStore((state) => state.accountKey);
  const token = useAuthStore((state) => state.token);
  const scope = resolveIdentityStorageScope({ dataMode, isGuest, token, accountKey });
  const editor = useMemo(() => {
    if (!task || !scope || !canWriteWorkCaption(edition, task)) return null;
    if (scope === 'guest' && !isLocalImportedTask(task)) return null;
    return getEditor(edition, scope, task, token);
  }, [edition, scope, task, token]);

  const snapshot = useSyncExternalStore(
    editor?.subscribe ?? subscribeEmpty,
    editor?.getSnapshot ?? readEmpty,
    readEmpty,
  );
  useEffect(() => {
    if (!editor) return;
    pruneInactiveEditors();
    void editor.hydrate();
    void editor.refreshAvailability();
  }, [editor]);

  return {
    ...snapshot,
    eligible: editor !== null,
    setDraft: editor?.setDraft ?? noAction,
    generate: editor?.generate ?? noAsyncAction,
    retry: editor?.retry ?? noAsyncAction,
    replace: editor?.replace ?? noAsyncAction,
    restorePrevious: editor?.restorePrevious ?? noAction,
  };
}
