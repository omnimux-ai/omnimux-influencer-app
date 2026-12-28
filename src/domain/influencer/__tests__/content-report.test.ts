import { describe, expect, it } from 'bun:test';
import {
  buildContentReportPayload,
  CONTENT_REPORT_REASONS,
  MAX_CONTENT_REPORT_NOTE_LENGTH,
} from '../content-report';

describe('content report domain rules', () => {
  it('builds sanitized report payloads and truncates long notes', () => {
    expect(CONTENT_REPORT_REASONS).toEqual([
      'inappropriate_nsfw',
      'unauthorized_likeness',
      'copyright',
      'other',
    ]);
    expect(
      buildContentReportPayload({
        targetType: 'template',
        targetId: '   ',
        reason: 'other',
      }),
    ).toBeNull();

    const longNote = 'x'.repeat(MAX_CONTENT_REPORT_NOTE_LENGTH + 40);
    const payload = buildContentReportPayload({
      targetType: 'work',
      targetId: ' task_123 ',
      reason: 'unauthorized_likeness',
      note: `  ${longNote}  `,
    });
    expect(payload).toEqual({
      target_type: 'work',
      target_id: 'task_123',
      reason: 'unauthorized_likeness',
      note: 'x'.repeat(MAX_CONTENT_REPORT_NOTE_LENGTH),
    });

    expect(
      buildContentReportPayload({
        targetType: 'template',
        targetId: 'tpl_99',
        reason: 'copyright',
        note: '   ',
      }),
    ).toEqual({
      target_type: 'template',
      target_id: 'tpl_99',
      reason: 'copyright',
    });
  });
});
