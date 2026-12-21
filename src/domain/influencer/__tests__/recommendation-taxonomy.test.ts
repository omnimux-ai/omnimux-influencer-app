import { describe, expect, it } from 'bun:test';
import {
  ACTION_TYPE_TAGS,
  AESTHETIC_STYLE_TAGS,
  CREATOR_ROLE_OPTIONS,
  HOME_FEED_CATEGORY_ORDER,
  ONBOARDING_STYLE_CARDS,
  USE_CASE_TAGS,
  isValidActionType,
  isValidAestheticStyle,
  isValidCreatorRole,
  isValidHomeFeedCategory,
  isValidUseCase,
  normalizeExploreTags,
} from '../recommendation-taxonomy';

describe('recommendation taxonomy', () => {
  it('defines strictly women-only creator roles, categories, and tags without male or pet-standin entries', () => {
    expect(CREATOR_ROLE_OPTIONS).toHaveLength(4);
    expect(HOME_FEED_CATEGORY_ORDER[0]).toBe('recommended');

    const forbidden = /\b(male|men|man|boy|menswear|unisex|pet_only|cat_avatar|dog_avatar)\b/i;
    for (const role of CREATOR_ROLE_OPTIONS) {
      expect(forbidden.test(role.id)).toBe(false);
      expect(isValidCreatorRole(role.id)).toBe(true);
    }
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
