import { describe, expect, it } from 'bun:test';
import {
  LIKENESS_CONSENT_VERSION,
  parseStoredLikenessConsent,
  shouldRequireLikenessConsentPrompt,
} from '../likeness-consent';

describe('likeness consent domain rules', () => {
  it('requires one-time adult photo consent only on global edition until accepted', () => {
    expect(
      shouldRequireLikenessConsentPrompt({
        edition: 'cn',
        consent: { accepted: false, version: 0 },
      }),
    ).toBe(false);

    expect(
      shouldRequireLikenessConsentPrompt({
        edition: 'global',
        consent: null,
      }),
    ).toBe(true);

    expect(
      shouldRequireLikenessConsentPrompt({
        edition: 'global',
        consent: { accepted: true, version: LIKENESS_CONSENT_VERSION },
      }),
    ).toBe(false);
  });

  it('parses persisted likeness consent safely', () => {
    expect(parseStoredLikenessConsent('{"accepted":true,"version":1,"acceptedAt":123}')).toEqual({
      accepted: true,
      version: 1,
      acceptedAt: 123,
    });
    expect(parseStoredLikenessConsent('invalid')).toEqual({ accepted: false, version: 0 });
    expect(parseStoredLikenessConsent(null)).toEqual({ accepted: false, version: 0 });
  });
});
