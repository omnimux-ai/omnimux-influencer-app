import { getExploreCategoryLabel } from './explore-adapter';
import { classifyExtractUrl } from './research-video';

export const ROLE_ADMIN_USER = 10;

export type AdminTemplateScopeProfile = 'personal' | 'influencer_admin';

export interface AdminSelfUserShape {
  role?: number;
  permissions?: {
    influencer_admin_write?: boolean;
    [key: string]: unknown;
  };
}

export interface AdminPublishedTemplateDto {
  id: string;
  title: string;
  description?: string;
  category?: string;
  tags?: string[];
  durationSec: number;
  thumbPath: string;
  videoUrl: string;
}

export interface AdminPublishTemplateResponse {
  surface: string;
  template: AdminPublishedTemplateDto;
  category_label?: string;
  recognition_source?: 'vlm' | 'fallback' | string;
  published_at?: string;
}

export interface AdminPublishDuplicateInfo {
  existingTemplate: AdminPublishedTemplateDto;
  duplicateReason?: string;
}

export type AdminPublishLinkValidation =
  | {
      ok: true;
      url: string;
      platform: string;
      label: string;
      dedupeKey: string;
    }
  | {
      ok: false;
      reason: string;
    };

export type AdminPublishErrorOutcome =
  | { kind: 'duplicate'; message: string; duplicate: AdminPublishDuplicateInfo }
  | { kind: 'in_progress'; message: string }
  | { kind: 'scope_required'; message: string }
  | { kind: 'forbidden'; message: string }
  | { kind: 'rejected'; message: string }
  | { kind: 'error'; message: string };

export function isAdminUserRole(role: unknown): boolean {
  return typeof role === 'number' && Number.isFinite(role) && role >= ROLE_ADMIN_USER;
}

export function hasAdminTemplatePublishPermission(
  self: AdminSelfUserShape | null | undefined,
): boolean {
  if (!self || !isAdminUserRole(self.role)) return false;
  return self.permissions?.influencer_admin_write === true;
}

export function shouldShowAdminPublishEntry(input: {
  dataMode: 'mock' | 'live';
  isGuest: boolean;
  isAdmin: boolean;
  mockAdminEnabled?: boolean;
}): boolean {
  if (input.dataMode === 'live') {
    return !input.isGuest && input.isAdmin;
  }
  return Boolean(input.mockAdminEnabled);
}

export function validateAdminPublishLinkInput(rawInput: string): AdminPublishLinkValidation {
  const classified = classifyExtractUrl(rawInput);
  if (!classified.ok) {
    return {
      ok: false,
      reason: classified.reason,
    };
  }
  const dedupeKey =
    classified.kind === 'platform' && classified.videoId
      ? `${classified.platform}:${classified.videoId.toLowerCase()}`
      : `url:${classified.url.toLowerCase().replace(/\/+$/, '')}`;
  return {
    ok: true,
    url: classified.url,
    platform: classified.platform,
    label: classified.label,
    dedupeKey,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseTemplateDto(raw: unknown): AdminPublishedTemplateDto | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!id || !title) return null;
  const durationRaw = raw.durationSec;
  const durationSec =
    typeof durationRaw === 'number' && Number.isFinite(durationRaw) && durationRaw > 0
      ? Math.round(durationRaw)
      : 0;
  const tags = Array.isArray(raw.tags)
    ? raw.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : undefined;
  return {
    id,
    title,
    description: typeof raw.description === 'string' ? raw.description.trim() : undefined,
    category: typeof raw.category === 'string' ? raw.category.trim() : undefined,
    tags,
    durationSec,
    thumbPath: typeof raw.thumbPath === 'string' ? raw.thumbPath.trim() : '',
    videoUrl: typeof raw.videoUrl === 'string' ? raw.videoUrl.trim() : '',
  };
}

export function formatAdminTemplateCategory(category?: string, serverLabel?: string): string {
  const trimmedServer = serverLabel?.trim() ?? '';
  if (trimmedServer) return trimmedServer;
  const trimmedCat = category?.trim() ?? '';
  if (!trimmedCat) return '';
  return getExploreCategoryLabel(trimmedCat);
}

export function formatAdminTemplateMetaLine(template: {
  category?: string;
  categoryLabel?: string;
  durationSec?: number;
}): string {
  const parts: string[] = [];
  const label = formatAdminTemplateCategory(template.category, template.categoryLabel);
  if (label) parts.push(label);
  if (typeof template.durationSec === 'number' && template.durationSec > 0) {
    parts.push(`${Math.round(template.durationSec)} 秒`);
  }
  return parts.join(' ');
}

export function sanitizeAdminCopyText(raw: string, fallback = ''): string {
  const cleaned = raw.replace(/\u00b7/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || fallback;
}

export function classifyAdminPublishError(err: unknown): AdminPublishErrorOutcome {
  if (!isRecord(err)) {
    return { kind: 'error', message: '发布失败，请稍后重试' };
  }
  const status = typeof err.status === 'number' ? err.status : 0;
  const code = typeof err.code === 'string' ? err.code.trim() : '';
  const rawMessage = typeof err.message === 'string' ? err.message : '';
  const message = sanitizeAdminCopyText(rawMessage, '发布失败，请稍后重试');

  if (status === 409 && code === 'duplicate_template') {
    const data = isRecord(err.data) ? err.data : null;
    const existingTemplate = parseTemplateDto(data?.existing_template);
    if (existingTemplate) {
      return {
        kind: 'duplicate',
        message: '该链接已发布过模板，无需重复发布',
        duplicate: {
          existingTemplate,
          duplicateReason:
            typeof data?.duplicate_reason === 'string' ? data.duplicate_reason : undefined,
        },
      };
    }
    return {
      kind: 'rejected',
      message: '该链接已发布过模板，无需重复发布',
    };
  }

  if (status === 409 && code === 'duplicate_in_progress') {
    return { kind: 'in_progress', message: '该链接正在发布处理中，请稍候' };
  }

  if (status === 403 && code === 'ACCESS_TOKEN_SCOPE_DENIED') {
    return {
      kind: 'scope_required',
      message: '当前登录凭证尚未授予模板发布权限，请先完成授权',
    };
  }

  if (status === 403 || code === 'AUTH_INSUFFICIENT_PRIVILEGE') {
    return {
      kind: 'forbidden',
      message: '当前账号暂无模板发布权限',
    };
  }

  if (
    status === 422 ||
    code === 'non_female_subject' ||
    code === 'invalid_video_duration' ||
    code === 'invalid_video_resolution' ||
    code === 'invalid_video_format' ||
    code === 'cover_extract_failed' ||
    code === 'media_probe_failed'
  ) {
    return {
      kind: 'rejected',
      message,
    };
  }

  if (code === 'request_timeout' || status === 408) {
    return {
      kind: 'error',
      message: '处理超时，请稍后到首页确认是否已发布',
    };
  }

  return { kind: 'error', message };
}

const ADMIN_TAG_DISPLAY_LABELS: Record<string, string> = {
  gesture_dance: '手势舞',
  kpop_beat: '女团卡点',
  jazz_groove: '爵士律动',
  slow_lookback: '优雅回眸',
  outfit_transition: '变装转场',
  street_walk: '穿搭街拍',
  seated_tease: '坐姿互动',
  lipsync_closeup: '近景口型',
  pure_desire: '清纯氛围',
  old_money_gala: '晚宴千金',
  kpop_idol: '女团感',
  cool_guofeng: '清冷国风',
  hk_retro: '港风复古',
  quiet_luxury: '静奢质感',
  sweet_spicy_y2k: '甜酷千禧',
  island_sunset: '海边日落',
  french_chic: '法式优雅',
  new_chinese: '新中式',
  hanfu: '汉服',
  silk: '真丝',
  knit: '针织',
  warm_home: '暖光居家',
  city_street: '城市街景',
  clean_studio: '纯净影棚',
  garden_courtyard: '庭院光影',
};

export function formatAdminTagLabels(tags: string[] | undefined): string[] {
  if (!tags || tags.length === 0) return [];
  const out: string[] = [];
  for (const raw of tags) {
    const cleaned = sanitizeAdminCopyText(raw);
    if (!cleaned) continue;
    const mapped = ADMIN_TAG_DISPLAY_LABELS[cleaned.toLowerCase()];
    const display = mapped ?? (/^[a-z0-9_:-]+$/i.test(cleaned) ? '' : cleaned);
    if (display && !out.includes(display)) {
      out.push(display);
      if (out.length >= 6) break;
    }
  }
  return out;
}

export function buildMockPublishedTemplate(
  validation: Extract<AdminPublishLinkValidation, { ok: true }>,
  existingCoverUrl: string = '',
): AdminPublishTemplateResponse {
  const slug = validation.dedupeKey.replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'demo';
  const isWechat = validation.platform === 'wechat_channels';
  return {
    surface: 'app',
    category_label: isWechat ? '国风' : '手势舞',
    recognition_source: 'vlm',
    published_at: new Date().toISOString(),
    template: {
      id: `mock_pub_${slug}`,
      title: isWechat ? '清冷旗袍回眸' : '氛围感穿搭卡点',
      description: isWechat ? '国风 12s' : '手势舞 12s',
      category: isWechat ? 'guofeng' : 'gesture',
      tags: isWechat
        ? ['cool_guofeng', 'slow_lookback', 'new_chinese']
        : ['pure_desire', 'gesture_dance'],
      durationSec: 12,
      thumbPath: existingCoverUrl,
      videoUrl: '',
    },
  };
}
