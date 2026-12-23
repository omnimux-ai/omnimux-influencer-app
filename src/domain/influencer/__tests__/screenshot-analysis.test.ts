import { describe, expect, it } from 'bun:test';
import {
  buildMockScreenshotAnalysis,
  parseScreenshotAnalysisDto,
} from '../screenshot-analysis';
import { CREATOR_ROLE_OPTIONS } from '../recommendation-taxonomy';

describe('screenshot analysis domain contracts', () => {
  it('parses valid DTO payloads, caps inferred styles at 2, and drops unknown or male tags', () => {
    const parsed = parseScreenshotAnalysisDto(
      {
        usable_female_subject: true,
        framing: 'half_body',
        aesthetic_styles: ['pure_desire', 'male_style', 'cool_guofeng', 'kpop_idol'],
        source: 'ai',
      },
      1_800_000_000_000,
    );
    expect(parsed).toEqual({
      usableFemaleSubject: true,
      framing: 'half_body',
      inferredStyleTags: ['pure_desire', 'cool_guofeng'],
      source: 'ai',
      analyzedAt: 1_800_000_000_000,
    });
  });

  it('rejects unusable subjects, malformed objects, and payloads without valid framing or styles', () => {
    expect(parseScreenshotAnalysisDto(null)).toBeNull();
    expect(parseScreenshotAnalysisDto([])).toBeNull();
    expect(
      parseScreenshotAnalysisDto({
        usable_female_subject: false,
        framing: 'half_body',
        aesthetic_styles: ['pure_desire'],
      }),
    ).toBeNull();
    expect(
      parseScreenshotAnalysisDto({
        framing: 'half_body',
        aesthetic_styles: ['pure_desire'],
      }),
    ).toBeNull();
    expect(
      parseScreenshotAnalysisDto({
        usable_female_subject: null,
        framing: 'half_body',
        aesthetic_styles: ['pure_desire'],
      }),
    ).toBeNull();
    expect(
      parseScreenshotAnalysisDto({
        usable_female_subject: 'false',
        framing: 'half_body',
        aesthetic_styles: ['pure_desire'],
      }),
    ).toBeNull();
    expect(
      parseScreenshotAnalysisDto({
        usable_female_subject: true,
        framing: 'aerial_drone',
        aesthetic_styles: ['unknown_tag'],
      }),
    ).toBeNull();
  });

  it('builds deterministic women-only mock results for all 6 creator tracks', () => {
    for (const role of CREATOR_ROLE_OPTIONS) {
      const result = buildMockScreenshotAnalysis(role.id, 1_800_000_000_000);
      expect(result.usableFemaleSubject).toBe(true);
      expect(result.framing).not.toBeNull();
      expect(result.inferredStyleTags.length).toBeGreaterThanOrEqual(1);
      expect(result.inferredStyleTags.length).toBeLessThanOrEqual(2);
    }
  });
});
