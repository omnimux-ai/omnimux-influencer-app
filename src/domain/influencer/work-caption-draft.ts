import type { AppEdition } from './app-edition';
import { isLiveAccountScope, type IdentityStorageScope } from './identity-scope';

export interface WorkCaptionRequest {
  requestId: string;
  previousRevision?: number;
}

export interface WorkCaptionResult {
  caption: string;
  revision: number;
}

export interface WorkCaptionDraft {
  text: string;
  previousText: string | null;
  revision: number | null;
}

export function getWorkCaptionStorageKey(edition: AppEdition, scope: IdentityStorageScope, taskId: string): string {
  if (
    (edition !== 'cn' && edition !== 'global') ||
    (scope !== 'guest' && scope !== 'mock' && !isLiveAccountScope(scope)) ||
    !/^[a-zA-Z0-9_.:-]{1,128}$/u.test(taskId)
  ) {
    throw new Error('Invalid work caption storage identity');
  }
  return `starmiro-work-caption-v1-${edition}.${scope}.${encodeURIComponent(taskId)}.json`;
}

function isCaptionRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function parseWorkCaptionResult(value: unknown): WorkCaptionResult | null {
  if (!value || typeof value !== 'object' || !('caption' in value) || !('revision' in value)) return null;
  const { caption, revision } = value;
  return typeof caption === 'string' && caption.trim() && isCaptionRevision(revision)
    ? { caption: caption.trim(), revision }
    : null;
}

export function parseStoredWorkCaptionDraft(raw: string): WorkCaptionDraft {
  const value: unknown = JSON.parse(raw);
  if (
    !value ||
    typeof value !== 'object' ||
    !('text' in value) ||
    !('previousText' in value) ||
    !('revision' in value) ||
    typeof value.text !== 'string' ||
    (value.previousText !== null && typeof value.previousText !== 'string') ||
    (value.revision !== null && !isCaptionRevision(value.revision))
  ) {
    throw new Error('Invalid stored work caption');
  }
  return { text: value.text, previousText: value.previousText, revision: value.revision };
}

export type WorkCaptionError = 'unavailable' | 'failed' | 'in_progress' | 'revision_conflict' | 'expired';

type WorkCaptionStatus = 'loading' | 'idle' | 'generating' | 'needs_source' | 'error';

export type WorkCaptionGeneration =
  | WorkCaptionResult
  | { error: WorkCaptionError | 'missing_source'; retrySameRequest?: boolean };

export interface WorkCaptionSnapshot {
  canGenerate: boolean;
  draft: string;
  hasGenerated: boolean;
  hasPrevious: boolean;
  status: WorkCaptionStatus;
  error: WorkCaptionError | null;
  storageError: 'load' | 'save' | null;
}

interface WorkCaptionEditorPorts {
  loadDraft(): Promise<WorkCaptionDraft | null>;
  saveDraft(draft: WorkCaptionDraft): Promise<void>;
  checkAvailability(signal: AbortSignal): Promise<boolean>;
  generate(request: WorkCaptionRequest, signal: AbortSignal): Promise<WorkCaptionGeneration>;
  newRequestId(): string;
  now(): number;
}

const AVAILABILITY_TTL_MS = 30_000;

export const EMPTY_WORK_CAPTION_SNAPSHOT: Readonly<WorkCaptionSnapshot> = {
  canGenerate: false,
  draft: '',
  hasGenerated: false,
  hasPrevious: false,
  status: 'idle',
  error: null,
  storageError: null,
};

export function createWorkCaptionEditor(ports: WorkCaptionEditorPorts) {
  const listeners = new Set<() => void>();
  const controller = new AbortController();
  let snapshot: WorkCaptionSnapshot = { ...EMPTY_WORK_CAPTION_SNAPSHOT, status: 'loading' };
  let draft: WorkCaptionDraft = { text: '', previousText: null, revision: null };
  let loadPending: Promise<void> | null = null;
  let loaded = false;
  let editVersion = 0;
  let saveVersion = 0;
  let saving = false;
  let availabilityPending: Promise<void> | null = null;
  let availabilityVersion = 0;
  let availabilityUntil = 0;
  let requestPending: Promise<void> | null = null;
  let retryRequest: WorkCaptionRequest | null = null;
  let retrySameRequest = false;

  function setSnapshot(next: Partial<WorkCaptionSnapshot>) {
    if (controller.signal.aborted) return;
    snapshot = { ...snapshot, ...next };
    listeners.forEach((listener) => listener());
  }

  function setCurrentDraft(next: WorkCaptionDraft) {
    draft = next;
    setSnapshot({ draft: next.text, hasPrevious: Boolean(next.previousText?.trim()), hasGenerated: next.revision !== null });
  }

  function persist() {
    if (!loaded || snapshot.storageError === 'load' || controller.signal.aborted) return;
    const version = ++saveVersion;
    saving = true;
    void ports.saveDraft(draft).then(
      () => { if (version === saveVersion && snapshot.storageError === 'save') setSnapshot({ storageError: null }); },
      () => { if (version === saveVersion) setSnapshot({ storageError: 'save' }); },
    ).finally(() => { if (version === saveVersion) saving = false; });
  }

  function hydrate(): Promise<void> {
    if (loaded || controller.signal.aborted) return Promise.resolve();
    if (loadPending) return loadPending;
    loadPending = ports.loadDraft().then(
      (stored) => {
        if (controller.signal.aborted) return;
        loaded = true;
        if (snapshot.storageError === 'load') setSnapshot({ storageError: null });
        if (stored) {
          setCurrentDraft(editVersion === 0 ? stored : { ...stored, text: draft.text });
        }
        if (snapshot.status === 'loading') setSnapshot({ status: 'idle' });
        if (editVersion !== 0) persist();
      },
      () => {
        loadPending = null;
        setSnapshot({ storageError: 'load', ...(snapshot.status === 'loading' ? { status: 'idle' } : {}) });
      },
    );
    return loadPending;
  }

  function refreshAvailability(): Promise<void> {
    if (controller.signal.aborted || ports.now() < availabilityUntil) return Promise.resolve();
    if (availabilityPending) return availabilityPending;
    const version = ++availabilityVersion;
    availabilityPending = Promise.resolve().then(() => ports.checkAvailability(controller.signal)).then(
      (canGenerate) => {
        if (controller.signal.aborted || version !== availabilityVersion) return;
        availabilityUntil = ports.now() + AVAILABILITY_TTL_MS;
        setSnapshot({ canGenerate, ...(canGenerate && snapshot.status === 'needs_source' ? { status: 'idle' } : {}) });
      },
      () => {
        if (version === availabilityVersion) setSnapshot({ canGenerate: false });
      },
    ).finally(() => { availabilityPending = null; });
    setSnapshot({ canGenerate: false });
    return availabilityPending;
  }

  function setDraft(text: string) {
    if (controller.signal.aborted || draft.text === text) return;
    editVersion += 1;
    setCurrentDraft({ ...draft, text });
    persist();
  }

  function restorePrevious() {
    if (controller.signal.aborted || !draft.previousText?.trim()) return;
    editVersion += 1;
    setCurrentDraft({ ...draft, text: draft.previousText, previousText: draft.text });
    persist();
  }

  function applyGeneration(result: WorkCaptionGeneration, request: WorkCaptionRequest, startedAtEdit: number) {
    if (controller.signal.aborted) return;
    if ('error' in result) {
      retryRequest = request;
      retrySameRequest = result.retrySameRequest === true;
      if (result.error === 'missing_source') {
        availabilityVersion += 1;
        availabilityUntil = ports.now() + AVAILABILITY_TTL_MS;
        setSnapshot({ status: 'needs_source', canGenerate: false, error: null });
        return;
      }
      setSnapshot({ status: 'error', error: result.error });
      return;
    }

    retryRequest = null;
    const editedDuringGeneration = editVersion !== startedAtEdit;
    const text = editedDuringGeneration ? draft.text : result.caption;
    const alternate = editedDuringGeneration ? result.caption : draft.text;
    setCurrentDraft({
      text,
      previousText: alternate.trim() && alternate !== text ? alternate : draft.previousText,
      revision: result.revision,
    });
    persist();
    setSnapshot({ status: 'idle', error: null });
  }

  function requestGeneration(action: 'generate' | 'replace' | 'retry'): Promise<void> {
    if (requestPending) return requestPending;
    if (
      snapshot.status === 'generating' ||
      !snapshot.canGenerate ||
      controller.signal.aborted ||
      (action === 'retry' && !retryRequest)
    ) return Promise.resolve();

    const startedAtEdit = editVersion;
    const previousError = snapshot.error;
    setSnapshot({ status: 'generating', error: null });
    requestPending = (async () => {
      await hydrate();
      if (controller.signal.aborted) return;
      if (
        !snapshot.canGenerate ||
        (action === 'generate' && draft.revision !== null) ||
        (action === 'replace' && draft.revision === null)
      ) {
        setSnapshot({ status: 'idle' });
        return;
      }
      const request: WorkCaptionRequest = action === 'retry' && retryRequest && retrySameRequest
        ? retryRequest
        : {
          requestId: ports.newRequestId(),
          previousRevision: action === 'replace' || (action === 'retry' && previousError !== 'revision_conflict')
            ? draft.revision ?? undefined
            : undefined,
        };
      try {
        const result = await ports.generate(request, controller.signal);
        applyGeneration(result, request, startedAtEdit);
      } catch {
        applyGeneration({ error: 'unavailable', retrySameRequest: true }, request, startedAtEdit);
      }
    })().finally(() => { requestPending = null; });
    return requestPending;
  }

  return {
    hydrate,
    refreshAvailability,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => snapshot,
    setDraft,
    generate: () => requestGeneration('generate'),
    replace: () => requestGeneration('replace'),
    retry: () => requestGeneration('retry'),
    restorePrevious,
    canEvict: () => listeners.size === 0 && !requestPending && !saving &&
      !snapshot.storageError && snapshot.status !== 'error',
    dispose() {
      controller.abort();
      listeners.clear();
    },
  };
}
