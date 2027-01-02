import type { AppEdition, AppLocale } from './app-edition';

export const REFERRAL_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export const REFERRAL_CODE_LENGTH = 8;
export const DEFAULT_REFERRAL_REWARD_CREDITS = 50;
export const DEFAULT_REFERRAL_MAX_INVITES = 3;
export const DEFAULT_REFERRAL_BIND_WINDOW_HOURS = 24;

export type AppReferralBindingStatus = 'pending_activation' | 'rewarded' | 'rejected';

export interface AppReferralOptionsCapability {
  enabled: boolean;
  inviter_reward_credits?: number;
  invitee_reward_credits?: number;
  max_rewards_per_inviter?: number;
  bind_window_hours?: number;
}

export interface AppReferralCampaignSummary {
  code: string;
  title: string;
  inviter_reward_credits: number;
  invitee_reward_credits: number;
  max_rewards_per_inviter: number;
  bind_window_hours: number;
  budget_exhausted: boolean;
  ends_at: number;
}

export interface AppReferralStats {
  rewarded_count: number;
  pending_count: number;
  remaining_quota_count: number;
  total_earned_credits: number;
}

export interface AppReferralMyBinding {
  bound: boolean;
  can_bind: boolean;
  bind_deadline_at: number;
  referral_code?: string;
  status?: AppReferralBindingStatus;
  reject_reason?: string;
  reward_credits?: number;
  bound_at?: number;
  rewarded_at?: number;
}

export interface AppReferralRecord {
  id: number;
  invitee_label: string;
  status: AppReferralBindingStatus;
  reject_reason?: string;
  reward_credits: number;
  bound_at: number;
  rewarded_at: number;
}

export interface AppReferralMe {
  enabled: boolean;
  campaign?: AppReferralCampaignSummary;
  my_code?: string;
  share_url?: string;
  share_token_text?: string;
  stats?: AppReferralStats;
  my_binding?: AppReferralMyBinding;
  records?: AppReferralRecord[];
}

export interface AppReferralBindResponse {
  bound: boolean;
  referral_code: string;
  status: AppReferralBindingStatus;
  reject_reason?: string;
  rewarded: boolean;
  reward_credits: number;
  bound_at: number;
  rewarded_at: number;
}

export interface InviteShareContent {
  code: string;
  shareUrl: string;
  tokenText: string;
  systemTitle: string;
  systemMessage: string;
}

const VALID_CODE_RE = new RegExp(`^[${REFERRAL_CODE_ALPHABET}]{${REFERRAL_CODE_LENGTH}}$`);
const TOKEN_CODE_RE = new RegExp(
  `(?:(?:创造她|星镜拍|Starmiro)\\s*邀请码|Starmiro\\s+invite\\s+code)[\\s:：-]*([${REFERRAL_CODE_ALPHABET}]{${REFERRAL_CODE_LENGTH}})(?![A-Z0-9])`,
  'i',
);
const URL_PARAM_RE = /[?&](?:ref|code)=([A-Za-z0-9_-]{8})(?:[&#\s,，。!！?？]|$)/i;

export function isValidReferralCode(raw: string | null | undefined): boolean {
  if (typeof raw !== 'string') return false;
  return VALID_CODE_RE.test(raw);
}

export function normalizeReferralCode(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.toUpperCase().replace(/[\s\-_]+/g, '');
  if (!VALID_CODE_RE.test(cleaned)) return null;
  return cleaned;
}

export function extractReferralCodeFromText(input: string | null | undefined): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  const tokenMatch = trimmed.match(TOKEN_CODE_RE);
  if (tokenMatch?.[1]) {
    const normalized = normalizeReferralCode(tokenMatch[1]);
    if (normalized) return normalized;
  }

  const urlParamMatch = trimmed.match(URL_PARAM_RE);
  if (urlParamMatch?.[1]) {
    const normalized = normalizeReferralCode(urlParamMatch[1]);
    if (normalized) return normalized;
  }

  const direct = normalizeReferralCode(trimmed);
  if (direct) return direct;

  return null;
}

export function extractReferralCodeFromUrl(
  rawUrl: string | null | undefined,
  webOrigin?: string | null,
  landingBaseUrl?: string | null,
  edition?: AppEdition,
): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const protocol = parsed.protocol.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, '');

    const allowCnScheme = edition === undefined || edition === 'cn';
    const allowGlobalScheme = edition === undefined || edition === 'global';
    if (
      ((allowCnScheme && protocol === 'xingjingpai:') ||
        (allowGlobalScheme && protocol === 'starmiro:')) &&
      (host === 'invite' || path === '/invite')
    ) {
      return normalizeReferralCode(
        parsed.searchParams.get('code') ?? parsed.searchParams.get('ref'),
      );
    }

    if (protocol === 'https:' || protocol === 'http:') {
      const normalizedOrigin = webOrigin?.trim().replace(/\/+$/, '').toLowerCase() || '';
      let landingOrigin = '';
      if (landingBaseUrl?.trim()) {
        try {
          landingOrigin = new URL(landingBaseUrl.trim()).origin.toLowerCase();
        } catch {
          landingOrigin = '';
        }
      }
      const isInviteHost =
        (edition !== 'global' && host === 'xingjingpai.pages.dev') ||
        (landingOrigin.length > 0 && parsed.origin.toLowerCase() === landingOrigin) ||
        (normalizedOrigin.length > 0 && parsed.origin.toLowerCase() === normalizedOrigin);
      if (isInviteHost && (path === '' || path === '/invite')) {
        return normalizeReferralCode(
          parsed.searchParams.get('ref') ?? parsed.searchParams.get('code'),
        );
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function buildInviteShareContent(
  code: string,
  landingBaseUrl: string,
  rewardCredits = DEFAULT_REFERRAL_REWARD_CREDITS,
  locale: AppLocale = 'zh-CN',
  edition: AppEdition = 'cn',
): InviteShareContent {
  const normalizedCode = normalizeReferralCode(code) ?? code.trim().toUpperCase();
  const isGlobal = edition === 'global';
  const defaultBase = isGlobal ? 'https://starmiro.omnimux.ai' : 'https://xingjingpai.pages.dev';
  const cleanBase = (landingBaseUrl.trim() || defaultBase).replace(/\/+$/, '');
  const shareUrl = `${cleanBase}/?ref=${encodeURIComponent(normalizedCode)}`;
  const roundedCredits = Math.max(0, Math.round(rewardCredits));
  const tokenText =
    locale === 'en'
      ? `One photo to remake viral videos. Get ${roundedCredits} Gems to try it free with Starmiro invite code: ${normalizedCode}`
      : isGlobal
        ? `一张照片，就能复刻爆款视频，填码领 ${roundedCredits} 星钻免费体验。Starmiro 邀请码：${normalizedCode}`
        : `一张照片，就能复刻爆款视频，填码领 ${roundedCredits} 星钻免费体验。创造她邀请码：${normalizedCode}`;
  const systemTitle =
    locale === 'en'
      ? 'Invite Friends to Starmiro'
      : isGlobal
        ? 'Starmiro 邀请好友得星钻'
        : '创造她邀请好友得星钻';
  return {
    code: normalizedCode,
    shareUrl,
    tokenText,
    systemTitle,
    systemMessage: `${tokenText} ${shareUrl}`,
  };
}

const CJK_TEXT_RE = /[\u4e00-\u9fff]/;

function isTrustedInviteShareUrl(rawUrl: string | undefined, edition: AppEdition): boolean {
  if (!rawUrl?.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    if (edition === 'global' && parsed.hostname.toLowerCase() === 'xingjingpai.pages.dev') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function resolveLocalizedInviteShare(params: {
  summary: Pick<AppReferralMe, 'share_url' | 'share_token_text'> | null | undefined;
  fallback: InviteShareContent | null;
  locale: AppLocale;
  edition: AppEdition;
}): { shareUrl: string; shareTokenText: string } {
  const { summary, fallback, locale, edition } = params;
  const rawUrl = summary?.share_url?.trim() ?? '';
  const shareUrl = isTrustedInviteShareUrl(rawUrl, edition)
    ? rawUrl
    : (fallback?.shareUrl ?? '');

  const rawToken = summary?.share_token_text?.trim() ?? '';
  const hasBadLocaleOrBrand =
    (locale === 'en' && CJK_TEXT_RE.test(rawToken)) ||
    rawToken.includes('星镜拍') ||
    (edition === 'global' && rawToken.includes('创造她'));
  const shareTokenText =
    rawToken && !hasBadLocaleOrBrand ? rawToken : (fallback?.tokenText ?? '');

  return { shareUrl, shareTokenText };
}

export function parseReferralOptionsCapability(raw: unknown): AppReferralOptionsCapability {
  if (!raw || typeof raw !== 'object') {
    return { enabled: false };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.enabled !== true) {
    return { enabled: false };
  }
  return {
    enabled: true,
    ...(typeof obj.inviter_reward_credits === 'number' &&
    Number.isFinite(obj.inviter_reward_credits)
      ? { inviter_reward_credits: obj.inviter_reward_credits }
      : {}),
    ...(typeof obj.invitee_reward_credits === 'number' &&
    Number.isFinite(obj.invitee_reward_credits)
      ? { invitee_reward_credits: obj.invitee_reward_credits }
      : {}),
    ...(typeof obj.max_rewards_per_inviter === 'number' &&
    Number.isFinite(obj.max_rewards_per_inviter)
      ? { max_rewards_per_inviter: obj.max_rewards_per_inviter }
      : {}),
    ...(typeof obj.bind_window_hours === 'number' && Number.isFinite(obj.bind_window_hours)
      ? { bind_window_hours: obj.bind_window_hours }
      : {}),
  };
}

export function canShowNewUserBindPrompt(
  referralMe: AppReferralMe | null | undefined,
  dismissedCode: string | null | undefined,
  candidateCode: string | null | undefined,
): boolean {
  const normalized = normalizeReferralCode(candidateCode);
  if (!normalized || !referralMe?.enabled || !referralMe.my_binding) {
    return false;
  }
  if (referralMe.my_binding.bound || !referralMe.my_binding.can_bind) {
    return false;
  }
  if (referralMe.my_code && normalizeReferralCode(referralMe.my_code) === normalized) {
    return false;
  }
  if (dismissedCode && normalizeReferralCode(dismissedCode) === normalized) {
    return false;
  }
  return true;
}

export function formatReferralStatusLabel(
  status: AppReferralBindingStatus | undefined,
  rewardCredits = DEFAULT_REFERRAL_REWARD_CREDITS,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale === 'en') {
    switch (status) {
      case 'rewarded':
        return `${Math.max(0, Math.round(rewardCredits))} Gems added`;
      case 'rejected':
        return 'Not eligible';
      case 'pending_activation':
      default:
        return 'Awaiting first look';
    }
  }
  switch (status) {
    case 'rewarded':
      return `已到账 ${Math.max(0, Math.round(rewardCredits))} 星钻`;
    case 'rejected':
      return '未满足活动条件';
    case 'pending_activation':
    default:
      return '待完成首张定妆';
  }
}

export function formatReferralBindErrorMessage(
  code: string | undefined,
  fallback?: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale === 'en') {
    switch (code) {
      case 'referral_code_invalid':
        return 'Enter a valid 8-character invite code';
      case 'referral_code_not_found':
        return 'Invite code not found. Please check and retry.';
      case 'referral_self_invite':
        return 'You cannot use your own invite code';
      case 'referral_mutual_invite':
        return 'Mutual invite codes are not allowed';
      case 'referral_already_bound':
        return 'An invite code is already applied to this account';
      case 'referral_bind_window_expired':
        return 'The new-user window to apply an invite code has expired';
      case 'referral_identity_reused':
        return 'This identity has already joined the campaign';
      case 'referral_device_abuse':
        return 'This device is not eligible for referral rewards';
      case 'referral_disabled':
      case 'referral_campaign_inactive':
        return 'Referral program is not open right now';
      case 'http_429':
        return 'Too many attempts. Please try again later.';
      default:
        return fallback?.trim() || 'Could not apply invite code. Please try again.';
    }
  }
  switch (code) {
    case 'referral_code_invalid':
      return '请输入正确的 8 位邀请码';
    case 'referral_code_not_found':
      return '未找到该邀请码，请核对后重试';
    case 'referral_self_invite':
      return '不能绑定自己的邀请码';
    case 'referral_mutual_invite':
      return '不支持好友之间互相绑定邀请码';
    case 'referral_already_bound':
      return '当前账号已绑定过邀请码';
    case 'referral_bind_window_expired':
      return '已超过新用户补绑时间，无法再绑定邀请码';
    case 'referral_identity_reused':
      return '该身份已参与过本期邀请活动';
    case 'referral_device_abuse':
      return '当前设备暂不符合邀请奖励条件';
    case 'referral_disabled':
    case 'referral_campaign_inactive':
      return '邀请活动暂未开启';
    case 'http_429':
      return '操作过于频繁，请稍后再试';
    default:
      return fallback?.trim() || '绑定邀请码失败，请稍后重试';
  }
}

export function formatRemainingBindWindow(
  bindDeadlineAt: number,
  nowSec = Math.floor(Date.now() / 1000),
  locale: AppLocale = 'zh-CN',
): string | null {
  if (!Number.isFinite(bindDeadlineAt) || bindDeadlineAt <= nowSec) {
    return null;
  }
  const diff = Math.floor(bindDeadlineAt - nowSec);
  const hours = Math.floor(diff / 3600);
  const minutes = Math.floor((diff % 3600) / 60);
  if (locale === 'en') {
    if (hours >= 1) {
      return `${hours}h left`;
    }
    return `${Math.max(minutes, 1)}m left`;
  }
  if (hours >= 1) {
    return `剩余 ${hours} 小时可补绑`;
  }
  return `剩余 ${Math.max(minutes, 1)} 分钟可补绑`;
}
