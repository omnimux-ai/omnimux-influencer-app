import { getActiveLocale, resolveLocale, type AppLocale } from '@/domain/i18n';
import { validateVideoCandidate } from './media-validation';
import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS } from './pricing';
import type {
  ExtractedVideoInfo,
  ExtractedVideoVariant,
  ExtractSourceKind,
  ResearchVideoPlatform,
} from './types';

export const MAX_EXTRACTED_VIDEO_BYTES = 200 * 1024 * 1024;
export const MAX_RESEARCH_URL_LENGTH = 2048;
export const RESEARCH_MEDIA_PATH = '/api/research/v1/media';

export type ExtractPresetCoverKey = 'kpop' | 'knit' | 'beach' | 'gala';

export const SUPPORTED_RESEARCH_PLATFORMS: readonly ResearchVideoPlatform[] = [
  'douyin',
  'wechat_channels',
  'xiaohongshu',
  'kuaishou',
  'tiktok',
  'bilibili',
  'instagram',
  'x',
];

export const RESEARCH_PLATFORM_META: Record<
  ExtractSourceKind,
  {
    label: string;
    presetKey: ExtractPresetCoverKey;
    mockTitle: string;
    mockDurationSec: number;
  }
> = {
  douyin: {
    label: '抖音',
    presetKey: 'kpop',
    mockTitle: '热点女团卡点参考视频',
    mockDurationSec: 12,
  },
  wechat_channels: {
    label: '视频号',
    presetKey: 'gala',
    mockTitle: '视频号热门穿搭参考',
    mockDurationSec: 14,
  },
  xiaohongshu: {
    label: '小红书',
    presetKey: 'knit',
    mockTitle: '纯欲居家穿搭同款',
    mockDurationSec: 10,
  },
  kuaishou: {
    label: '快手',
    presetKey: 'beach',
    mockTitle: '落日海岛吊带漫步',
    mockDurationSec: 12,
  },
  tiktok: {
    label: 'TikTok',
    presetKey: 'kpop',
    mockTitle: 'TikTok 热门卡点参考',
    mockDurationSec: 12,
  },
  bilibili: {
    label: 'B站',
    presetKey: 'gala',
    mockTitle: 'B站热门舞蹈参考',
    mockDurationSec: 15,
  },
  instagram: {
    label: 'Instagram',
    presetKey: 'beach',
    mockTitle: 'Reels 氛围感穿搭参考',
    mockDurationSec: 12,
  },
  x: {
    label: 'X',
    presetKey: 'knit',
    mockTitle: 'X 热门短视频参考',
    mockDurationSec: 10,
  },
  direct: {
    label: '直链',
    presetKey: 'gala',
    mockTitle: '直链原片视频',
    mockDurationSec: 12,
  },
};

const RESEARCH_PLATFORM_LABELS_EN: Record<ExtractSourceKind, string> = {
  douyin: 'Douyin',
  wechat_channels: 'Channels',
  xiaohongshu: 'RedNote',
  kuaishou: 'Kuaishou',
  tiktok: 'TikTok',
  bilibili: 'Bilibili',
  instagram: 'Instagram',
  x: 'X',
  direct: 'Direct Link',
};

const RESEARCH_PLATFORM_MOCK_TITLES_EN: Record<ExtractSourceKind, string> = {
  douyin: 'Trending Girl-Group Beat Ref',
  wechat_channels: 'Channels Outfit Reference',
  xiaohongshu: 'Soft Knit Home Styling Ref',
  kuaishou: 'Sunset Coast Slip Walk',
  tiktok: 'TikTok Trending Beat Ref',
  bilibili: 'Bilibili Dance Reference',
  instagram: 'Reels Mood Outfit Ref',
  x: 'X Short Video Reference',
  direct: 'Direct Video Clip',
};

export function getResearchPlatformLabel(platform: ExtractSourceKind, locale?: AppLocale): string {
  return resolveLocale(locale) === 'en'
    ? RESEARCH_PLATFORM_LABELS_EN[platform]
    : RESEARCH_PLATFORM_META[platform].label;
}

export function getResearchPlatformMockTitle(platform: ExtractSourceKind, locale?: AppLocale): string {
  return resolveLocale(locale) === 'en'
    ? RESEARCH_PLATFORM_MOCK_TITLES_EN[platform]
    : RESEARCH_PLATFORM_META[platform].mockTitle;
}

export interface ResearchVideoVariantDto {
  spec: string;
  width?: number | null;
  height?: number | null;
  codec?: string | null;
  bitrate_kbps?: number | null;
  file_size_bytes?: number | null;
  stream_url: string;
  download_url: string;
}

export interface ResearchVideoGatewayDto {
  platform: string;
  id: string;
  url: string;
  title?: string | null;
  description?: string | null;
  author_handle?: string | null;
  author_name?: string | null;
  published_at?: string | null;
  duration_sec?: number | null;
  cover_url?: string | null;
  selected_quality?: string | null;
  width?: number | null;
  height?: number | null;
  codec?: string | null;
  bitrate_kbps?: number | null;
  file_size_bytes?: number | null;
  stream_url?: string | null;
  download_url?: string | null;
  expires_at?: string | null;
  variants?: ResearchVideoVariantDto[] | null;
  warnings?: string[] | null;
  cost_usd?: number | null;
  import_id?: string | null;
}

export type ClassifyExtractResult =
  | {
      ok: true;
      kind: 'platform';
      platform: ResearchVideoPlatform;
      label: string;
      url: string;
      presetKey: ExtractPresetCoverKey;
      videoId?: string;
      isShort?: boolean;
    }
  | {
      ok: true;
      kind: 'direct';
      platform: 'direct';
      label: string;
      url: string;
      container: 'mp4' | 'mov';
      presetKey: ExtractPresetCoverKey;
    }
  | {
      ok: false;
      code: 'empty' | 'invalid_url' | 'photo_post' | 'unsupported_platform';
      reason: string;
    };

const URL_IN_SHARE_TEXT_RE = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/i;
const TRAILING_PUNCT_RE = /[.,!?;:'"\]}]+$/;

const TIKTOK_POST_PATH_RE = /^\/@[^/]+\/(video|photo)\/(\d{8,24})\/?$/;
const TIKTOK_BARE_VIDEO_RE = /^\/(?:video|v)\/(\d{8,24})\/?$/;
const DOUYIN_VIDEO_PATH_RE = /^\/(?:video|note|share\/video|share\/note)\/(\d{8,24})(?:\/|$)/;
const DOUYIN_SHORT_PATH_RE = /^\/[A-Za-z0-9_-]{4,32}\/?$/;
const DOUYIN_ID_RE = /^\d{8,24}$/;
const WECHAT_SPH_PATH_RE = /^\/sph\/([A-Za-z0-9_-]{4,64})\/?$/;
const XHS_EXPLORE_PATH_RE = /^\/(?:explore|discovery\/item)\/([0-9A-Za-z]{16,32})(?:\/|$)/;
const XHS_PROFILE_PATH_RE = /^\/user\/profile\/[^/]+\/([0-9A-Za-z]{16,32})(?:\/|$)/;
const KUAISHOU_VIDEO_PATH_RE = /^\/(?:short-video|fw\/photo|photo)\/([A-Za-z0-9_-]{6,32})(?:\/|$)/;
const INSTAGRAM_POST_PATH_RE = /^\/(?:[^/]+\/)?(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,32})(?:\/|$)/;
const X_STATUS_PATH_RE = /^\/(?:[^/]+|i|i\/web)\/status(?:es)?\/(\d{5,25})(?:\/|$)/;
const BILIBILI_BV_PATH_RE = /^\/video\/(BV[A-Za-z0-9]{10})(?:\/|$)/;
const BILIBILI_AV_PATH_RE = /^\/video\/av(\d{1,16})(?:\/|$)/i;
const BILIBILI_SHORT_PATH_RE = /^\/[A-Za-z0-9_-]{4,32}\/?$/;
const DIRECT_VIDEO_PATH_RE = /\.(mp4|mov)$/i;

const X_ALLOWED_HOSTS = new Set([
  'x.com',
  'www.x.com',
  'mobile.x.com',
  'twitter.com',
  'www.twitter.com',
  'mobile.twitter.com',
]);

function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/\.+$/, '');
}

function matchesHostOrSubdomain(host: string, ...apexDomains: string[]): boolean {
  if (!host || host.startsWith('.')) return false;
  return apexDomains.some((d) => host === d || host.endsWith(`.${d}`));
}

function stripUnmatchedTrailingParens(raw: string): string {
  let out = raw;
  while (out.endsWith(')')) {
    const opens = (out.match(/\(/g) ?? []).length;
    const closes = (out.match(/\)/g) ?? []).length;
    if (closes <= opens) break;
    out = out.slice(0, -1);
  }
  return out;
}

/**
 * Extracts the first safe HTTP(S) URL from pasted share text (Douyin, XHS, WeChat, etc.).
 */
export function extractUrlFromShareText(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const match = trimmed.match(URL_IN_SHARE_TEXT_RE);
  if (!match) return null;

  let candidate = match[0].replace(TRAILING_PUNCT_RE, '');
  candidate = stripUnmatchedTrailingParens(candidate);
  candidate = candidate.replace(TRAILING_PUNCT_RE, '');

  if (!candidate || candidate.length > MAX_RESEARCH_URL_LENGTH) return null;

  try {
    const parsed = new URL(candidate);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      return null;
    }
    if (parsed.username !== '' || parsed.password !== '') {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

export function isResearchPlatform(value: string): value is ResearchVideoPlatform {
  return (SUPPORTED_RESEARCH_PLATFORMS as readonly string[]).includes(value);
}

/**
 * Mirrors omnimux-gateway/service/research/url.go ParseTargetURL rules for all 8 platforms + direct MP4/MOV.
 */
export function classifyExtractUrl(rawInput: string): ClassifyExtractResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, code: 'empty', reason: getActiveLocale() === 'en' ? 'Paste a video link first' : '请先输入或粘贴视频链接' };
  }

  const extracted = extractUrlFromShareText(trimmed);
  if (!extracted) {
    return { ok: false, code: 'invalid_url', reason: getActiveLocale() === 'en' ? 'Enter a valid video link' : '请输入有效的视频链接' };
  }

  let parsed: URL;
  try {
    parsed = new URL(extracted);
  } catch {
    return { ok: false, code: 'invalid_url', reason: getActiveLocale() === 'en' ? 'Enter a valid video link' : '请输入有效的视频链接' };
  }

  const host = normalizeHost(parsed.hostname);
  const pathname = parsed.pathname || '/';
  const trimmedPath = pathname.replace(/^\/+|\/+$/g, '');

  if (matchesHostOrSubdomain(host, 'tiktok.com')) {
    const postMatch = pathname.match(TIKTOK_POST_PATH_RE);
    if (postMatch) {
      if (postMatch[1] === 'photo') {
        return { ok: false, code: 'photo_post', reason: getActiveLocale() === 'en' ? 'Image posts are not supported. Paste a video link.' : '暂不支持图文帖，请粘贴视频链接' };
      }
      const meta = RESEARCH_PLATFORM_META.tiktok;
      return {
        ok: true,
        kind: 'platform',
        platform: 'tiktok',
        label: meta.label,
        url: `https://www.tiktok.com${pathname.replace(/\/+$/, '')}`,
        presetKey: meta.presetKey,
        videoId: postMatch[2],
      };
    }
    const bareMatch = pathname.match(TIKTOK_BARE_VIDEO_RE);
    if (bareMatch) {
      const meta = RESEARCH_PLATFORM_META.tiktok;
      return {
        ok: true,
        kind: 'platform',
        platform: 'tiktok',
        label: meta.label,
        url: `https://www.tiktok.com/video/${bareMatch[1]}`,
        presetKey: meta.presetKey,
        videoId: bareMatch[1],
      };
    }
    const isShortTikTok =
      ((host === 'vm.tiktok.com' || host === 'vt.tiktok.com') && trimmedPath !== '') ||
      (host === 'www.tiktok.com' && pathname.startsWith('/t/') && trimmedPath.length > 1);
    if (isShortTikTok) {
      const meta = RESEARCH_PLATFORM_META.tiktok;
      return {
        ok: true,
        kind: 'platform',
        platform: 'tiktok',
        label: meta.label,
        url: `https://${host}${pathname}`,
        presetKey: meta.presetKey,
        isShort: true,
      };
    }
    return { ok: false, code: 'invalid_url', reason: getActiveLocale() === 'en' ? 'Invalid TikTok video link. Check and retry.' : '未能识别该 TikTok 视频链接，请检查后重试' };
  }

  if (matchesHostOrSubdomain(host, 'douyin.com', 'iesdouyin.com')) {
    const videoMatch = pathname.match(DOUYIN_VIDEO_PATH_RE);
    if (videoMatch) {
      const meta = RESEARCH_PLATFORM_META.douyin;
      return {
        ok: true,
        kind: 'platform',
        platform: 'douyin',
        label: meta.label,
        url: `https://www.douyin.com/video/${videoMatch[1]}`,
        presetKey: meta.presetKey,
        videoId: videoMatch[1],
      };
    }
    const modalId = parsed.searchParams.get('modal_id')?.trim() ?? '';
    if (DOUYIN_ID_RE.test(modalId)) {
      const meta = RESEARCH_PLATFORM_META.douyin;
      return {
        ok: true,
        kind: 'platform',
        platform: 'douyin',
        label: meta.label,
        url: `https://www.douyin.com/video/${modalId}`,
        presetKey: meta.presetKey,
        videoId: modalId,
      };
    }
    if (host === 'v.douyin.com' && DOUYIN_SHORT_PATH_RE.test(pathname)) {
      const meta = RESEARCH_PLATFORM_META.douyin;
      return {
        ok: true,
        kind: 'platform',
        platform: 'douyin',
        label: meta.label,
        url: `https://v.douyin.com${pathname}`,
        presetKey: meta.presetKey,
        isShort: true,
      };
    }
    return {
      ok: false,
      code: 'invalid_url',
      reason: getActiveLocale() === 'en' ? 'Invalid Douyin link. Paste a video page or v.douyin.com link.' : '未能识别该抖音视频链接，请粘贴视频页或 v.douyin.com 分享短链',
    };
  }

  if (host === 'weixin.qq.com' || host === 'channels.weixin.qq.com') {
    const sphMatch = host === 'weixin.qq.com' ? pathname.match(WECHAT_SPH_PATH_RE) : null;
    if (sphMatch) {
      const meta = RESEARCH_PLATFORM_META.wechat_channels;
      return {
        ok: true,
        kind: 'platform',
        platform: 'wechat_channels',
        label: meta.label,
        url: `https://weixin.qq.com/sph/${sphMatch[1]}`,
        presetKey: meta.presetKey,
        videoId: sphMatch[1],
      };
    }
    return {
      ok: false,
      code: 'invalid_url',
      reason: getActiveLocale() === 'en' ? 'Paste an official WeChat Channels link (weixin.qq.com/sph/...).' : '请粘贴视频号官方分享链接（weixin.qq.com/sph/...）',
    };
  }

  if (host === 'xhslink.com' || host === 'xhslink.cn' || matchesHostOrSubdomain(host, 'xiaohongshu.com')) {
    if (host === 'xhslink.com' || host === 'xhslink.cn') {
      if (trimmedPath !== '') {
        const meta = RESEARCH_PLATFORM_META.xiaohongshu;
        return {
          ok: true,
          kind: 'platform',
          platform: 'xiaohongshu',
          label: meta.label,
          url: `https://${host}${pathname}`,
          presetKey: meta.presetKey,
          isShort: true,
        };
      }
      return { ok: false, code: 'invalid_url', reason: getActiveLocale() === 'en' ? 'Invalid RedNote link. Check and retry.' : '未能识别该小红书笔记链接，请检查后重试' };
    }

    const xhsMatch = pathname.match(XHS_EXPLORE_PATH_RE) ?? pathname.match(XHS_PROFILE_PATH_RE);
    if (xhsMatch) {
      const noteId = xhsMatch[1];
      const rawToken = parsed.searchParams.get('xsec_token')?.trim() ?? '';
      const validToken =
        rawToken.length > 0 && rawToken.length <= 256 && !/[\s\u0000-\u001f\u007f]/.test(rawToken)
          ? rawToken
          : '';
      const canonical =
        `https://www.xiaohongshu.com/explore/${noteId}` +
        (validToken ? `?xsec_token=${encodeURIComponent(validToken)}` : '');
      const meta = RESEARCH_PLATFORM_META.xiaohongshu;
      return {
        ok: true,
        kind: 'platform',
        platform: 'xiaohongshu',
        label: meta.label,
        url: canonical,
        presetKey: meta.presetKey,
        videoId: noteId,
      };
    }
    return { ok: false, code: 'invalid_url', reason: getActiveLocale() === 'en' ? 'Invalid RedNote link. Check and retry.' : '未能识别该小红书笔记链接，请检查后重试' };
  }

  if (matchesHostOrSubdomain(host, 'kuaishou.com', 'chenzhongtech.com', 'gifshow.com')) {
    const ksMatch = pathname.match(KUAISHOU_VIDEO_PATH_RE);
    if (ksMatch) {
      const meta = RESEARCH_PLATFORM_META.kuaishou;
      return {
        ok: true,
        kind: 'platform',
        platform: 'kuaishou',
        label: meta.label,
        url: `https://www.kuaishou.com/short-video/${ksMatch[1]}`,
        presetKey: meta.presetKey,
        videoId: ksMatch[1],
      };
    }
    if ((host === 'v.kuaishou.com' && trimmedPath !== '') || (pathname.startsWith('/f/') && trimmedPath.length > 2)) {
      const meta = RESEARCH_PLATFORM_META.kuaishou;
      return {
        ok: true,
        kind: 'platform',
        platform: 'kuaishou',
        label: meta.label,
        url: `https://${host}${pathname}`,
        presetKey: meta.presetKey,
        isShort: true,
      };
    }
    return { ok: false, code: 'invalid_url', reason: getActiveLocale() === 'en' ? 'Invalid Kuaishou link. Check and retry.' : '未能识别该快手视频链接，请检查后重试' };
  }

  if (host === 'instagr.am' || matchesHostOrSubdomain(host, 'instagram.com')) {
    const igMatch = pathname.match(INSTAGRAM_POST_PATH_RE);
    if (igMatch) {
      const meta = RESEARCH_PLATFORM_META.instagram;
      return {
        ok: true,
        kind: 'platform',
        platform: 'instagram',
        label: meta.label,
        url: `https://www.instagram.com/${igMatch[1]}/${igMatch[2]}/`,
        presetKey: meta.presetKey,
        videoId: igMatch[2],
      };
    }
    return {
      ok: false,
      code: 'invalid_url',
      reason: getActiveLocale() === 'en' ? 'Invalid Instagram link. Supports reel, p, or tv videos.' : '未能识别该 Instagram 链接，支持 reel、p、tv 视频链接',
    };
  }

  if (X_ALLOWED_HOSTS.has(host)) {
    const xMatch = pathname.match(X_STATUS_PATH_RE);
    if (xMatch) {
      const meta = RESEARCH_PLATFORM_META.x;
      return {
        ok: true,
        kind: 'platform',
        platform: 'x',
        label: meta.label,
        url: `https://x.com/i/status/${xMatch[1]}`,
        presetKey: meta.presetKey,
        videoId: xMatch[1],
      };
    }
    return {
      ok: false,
      code: 'invalid_url',
      reason: getActiveLocale() === 'en' ? 'Invalid X post link. Include a status ID.' : '未能识别该 X 帖文链接，请粘贴含 status ID 的链接',
    };
  }

  if (host === 'b23.tv' || matchesHostOrSubdomain(host, 'bilibili.com')) {
    if (host === 'b23.tv') {
      if (BILIBILI_SHORT_PATH_RE.test(pathname)) {
        const meta = RESEARCH_PLATFORM_META.bilibili;
        return {
          ok: true,
          kind: 'platform',
          platform: 'bilibili',
          label: meta.label,
          url: `https://b23.tv${pathname}`,
          presetKey: meta.presetKey,
          isShort: true,
        };
      }
      return { ok: false, code: 'invalid_url', reason: getActiveLocale() === 'en' ? 'Invalid Bilibili short link. Check and retry.' : '未能识别该 B站短链，请检查后重试' };
    }

    const bvMatch = pathname.match(BILIBILI_BV_PATH_RE);
    const avMatch = bvMatch ? null : pathname.match(BILIBILI_AV_PATH_RE);
    const videoId = bvMatch ? bvMatch[1] : avMatch ? `av${avMatch[1]}` : '';
    if (!videoId) {
      return { ok: false, code: 'invalid_url', reason: getActiveLocale() === 'en' ? 'Invalid Bilibili video link. Check and retry.' : '未能识别该 B站视频链接，请检查后重试' };
    }

    let page = 1;
    const rawPage = parsed.searchParams.get('p')?.trim() ?? '';
    if (rawPage !== '') {
      if (!/^\d+$/.test(rawPage)) {
        return { ok: false, code: 'invalid_url', reason: getActiveLocale() === 'en' ? 'Bilibili part parameter p must be 1 to 999' : 'B站分P参数 p 需在 1 至 999 之间' };
      }
      const parsedPage = Number(rawPage);
      if (!Number.isInteger(parsedPage) || parsedPage < 1 || parsedPage > 999) {
        return { ok: false, code: 'invalid_url', reason: getActiveLocale() === 'en' ? 'Bilibili part parameter p must be 1 to 999' : 'B站分P参数 p 需在 1 至 999 之间' };
      }
      page = parsedPage;
    }

    const meta = RESEARCH_PLATFORM_META.bilibili;
    return {
      ok: true,
      kind: 'platform',
      platform: 'bilibili',
      label: meta.label,
      url: `https://www.bilibili.com/video/${videoId}${page > 1 ? `?p=${page}` : ''}`,
      presetKey: meta.presetKey,
      videoId,
    };
  }

  if (host === 'youtu.be' || matchesHostOrSubdomain(host, 'youtube.com')) {
    return {
      ok: false,
      code: 'unsupported_platform',
      reason: getActiveLocale() === 'en'
        ? 'YouTube is not supported yet. Try Douyin, Channels, RedNote, Kuaishou, TikTok, Bilibili, Instagram, X, or direct video links.'
        : 'YouTube 暂未开放视频提取，目前支持抖音、视频号、小红书、快手、TikTok、B站、Instagram、X 及直链视频',
    };
  }

  if (DIRECT_VIDEO_PATH_RE.test(pathname)) {
    const meta = RESEARCH_PLATFORM_META.direct;
    return {
      ok: true,
      kind: 'direct',
      platform: 'direct',
      label: meta.label,
      url: extracted,
      container: /\.mov$/i.test(pathname) ? 'mov' : 'mp4',
      presetKey: meta.presetKey,
    };
  }

  return {
    ok: false,
    code: 'unsupported_platform',
    reason: getActiveLocale() === 'en'
      ? 'Platform not supported. Try Douyin, Channels, RedNote, Kuaishou, TikTok, Bilibili, Instagram, X, or direct video links.'
      : '暂不支持该平台链接，支持抖音、视频号、小红书、快手、TikTok、B站、Instagram、X 及直链视频',
  };
}

/**
 * Ensures gateway research media URLs are same-origin and strictly scoped to /api/research/v1/media.
 */
export function resolveGatewayMediaUrl(
  rawPath: string | null | undefined,
  apiBaseUrl: string,
): string | null {
  const trimmed = rawPath?.trim();
  if (!trimmed) return null;

  try {
    const base = new URL(apiBaseUrl.trim());
    const resolved = new URL(trimmed, base);
    if (
      resolved.origin !== base.origin ||
      resolved.pathname !== RESEARCH_MEDIA_PATH ||
      (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') ||
      resolved.username !== '' ||
      resolved.password !== ''
    ) {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function toOptionalPositiveInt(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : undefined;
}

export function normalizeGatewayResearchVideo(
  dto: ResearchVideoGatewayDto,
  apiBaseUrl: string,
  sourceUrl: string,
  fallbackCoverAsset: number,
): ExtractedVideoInfo {
  const classified = classifyExtractUrl(sourceUrl);
  const platformKey: ExtractSourceKind = isResearchPlatform(dto.platform)
    ? dto.platform
    : classified.ok
      ? classified.platform
      : 'douyin';
  const meta = RESEARCH_PLATFORM_META[platformKey];

  const variants: ExtractedVideoVariant[] = [];
  for (const item of dto.variants ?? []) {
    const streamUrl = resolveGatewayMediaUrl(item.stream_url, apiBaseUrl);
    const downloadUrl = resolveGatewayMediaUrl(item.download_url, apiBaseUrl);
    const safeStream = streamUrl ?? downloadUrl;
    const safeDownload = downloadUrl ?? streamUrl;
    if (!safeStream || !safeDownload) continue;
    variants.push({
      spec: item.spec?.trim() || `stream_${variants.length + 1}`,
      width: toOptionalPositiveInt(item.width),
      height: toOptionalPositiveInt(item.height),
      codec: normalizeResearchVideoCodec(item.codec),
      bitrateKbps: toOptionalPositiveInt(item.bitrate_kbps),
      fileSizeBytes: toOptionalPositiveInt(item.file_size_bytes),
      streamUrl: safeStream,
      downloadUrl: safeDownload,
    });
  }

  const topStream = resolveGatewayMediaUrl(dto.stream_url, apiBaseUrl);
  const topDownload = resolveGatewayMediaUrl(dto.download_url, apiBaseUrl);
  const streamUrl = topStream ?? variants[0]?.streamUrl ?? topDownload ?? undefined;
  const downloadUrl = topDownload ?? variants[0]?.downloadUrl ?? topStream ?? undefined;

  if (!streamUrl || !downloadUrl) {
    throw new Error(getActiveLocale() === 'en' ? 'Server did not return a valid video stream URL' : '网关未返回有效的视频流地址');
  }

  const normalizedDtoCodec = normalizeResearchVideoCodec(dto.codec);
  if (variants.length === 0) {
    variants.push({
      spec: dto.selected_quality?.trim() || 'default',
      width: toOptionalPositiveInt(dto.width),
      height: toOptionalPositiveInt(dto.height),
      codec: normalizedDtoCodec,
      bitrateKbps: toOptionalPositiveInt(dto.bitrate_kbps),
      fileSizeBytes: toOptionalPositiveInt(dto.file_size_bytes),
      streamUrl,
      downloadUrl,
    });
  }

  const selectedSpec =
    dto.selected_quality?.trim() ||
    variants.find((v) => v.streamUrl === streamUrl)?.spec ||
    variants[0].spec;
  const matchedTopVariant = variants.find((v) => v.spec === selectedSpec);
  const initialVariant = matchedTopVariant ?? variants[0];
  const initialMatchesTopMetadata =
    Boolean(matchedTopVariant) || variants.length === 1 || initialVariant.streamUrl === topStream;
  const initialCodec =
    initialVariant.codec ?? (initialMatchesTopMetadata ? normalizedDtoCodec : undefined);
  let activeVariant = initialVariant;
  if (!isRemakeCompatibleVideoCodec(initialCodec)) {
    const compatible = variants.filter(
      (v) => v !== initialVariant && isRemakeCompatibleVideoCodec(v.codec),
    );
    if (compatible.length > 0) {
      const codecRank = (codec?: string): number => {
        const norm = normalizeResearchVideoCodec(codec);
        if (norm === 'h264') return 2;
        if (norm === 'h265') return 1;
        return 0;
      };
      const sorted = [...compatible].sort((a, b) => {
        const areaA = a.width && a.height ? a.width * a.height : 0;
        const areaB = b.width && b.height ? b.width * b.height : 0;
        if (areaA !== areaB) return areaB - areaA;
        const rankDiff = codecRank(b.codec) - codecRank(a.codec);
        if (rankDiff !== 0) return rankDiff;
        return (b.bitrateKbps ?? 0) - (a.bitrateKbps ?? 0);
      });
      activeVariant = sorted[0];
    }
  }
  const inheritTopMeta = activeVariant === initialVariant && initialMatchesTopMetadata;

  const coverUrl = resolveGatewayMediaUrl(dto.cover_url, apiBaseUrl) ?? undefined;
  const durationSec = toOptionalPositiveInt(dto.duration_sec) ?? null;
  const title =
    dto.title?.trim() ||
    dto.description?.trim() ||
    (getActiveLocale() === 'en'
      ? `${getResearchPlatformLabel(platformKey, 'en')} Reference Video`
      : `${meta.label}参考视频`);

  return {
    id: dto.id?.trim() || `${platformKey}_${Date.now()}`,
    url: sourceUrl.trim(),
    canonicalUrl: dto.url?.trim() || sourceUrl.trim(),
    platformKey,
    platform: meta.label,
    title,
    authorName: dto.author_name?.trim() || dto.author_handle?.trim() || undefined,
    durationSec,
    width: inheritTopMeta ? (activeVariant.width ?? toOptionalPositiveInt(dto.width)) : activeVariant.width,
    height: inheritTopMeta ? (activeVariant.height ?? toOptionalPositiveInt(dto.height)) : activeVariant.height,
    codec: inheritTopMeta ? (activeVariant.codec ?? normalizedDtoCodec) : activeVariant.codec,
    bitrateKbps: inheritTopMeta ? (activeVariant.bitrateKbps ?? toOptionalPositiveInt(dto.bitrate_kbps)) : activeVariant.bitrateKbps,
    fileSizeBytes: inheritTopMeta ? (activeVariant.fileSizeBytes ?? toOptionalPositiveInt(dto.file_size_bytes)) : activeVariant.fileSizeBytes,
    coverUrl,
    coverAsset: fallbackCoverAsset,
    streamUrl: activeVariant.streamUrl,
    downloadUrl: activeVariant.downloadUrl,
    expiresAt: dto.expires_at?.trim() || undefined,
    selectedQuality: activeVariant.spec,
    variants,
    warnings: Array.isArray(dto.warnings)
      ? dto.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
      : [],
    costUsd: typeof dto.cost_usd === 'number' && Number.isFinite(dto.cost_usd) ? dto.cost_usd : undefined,
    importId: dto.import_id?.trim() || undefined,
    cachedLocalUris: {},
    savedToAlbum: false,
    isMock: false,
  };
}

export function isResearchMediaExpired(
  expiresAt?: string,
  nowMs: number = Date.now(),
  safetyMarginMs: number = 15_000,
): boolean {
  const trimmed = expiresAt?.trim();
  if (!trimmed) return false;
  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) return false;
  return parsedMs - safetyMarginMs <= nowMs;
}

export function formatVariantLabel(variant: {
  spec: string;
  width?: number;
  height?: number;
  codec?: string;
}): string {
  const spec = variant.spec.trim();
  const defaultLabel = getActiveLocale() === 'en' ? 'Default' : '默认';
  if (spec.toLowerCase() === 'default') return defaultLabel;
  if (variant.width && variant.height) {
    const shortSide = Math.min(variant.width, variant.height);
    if (shortSide >= 1080) return '1080p';
    if (shortSide >= 720) return '720p';
    if (shortSide >= 480) return '480p';
    return `${shortSide}p`;
  }
  return spec.slice(0, 14) || defaultLabel;
}

export function buildSafeVideoUploadFileName(
  title: string,
  container: 'mp4' | 'mov',
  platformKey?: string,
): string {
  const platformSlug = (platformKey ?? 'video')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 16) || 'video';
  const titleSlug = title
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 24);
  const base = titleSlug ? `starmiro-${platformSlug}-${titleSlug}` : `starmiro-${platformSlug}-clip`;
  return `${base.slice(0, 56)}.${container}`;
}

export type RemakeValidationOutcome =
  | {
      ok: true;
      effectiveDurationSec: number;
      effectiveWidth: number;
      effectiveHeight: number;
      needsTrimNotice?: boolean;
    }
  | {
      ok: false;
      reason: string;
    };

export function normalizeResearchVideoCodec(codec?: string | null): string | undefined {
  const trimmed = codec?.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (lower === 'unknown' || lower === 'und' || lower === 'n/a') return undefined;
  if (lower.includes('bytevc2') || lower.includes('bvc2')) return 'bytevc2';
  if (lower.includes('266') || lower.includes('vvc')) return 'vvc';
  if (lower.includes('av1') || lower.includes('av01')) return 'av1';
  if (lower.includes('vp9') || lower.includes('vp09')) return 'vp9';
  if (lower.includes('vp8') || lower.includes('vp08')) return 'vp8';
  if (
    lower.includes('265') ||
    lower.includes('hevc') ||
    lower.includes('hvc1') ||
    lower.includes('hev1') ||
    lower.includes('bytevc1') ||
    lower.includes('bvc1')
  ) {
    return 'h265';
  }
  if (lower.includes('264') || lower.includes('avc')) return 'h264';
  return lower;
}

export function isRemakeCompatibleVideoCodec(codec?: string | null): boolean {
  const normalized = normalizeResearchVideoCodec(codec);
  if (!normalized) return true;
  return normalized === 'h264' || normalized === 'h265';
}

export function applySelectedExtractedVariant(
  curr: ExtractedVideoInfo,
  spec: string,
): ExtractedVideoInfo {
  if (curr.selectedQuality === spec) return curr;
  const hit = curr.variants.find((v) => v.spec === spec);
  if (!hit) return curr;
  return {
    ...curr,
    selectedQuality: hit.spec,
    width: hit.width,
    height: hit.height,
    codec: hit.codec,
    bitrateKbps: hit.bitrateKbps,
    fileSizeBytes: hit.fileSizeBytes,
    streamUrl: hit.streamUrl,
    downloadUrl: hit.downloadUrl,
    savedToAlbum: false,
  };
}

export function validateExtractedVideoForRemake(
  video: ExtractedVideoInfo,
  dataMode: 'mock' | 'live',
  nowMs: number = Date.now(),
): RemakeValidationOutcome {
  const hasCachedFile = Boolean(video.cachedLocalUris?.[video.selectedQuality]);
  if (
    !video.isMock &&
    video.platformKey !== 'direct' &&
    !hasCachedFile &&
    isResearchMediaExpired(video.expiresAt, nowMs)
  ) {
    return { ok: false, reason: getActiveLocale() === 'en' ? 'Reference video link expired. Please import again.' : '参考视频链接已过期，请重新导入' };
  }

  if (!isRemakeCompatibleVideoCodec(video.codec)) {
    return {
      ok: false,
      reason: getActiveLocale() === 'en'
        ? 'Unsupported video codec (requires H.264 or H.265). Try another clip or pick from Photos.'
        : '该视频编码暂不支持（需 H.264 或 H.265），请更换视频或从相册选取',
    };
  }

  if (video.durationSec != null && video.durationSec < MIN_VIDEO_SECONDS) {
    return {
      ok: false,
      reason: getActiveLocale() === 'en' ? 'Video must be at least 4 seconds long' : '视频不足 4 秒，暂不支持作为参考视频',
    };
  }

  let effectiveDurationSec = video.durationSec ?? 12;
  let needsTrimNotice = false;
  if (video.durationSec != null && video.durationSec > MAX_VIDEO_SECONDS) {
    if (dataMode === 'live') {
      return {
        ok: false,
        reason: getActiveLocale() === 'en'
          ? 'Reference video exceeds 30 seconds. Pick a 4–30s clip from Photos.'
          : '参考视频超过 30 秒，请从相册选取 4 至 30 秒的视频或使用较短片段',
      };
    }
    effectiveDurationSec = MAX_VIDEO_SECONDS;
    needsTrimNotice = true;
  }

  const hasExplicitDims =
    typeof video.width === 'number' &&
    video.width > 0 &&
    typeof video.height === 'number' &&
    video.height > 0;
  const effectiveWidth = hasExplicitDims ? (video.width as number) : 1080;
  const effectiveHeight = hasExplicitDims ? (video.height as number) : 1920;

  if (hasExplicitDims) {
    const check = validateVideoCandidate({
      container: 'mp4',
      durationSec: effectiveDurationSec,
      width: effectiveWidth,
      height: effectiveHeight,
    });
    if (check.status === 'invalid') {
      return { ok: false, reason: check.reason };
    }
  }

  return {
    ok: true,
    effectiveDurationSec,
    effectiveWidth,
    effectiveHeight,
    ...(needsTrimNotice ? { needsTrimNotice: true } : {}),
  };
}

export function formatResearchGatewayError(err: {
  code?: string;
  status?: number;
  message?: string;
  retryAfterSec?: number;
}): string {
  const code = (err.code ?? '').toLowerCase();
  const msg = (err.message ?? '').toLowerCase();
  const status = err.status ?? 0;

  const isEn = getActiveLocale() === 'en';
  if (
    msg.includes('photo') ||
    msg.includes('image') ||
    msg.includes('atlas') ||
    msg.includes('text or image tweets') ||
    msg.includes('only wechat channels video posts')
  ) {
    return isEn ? 'Only videos are supported. Image or text posts cannot be imported.' : '仅支持视频内容，图文或纯文字暂无法导入';
  }
  if (msg.includes('dash') || msg.includes('multi-segment') || msg.includes('progressive')) {
    return isEn ? 'No direct MP4 stream available. Nothing was charged.' : '该视频暂未提供可直接导入的 MP4 格式，本次未扣费';
  }
  if (msg.includes('filter reason')) {
    return isEn ? 'This link is restricted and cannot be imported. Nothing was charged.' : '该链接内容因访问限制暂不可导入，本次未扣费';
  }
  if (status === 401 || status === 403) {
    return isEn ? 'Session expired or missing permission. Please sign in again.' : '登录已过期或缺少权限，请重新登录';
  }
  if (status === 402 || code === 'insufficient_balance' || code === 'insufficient_user_quota') {
    return isEn ? 'Not enough Gems. Top up and retry.' : '账户余额不足，请充值后重试';
  }
  if (status === 429 || code === 'rate_limited') {
    const waitSec = err.retryAfterSec && err.retryAfterSec > 0 ? err.retryAfterSec : 30;
    return isEn ? `Too many requests. Try again in ${waitSec}s.` : `请求过于频繁，请约 ${waitSec} 秒后重试`;
  }
  if (code === 'unsupported_platform') {
    return isEn ? 'Unsupported link format. Check it or pick from Photos.' : '暂不支持该链接格式，请检查链接或从相册选取视频';
  }
  if (code === 'request_timeout' || status === 408) {
    return isEn ? 'Link extraction timed out. Please retry.' : '链接解析超时，请稍后重试';
  }
  if (code === 'upstream_blocked' || code === 'upstream_unavailable' || status >= 500) {
    return isEn ? 'Source temporarily unavailable. Nothing was charged.' : '链接资源暂不可用，本次未扣费，请稍后重试';
  }
  if (code === 'invalid_request' || status === 400) {
    return isEn ? 'Invalid or unreachable video link. Check and retry.' : '视频链接格式有误或暂不可访问，请核对后重试';
  }
  return err.message?.trim() || (isEn ? 'Import failed. Please retry.' : '链接导入失败，请稍后重试');
}
