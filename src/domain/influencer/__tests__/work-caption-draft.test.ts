import { describe, expect, test } from 'bun:test';
import { gatewayApi } from '@/services/api/gateway-client';
import {
  createWorkCaptionEditor,
  getWorkCaptionStorageKey,
  parseStoredWorkCaptionDraft,
  type WorkCaptionDraft,
  type WorkCaptionGeneration,
  type WorkCaptionRequest,
} from '../work-caption-draft';

type EditorPorts = Parameters<typeof createWorkCaptionEditor>[0];

function setupEditor(overrides: Partial<EditorPorts> = {}) {
  let stored: WorkCaptionDraft | null = null;
  let clock = 100_000;
  let nextId = 0;
  const requests: WorkCaptionRequest[] = [];
  const writes: WorkCaptionDraft[] = [];
  const editor = createWorkCaptionEditor({
    loadDraft: async () => stored,
    saveDraft: async (draft) => { stored = { ...draft }; writes.push(stored); },
    checkAvailability: async () => true,
    generate: async (request, signal) => {
      requests.push(request);
      if (overrides.generate) return overrides.generate(request, signal);
      const revision = (request.previousRevision ?? 0) + 1;
      return { caption: `draft ${revision}`, revision };
    },
    newRequestId: () => `caption-${++nextId}`,
    now: () => clock,
    ...Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== 'generate')),
  });
  return { editor, requests, writes, advance: (ms: number) => { clock += ms; } };
}

describe('work caption editor', () => {
  test('checks availability once across simultaneous opens and refreshes after its short cache', async () => {
    let checks = 0;
    const fixture = setupEditor({
      checkAvailability: async () => ++checks === 1,
    });
    const { editor, requests } = fixture;
    expect(editor.getSnapshot().canGenerate).toBe(false);
    await editor.generate();
    expect(requests).toHaveLength(0);
    await Promise.all([editor.hydrate(), editor.refreshAvailability(), editor.refreshAvailability()]);
    expect(checks).toBe(1);
    expect(editor.getSnapshot().canGenerate).toBe(true);
    expect(requests).toHaveLength(0);
    await editor.refreshAvailability();
    expect(checks).toBe(1);

    editor.setDraft('manually edited');
    fixture.advance(30_001);
    const refresh = editor.refreshAvailability();
    expect(editor.getSnapshot().canGenerate).toBe(false);
    await refresh;
    expect(checks).toBe(2);
    expect(editor.getSnapshot()).toMatchObject({ canGenerate: false, draft: 'manually edited' });
  });

  test('failed availability is retryable on reopen and preserves a loaded draft', async () => {
    let checks = 0;
    const { editor, requests } = setupEditor({
      loadDraft: async () => ({ text: 'saved caption', previousText: null, revision: 1 }),
      checkAvailability: async () => {
        if (++checks === 1) throw new Error('fixture offline');
        return true;
      },
    });
    await Promise.all([editor.hydrate(), editor.refreshAvailability()]);
    expect(editor.getSnapshot()).toMatchObject({ canGenerate: false, draft: 'saved caption' });
    await editor.refreshAvailability();
    expect(editor.getSnapshot().canGenerate).toBe(true);
    expect(requests).toHaveLength(0);
  });

  test('a transient read failure clears on a successful retry and the draft can be saved again', async () => {
    let tries = 0;
    const { editor, writes } = setupEditor({
      loadDraft: async () => {
        if (++tries === 1) throw new Error('temporary read error');
        return null;
      },
    });
    await editor.hydrate();
    expect(editor.getSnapshot().storageError).toBe('load');
    await editor.hydrate();
    expect(editor.getSnapshot().storageError).toBeNull();
    editor.setDraft('舞步刚好跟上了');
    expect(writes.at(-1)?.text).toBe('舞步刚好跟上了');
  });

  test('an active editor and a pending generation survive eviction', async () => {
    const { editor } = setupEditor();
    const unsubscribe = editor.subscribe(() => {});
    await Promise.all([editor.hydrate(), editor.refreshAvailability()]);
    expect(editor.canEvict()).toBe(false);
    unsubscribe();
    expect(editor.canEvict()).toBe(true);
    const pending = editor.generate();
    expect(editor.canEvict()).toBe(false);
    await pending;
    expect(editor.canEvict()).toBe(true);
  });

  test('writes edits and restores the previous caption without undoing the server revision', async () => {
    const { editor, requests, writes } = setupEditor();
    await Promise.all([editor.hydrate(), editor.refreshAvailability()]);
    await editor.generate();
    editor.setDraft('my edited first draft');
    await editor.replace();
    expect(editor.getSnapshot()).toMatchObject({ draft: 'draft 2', hasPrevious: true, hasGenerated: true });
    editor.restorePrevious();
    expect(editor.getSnapshot().draft).toBe('my edited first draft');
    expect(writes.at(-1)).toEqual({ text: 'my edited first draft', previousText: 'draft 2', revision: 2 });
    await editor.replace();
    expect(editor.getSnapshot().draft).toBe('draft 3');
    expect(requests.map((request) => request.previousRevision)).toEqual([undefined, 1, 2]);
  });

  test('deduplicates taps and retains text edited while a response is pending', async () => {
    const response = Promise.withResolvers<WorkCaptionGeneration>();
    const started = Promise.withResolvers<void>();
    const { editor, requests, writes } = setupEditor({
      generate: () => { started.resolve(); return response.promise; },
    });
    await editor.refreshAvailability();
    const first = editor.generate();
    const second = editor.generate();
    await started.promise;
    editor.setDraft('words I wrote myself');
    response.resolve({ caption: 'generated alternative', revision: 1 });
    await Promise.all([first, second]);
    expect(requests).toHaveLength(1);
    expect(editor.getSnapshot()).toMatchObject({ draft: 'words I wrote myself', hasPrevious: true, hasGenerated: true });
    expect(writes.at(-1)).toEqual({ text: 'words I wrote myself', previousText: 'generated alternative', revision: 1 });
  });

  test('ignores repeated taps from a synchronous store subscriber', async () => {
    const { editor, requests } = setupEditor();
    await editor.refreshAvailability();
    const unsubscribe = editor.subscribe(() => {
      if (editor.getSnapshot().status === 'generating') void editor.generate();
    });
    try {
      await editor.generate();
      expect(requests).toHaveLength(1);
    } finally {
      unsubscribe();
    }
  });

  test('keeps the draft after a failed swap and uses a new ID on deliberate retry', async () => {
    let count = 0;
    const { editor, requests } = setupEditor({
      loadDraft: async () => ({ text: 'keep edited caption', previousText: null, revision: 1 }),
      generate: async () => ++count === 1
        ? { error: 'failed' }
        : { caption: 'new version', revision: 2 },
    });
    await Promise.all([editor.hydrate(), editor.refreshAvailability()]);
    await editor.replace();
    expect(editor.getSnapshot()).toMatchObject({ status: 'error', error: 'failed', draft: 'keep edited caption' });
    await editor.retry();
    expect(requests).toEqual([
      { requestId: 'caption-1', previousRevision: 1 },
      { requestId: 'caption-2', previousRevision: 1 },
    ]);
    expect(editor.getSnapshot().draft).toBe('new version');
  });

  test('retains the request ID after an uncertain transport error', async () => {
    let count = 0;
    const { editor, requests } = setupEditor({
      generate: async () => ++count === 1
        ? { error: 'unavailable', retrySameRequest: true }
        : { caption: 'the first caption', revision: 1 },
    });
    await editor.refreshAvailability();
    await editor.generate();
    await editor.retry();
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual(requests[0]);
    expect(editor.getSnapshot().draft).toBe('the first caption');
  });

  test('closes generation after the source disappears and retains editable text', async () => {
    const { editor, requests } = setupEditor({
      generate: async () => ({ error: 'missing_source' }),
    });
    await editor.refreshAvailability();
    editor.setDraft('manual caption');
    await editor.generate();
    await editor.retry();
    expect(requests).toHaveLength(1);
    expect(editor.getSnapshot()).toMatchObject({ status: 'needs_source', canGenerate: false, draft: 'manual caption' });
  });

  test('does not save a late response when the account editor is disposed', async () => {
    const started = Promise.withResolvers<AbortSignal>();
    const response = Promise.withResolvers<WorkCaptionGeneration>();
    const { editor, writes } = setupEditor({
      generate: (_, signal) => { started.resolve(signal); return response.promise; },
    });
    await editor.refreshAvailability();
    const pending = editor.generate();
    const signal = await started.promise;
    editor.dispose();
    expect(signal.aborted).toBe(true);
    response.resolve({ caption: 'stale account caption', revision: 1 });
    await pending;
    expect(writes).toHaveLength(0);
  });

  test('keeps separate draft data for each work and storage identity', () => {
    const first = getWorkCaptionStorageKey('cn', 'user_a-b', 'task_c');
    const otherTask = getWorkCaptionStorageKey('cn', 'user_a-b', 'task_d');
    const otherAccount = getWorkCaptionStorageKey('cn', 'user_a', 'b-task_c');
    const otherEdition = getWorkCaptionStorageKey('global', 'user_a-b', 'task_c');
    expect(new Set([first, otherTask, otherAccount, otherEdition]).size).toBe(4);
    expect(() => getWorkCaptionStorageKey('cn', 'guest', '../escape')).toThrow();
    expect(parseStoredWorkCaptionDraft('{"text":"own body","previousText":"previous","revision":3}'))
      .toEqual({ text: 'own body', previousText: 'previous', revision: 3 });
    expect(() => parseStoredWorkCaptionDraft('{"text":"bad revision","previousText":null,"revision":"3"}')).toThrow();
  });
});

test('gateway caption calls keep the availability read and explicit generation separate', async () => {
  const original = globalThis.fetch;
  const received: { path: string; method: string; body: string | null }[] = [];
  globalThis.fetch = (async (url, init) => {
    const method = init?.method ?? 'GET';
    received.push({
      path: new URL(String(url)).pathname,
      method,
      body: typeof init?.body === 'string' ? init.body : null,
    });
    return Response.json(
      { success: true, data: method === 'GET' ? { can_generate: true } : { caption: 'ready text', revision: 2 } },
    );
  }) as typeof fetch;
  try {
    expect(await gatewayApi.getWorkCaptionAvailability('test-token', 'task_demo')).toBe(true);
    expect(await gatewayApi.generateWorkCaption('test-token', 'task_demo', { requestId: 'caption-1', previousRevision: 1 }))
      .toEqual({ caption: 'ready text', revision: 2 });
    expect(received).toEqual([
      { path: '/api/influencer/v1/tasks/task_demo/caption', method: 'GET', body: null },
      { path: '/api/influencer/v1/tasks/task_demo/caption', method: 'POST',
        body: '{"request_id":"caption-1","previous_revision":1}' },
    ]);
  } finally {
    globalThis.fetch = original;
  }
});
