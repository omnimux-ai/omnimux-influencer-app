import type { AppEdition, AppLocale } from './app-edition';

export type NativeShareAppId =
  | 'wechat'
  | 'xiaohongshu'
  | 'douyin'
  | 'qq'
  | 'feishu'
  | 'tiktok'
  | 'instagram'
  | 'whatsapp'
  | 'x';

export type TemplateShareTargetId = NativeShareAppId | 'system' | 'copy';

export interface NativeShareAppTarget {
  id: NativeShareAppId;
  label: string;
  badgeText: string;
  scheme: string;
  launchUrl: string;
  accessibilityLabel: string;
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
export const GLOBAL_SHARE_APP_DEEP_LINK_SCHEME = 'starmiro:';
export const MAX_SHARE_TEMPLATE_ID_LENGTH = 128;
export const MAX_SHARE_TITLE_LENGTH = 60;
export const SHARE_TEMPLATE_ID_RE = /^[A-Za-z0-9._:-]+$/;

export const NATIVE_SHARE_APP_TARGETS: readonly NativeShareAppTarget[] = [
  {
    id: 'wechat',
    label: '微信',
    badgeText: '微',
    scheme: 'weixin',
    launchUrl: 'weixin://',
    accessibilityLabel: '打开微信分享链接',
  },
  {
    id: 'xiaohongshu',
    label: '小红书',
    badgeText: '红',
    scheme: 'xhsdiscover',
    launchUrl: 'xhsdiscover://',
    accessibilityLabel: '打开小红书分享链接',
  },
  {
    id: 'douyin',
    label: '抖音',
    badgeText: '抖',
    scheme: 'snssdk1128',
    launchUrl: 'snssdk1128://',
    accessibilityLabel: '打开抖音分享链接',
  },
  {
    id: 'qq',
    label: 'QQ',
    badgeText: 'QQ',
    scheme: 'mqq',
    launchUrl: 'mqq://',
    accessibilityLabel: '打开 QQ 分享链接',
  },
  {
    id: 'feishu',
    label: '飞书',
    badgeText: '飞',
    scheme: 'lark',
    launchUrl: 'lark://',
    accessibilityLabel: '打开飞书分享链接',
  },
] as const;

export const GLOBAL_SHARE_APP_TARGETS: readonly NativeShareAppTarget[] = [
  {
    id: 'tiktok',
    label: 'TikTok',
    badgeText: 'TT',
    scheme: 'tiktok',
    launchUrl: 'tiktok://',
    accessibilityLabel: 'Open TikTok to share link',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    badgeText: 'IG',
    scheme: 'instagram',
    launchUrl: 'instagram://',
    accessibilityLabel: 'Open Instagram to share link',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    badgeText: 'WA',
    scheme: 'whatsapp',
    launchUrl: 'whatsapp://',
    accessibilityLabel: 'Open WhatsApp to share link',
  },
  {
    id: 'x',
    label: 'X',
    badgeText: 'X',
    scheme: 'twitter',
    launchUrl: 'twitter://',
    accessibilityLabel: 'Open X to share link',
  },
] as const;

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

export function buildTemplateAppDeepLink(
  templateId: string,
  scheme: string = SHARE_APP_DEEP_LINK_SCHEME,
): string | null {
  if (!isValidShareTemplateId(templateId)) return null;
  const cleanScheme = scheme.trim().toLowerCase().replace(/:+$/, '');
  if (!cleanScheme) return null;
  return `${cleanScheme}://template?id=${encodeURIComponent(templateId.trim())}`;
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
  locale: AppLocale = 'zh-CN',
  edition: AppEdition = 'cn',
): string {
  const cleanTitle = sanitizeShareTitle(title);
  const cleanUrl = shareUrl.trim();
  if (locale === 'en') {
    return cleanTitle
      ? `Check out "${cleanTitle}" on Starmiro ${cleanUrl}`
      : `Check out this template on Starmiro ${cleanUrl}`;
  }
  const brand = edition === 'global' ? 'Starmiro' : '创造她';
  const sep = edition === 'global' ? ' ' : '';
  return cleanTitle
    ? `${brand}${sep}爆款模板「${cleanTitle}」 ${cleanUrl}`
    : `${brand}${sep}爆款模板 ${cleanUrl}`;
}

export function buildTemplateSharePayload(input: {
  id: string;
  title: string;
  webOrigin: string;
  deepLinkScheme?: string;
  locale?: AppLocale;
  edition?: AppEdition;
}): TemplateSharePayload | null {
  const shareUrl = buildTemplateShareUrl(input.id, input.webOrigin);
  const appDeepLink = buildTemplateAppDeepLink(input.id, input.deepLinkScheme);
  if (!shareUrl || !appDeepLink) return null;

  const locale = input.locale ?? 'zh-CN';
  const resolvedEdition: AppEdition =
    input.edition ??
    (input.deepLinkScheme?.trim().toLowerCase().replace(/:+$/, '') === 'starmiro'
      ? 'global'
      : 'cn');
  const templateId = input.id.trim();
  const cleanTitle = sanitizeShareTitle(input.title);
  const clipboardText = buildTemplateShareCopy(cleanTitle, shareUrl, locale, resolvedEdition);
  const zhBrand = resolvedEdition === 'global' ? 'Starmiro' : '创造她';
  const zhSep = resolvedEdition === 'global' ? ' ' : '';

  return {
    templateId,
    title: cleanTitle,
    shareUrl,
    appDeepLink,
    clipboardText,
    systemShareTitle:
      locale === 'en'
        ? cleanTitle
          ? `Starmiro ${cleanTitle}`
          : 'Starmiro Template'
        : cleanTitle
          ? `${zhBrand} ${cleanTitle}`
          : `${zhBrand}${zhSep}爆款模板`,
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
  if (
    protocol === SHARE_APP_DEEP_LINK_SCHEME ||
    protocol === GLOBAL_SHARE_APP_DEEP_LINK_SCHEME
  ) {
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
  edition?: AppEdition;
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
    appTargets: input.edition === 'global' ? GLOBAL_SHARE_APP_TARGETS : NATIVE_SHARE_APP_TARGETS,
    showSystemShare: true,
  };
}

export function formatShareAppUnavailableMessage(
  appLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale === 'en') {
    const cleanLabel = appLabel.trim() || 'that app';
    return `${cleanLabel} is not installed. Link copied, paste it anywhere or use Share.`;
  }
  const cleanLabel = appLabel.trim() || '目标应用';
  return `未检测到${cleanLabel}，链接已复制，可直接粘贴或使用更多应用`;
}
