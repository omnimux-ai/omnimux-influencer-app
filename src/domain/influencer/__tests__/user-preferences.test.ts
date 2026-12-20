import { describe, expect, it } from 'bun:test';
import { getUserPreferencesStorageFileName } from '../identity-scope';
import {
  ONBOARDING_SKIP_COOLDOWN_MS,
  createDefaultUserPreferences,
  fromUserPreferencesDto,
  mergeGuestAndAccountPreferences,
  parseStoredUserPreferences,
  rankTemplatesLocallyByPreferences,
  shouldPromptCreatorOnboarding,
  toUserPreferencesDto,
} from '../user-preferences';

describe('user preferences and local ranking rules', () => {
  it('validates user preferences storage file names by scope', () => {
    expect(getUserPreferencesStorageFileName('mock')).toBe('starmiro-user-prefs-v1-mock.json');
    expect(getUserPreferencesStorageFileName('guest')).toBe('starmiro-user-prefs-v1-guest.json');
    expect(getUserPreferencesStorageFileName('user_42')).toBe(
      'starmiro-user-prefs-v1-user_42.json',
    );
    expect(() => getUserPreferencesStorageFileName('bad scope' as 'mock')).toThrow(
      /Invalid user preferences storage scope/,
    );
  });

  it('parses stored preferences defensively and round-trips DTO conversion', () => {
    expect(parseStoredUserPreferences(null)).toBeNull();
    expect(parseStoredUserPreferences('{not-json')).toBeNull();
    expect(parseStoredUserPreferences('[]')).toBeNull();
    expect(
      parseStoredUserPreferences(
        JSON.stringify({
          creatorRole: 'invalid_role',
          styleTags: ['cool_guofeng', 'male_style', 'pure_desire', 'kpop_idol', 'island_sunset'],
          bodyPresetId: 'unknown_body',
          onboardingStatus: 'completed',
          updatedAt: 1_700_000_000_000,
        }),
      ),
    ).toEqual({
      version: 1,
      creatorRole: null,
      styleTags: ['cool_guofeng', 'pure_desire', 'kpop_idol'],
      bodyPresetId: null,
      onboardingStatus: 'completed',
      updatedAt: 1_700_000_000_000,
    });

    const prefs = {
      ...createDefaultUserPreferences(1_700_000_000_000),
      creatorRole: 'live_streamer' as const,
      styleTags: ['pure_desire' as const, 'cool_guofeng' as const],
      bodyPresetId: 'female_168_balanced' as const,
      onboardingStatus: 'completed' as const,
      completedAt: 1_700_000_000_000,
    };
    const dto = toUserPreferencesDto(prefs);
    expect(dto).toEqual({
      creator_role: 'live_streamer',
      style_tags: ['pure_desire', 'cool_guofeng'],
      body_preset_id: 'female_168_balanced',
      onboarding_status: 'completed',
      updated_at: new Date(1_700_000_000_000).toISOString(),
    });
    expect(fromUserPreferencesDto(dto)).toEqual(prefs);
  });

  it('merges guest and account preferences prioritizing finalized and newer records', () => {
    const pendingRemote = createDefaultUserPreferences(2_000);
    const completedLocal = {
      ...createDefaultUserPreferences(1_000),
      creatorRole: 'beauty_blogger' as const,
      styleTags: ['cool_guofeng' as const],
      onboardingStatus: 'completed' as const,
      completedAt: 1_000,
    };
    expect(mergeGuestAndAccountPreferences(completedLocal, pendingRemote)).toEqual(completedLocal);

    const newerRemote = {
      ...completedLocal,
      styleTags: ['kpop_idol' as const],
      updatedAt: 5_000,
    };
    expect(mergeGuestAndAccountPreferences(completedLocal, newerRemote)).toEqual(newerRemote);
  });

  it('gates creator onboarding trigger with 7-day skip cooldown and blocking modals', () => {
    const now = 1_800_000_000_000;
    const base = {
      initialized: true,
      dataMode: 'live' as const,
      isGuest: false,
      hasIdentities: false,
      preferences: null,
      dismissedInSession: false,
      loginGateOpen: false,
      paywallOpen: false,
      nowMs: now,
    };

    expect(shouldPromptCreatorOnboarding(base)).toBe(true);
    expect(shouldPromptCreatorOnboarding({ ...base, initialized: false })).toBe(false);
    expect(shouldPromptCreatorOnboarding({ ...base, isGuest: true })).toBe(false);
    expect(shouldPromptCreatorOnboarding({ ...base, dataMode: 'mock', isGuest: true })).toBe(true);
    expect(shouldPromptCreatorOnboarding({ ...base, hasIdentities: true })).toBe(false);
    expect(shouldPromptCreatorOnboarding({ ...base, dismissedInSession: true })).toBe(false);
    expect(shouldPromptCreatorOnboarding({ ...base, loginGateOpen: true })).toBe(false);
    expect(shouldPromptCreatorOnboarding({ ...base, paywallOpen: true })).toBe(false);

    expect(
      shouldPromptCreatorOnboarding({
        ...base,
        preferences: {
          ...createDefaultUserPreferences(now - 1000),
          onboardingStatus: 'completed',
        },
      }),
    ).toBe(false);

    // Within 7-day cooldown -> suppressed; at exact boundary -> eligible again.
    expect(
      shouldPromptCreatorOnboarding({
        ...base,
        preferences: {
          ...createDefaultUserPreferences(now - ONBOARDING_SKIP_COOLDOWN_MS + 1000),
          onboardingStatus: 'skipped',
          skippedAt: now - ONBOARDING_SKIP_COOLDOWN_MS + 1000,
        },
      }),
    ).toBe(false);
    expect(
      shouldPromptCreatorOnboarding({
        ...base,
        preferences: {
          ...createDefaultUserPreferences(now - ONBOARDING_SKIP_COOLDOWN_MS),
          onboardingStatus: 'skipped',
          skippedAt: now - ONBOARDING_SKIP_COOLDOWN_MS,
        },
      }),
    ).toBe(true);
  });

  it('ranks preferred templates ahead, excludes disliked items, and enforces 4-card diversity window', () => {
    const templates = [
      { id: 'c1', category: 'guofeng', aestheticStyle: 'cool_guofeng', actionType: 'slow_lookback' },
      { id: 'c2', category: 'guofeng', aestheticStyle: 'cool_guofeng', actionType: 'slow_lookback' },
      { id: 'c3', category: 'guofeng', aestheticStyle: 'cool_guofeng', actionType: 'slow_lookback' },
      { id: 'k1', category: 'kpop', aestheticStyle: 'kpop_idol', actionType: 'kpop_beat' },
      { id: 'p1', category: 'gesture', aestheticStyle: 'pure_desire', actionType: 'gesture_dance' },
      { id: 'd1', category: 'jazz', aestheticStyle: 'old_money_gala', actionType: 'jazz_groove' },
    ];

    const ranked = rankTemplatesLocallyByPreferences(templates, {
      preferences: {
        ...createDefaultUserPreferences(1000),
        creatorRole: 'beauty_blogger',
        styleTags: ['cool_guofeng'],
        onboardingStatus: 'completed',
      },
      dislikedTemplateIds: ['d1'],
      sessionSignals: [
        { event_type: 'remake_click', ts_ms: 2000, template_id: 'p1', tags: ['pure_desire'] },
      ],
    });

    expect(ranked.map((t) => t.id)).not.toContain('d1');
    expect(ranked).toHaveLength(5);

    // Every consecutive 4-card window should keep same aestheticStyle <= 2 and same actionType <= 2.
    for (let i = 0; i <= ranked.length - 4; i += 1) {
      const window = ranked.slice(i, i + 4);
      const guofengCount = window.filter((item) => item.aestheticStyle === 'cool_guofeng').length;
      const lookbackCount = window.filter((item) => item.actionType === 'slow_lookback').length;
      expect(guofengCount).toBeLessThanOrEqual(2);
      expect(lookbackCount).toBeLessThanOrEqual(2);
    }

    // Both top-scoring styles should lead the feed.
    expect(ranked.slice(0, 2).map((t) => t.aestheticStyle)).toContain('cool_guofeng');
  });
});
