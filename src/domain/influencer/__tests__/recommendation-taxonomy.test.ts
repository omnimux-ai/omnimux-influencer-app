import { describe, expect, it } from 'bun:test';
import {
  ACTION_TYPE_TAGS,
  AESTHETIC_STYLE_TAGS,
  CREATOR_ROLE_OPTIONS,
  HOME_FEED_CATEGORY_ORDER,
  ONBOARDING_ROLE_CARDS,
  ONBOARDING_STYLE_CARDS,
  TEMPLATE_FRAMING_TAGS,
  USE_CASE_TAGS,
  getTemplateFramingLabel,
  isValidActionType,
  isValidAestheticStyle,
  isValidCreatorRole,
  isValidHomeFeedCategory,
  isValidTemplateFraming,
  isValidUseCase,
  normalizeCreatorRole,
  normalizeExploreTags,
  toGatewayCreatorRole,
} from '../recommendation-taxonomy';

describe('recommendation taxonomy', () => {
  it('defines strictly women-only creator roles, categories, and tags without male or pet-standin entries', () => {
    expect(CREATOR_ROLE_OPTIONS).toHaveLength(6);
    expect(HOME_FEED_CATEGORY_ORDER[0]).toBe('recommended');

    const forbidden = /\b(male|men|man|boy|menswear|unisex|pet_only|cat_avatar|dog_avatar)\b/i;
    for (const role of CREATOR_ROLE_OPTIONS) {
      expect(forbidden.test(role.id)).toBe(false);
      expect(isValidCreatorRole(role.id)).toBe(true);
      expect(toGatewayCreatorRole(role.id)).not.toBeNull();
      expect(role.defaultActions.length).toBeGreaterThanOrEqual(1);
    }
    expect(normalizeCreatorRole('live_streamer')).toBe('talent_streamer');
    expect(normalizeCreatorRole('beauty_blogger')).toBe('short_video_creator');
    expect(normalizeCreatorRole('fashion_commerce')).toBe('commerce_streamer');
    expect(normalizeCreatorRole('mcn_operator')).toBe('mcn_operator');
    expect(normalizeCreatorRole('unknown_role')).toBeNull();
    expect(toGatewayCreatorRole('group_streamer')).toBe('live_streamer');
    expect(toGatewayCreatorRole('commerce_streamer')).toBe('fashion_commerce');
    expect(toGatewayCreatorRole('short_video_creator')).toBe('beauty_blogger');
    expect(TEMPLATE_FRAMING_TAGS).toEqual(['closeup', 'half_body', 'full_body']);
    expect(isValidTemplateFraming('half_body')).toBe(true);
    expect(isValidTemplateFraming('aerial')).toBe(false);
    expect(getTemplateFramingLabel('half_body')).toBe('半身坐播');
    for (const cat of HOME_FEED_CATEGORY_ORDER) {
      expect(forbidden.test(cat)).toBe(false);
      expect(isValidHomeFeedCategory(cat)).toBe(true);
    }
    for (const tag of [...ACTION_TYPE_TAGS, ...AESTHETIC_STYLE_TAGS, ...USE_CASE_TAGS]) {
      expect(forbidden.test(tag)).toBe(false);
    }
    expect(isValidActionType('gesture_dance')).toBe(true);
    expect(isValidActionType('unknown_action')).toBe(false);
    expect(isValidAestheticStyle('cool_guofeng')).toBe(true);
    expect(isValidAestheticStyle('male_suit')).toBe(false);
    expect(isValidUseCase('pre_live_warmup')).toBe(true);
    expect(isValidUseCase('invalid_case')).toBe(false);
  });

  it('defines 4 women-only onboarding role cards mapped to valid creator tracks', () => {
    expect(ONBOARDING_ROLE_CARDS).toHaveLength(4);
    const forbidden = /\b(male|men|man|boy|menswear|unisex|pet_only|cat_avatar|dog_avatar)\b/i;
    const ids = new Set<string>();
    for (const card of ONBOARDING_ROLE_CARDS) {
      expect(forbidden.test(card.id)).toBe(false);
      expect(isValidCreatorRole(card.id)).toBe(true);
      expect(toGatewayCreatorRole(card.id)).not.toBeNull();
      expect(card.label).not.toContain('·');
      expect(card.description).not.toContain('·');
      ids.add(card.id);
    }
    expect(ids.size).toBe(4);
  });

  it('defines 6 women-only onboarding style cards mapped to valid template taxonomy enums', () => {
    expect(ONBOARDING_STYLE_CARDS).toHaveLength(6);

    for (const card of ONBOARDING_STYLE_CARDS) {
      expect(card.label).not.toContain('·');
      expect(isValidAestheticStyle(card.aestheticStyle)).toBe(true);
      expect(isValidActionType(card.actionType)).toBe(true);
      expect(isValidHomeFeedCategory(card.category)).toBe(true);
    }
  });

  it('normalizes untrusted explore tag arrays by trimming, lowercasing, deduplicating, filtering unsafe tags, and capping at 24', () => {
    expect(normalizeExploreTags(null)).toEqual([]);
    expect(normalizeExploreTags('kpop')).toEqual([]);
    expect(
      normalizeExploreTags([
        '  Cool_Guofeng ',
        'cool_guofeng',
        'kpop-beat',
        '',
        '   ',
        123,
        'bad tag with space',
        '../traversal',
        'a'.repeat(49),
      ]),
    ).toEqual(['cool_guofeng', 'kpop-beat']);

    const many = Array.from({ length: 40 }, (_, i) => `tag_${i}`);
    expect(normalizeExploreTags(many)).toHaveLength(24);
  });
});
