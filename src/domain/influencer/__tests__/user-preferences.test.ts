import { describe, expect, it } from 'bun:test';
import { getUserPreferencesStorageFileName } from '../identity-scope';
import {
  ONBOARDING_SKIP_COOLDOWN_MS,
  computeOnboardingPriorDecay,
  createDefaultUserPreferences,
  fromUserPreferencesDto,
  mergeGuestAndAccountPreferences,
  parseStoredUserPreferences,
  rankTemplatesLocallyByPreferences,
  selectOnboardingAhaTemplates,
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
      creatorRole: 'chat_beauty_streamer' as const,
      styleTags: ['pure_desire' as const, 'cool_guofeng' as const],
      inferredStyleTags: ['pure_desire' as const],
      detectedFraming: 'half_body' as const,
      bodyPresetId: 'female_168_balanced' as const,
      onboardingStatus: 'completed' as const,
      completedAt: 1_700_000_000_000,
    };
    const dto = toUserPreferencesDto(prefs);
    expect(dto).toEqual({
      creator_role: 'live_streamer',
      creator_track: 'chat_beauty_streamer',
      style_tags: ['pure_desire', 'cool_guofeng'],
      inferred_style_tags: ['pure_desire'],
      detected_framing: 'half_body',
      body_preset_id: 'female_168_balanced',
      onboarding_status: 'completed',
      updated_at: new Date(1_700_000_000_000).toISOString(),
    });
    expect(fromUserPreferencesDto(dto)).toEqual(prefs);
    // Legacy Gateway DTO without creator_track migrates losslessly
    expect(
      fromUserPreferencesDto({
        creator_role: 'fashion_commerce',
        style_tags: [],
        body_preset_id: null,
        onboarding_status: 'completed',
        updated_at: new Date(1_700_000_000_000).toISOString(),
      })?.creatorRole,
    ).toBe('commerce_streamer');
  });

  it('merges guest and account preferences prioritizing finalized and newer records', () => {
    const pendingRemote = createDefaultUserPreferences(2_000);
    const completedLocal = {
      ...createDefaultUserPreferences(1_000),
      creatorRole: 'short_video_creator' as const,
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
        creatorRole: 'short_video_creator',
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

  it('decays onboarding priors smoothly and selects 2 fit + 2 distinct contrast aha templates', () => {
    expect(computeOnboardingPriorDecay(0)).toBe(1);
    expect(computeOnboardingPriorDecay(1)).toBeCloseTo(1 / 1.65, 5);
    expect(computeOnboardingPriorDecay(3)).toBeLessThan(computeOnboardingPriorDecay(1));

    const pool = [
      { id: 't_knit', category: 'gesture', aestheticStyle: 'pure_desire', actionType: 'gesture_dance', framing: 'half_body' as const },
      { id: 't_cafe', category: 'gesture', aestheticStyle: 'french_chic', actionType: 'seated_tease', framing: 'half_body' as const },
      { id: 't_gala', category: 'jazz', aestheticStyle: 'old_money_gala', actionType: 'slow_lookback', framing: 'half_body' as const },
      { id: 't_kpop', category: 'kpop', aestheticStyle: 'kpop_idol', actionType: 'kpop_beat', framing: 'full_body' as const },
      { id: 't_cn', category: 'guofeng', aestheticStyle: 'cool_guofeng', actionType: 'slow_lookback', framing: 'half_body' as const },
    ];
    const picks = selectOnboardingAhaTemplates(pool, {
      preferences: {
        ...createDefaultUserPreferences(1000),
        creatorRole: 'chat_beauty_streamer',
        inferredStyleTags: ['pure_desire'],
        detectedFraming: 'half_body',
        onboardingStatus: 'completed',
      },
    });
    expect(picks).toHaveLength(4);
    expect(picks.filter((p) => p.kind === 'fit').map((p) => p.template.id)).toEqual([
      't_knit',
      't_cafe',
    ]);
    const contrastStyles = picks
      .filter((p) => p.kind === 'contrast')
      .map((p) => p.template.aestheticStyle);
    expect(contrastStyles).toHaveLength(2);
    expect(new Set(contrastStyles).size).toBe(2);
    expect(contrastStyles).not.toContain('pure_desire');
  });

  it('keeps inferredStyleTags separate from styleTags across DTO round-trips and falls back unknown creator_track to creator_role', () => {
    const prefs = {
      ...createDefaultUserPreferences(2000),
      creatorRole: 'chat_beauty_streamer' as const,
      styleTags: [],
      inferredStyleTags: ['pure_desire' as const],
      detectedFraming: 'half_body' as const,
      onboardingStatus: 'completed' as const,
    };
    const dto = toUserPreferencesDto(prefs);
    expect(dto.style_tags).toEqual([]);
    expect(dto.inferred_style_tags).toEqual(['pure_desire']);
    expect(dto.creator_role).toBe('live_streamer');
    expect(dto.creator_track).toBe('chat_beauty_streamer');

    const roundTripped = fromUserPreferencesDto(dto);
    expect(roundTripped?.styleTags).toEqual([]);
    expect(roundTripped?.inferredStyleTags).toEqual(['pure_desire']);
    expect(roundTripped?.detectedFraming).toBe('half_body');

    const fallbackTrack = fromUserPreferencesDto({
      ...dto,
      creator_track: 'future_unknown_track',
      creator_role: 'mcn_operator',
    });
    expect(fallbackTrack?.creatorRole).toBe('mcn_operator');
  });

  it('preserves locally analyzed framing and inferred styles when merging with a newer remote record omitting them', () => {
    const localPrefs = {
      ...createDefaultUserPreferences(1000),
      creatorRole: 'chat_beauty_streamer' as const,
      inferredStyleTags: ['pure_desire' as const],
      detectedFraming: 'half_body' as const,
      onboardingStatus: 'completed' as const,
      updatedAt: 1000,
    };
    const remotePrefs = {
      ...createDefaultUserPreferences(2000),
      creatorRole: 'chat_beauty_streamer' as const,
      onboardingStatus: 'completed' as const,
      updatedAt: 2000,
    };
    const merged = mergeGuestAndAccountPreferences(localPrefs, remotePrefs);
    expect(merged?.updatedAt).toBe(2000);
    expect(merged?.detectedFraming).toBe('half_body');
    expect(merged?.inferredStyleTags).toEqual(['pure_desire']);
  });

  it('labels filler contrast candidates accurately when fewer than two fit candidates exist', () => {
    const pool = [
      { id: 'c1', category: 'jazz', aestheticStyle: 'old_money_gala', actionType: 'slow_lookback', framing: 'half_body' as const },
      { id: 'c2', category: 'jazz', aestheticStyle: 'hk_retro', actionType: 'jazz_groove', framing: 'half_body' as const },
      { id: 'c3', category: 'kpop', aestheticStyle: 'kpop_idol', actionType: 'kpop_beat', framing: 'half_body' as const },
    ];
    const picks = selectOnboardingAhaTemplates(pool, {
      preferences: {
        ...createDefaultUserPreferences(1000),
        creatorRole: 'chat_beauty_streamer',
        inferredStyleTags: ['pure_desire'],
        onboardingStatus: 'completed',
      },
    });
    expect(picks.every((p) => p.kind === 'contrast')).toBe(true);
  });
});
