export type ContentReportReason =
  | 'inappropriate_nsfw'
  | 'unauthorized_likeness'
  | 'copyright'
  | 'other';

export type ContentReportTargetType = 'template' | 'work';

export const CONTENT_REPORT_REASONS: readonly ContentReportReason[] = [
  'inappropriate_nsfw',
  'unauthorized_likeness',
  'copyright',
  'other',
];

export const MAX_CONTENT_REPORT_NOTE_LENGTH = 300;

export interface ContentReportPayload {
  target_type: ContentReportTargetType;
  target_id: string;
  reason: ContentReportReason;
  note?: string;
}

export function buildContentReportPayload(input: {
  targetType: ContentReportTargetType;
  targetId: string;
  reason: ContentReportReason;
  note?: string;
}): ContentReportPayload | null {
  const cleanId = input.targetId.trim();
  if (!cleanId) {
    return null;
  }
  const cleanNote = (input.note ?? '').trim().slice(0, MAX_CONTENT_REPORT_NOTE_LENGTH);
  return {
    target_type: input.targetType,
    target_id: cleanId,
    reason: input.reason,
    ...(cleanNote ? { note: cleanNote } : {}),
  };
}
