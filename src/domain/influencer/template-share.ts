export type NativeShareAppId = 'wechat' | 'xiaohongshu' | 'douyin' | 'qq' | 'feishu';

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

export function buildTemplateShareCopy(title: string, shareUrl: string): string {
  const cleanTitle = sanitizeShareTitle(title);
  const cleanUrl = shareUrl.trim();
  return cleanTitle ? `星镜拍爆款模板「${cleanTitle}」 ${cleanUrl}` : `星镜拍爆款模板 ${cleanUrl}`;
}

export function buildTemplateSharePayload(input: {
  id: string;
  title: string;
  webOrigin: string;
}): TemplateSharePayload | null {
  const shareUrl = buildTemplateShareUrl(input.id, input.webOrigin);
  const appDeepLink = buildTemplateAppDeepLink(input.id);
  if (!shareUrl || !appDeepLink) return null;

  const templateId = input.id.trim();
  const cleanTitle = sanitizeShareTitle(input.title);
  const clipboardText = buildTemplateShareCopy(cleanTitle, shareUrl);

  return {
    templateId,
    title: cleanTitle,
    shareUrl,
    appDeepLink,
    clipboardText,
    systemShareTitle: cleanTitle ? `星镜拍 ${cleanTitle}` : '星镜拍爆款模板',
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

export function formatShareAppUnavailableMessage(appLabel: string): string {
  const cleanLabel = appLabel.trim() || '目标应用';
  return `未检测到${cleanLabel}，链接已复制，可直接粘贴或使用更多应用`;
}
