import { resolveLocale, type AppLocale } from '@/domain/i18n';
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

export type AdminPublishJobStatus = 'queued' | 'running' | 'succeeded' | 'duplicate' | 'failed';

export type AdminPublishExtractElement =
  | 'hair'
  | 'accessory'
  | 'makeup'
  | 'costume'
  | 'scene'
  | 'furniture';

export type AdminPublishExtractElementStatus =
  | 'queued'
  | 'running'
  | 'ingested'
  | 'skipped'
  | 'failed';

export interface AdminPublishExtractedElementDto {
  element: AdminPublishExtractElement;
  status: AdminPublishExtractElementStatus;
  asset_id?: string;
  title?: string;
  thumb_url?: string;
  reason?: string;
}

export const ADMIN_PUBLISH_EXTRACT_ELEMENTS: readonly {
  id: AdminPublishExtractElement;
  label: string;
}[] = [
  { id: 'hair', label: '发型' },
  { id: 'accessory', label: '饰品' },
  { id: 'makeup', label: '妆容' },
  { id: 'costume', label: '服饰' },
  { id: 'scene', label: '场景' },
  { id: 'furniture', label: '道具' },
];

const ADMIN_PUBLISH_EXTRACT_ELEMENT_LABELS_EN: Record<AdminPublishExtractElement, string> = {
  hair: 'Hair',
  accessory: 'Jewelry',
  makeup: 'Makeup',
  costume: 'Outfit',
  scene: 'Scene',
  furniture: 'Props',
};

export function getAdminPublishExtractElements(locale?: AppLocale): readonly {
  id: AdminPublishExtractElement;
  label: string;
}[] {
  if (resolveLocale(locale) !== 'en') return ADMIN_PUBLISH_EXTRACT_ELEMENTS;
  return ADMIN_PUBLISH_EXTRACT_ELEMENTS.map((item) => ({
    id: item.id,
    label: ADMIN_PUBLISH_EXTRACT_ELEMENT_LABELS_EN[item.id] ?? item.label,
  }));
}

const VALID_ADMIN_PUBLISH_EXTRACT_ELEMENTS = new Set<AdminPublishExtractElement>(
  ADMIN_PUBLISH_EXTRACT_ELEMENTS.map((item) => item.id),
);

const VALID_ADMIN_PUBLISH_ELEMENT_STATUSES = new Set<AdminPublishExtractElementStatus>([
  'queued',
  'running',
  'ingested',
  'skipped',
  'failed',
]);

const ADMIN_PUBLISH_EXTRACT_ELEMENT_LABELS = new Map<AdminPublishExtractElement, string>(
  ADMIN_PUBLISH_EXTRACT_ELEMENTS.map((item) => [item.id, item.label]),
);

export interface AdminPublishJobDto {
  id: string;
  surface?: string;
  user_id?: number;
  source_url: string;
  platform: string;
  status: AdminPublishJobStatus;
  stage?: string;
  error_code?: string;
  error_message?: string;
  duplicate_reason?: string;
  template?: AdminPublishedTemplateDto;
  category_label?: string;
  existing_template?: AdminPublishedTemplateDto;
  extract_elements?: AdminPublishExtractElement[];
  extracted_elements?: AdminPublishExtractedElementDto[];
  created_at: string;
  updated_at: string;
}

export interface AdminPublishAsyncResponse {
  surface: string;
  job: AdminPublishJobDto;
}

export interface AdminPublishJobsResponse {
  surface: string;
  jobs: AdminPublishJobDto[];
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

export function formatAdminTemplateCategory(
  category?: string,
  serverLabel?: string,
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  const trimmedCat = category?.trim() ?? '';
  if (isEn && trimmedCat) {
    const mapped = getExploreCategoryLabel(trimmedCat, 'en');
    if (mapped !== trimmedCat) return mapped;
  }
  const trimmedServer = serverLabel?.trim() ?? '';
  if (trimmedServer) return trimmedServer;
  if (!trimmedCat) return '';
  return getExploreCategoryLabel(trimmedCat, locale);
}

export function formatAdminTemplateMetaLine(
  template: {
    category?: string;
    categoryLabel?: string;
    durationSec?: number;
  },
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  const parts: string[] = [];
  const label = formatAdminTemplateCategory(template.category, template.categoryLabel, locale);
  if (label) parts.push(label);
  if (typeof template.durationSec === 'number' && template.durationSec > 0) {
    parts.push(isEn ? `${Math.round(template.durationSec)}s` : `${Math.round(template.durationSec)} 秒`);
  }
  return parts.join(' ');
}

export function sanitizeAdminCopyText(raw: string, fallback = ''): string {
  const cleaned = raw.replace(/\u00b7/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || fallback;
}

export function classifyAdminPublishError(err: unknown, locale?: AppLocale): AdminPublishErrorOutcome {
  const isEn = resolveLocale(locale) === 'en';
  const fallback = isEn ? 'Publish failed. Please retry.' : '发布失败，请稍后重试';
  if (!isRecord(err)) {
    return { kind: 'error', message: fallback };
  }
  const status = typeof err.status === 'number' ? err.status : 0;
  const code = typeof err.code === 'string' ? err.code.trim() : '';
  const rawMessage = typeof err.message === 'string' ? err.message : '';
  const message = sanitizeAdminCopyText(rawMessage, fallback);

  if (status === 409 && code === 'duplicate_template') {
    const data = isRecord(err.data) ? err.data : null;
    const existingTemplate = parseTemplateDto(data?.existing_template);
    const dupMsg = isEn ? 'This link has already been published' : '该链接已发布过模板，无需重复发布';
    if (existingTemplate) {
      return {
        kind: 'duplicate',
        message: dupMsg,
        duplicate: {
          existingTemplate,
          duplicateReason:
            typeof data?.duplicate_reason === 'string' ? data.duplicate_reason : undefined,
        },
      };
    }
    return {
      kind: 'rejected',
      message: dupMsg,
    };
  }

  if (status === 409 && code === 'duplicate_in_progress') {
    return { kind: 'in_progress', message: isEn ? 'This link is already being published' : '该链接正在发布处理中，请稍候' };
  }

  if (status === 403 && code === 'ACCESS_TOKEN_SCOPE_DENIED') {
    return {
      kind: 'scope_required',
      message: isEn ? 'Authorize template publishing permission first' : '当前登录凭证尚未授予模板发布权限，请先完成授权',
    };
  }

  if (status === 403 || code === 'AUTH_INSUFFICIENT_PRIVILEGE') {
    return {
      kind: 'forbidden',
      message: isEn ? 'This account lacks template publish permission' : '当前账号暂无模板发布权限',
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
      message: isEn ? 'Timed out. Check Home later to confirm publish status.' : '处理超时，请稍后到首页确认是否已发布',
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

const ADMIN_TAG_DISPLAY_LABELS_EN: Record<string, string> = {
  gesture_dance: 'Hand Dance',
  kpop_beat: 'K-Pop Beat',
  jazz_groove: 'Jazz Groove',
  slow_lookback: 'Lookback',
  outfit_transition: 'Outfit Switch',
  street_walk: 'Street Walk',
  seated_tease: 'Seated Pose',
  lipsync_closeup: 'Lip-Sync',
  pure_desire: 'Soft Glow',
  old_money_gala: 'Evening Gala',
  kpop_idol: 'Idol Stage',
  cool_guofeng: 'Guofeng',
  hk_retro: 'HK Retro',
  quiet_luxury: 'Quiet Luxury',
  sweet_spicy_y2k: 'Y2K',
  island_sunset: 'Sunset Coast',
  french_chic: 'French Chic',
  new_chinese: 'New Chinese',
  hanfu: 'Hanfu',
  silk: 'Silk',
  knit: 'Knit',
  warm_home: 'Warm Home',
  city_street: 'City Street',
  clean_studio: 'Studio',
  garden_courtyard: 'Courtyard',
};

export function formatAdminTagLabels(tags: string[] | undefined, locale?: AppLocale): string[] {
  if (!tags || tags.length === 0) return [];
  const dict = resolveLocale(locale) === 'en' ? ADMIN_TAG_DISPLAY_LABELS_EN : ADMIN_TAG_DISPLAY_LABELS;
  const out: string[] = [];
  for (const raw of tags) {
    const cleaned = sanitizeAdminCopyText(raw);
    if (!cleaned) continue;
    const mapped = dict[cleaned.toLowerCase()];
    const display = mapped ?? (/^[a-z0-9_:-]+$/i.test(cleaned) ? '' : cleaned);
    if (display && !out.includes(display)) {
      out.push(display);
      if (out.length >= 6) break;
    }
  }
  return out;
}

const ADMIN_PUBLISH_PLATFORM_LABELS: Record<string, string> = {
  wechat_channels: '视频号',
  douyin: '抖音',
  xiaohongshu: '小红书',
  kuaishou: '快手',
  tiktok: 'TikTok',
  bilibili: 'B站',
  instagram: 'Instagram',
  x: 'X',
  twitter: 'X',
  youtube: 'YouTube',
  direct: '直链视频',
};

const ADMIN_PUBLISH_PLATFORM_LABELS_EN: Record<string, string> = {
  wechat_channels: 'Channels',
  douyin: 'Douyin',
  xiaohongshu: 'RedNote',
  kuaishou: 'Kuaishou',
  tiktok: 'TikTok',
  bilibili: 'Bilibili',
  instagram: 'Instagram',
  x: 'X',
  twitter: 'X',
  youtube: 'YouTube',
  direct: 'Direct Video',
};

const VALID_ADMIN_PUBLISH_JOB_STATUSES = new Set<AdminPublishJobStatus>([
  'queued',
  'running',
  'succeeded',
  'duplicate',
  'failed',
]);

export function normalizeAdminPublishExtractElements(
  input: readonly string[] | undefined,
): AdminPublishExtractElement[] {
  if (!input || input.length === 0) return [];
  const selected = new Set<AdminPublishExtractElement>();
  for (const raw of input) {
    const key = raw.trim().toLowerCase();
    const mapped =
      key === 'outfit' ? 'costume' : key === 'prop' ? 'furniture' : key;
    if (VALID_ADMIN_PUBLISH_EXTRACT_ELEMENTS.has(mapped as AdminPublishExtractElement)) {
      selected.add(mapped as AdminPublishExtractElement);
    }
  }
  const ordered: AdminPublishExtractElement[] = [];
  for (const item of ADMIN_PUBLISH_EXTRACT_ELEMENTS) {
    if (selected.has(item.id)) ordered.push(item.id);
  }
  return ordered;
}

export function toggleAdminPublishExtractElement(
  current: readonly AdminPublishExtractElement[],
  target: AdminPublishExtractElement,
): AdminPublishExtractElement[] {
  if (current.includes(target)) {
    return current.filter((item) => item !== target);
  }
  return normalizeAdminPublishExtractElements([...current, target]);
}

export function getAdminPublishExtractElementLabel(
  id: AdminPublishExtractElement,
  locale?: AppLocale,
): string {
  if (resolveLocale(locale) === 'en') {
    return ADMIN_PUBLISH_EXTRACT_ELEMENT_LABELS_EN[id] ?? id;
  }
  return ADMIN_PUBLISH_EXTRACT_ELEMENT_LABELS.get(id) ?? id;
}

export function getAdminPublishExtractElementStatusLabel(
  status: AdminPublishExtractElementStatus,
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  switch (status) {
    case 'queued':
      return isEn ? 'Queued' : '排队中';
    case 'running':
      return isEn ? 'Extracting' : '提取中';
    case 'ingested':
      return isEn ? 'Added' : '已入库';
    case 'skipped':
      return isEn ? 'Skipped' : '已跳过';
    case 'failed':
      return isEn ? 'Failed' : '提取失败';
  }
}

export function hasIngestedAdminPublishElements(job: AdminPublishJobDto): boolean {
  return Boolean(job.extracted_elements?.some((item) => item.status === 'ingested'));
}

function parseExtractedElements(raw: unknown): AdminPublishExtractedElementDto[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: AdminPublishExtractedElementDto[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const elemRaw = typeof entry.element === 'string' ? entry.element.trim().toLowerCase() : '';
    const statusRaw = typeof entry.status === 'string' ? entry.status.trim().toLowerCase() : '';
    if (
      !VALID_ADMIN_PUBLISH_EXTRACT_ELEMENTS.has(elemRaw as AdminPublishExtractElement) ||
      !VALID_ADMIN_PUBLISH_ELEMENT_STATUSES.has(statusRaw as AdminPublishExtractElementStatus)
    ) {
      continue;
    }
    out.push({
      element: elemRaw as AdminPublishExtractElement,
      status: statusRaw as AdminPublishExtractElementStatus,
      asset_id: typeof entry.asset_id === 'string' && entry.asset_id.trim() ? entry.asset_id.trim() : undefined,
      title: typeof entry.title === 'string' && entry.title.trim() ? sanitizeAdminCopyText(entry.title) : undefined,
      thumb_url: typeof entry.thumb_url === 'string' && entry.thumb_url.trim() ? entry.thumb_url.trim() : undefined,
      reason: typeof entry.reason === 'string' && entry.reason.trim() ? sanitizeAdminCopyText(entry.reason) : undefined,
    });
  }
  return out.length > 0 ? out : undefined;
}

export function parseAdminPublishJobDto(raw: unknown): AdminPublishJobDto | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const sourceUrl = typeof raw.source_url === 'string' ? raw.source_url.trim() : '';
  const platform = typeof raw.platform === 'string' ? raw.platform.trim() : '';
  const statusRaw = typeof raw.status === 'string' ? raw.status.trim() : '';
  if (!id || !VALID_ADMIN_PUBLISH_JOB_STATUSES.has(statusRaw as AdminPublishJobStatus)) {
    return null;
  }
  const template = parseTemplateDto(raw.template) ?? undefined;
  const existingTemplate = parseTemplateDto(raw.existing_template) ?? undefined;
  const rawElements = Array.isArray(raw.extract_elements)
    ? normalizeAdminPublishExtractElements(
        raw.extract_elements.filter((item): item is string => typeof item === 'string'),
      )
    : [];
  const extractedElements = parseExtractedElements(raw.extracted_elements);
  return {
    id,
    surface: typeof raw.surface === 'string' ? raw.surface.trim() : undefined,
    user_id: typeof raw.user_id === 'number' && Number.isFinite(raw.user_id) ? raw.user_id : undefined,
    source_url: sourceUrl,
    platform,
    status: statusRaw as AdminPublishJobStatus,
    stage: typeof raw.stage === 'string' && raw.stage.trim() ? raw.stage.trim() : undefined,
    error_code: typeof raw.error_code === 'string' ? raw.error_code.trim() : undefined,
    error_message: typeof raw.error_message === 'string' ? raw.error_message.trim() : undefined,
    duplicate_reason:
      typeof raw.duplicate_reason === 'string' ? raw.duplicate_reason.trim() : undefined,
    template,
    category_label: typeof raw.category_label === 'string' ? raw.category_label.trim() : undefined,
    existing_template: existingTemplate,
    extract_elements: rawElements.length > 0 ? rawElements : undefined,
    extracted_elements: extractedElements,
    created_at: typeof raw.created_at === 'string' ? raw.created_at.trim() : '',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at.trim() : '',
  };
}

export function isAdminPublishJobActive(status: AdminPublishJobStatus): boolean {
  return status === 'queued' || status === 'running';
}

export function countActiveAdminPublishJobs(jobs: readonly AdminPublishJobDto[]): number {
  let count = 0;
  for (const job of jobs) {
    if (isAdminPublishJobActive(job.status)) count += 1;
  }
  return count;
}

export function getAdminPublishJobStatusLabel(
  status: AdminPublishJobStatus,
  stage?: string,
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  switch (status) {
    case 'queued':
      return isEn ? 'Queued' : '排队中';
    case 'running':
      return isEn
        ? stage === 'extracting_elements'
          ? 'Extracting'
          : 'Analyzing'
        : stage === 'extracting_elements'
          ? '提取素材中'
          : '解析识别中';
    case 'succeeded':
      return isEn ? 'Published' : '已发布';
    case 'duplicate':
      return isEn ? 'Duplicate' : '已存在';
    case 'failed':
      return isEn ? 'Failed' : '发布失败';
  }
}

export function formatAdminPublishJobSourceLabel(
  job: Pick<AdminPublishJobDto, 'platform' | 'source_url'>,
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  const platformKey = job.platform.trim().toLowerCase();
  const labels = isEn ? ADMIN_PUBLISH_PLATFORM_LABELS_EN : ADMIN_PUBLISH_PLATFORM_LABELS;
  const platformLabel = labels[platformKey] ?? (isEn ? 'Video Link' : '视频链接');
  const rawUrl = job.source_url.trim();
  let tail = '';
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const lastSeg = segments[segments.length - 1] ?? '';
    tail = lastSeg || parsed.hostname.replace(/^www\./i, '');
  } catch {
    tail = '';
  }
  const safeTail = sanitizeAdminCopyText(tail);
  const shortTail = safeTail.length > 20 ? `${safeTail.slice(0, 20)}…` : safeTail;
  return shortTail ? `${platformLabel} ${shortTail}` : platformLabel;
}

function parseJobTimestampMs(iso: string | undefined): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function mergeAdminPublishJobs(
  local: readonly AdminPublishJobDto[],
  remote: readonly AdminPublishJobDto[],
  dismissedIds?: ReadonlySet<string>,
  maxItems = 30,
): AdminPublishJobDto[] {
  const merged = new Map<string, AdminPublishJobDto>();
  for (const item of local) {
    if (!item?.id || dismissedIds?.has(item.id)) continue;
    merged.set(item.id, item);
  }
  for (const item of remote) {
    if (!item?.id || dismissedIds?.has(item.id)) continue;
    const prev = merged.get(item.id);
    if (!prev) {
      merged.set(item.id, item);
      continue;
    }
    const prevActive = isAdminPublishJobActive(prev.status);
    const nextActive = isAdminPublishJobActive(item.status);
    if (!prevActive && nextActive) {
      continue;
    }
    const prevTs = parseJobTimestampMs(prev.updated_at);
    const nextTs = parseJobTimestampMs(item.updated_at);
    if (prevActive && !nextActive) {
      merged.set(item.id, item);
      continue;
    }
    if (prevTs > 0 && nextTs > 0 && nextTs < prevTs) {
      continue;
    }
    merged.set(item.id, item);
  }
  return Array.from(merged.values())
    .sort((a, b) => {
      const diff = parseJobTimestampMs(b.created_at) - parseJobTimestampMs(a.created_at);
      if (diff !== 0) return diff;
      return b.id.localeCompare(a.id);
    })
    .slice(0, Math.max(1, maxItems));
}

const MOCK_EXTRACTED_ELEMENT_TITLES: Record<AdminPublishExtractElement, string> = {
  hair: '黑长直高马尾',
  accessory: '珍珠耳饰',
  makeup: '清透淡妆',
  costume: '绣花旗袍',
  scene: '暖光室内',
  furniture: '手捧鲜花',
};

export function buildMockExtractedElements(
  elements: readonly AdminPublishExtractElement[],
  templateId: string,
): AdminPublishExtractedElementDto[] {
  const ordered = normalizeAdminPublishExtractElements(elements);
  const skipProp = ordered.length > 1 && ordered.includes('furniture');
  return ordered.map((element) => {
    if (element === 'furniture' && skipProp) {
      return {
        element,
        status: 'skipped',
        reason: '画面未出现明显道具',
      };
    }
    return {
      element,
      status: 'ingested',
      asset_id: `dyn-${element}-${templateId.slice(-6)}`,
      title: MOCK_EXTRACTED_ELEMENT_TITLES[element],
    };
  });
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
