import type { WorkCaptionSnapshot } from './work-caption-draft';
import { NATIVE_SHARE_APP_TARGETS } from './template-share';

export const WORK_SHARE_TARGETS = (['douyin', 'xiaohongshu', 'wechat'] as const).map((id) => {
  const target = NATIVE_SHARE_APP_TARGETS.find((entry) => entry.id === id);
  if (!target) throw new Error('Missing work sharing target: ' + id);
  return { ...target, id };
});
export type WorkShareTarget = (typeof WORK_SHARE_TARGETS)[number];

export function workCaptionPresentation(input: Pick<
  WorkCaptionSnapshot, 'draft' | 'canGenerate' | 'status' | 'hasGenerated'
>) {
  if (input.draft.trim() || input.hasGenerated) return 'edit';
  if (input.status === 'generating') return 'pending';
  if (!input.canGenerate || input.status === 'loading' || input.status === 'needs_source') {
    return 'hidden';
  }
  return input.status === 'error' ? 'retry' : 'generate';
}

// Opening another app is a separate action from exporting to Photos. A sheet
// closed while the export is in progress must never launch that app later.
export async function openAfterVideoSave(options: {
  saved: boolean;
  save: () => Promise<boolean>;
  isCurrent: () => boolean;
  open: () => Promise<{ opened: boolean }>;
}): Promise<'cancelled' | 'opened' | 'unavailable'> {
  if (!options.saved && !(await options.save())) return 'cancelled';
  if (!options.isCurrent()) return 'cancelled';
  return (await options.open()).opened ? 'opened' : 'unavailable';
}
