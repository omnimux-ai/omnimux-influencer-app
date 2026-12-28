import { describe, expect, it } from 'bun:test';
import {
  extractTemplatePlaceholders,
  interpolateTemplate,
  normalizeSystemLocale,
  parseStoredLocalePreference,
  resolveEffectiveLocale,
} from '../locale';

describe('locale domain rules', () => {
  it('normalizes BCP-47 device tags cleanly', () => {
    expect(normalizeSystemLocale('en-US')).toBe('en');
    expect(normalizeSystemLocale('en_GB')).toBe('en');
    expect(normalizeSystemLocale('zh-Hans-CN')).toBe('zh-CN');
    expect(normalizeSystemLocale('zh_CN')).toBe('zh-CN');
    expect(normalizeSystemLocale('zh')).toBe('zh-CN');
    expect(normalizeSystemLocale('fr-FR')).toBeNull();
    expect(normalizeSystemLocale('')).toBeNull();
    expect(normalizeSystemLocale(null)).toBeNull();
  });

  it('locks CN edition to zh-CN and resolves global edition by preference then device then default', () => {
    expect(
      resolveEffectiveLocale({
        edition: 'cn',
        preference: 'en',
        systemLocaleTag: 'en-US',
      }),
    ).toBe('zh-CN');

    expect(
      resolveEffectiveLocale({
        edition: 'global',
        preference: 'system',
        systemLocaleTag: 'en-US',
      }),
    ).toBe('en');

    expect(
      resolveEffectiveLocale({
        edition: 'global',
        preference: 'system',
        systemLocaleTag: 'zh-Hans-CN',
      }),
    ).toBe('zh-CN');

    expect(
      resolveEffectiveLocale({
        edition: 'global',
        preference: 'system',
        systemLocaleTag: 'ja-JP',
      }),
    ).toBe('en');

    expect(
      resolveEffectiveLocale({
        edition: 'global',
        preference: 'zh-CN',
        systemLocaleTag: 'en-US',
      }),
    ).toBe('zh-CN');

    expect(
      resolveEffectiveLocale({
        edition: 'global',
        preference: 'en',
        systemLocaleTag: 'zh-Hans-CN',
      }),
    ).toBe('en');
  });

  it('parses persisted preference JSON defensively', () => {
    expect(parseStoredLocalePreference('{"preference":"en"}')).toBe('en');
    expect(parseStoredLocalePreference('{"preference":"zh-CN"}')).toBe('zh-CN');
    expect(parseStoredLocalePreference('{"preference":"system"}')).toBe('system');
    expect(parseStoredLocalePreference('{"preference":"de"}')).toBe('system');
    expect(parseStoredLocalePreference('not-json')).toBe('system');
    expect(parseStoredLocalePreference(null)).toBe('system');
  });

  it('extracts and interpolates placeholders deterministically', () => {
    expect(extractTemplatePlaceholders('Hello {{name}}, {{count}} left')).toEqual([
      'count',
      'name',
    ]);
    expect(interpolateTemplate('Hello {{name}}, {{count}} left', { name: 'Mia', count: 3 })).toBe(
      'Hello Mia, 3 left',
    );
    expect(interpolateTemplate('Hello {{name}}', {})).toBe('Hello {{name}}');
  });
});
