import { resolveLocale, type AppLocale } from '@/domain/i18n';

export type NativeShareAppId = 'wechat' | 'xiaohongshu' | 'douyin' | 'qq' | 'feishu';

export type TemplateShareTargetId = NativeShareAppId | 'system' | 'copy';

export interface NativeShareAppTarget {
  id: NativeShareAppId;
  label: string;
  labelEn: string;
  badgeText: string;
  badgeTextEn: string;
  scheme: string;
  launchUrl: string;
  accessibilityLabel: string;
  accessibilityLabelEn: string;
}

export interface TemplateSharePayload {
  templateId: string;
  title: string;
  shareUrl: string;
  appDeepLink: string;
  clipboardText: string;
  systemShareTitle: string;
  systemShareMessage: string;
}

export const DEFAULT_SHARE_WEB_ORIGIN = 'https://app.omnimux.ai';
export const SHARE_APP_DEEP_LINK_SCHEME = 'xingjingpai:';
export const MAX_SHARE_TEMPLATE_ID_LENGTH = 128;
export const MAX_SHARE_TITLE_LENGTH = 60;
export const SHARE_TEMPLATE_ID_RE = /^[A-Za-z0-9._:-]+$/;

export const NATIVE_SHARE_APP_TARGETS: readonly NativeShareAppTarget[] = [
  {
    id: 'wechat',
    label: '微信',
    labelEn: 'WeChat',
    badgeText: '微',
    badgeTextEn: 'W',
    scheme: 'weixin',
    launchUrl: 'weixin://',
    accessibilityLabel: '打开微信分享链接',
    accessibilityLabelEn: 'Open WeChat to share link',
  },
  {
    id: 'xiaohongshu',
    label: '小红书',
    labelEn: 'RedNote',
    badgeText: '红',
    badgeTextEn: 'R',
    scheme: 'xhsdiscover',
    launchUrl: 'xhsdiscover://',
    accessibilityLabel: '打开小红书分享链接',
    accessibilityLabelEn: 'Open RedNote to share link',
  },
  {
    id: 'douyin',
    label: '抖音',
    labelEn: 'Douyin',
    badgeText: '抖',
    badgeTextEn: 'D',
    scheme: 'snssdk1128',
    launchUrl: 'snssdk1128://',
    accessibilityLabel: '打开抖音分享链接',
    accessibilityLabelEn: 'Open Douyin to share link',
  },
  {
    id: 'qq',
    label: 'QQ',
    labelEn: 'QQ',
    badgeText: 'QQ',
    badgeTextEn: 'QQ',
    scheme: 'mqq',
    launchUrl: 'mqq://',
    accessibilityLabel: '打开 QQ 分享链接',
    accessibilityLabelEn: 'Open QQ to share link',
  },
  {
    id: 'feishu',
    label: '飞书',
    labelEn: 'Feishu',
    badgeText: '飞',
    badgeTextEn: 'F',
    scheme: 'lark',
    launchUrl: 'lark://',
    accessibilityLabel: '打开飞书分享链接',
    accessibilityLabelEn: 'Open Feishu to share link',
  },
] as const;

export function getShareAppTargetDisplay(target: NativeShareAppTarget, locale?: AppLocale) {
  const isEn = resolveLocale(locale) === 'en';
  return {
    label: isEn ? target.labelEn : target.label,
    badgeText: isEn ? target.badgeTextEn : target.badgeText,
    accessibilityLabel: isEn ? target.accessibilityLabelEn : target.accessibilityLabel,
  };
}

export function isValidShareTemplateId(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_SHARE_TEMPLATE_ID_LENGTH) {
    return false;
  }
  if (trimmed.includes('..')) {
    return false;
  }
  return SHARE_TEMPLATE_ID_RE.test(trimmed);
}

export function normalizeShareWebOrigin(webOrigin: string): string | null {
  const trimmed = typeof webOrigin === 'string' ? webOrigin.trim() : '';
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function buildTemplateShareUrl(templateId: string, webOrigin: string): string | null {
  if (!isValidShareTemplateId(templateId)) return null;
  const origin = normalizeShareWebOrigin(webOrigin);
  if (!origin) return null;
  return `${origin}/?template=${encodeURIComponent(templateId.trim())}`;
}

export function buildTemplateAppDeepLink(templateId: string): string | null {
  if (!isValidShareTemplateId(templateId)) return null;
  return `${SHARE_APP_DEEP_LINK_SCHEME}//template?id=${encodeURIComponent(templateId.trim())}`;
}

function sanitizeShareTitle(rawTitle: string): string {
  const cleaned = (typeof rawTitle === 'string' ? rawTitle : '')
    .replace(/[·✦]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= MAX_SHARE_TITLE_LENGTH) {
    return cleaned;
  }
  return cleaned.slice(0, MAX_SHARE_TITLE_LENGTH).trim();
}

export function buildTemplateShareCopy(
  title: string,
  shareUrl: string,
  locale?: AppLocale,
): string {
  const cleanTitle = sanitizeShareTitle(title);
  const cleanUrl = shareUrl.trim();
  if (resolveLocale(locale) === 'en') {
    return cleanTitle
      ? `Starmiro template "${cleanTitle}" ${cleanUrl}`
      : `Starmiro template ${cleanUrl}`;
  }
  return cleanTitle ? `星镜拍爆款模板「${cleanTitle}」 ${cleanUrl}` : `星镜拍爆款模板 ${cleanUrl}`;
}

export function buildTemplateSharePayload(input: {
  id: string;
  title: string;
  webOrigin: string;
  locale?: AppLocale;
}): TemplateSharePayload | null {
  const shareUrl = buildTemplateShareUrl(input.id, input.webOrigin);
  const appDeepLink = buildTemplateAppDeepLink(input.id);
  if (!shareUrl || !appDeepLink) return null;

  const isEn = resolveLocale(input.locale) === 'en';
  const templateId = input.id.trim();
  const cleanTitle = sanitizeShareTitle(input.title);
  const clipboardText = buildTemplateShareCopy(cleanTitle, shareUrl, input.locale);

  return {
    templateId,
    title: cleanTitle,
    shareUrl,
    appDeepLink,
    clipboardText,
    systemShareTitle: isEn
      ? cleanTitle
        ? `Starmiro ${cleanTitle}`
        : 'Starmiro Template'
      : cleanTitle
        ? `星镜拍 ${cleanTitle}`
        : '星镜拍爆款模板',
    systemShareMessage: clipboardText,
  };
}

/**
 * Parses incoming template share deep links and trusted H5 links:
 * - `xingjingpai://template?id=<id>` (or `?template=<id>`)
 * - `xingjingpai://?template=<id>` (or `?template_id=<id>`)
 * - `<allowedWebOrigin>/?template=<id>`
 */
export function parseTemplateShareLink(
  rawUrl: string,
  allowedWebOrigin: string = DEFAULT_SHARE_WEB_ORIGIN,
): { templateId: string } | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return null;
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol === SHARE_APP_DEEP_LINK_SCHEME) {
    const host = parsed.hostname.toLowerCase();
    const segments = parsed.pathname
      .split('/')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s && s !== '--');

    if (host === 'template' || segments[0] === 'template') {
      const candidate =
        parsed.searchParams.get('id') ?? parsed.searchParams.get('template') ?? '';
      return isValidShareTemplateId(candidate) ? { templateId: candidate.trim() } : null;
    }

    if (host === '' && segments.length === 0) {
      const candidate =
        parsed.searchParams.get('template') ?? parsed.searchParams.get('template_id') ?? '';
      return isValidShareTemplateId(candidate) ? { templateId: candidate.trim() } : null;
    }

    return null;
  }

  if (protocol === 'https:') {
    const trustedOrigin = normalizeShareWebOrigin(allowedWebOrigin);
    if (!trustedOrigin || parsed.origin !== trustedOrigin) {
      return null;
    }
    const candidate = parsed.searchParams.get('template') ?? '';
    return isValidShareTemplateId(candidate) ? { templateId: candidate.trim() } : null;
  }

  return null;
}

export function resolveVisibleShareChannels(input: {
  platform: 'ios' | 'android' | 'web';
  canUseWebShare: boolean;
}): {
  appTargets: readonly NativeShareAppTarget[];
  showSystemShare: boolean;
} {
  if (input.platform === 'web') {
    return {
      appTargets: [],
      showSystemShare: input.canUseWebShare,
    };
  }
  return {
    appTargets: NATIVE_SHARE_APP_TARGETS,
    showSystemShare: true,
  };
}

export function formatShareAppUnavailableMessage(appLabel: string, locale?: AppLocale): string {
  if (resolveLocale(locale) === 'en') {
    const cleanLabel = appLabel.trim() || 'that app';
    return `${cleanLabel} is not installed. Link copied so you can paste or use More Apps.`;
  }
  const cleanLabel = appLabel.trim() || '目标应用';
  return `未检测到${cleanLabel}，链接已复制，可直接粘贴或使用更多应用`;
}
