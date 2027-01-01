import { describe, expect, test } from 'bun:test';
import { EMPTY_WORK_CAPTION_SNAPSHOT as empty } from '../work-caption-draft';
import { openAfterVideoSave, workCaptionPresentation } from '../work-post';

describe('work detail and sharing use the same eligibility decision', () => {
  test('unverified, missing, empty or unusable originals never offer generation or retry', () => {
    for (const status of ['loading', 'needs_source', 'idle', 'error'] as const) {
      expect(workCaptionPresentation({ ...empty, status, draft: '  ' })).toBe('hidden');
    }
    expect(workCaptionPresentation({ ...empty, status: 'loading', canGenerate: true })).toBe('hidden');
  });

  test('only a confirmed source offers a first attempt or a retry', () => {
    const eligible = { ...empty, canGenerate: true };
    expect(workCaptionPresentation(eligible)).toBe('generate');
    expect(workCaptionPresentation({ ...eligible, status: 'generating' })).toBe('pending');
    expect(workCaptionPresentation({ ...eligible, status: 'error' })).toBe('retry');
  });

  test('a draft stays accessible after loss of eligibility, including an intentionally cleared edit', () => {
    expect(workCaptionPresentation({ ...empty, draft: '今天换个心情' })).toBe('edit');
    expect(workCaptionPresentation({ ...empty, status: 'needs_source', hasGenerated: true })).toBe('edit');
  });
});

describe('saving and opening a destination', () => {
  async function run(saved: boolean, delivered: boolean, active: boolean, opened = true) {
    const calls: string[] = [];
    const result = await openAfterVideoSave({
      saved,
      save: async () => { calls.push('save'); return delivered; },
      isCurrent: () => active,
      open: async () => { calls.push('open'); return { opened }; },
    });
    return { result, calls };
  }

  test('no app opens after a failed export or leaving the sheet', async () => {
    expect(await run(false, false, true)).toEqual({ result: 'cancelled', calls: ['save'] });
    expect(await run(false, true, false)).toEqual({ result: 'cancelled', calls: ['save'] });
  });

  test('save first and reuse a completed save, including when the destination is unavailable', async () => {
    expect(await run(false, true, true)).toEqual({ result: 'opened', calls: ['save', 'open'] });
    expect(await run(true, false, true, false)).toEqual({ result: 'unavailable', calls: ['open'] });
  });
});
