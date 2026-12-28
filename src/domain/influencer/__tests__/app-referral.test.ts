import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_REFERRAL_MAX_INVITES,
  DEFAULT_REFERRAL_REWARD_CREDITS,
  buildInviteShareContent,
  canShowNewUserBindPrompt,
  extractReferralCodeFromText,
  extractReferralCodeFromUrl,
  formatReferralBindErrorMessage,
  formatReferralStatusLabel,
  formatRemainingBindWindow,
  isValidReferralCode,
  normalizeReferralCode,
  parseReferralOptionsCapability,
} from '../app-referral';

describe('app referral domain rules', () => {
  it('normalizes unambiguous 8-char codes and rejects confusing characters', () => {
    expect(normalizeReferralCode(' star-2345 ')).toBe('STAR2345');
    expect(normalizeReferralCode('ab_cd 2345')).toBe('ABCD2345');
    expect(isValidReferralCode('STAR2345')).toBe(true);

    for (const invalid of ['', 'ABC', 'STAR0123', 'STARI234', 'STARO234', 'STARL234', 'STAR23456']) {
      expect(normalizeReferralCode(invalid)).toBeNull();
    }
  });

  it('extracts referral codes from clipboard copy, landing URLs, and deep links', () => {
    expect(DEFAULT_REFERRAL_REWARD_CREDITS).toBe(50);
    expect(DEFAULT_REFERRAL_MAX_INVITES).toBe(3);

    expect(
      extractReferralCodeFromText('星镜拍邀请码 STAR2345 完成首张定妆双方各得 50 星钻'),
    ).toBe('STAR2345');
    expect(
      extractReferralCodeFromText('打开链接领取星钻 https://xingjingpai.pages.dev/?ref=abcd2345'),
    ).toBe('ABCD2345');
    expect(
      extractReferralCodeFromText('快来试试 https://xingjingpai.pages.dev/?ref=WXYZ6789，首张免费！'),
    ).toBe('WXYZ6789');
    expect(
      extractReferralCodeFromText('https://xingjingpai.pages.dev/?code=EFGH2345 装好自动识别。'),
    ).toBe('EFGH2345');
    expect(extractReferralCodeFromText('WXYZ6789')).toBe('WXYZ6789');
    expect(extractReferralCodeFromText('普通文本没有邀请码')).toBeNull();

    expect(extractReferralCodeFromUrl('xingjingpai://invite?code=star2345')).toBe('STAR2345');
    expect(extractReferralCodeFromUrl('https://xingjingpai.pages.dev/?ref=STAR2345')).toBe(
      'STAR2345',
    );
    expect(
      extractReferralCodeFromUrl('https://app.omnimux.ai/invite?ref=ABCD2345', 'https://app.omnimux.ai'),
    ).toBe('ABCD2345');
    expect(
      extractReferralCodeFromUrl(
        'https://invite.custom.example/?ref=KMNP2345',
        'https://app.omnimux.ai',
        'https://invite.custom.example/',
      ),
    ).toBe('KMNP2345');
    expect(
      extractReferralCodeFromUrl(
        'https://other.custom.example/?ref=KMNP2345',
        'https://app.omnimux.ai',
        'https://invite.custom.example/',
      ),
    ).toBeNull();
    expect(extractReferralCodeFromUrl('https://evil.example/?ref=STAR2345')).toBeNull();
    expect(extractReferralCodeFromUrl('xingjingpai://invite?code=BAD00000')).toBeNull();
  });

  it('builds women-only share copy free of middle dots and star symbols', () => {
    const share = buildInviteShareContent('star2345', 'https://xingjingpai.pages.dev/');
    expect(share.code).toBe('STAR2345');
    expect(share.shareUrl).toBe('https://xingjingpai.pages.dev/?ref=STAR2345');
    expect(share.tokenText).toContain('双方各得 50 星钻');
    expect(share.tokenText).not.toContain('·');
    expect(share.tokenText).not.toContain('✦');
    expect(share.systemMessage).toContain(share.shareUrl);
  });

  it('gates new-user bind prompt strictly on enabled, eligible, non-self, non-dismissed state', () => {
    const eligible = {
      enabled: true,
      my_code: 'MINE2345',
      my_binding: { bound: false, can_bind: true, bind_deadline_at: 9999999999 },
    };
    expect(canShowNewUserBindPrompt(eligible, null, 'FRND2345')).toBe(true);
    expect(canShowNewUserBindPrompt(eligible, 'FRND2345', 'FRND2345')).toBe(false);
    expect(canShowNewUserBindPrompt(eligible, null, 'MINE2345')).toBe(false);
    expect(
      canShowNewUserBindPrompt(
        { ...eligible, my_binding: { bound: true, can_bind: false, bind_deadline_at: 0 } },
        null,
        'FRND2345',
      ),
    ).toBe(false);
    expect(
      canShowNewUserBindPrompt(
        { ...eligible, my_binding: { bound: false, can_bind: false, bind_deadline_at: 0 } },
        null,
        'FRND2345',
      ),
    ).toBe(false);
  });

  it('parses options capability and formats status/error/window labels cleanly', () => {
    expect(parseReferralOptionsCapability(null)).toEqual({ enabled: false });
    expect(parseReferralOptionsCapability({ enabled: false })).toEqual({ enabled: false });
    expect(
      parseReferralOptionsCapability({
        enabled: true,
        inviter_reward_credits: 50,
        invitee_reward_credits: 50,
        max_rewards_per_inviter: 3,
        bind_window_hours: 24,
      }),
    ).toEqual({
      enabled: true,
      inviter_reward_credits: 50,
      invitee_reward_credits: 50,
      max_rewards_per_inviter: 3,
      bind_window_hours: 24,
    });

    expect(formatReferralStatusLabel('pending_activation')).toBe('待完成首张定妆');
    expect(formatReferralStatusLabel('rewarded')).toBe('已到账 50 星钻');
    expect(formatReferralStatusLabel('rejected')).toBe('未满足活动条件');
    expect(formatReferralBindErrorMessage('referral_self_invite')).toBe('不能绑定自己的邀请码');
    expect(formatRemainingBindWindow(1000 + 3600 * 5, 1000)).toBe('剩余 5 小时可补绑');
    expect(formatRemainingBindWindow(1000 + 600, 1000)).toBe('剩余 10 分钟可补绑');
    expect(formatRemainingBindWindow(999, 1000)).toBeNull();
  });
});
