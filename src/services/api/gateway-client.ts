import { getApiBaseUrl, getAppEdition, getPublicAssetMarket } from '@/config/env';
import {
  detectCnWireAliasesSupport,
  toCnWireModelId,
} from '@/domain/influencer/cn-model-compliance';
import type { ContentReportPayload } from '@/domain/influencer/content-report';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import {
  DEFAULT_MUTATION_TIMEOUT_MS,
  DEFAULT_READ_TIMEOUT_MS,
  fetchWithTimeout,
  isRequestTimeoutError,
} from '@/domain/influencer/network-resilience';
import type { CompiledStylingRequest } from '@/domain/influencer/styling';
import { parseWorkCaptionResult, type WorkCaptionRequest } from '@/domain/influencer/work-caption-draft';
import type {
  GatewayExploreFeedResponse,
  GatewayExploreItem,
  GatewayExploreSnapshot,
} from '@/domain/influencer/explore-adapter';
import type {
  ExploreSearchSource,
  GatewayExploreSearchHotResponse,
  GatewayExploreSearchResponse,
  GatewayRecordSearchQueryResponse,
} from '@/domain/influencer/template-search';
import type {
  FeedEventsBatchRequest,
  SessionRealtimeSignal,
} from '@/domain/influencer/recommendation-events';
import type { UserPreferencesDto } from '@/domain/influencer/user-preferences';
import {
  SCREENSHOT_ANALYSIS_TIMEOUT_MS,
  type ScreenshotAnalysisRequestDto,
} from '@/domain/influencer/screenshot-analysis';
import {
  PublicStyleCatalogError,
  publicStyleReferenceKey,
  readPublicStyleCollections,
  readPublicStylePage,
  readResolvedPublicStyleUrls,
  type PublicStyleCollection,
  type PublicStyleReference,
  type PublicStyleUsage,
} from '@/domain/influencer/public-style-assets';
import type {
  AppBillingCatalog,
  AppBillingMe,
  AppBillingOrder,
  AppBillingRestoreResult,
} from '@/domain/influencer/app-billing';
import type {
  AppReferralBindResponse,
  AppReferralMe,
} from '@/domain/influencer/app-referral';
import type {
  AdminPublishAsyncResponse,
  AdminPublishExtractElement,
  AdminPublishJobsResponse,
  AdminPublishTemplateResponse,
} from '@/domain/influencer/admin-template-publish';
import type { LinkImportReportPayload } from '@/domain/influencer/link-telemetry';
import type { TelemetryEventsBatchPayload } from '@/domain/influencer/product-analytics';
import type {
  ResearchVideoGatewayDto,
  ResearchVideoVariantDto,
} from '@/domain/influencer/research-video';
import {
  chunkFileIdsForStatusProbe,
  parseGatewayFileStatusResponse,
  type GatewayFileStatusEntry,
} from '@/domain/influencer/asset-availability';
import type {
  CharacterTier,
  IdentityAspectRatio,
  IdentityFraming,
  IdentityModelVersion,
  IdentityReferenceUpload,
  IdentityResolution,
  IdentityViewMode,
  InfluencerTask,
  MotionMode,
  Selection,
  StyleDimensionId,
  StylingPromptMode,
  TaskKind,
} from '@/domain/influencer/types';

export type { ResearchVideoGatewayDto as ResearchVideoResponseDto, ResearchVideoVariantDto };

// The gateway reads, probes and stores a validated video copy before returning a task ID.
const VIDEO_UPSCALE_SUBMIT_TIMEOUT_MS = 300_000;

export class GatewayError extends Error {
  code: string;
  status: number;
  retryable?: boolean;
  retryAfterSec?: number;
  data?: unknown;

  constructor(
    message: string,
    code: string = 'gateway_error',
    status: number = 400,
    extra?: { retryable?: boolean; retryAfterSec?: number; data?: unknown },
  ) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryable = extra?.retryable;
    this.retryAfterSec = extra?.retryAfterSec;
    this.data = extra?.data;
  }

  get isInsufficientCredits(): boolean {
    return (
      this.status === 402 ||
      this.code === 'insufficient_user_quota' ||
      this.code === 'insufficient_balance' ||
      this.code === 'insufficient_credits'
    );
  }

  get isAuthOrScopeError(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

async function requestJson<T>(
  path: string,
  token: string | null,
  init: RequestInit = {},
  opts?: { timeoutMs?: number; onRawBody?: (rawBody: Record<string, unknown>) => void },
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept-Language': getActiveLocaleSnapshot(),
    'X-Starmiro-Edition': getAppEdition(),
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const method = (init.method ?? 'GET').toUpperCase();
  const timeoutMs =
    opts?.timeoutMs ??
    (method === 'GET' || method === 'HEAD' ? DEFAULT_READ_TIMEOUT_MS : DEFAULT_MUTATION_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${getApiBaseUrl()}${path}`,
      {
        ...init,
        headers,
      },
      timeoutMs,
    );
  } catch (err) {
    if (isRequestTimeoutError(err)) {
      throw new GatewayError('请求超时，请稍后重试', 'request_timeout', 408, { retryable: true });
    }
    throw err;
  }

  const body = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    code?: string;
    message?: string;
    msg?: string;
    retryable?: boolean;
    retry_after_sec?: number;
    error?: { code?: string; message?: string };
    data?: T;
  };

  if (!res.ok || body.success === false) {
    const code = body.code ?? body.error?.code ?? `http_${res.status}`;
    const msg = body.message ?? body.msg ?? body.error?.message ?? '请求失败，请稍后重试';
    throw new GatewayError(msg, code, res.status, {
      retryable: body.retryable,
      retryAfterSec: typeof body.retry_after_sec === 'number' ? body.retry_after_sec : undefined,
      data: body.data,
    });
  }

  opts?.onRawBody?.(body as Record<string, unknown>);
  return (body.data !== undefined ? body.data : (body as unknown as T));
}

export interface SelfUserInfo {
  id: number;
  username: string;
  display_name?: string;
  avatar_url?: string;
  quota: number;
  role?: number;
  permissions?: {
    influencer_admin_write?: boolean;
    admin_permissions?: {
      admin_console?: {
        full_access?: boolean;
        [key: string]: unknown;
      };
      influencer_preset?: {
        publish?: boolean;
        [key: string]: unknown;
      };
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  phone_masked?: string;
  email_masked?: string;
  email?: string;
  wechat_open_bound?: boolean;
  google_bound?: boolean;
  apple_bound?: boolean;
}

export interface CliTaskListResponse {
  items: InfluencerTask[];
  total: number;
  page: number;
  page_size: number;
}

export interface CreateStylingPayload {
  request_id: string;
  mode?: StylingPromptMode;
  model?: string;
  model_version?: IdentityModelVersion;
  resolution?: IdentityResolution;
  aspect_ratio?: IdentityAspectRatio;
  framing?: IdentityFraming;
  subject_images: string[];
  references?: CompiledStylingRequest['references'];
  surface?: 'app';
  selection?: Selection;
  preset_id?: string;
  prompt?: string;
  use_free_onboarding_single_view?: boolean;
}

export interface CreateStyleExtractPayload {
  request_id: string;
  dimension: StyleDimensionId;
  image_url: string;
  source_kind?: 'video_frame' | 'album' | 'preset';
  source_time_sec?: number;
  surface?: 'app';
}

export interface CreateVideoUpscalePayload {
  request_id: string;
  surface?: 'app';
  media_type: 'video';
  model: string;
  source_task_id?: string;
  video_url?: string;
  resolution?: string;
  resolution_limit?: number;
  fps?: number;
  bitrate_level?: string;
  bitrate?: number;
  scene?: string;
  enhance_style?: string;
}

export interface CreateImageUpscalePayload {
  request_id: string;
  surface?: 'app';
  media_type: 'image';
  model: string;
  source_task_id?: string;
  image_url?: string;
  image_urls?: string[];
  resolution?: string;
  output_format?: string;
}

export type CreateUpscalePayload = CreateVideoUpscalePayload | CreateImageUpscalePayload;

const PUBLIC_STYLE_PAGE_SIZE = 24;

let cnWireAliasesEnabled = false;

/** Reports whether the active CN gateway session negotiated `om-*-cn` wire aliases. */
export function isCnWireAliasesEnabled(): boolean {
  return cnWireAliasesEnabled;
}

/** Updates the session wire-alias negotiation flag (intended for deterministic tests). */
export function setCnWireAliasesEnabledForTest(enabled: boolean): void {
  cnWireAliasesEnabled = enabled;
}

function encodeOutboundModel(model?: string): string | undefined {
  if (!model || !cnWireAliasesEnabled || getAppEdition() !== 'cn') {
    return model;
  }
  return toCnWireModelId(model);
}

export const gatewayApi = {
  fetchTaxonomy(token: string | null) {
    return requestJson<Record<string, unknown>>('/api/influencer/taxonomy', token);
  },

  fetchPresets(token: string | null) {
    return requestJson<{ items: unknown[] }>('/api/influencer/presets', token);
  },

  fetchExplore(token: string | null) {
    // Both native and H5 belong to the app catalog. The global web workspace has its own feed.
    return requestJson<GatewayExploreSnapshot>('/api/influencer/explore?surface=app', token);
  },

  fetchExploreTemplateById(token: string | null, templateId: string) {
    return requestJson<GatewayExploreItem | { item?: GatewayExploreItem }>(
      `/api/influencer/v1/explore/templates/${encodeURIComponent(templateId)}?surface=app`,
      token,
    );
  },

  fetchExploreFeed(
    token: string | null,
    params: {
      category?: string;
      cursor?: string | null;
      pageSize?: number;
      sessionId?: string;
      refresh?: boolean;
      sessionSignals?: readonly SessionRealtimeSignal[];
    } = {},
    headers?: Record<string, string>,
    options?: { signal?: AbortSignal },
  ) {
    const query = new URLSearchParams({ surface: 'app' });
    if (params.category?.trim()) {
      query.set('category', params.category.trim());
    }
    if (params.cursor?.trim()) {
      query.set('cursor', params.cursor.trim());
    }
    if (typeof params.pageSize === 'number' && Number.isFinite(params.pageSize) && params.pageSize > 0) {
      query.set('page_size', String(Math.round(params.pageSize)));
    }
    if (params.sessionId?.trim()) {
      query.set('session_id', params.sessionId.trim());
    }
    if (params.refresh) {
      query.set('refresh', '1');
    }
    if (params.sessionSignals && params.sessionSignals.length > 0) {
      query.set('session_signals', JSON.stringify(params.sessionSignals));
    }
    return requestJson<GatewayExploreFeedResponse>(
      `/api/influencer/v1/explore/feed?${query.toString()}`,
      token,
      { headers, signal: options?.signal },
    );
  },

  searchExploreTemplates(
    token: string | null,
    params: {
      query: string;
      cursor?: string | null;
      pageSize?: number;
    },
    headers?: Record<string, string>,
    options?: { signal?: AbortSignal },
  ) {
    const query = new URLSearchParams({
      surface: 'app',
      q: params.query.trim(),
    });
    if (params.cursor?.trim()) {
      query.set('cursor', params.cursor.trim());
    }
    if (typeof params.pageSize === 'number' && Number.isFinite(params.pageSize) && params.pageSize > 0) {
      query.set('page_size', String(Math.round(params.pageSize)));
    }
    return requestJson<GatewayExploreSearchResponse>(
      `/api/influencer/v1/explore/search?${query.toString()}`,
      token,
      { headers, signal: options?.signal },
    );
  },

  fetchExploreHotSearches(
    token: string | null,
    limit: number = 10,
    headers?: Record<string, string>,
    options?: { signal?: AbortSignal },
  ) {
    const safeLimit = Math.max(1, Math.min(20, Math.round(limit)));
    return requestJson<GatewayExploreSearchHotResponse>(
      `/api/influencer/v1/explore/search/hot?surface=app&limit=${safeLimit}`,
      token,
      { headers, signal: options?.signal },
    );
  },

  recordExploreSearchQuery(
    token: string | null,
    payload: {
      query: string;
      result_count: number;
      source: ExploreSearchSource;
    },
    headers?: Record<string, string>,
  ) {
    return requestJson<GatewayRecordSearchQueryResponse>(
      '/api/influencer/v1/explore/search/queries',
      token,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...payload, surface: 'app' }),
      },
      { timeoutMs: 8_000 },
    );
  },

  fetchUserPreferences(token: string) {
    return requestJson<UserPreferencesDto>('/api/influencer/v1/profile/preferences', token);
  },

  upsertUserPreferences(token: string, payload: UserPreferencesDto) {
    return requestJson<UserPreferencesDto>('/api/influencer/v1/profile/preferences', token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  analyzeProfileScreenshot(
    token: string,
    payload: ScreenshotAnalysisRequestDto,
  ) {
    return requestJson<Record<string, unknown>>(
      '/api/influencer/v1/profile/analyze-screenshot',
      token,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      { timeoutMs: SCREENSHOT_ANALYSIS_TIMEOUT_MS },
    );
  },

  fetchFavoriteTemplates(token: string) {
    return requestJson<{ items?: unknown[] }>(
      '/api/influencer/v1/explore/favorites?surface=app',
      token,
    );
  },

  saveFavoriteTemplate(token: string, templateId: string) {
    return requestJson<void>(
      `/api/influencer/v1/explore/favorites/${encodeURIComponent(templateId)}`,
      token,
      {
        method: 'PUT',
        body: JSON.stringify({ surface: 'app' }),
      },
    );
  },

  removeFavoriteTemplate(token: string, templateId: string) {
    return requestJson<void>(
      `/api/influencer/v1/explore/favorites/${encodeURIComponent(templateId)}?surface=app`,
      token,
      {
        method: 'DELETE',
      },
    );
  },

  reportFeedEvents(
    token: string,
    payload: FeedEventsBatchRequest,
    headers?: Record<string, string>,
  ) {
    return requestJson<void>(
      '/api/influencer/v1/events/batch',
      token,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      },
      { timeoutMs: 8_000 },
    );
  },

  async reportTelemetryEvents(
    token: string | null,
    payload: TelemetryEventsBatchPayload,
    headers?: Record<string, string>,
  ): Promise<void> {
    const reqHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Starmiro-Edition': getAppEdition(),
      ...headers,
    };
    const cleanToken = typeof token === 'string' && token.trim() ? token.trim() : null;
    if (cleanToken) {
      reqHeaders.Authorization = `Bearer ${cleanToken}`;
    }
    const res = await fetchWithTimeout(
      `${getApiBaseUrl()}/api/influencer/v1/telemetry/events`,
      {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify(payload),
      },
      8_000,
    );
    if (!res.ok) {
      throw new Error(`telemetry HTTP ${res.status}`);
    }
  },

  async fetchPublicStyleAssets(
    usage: PublicStyleUsage,
    options: {
      page?: number;
      version?: string;
      collection?: string;
      subcategory?: string;
      facets?: Readonly<Record<string, string>>;
      q?: string;
      shuffleSeed?: string;
      signal?: AbortSignal;
    } = {},
  ) {
    const page = options.page ?? 1;
    const market = getPublicAssetMarket();
    const locale = getActiveLocaleSnapshot();
    const query = new URLSearchParams({
      surface: 'app',
      market,
      usage,
      media_type: 'image',
      page: String(page),
      page_size: String(PUBLIC_STYLE_PAGE_SIZE),
    });
    if (options.version) query.set('version', options.version);
    if (options.collection) query.set('collection', options.collection);
    const subcategory = options.subcategory?.trim();
    if (subcategory && subcategory !== 'all') query.set('subcategory', subcategory);
    if (options.facets) {
      for (const key of Object.keys(options.facets).sort()) {
        const val = options.facets[key]?.trim();
        if (val) query.set(`facet.${key}`, val);
      }
    }
    const search = options.q?.trim();
    if (search) query.set('q', search);
    if (options.shuffleSeed && !search && !options.collection) {
      query.set('shuffle_seed', options.shuffleSeed);
    }
    const raw = await requestJson<unknown>(`/api/assets/v1/items?${query}`, null, { signal: options.signal }, { timeoutMs: 15_000 });
    const result = readPublicStylePage(raw, usage, getApiBaseUrl(), market, locale);
    if (result.page !== page || (options.version && result.version !== options.version)) {
      throw new PublicStyleCatalogError();
    }
    return result;
  },

  async fetchFeaturedStyleAssets(
    usage: PublicStyleUsage,
    collection: PublicStyleCollection,
    version: string,
    signal?: AbortSignal,
  ) {
    const assets = [];
    const limit = Math.max(1, Math.ceil(collection.items.length / PUBLIC_STYLE_PAGE_SIZE));
    for (let page = 1; page <= limit; page++) {
      const result = await gatewayApi.fetchPublicStyleAssets(usage, {
        page, version, collection: collection.id, signal,
      });
      assets.push(...result.assets);
      if (!result.hasMore) return assets;
    }
    throw new PublicStyleCatalogError();
  },

  async fetchPublicStyleCollections(signal?: AbortSignal) {
    const market = getPublicAssetMarket();
    const raw = await requestJson<unknown>(`/api/assets/v1/collections?surface=app&market=${market}`, null, { signal }, { timeoutMs: 15_000 });
    return readPublicStyleCollections(raw);
  },

  async resolvePublicStyleReferences(items: readonly PublicStyleReference[]) {
    if (!items.length) return new Map<string, string>();
    const market = getPublicAssetMarket();
    try {
      const raw = await requestJson<unknown>(`/api/assets/v1/resolve?market=${market}`, null, {
        method: 'POST',
        body: JSON.stringify({ surface: 'app', items }),
      }, { timeoutMs: 15_000 });
      return readResolvedPublicStyleUrls(raw, items, getApiBaseUrl(), market);
    } catch (error) {
      if (error instanceof GatewayError && (error.status === 404 || error.status === 410)) {
        throw new PublicStyleCatalogError('参考素材已不可用，请重新选择');
      }
      if (error instanceof PublicStyleCatalogError) throw error;
      throw new PublicStyleCatalogError();
    }
  },

  async verifyPublicStyleReference(
    item: PublicStyleReference,
  ): Promise<{ status: 'valid'; url: string } | { status: 'unavailable' } | { status: 'error' }> {
    const market = getPublicAssetMarket();
    try {
      const raw = await requestJson<unknown>(
        `/api/assets/v1/resolve?market=${market}`,
        null,
        {
          method: 'POST',
          body: JSON.stringify({ surface: 'app', items: [item] }),
        },
        { timeoutMs: 12_000 },
      );
      const resolved = readResolvedPublicStyleUrls(raw, [item], getApiBaseUrl(), market);
      const url = resolved.get(publicStyleReferenceKey(item));
      return url ? { status: 'valid', url } : { status: 'error' };
    } catch (error) {
      if (error instanceof GatewayError && (error.status === 404 || error.status === 410)) {
        return { status: 'unavailable' };
      }
      return { status: 'error' };
    }
  },

  submitContentReport(token: string | null, payload: ContentReportPayload) {
    return requestJson<{ report_id?: string }>('/api/influencer/v1/reports', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  fetchOptions(token: string, options?: { signal?: AbortSignal }) {
    return requestJson<Record<string, unknown>>('/api/influencer/v1/options?surface=app', token, {
      signal: options?.signal,
    });
  },

  fetchSelf(token: string, opts?: { timeoutMs?: number }) {
    return requestJson<SelfUserInfo>(
      '/api/user/self',
      token,
      {},
      opts?.timeoutMs ? { timeoutMs: opts.timeoutMs } : undefined,
    );
  },

  updateProfileDisplayName(token: string, displayName: string) {
    return requestJson<{
      id?: number;
      username?: string;
      display_name?: string;
      avatar_url?: string;
    }>('/api/influencer/v1/profile', token, {
      method: 'PUT',
      body: JSON.stringify({ display_name: displayName }),
    });
  },

  async fetchPricing(token: string | null) {
    const isCn = getAppEdition() === 'cn';
    const headers = isCn ? { 'X-Omnimux-Wire-Alias': '1' } : undefined;
    let rawEnvelope: Record<string, unknown> | undefined;
    const res = await requestJson<Record<string, unknown> | unknown[]>(
      '/api/pricing',
      token,
      headers ? { headers } : undefined,
      isCn
        ? {
            onRawBody: (rawBody) => {
              rawEnvelope = rawBody;
            },
          }
        : undefined,
    );
    if (isCn) {
      cnWireAliasesEnabled = detectCnWireAliasesSupport(rawEnvelope ?? res);
    } else {
      cnWireAliasesEnabled = false;
    }
    return res;
  },

  fetchUserGroups(token: string) {
    return requestJson<Record<string, { ratio: number; desc?: string }>>('/api/user/self/groups', token);
  },

  createCharacter(
    token: string,
    payload:
      | {
          request_id: string;
          surface?: 'app';
          tier: CharacterTier;
          selection: Selection;
          brief: string;
          image_url?: string;
        }
      | {
          request_id: string;
          surface?: 'app';
          model?: string;
          model_version?: IdentityModelVersion;
          view_mode?: IdentityViewMode;
          prompt?: string;
          aspect_ratio?: IdentityAspectRatio;
          framing?: IdentityFraming;
          resolution?: IdentityResolution;
          reference_images?: IdentityReferenceUpload[];
          identity_lock?: boolean;
          tier?: CharacterTier;
          selection?: Selection;
          use_free_onboarding_multiview?: boolean;
        },
    opts?: { deviceId?: string },
  ) {
    const encodedModel =
      'model' in payload ? encodeOutboundModel(payload.model) : undefined;
    const outgoing =
      'model' in payload && encodedModel !== payload.model
        ? { ...payload, model: encodedModel, surface: payload.surface ?? 'app' }
        : { ...payload, surface: payload.surface ?? 'app' };
    return requestJson<InfluencerTask>('/api/influencer/v1/characters', token, {
      method: 'POST',
      headers: opts?.deviceId ? { 'X-Starmiro-Device-Id': opts.deviceId } : undefined,
      body: JSON.stringify(outgoing),
    });
  },

  createStyling(token: string, payload: CreateStylingPayload) {
    const encodedModel = encodeOutboundModel(payload.model);
    const outgoing =
      encodedModel !== payload.model
        ? { ...payload, model: encodedModel, surface: payload.surface ?? 'app' }
        : { ...payload, surface: payload.surface ?? 'app' };
    return requestJson<InfluencerTask>('/api/influencer/v1/styling', token, {
      method: 'POST',
      body: JSON.stringify(outgoing),
    });
  },

  createStyleExtract(token: string, payload: CreateStyleExtractPayload) {
    return requestJson<InfluencerTask>('/api/influencer/v1/style-extracts', token, {
      method: 'POST',
      body: JSON.stringify({ ...payload, surface: payload.surface ?? 'app' }),
    });
  },

  createMultiView(token: string, parentTaskId: string, requestId: string) {
    return requestJson<InfluencerTask>(
      `/api/influencer/v1/characters/${encodeURIComponent(parentTaskId)}/multiview`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ request_id: requestId, surface: 'app' }),
      },
    );
  },

  startRecreateAnalysis(
    token: string,
    payload: {
      surface?: 'app';
      video_url: string;
      image_urls: string[];
      prompt: string;
      resolution: '480p' | '720p' | '1080p';
    },
  ) {
    return requestJson<{ task_id: string; status: string }>('/api/influencer/v1/recreations/analyze', token, {
      method: 'POST',
      body: JSON.stringify({ ...payload, surface: payload.surface ?? 'app' }),
    });
  },

  pollRecreateAnalysis(token: string, taskId: string) {
    return requestJson<{
      task_id: string;
      status: 'running' | 'success' | 'failed';
      prompt?: string;
      duration_sec?: number;
      message?: string;
    }>(`/api/influencer/v1/recreations/${encodeURIComponent(taskId)}`, token);
  },

  createVideo(
    token: string,
    payload: {
      request_id: string;
      surface?: 'app';
      mode: MotionMode;
      image_urls: string[];
      image_tags?: string[];
      video_url?: string;
      character_task_id?: string;
      video_task_id?: string;
      resolution: '480p' | '720p' | '1080p';
      quality_tier?: 'fast' | 'pro';
      aspect_ratio?: string;
      prompt?: string;
      duration_sec?: number;
      source_import_id?: string;
      rec_trace_id?: string;
    },
  ) {
    return requestJson<InfluencerTask>('/api/influencer/v1/videos', token, {
      method: 'POST',
      body: JSON.stringify({ ...payload, surface: payload.surface ?? 'app' }),
    });
  },

  createUpscale(token: string, payload: CreateUpscalePayload) {
    const encodedModel = encodeOutboundModel(payload.model) ?? payload.model;
    const outgoing =
      encodedModel !== payload.model
        ? { ...payload, model: encodedModel, surface: payload.surface ?? 'app' }
        : { ...payload, surface: payload.surface ?? 'app' };
    return requestJson<InfluencerTask>(
      '/api/influencer/v1/upscales',
      token,
      { method: 'POST', body: JSON.stringify(outgoing) },
      payload.media_type === 'video' ? { timeoutMs: VIDEO_UPSCALE_SUBMIT_TIMEOUT_MS } : undefined,
    );
  },

  listTasks(token: string, page: number = 1, pageSize: number = 20, kind?: TaskKind) {
    const kindParam = kind ? `&kind=${encodeURIComponent(kind)}` : '';
    return requestJson<CliTaskListResponse>(
      `/api/influencer/v1/tasks?page=${page}&page_size=${pageSize}${kindParam}`,
      token,
    );
  },

  async getWorkCaptionAvailability(token: string, taskId: string, signal?: AbortSignal) {
    const data = await requestJson<{ can_generate?: unknown }>(
      `/api/influencer/v1/tasks/${encodeURIComponent(taskId)}/caption`,
      token,
      { signal },
    );
    if (typeof data?.can_generate !== 'boolean') {
      throw new GatewayError('Invalid caption availability response', 'caption_unavailable', 503);
    }
    return data.can_generate;
  },

  async generateWorkCaption(token: string, taskId: string, request: WorkCaptionRequest, signal?: AbortSignal) {
    const data = await requestJson<unknown>(
      `/api/influencer/v1/tasks/${encodeURIComponent(taskId)}/caption`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          request_id: request.requestId,
          previous_revision: request.previousRevision,
        }),
        signal,
      },
    );
    const caption = parseWorkCaptionResult(data);
    if (!caption) {
      throw new GatewayError('Invalid work caption response', 'caption_unavailable', 503);
    }
    return caption;
  },

  getRequestStatus(token: string, requestId: string) {
    return requestJson<InfluencerTask>(
      `/api/influencer/v1/requests/${encodeURIComponent(requestId)}`,
      token,
    );
  },

  extractResearchVideo(
    token: string,
    payload: { url: string; quality?: string; dry_run?: boolean; telemetry_opt_out?: boolean },
    headers?: Record<string, string>,
  ) {
    return requestJson<ResearchVideoGatewayDto>(
      '/api/research/v1/video',
      token,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      },
      { timeoutMs: 60_000 },
    );
  },

  reportLinkImport(
    token: string,
    payload: LinkImportReportPayload,
    headers?: Record<string, string>,
  ) {
    return requestJson<{ import_id?: string }>(
      '/api/influencer/v1/link-imports',
      token,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      },
      { timeoutMs: 8_000 },
    );
  },

  publishAdminExploreTemplateFromLink(
    token: string,
    payload: {
      url: string;
      title?: string;
      category?: string;
      tags?: string[];
      extract_elements?: AdminPublishExtractElement[];
    },
  ) {
    const body =
      payload.extract_elements && payload.extract_elements.length > 0
        ? payload
        : {
            url: payload.url,
            ...(payload.title !== undefined ? { title: payload.title } : {}),
            ...(payload.category !== undefined ? { category: payload.category } : {}),
            ...(payload.tags !== undefined ? { tags: payload.tags } : {}),
          };
    return requestJson<AdminPublishTemplateResponse>(
      '/api/influencer/admin/explore/app/publish-link',
      token,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
      { timeoutMs: payload.extract_elements?.length ? 300_000 : 120_000 },
    );
  },

  publishAdminExploreTemplateFromLinkAsync(
    token: string,
    payload: {
      url: string;
      title?: string;
      category?: string;
      tags?: string[];
      extract_elements?: AdminPublishExtractElement[];
    },
  ) {
    const body: Record<string, unknown> = {
      url: payload.url,
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.category !== undefined ? { category: payload.category } : {}),
      ...(payload.tags !== undefined ? { tags: payload.tags } : {}),
      async: true,
    };
    if (payload.extract_elements && payload.extract_elements.length > 0) {
      body.extract_elements = payload.extract_elements;
    }
    return requestJson<AdminPublishAsyncResponse>(
      '/api/influencer/admin/explore/app/publish-link',
      token,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
      { timeoutMs: 20_000 },
    );
  },

  fetchAdminExplorePublishJobs(token: string, limit = 20) {
    const clamped = Math.max(1, Math.min(30, Math.round(limit)));
    return requestJson<AdminPublishJobsResponse>(
      `/api/influencer/admin/explore/app/publish-link/jobs?limit=${clamped}`,
      token,
      undefined,
      { timeoutMs: 12_000 },
    );
  },

  fetchBillingCatalog(token: string, options?: { signal?: AbortSignal; timeoutMs?: number }) {
    return requestJson<AppBillingCatalog>(
      '/api/influencer/v1/billing/catalog',
      token,
      {
        signal: options?.signal,
      },
      options?.timeoutMs ? { timeoutMs: options.timeoutMs } : undefined,
    );
  },

  fetchBillingMe(token: string, opts?: { timeoutMs?: number }) {
    return requestJson<AppBillingMe>(
      '/api/influencer/v1/billing/me',
      token,
      {},
      opts?.timeoutMs ? { timeoutMs: opts.timeoutMs } : undefined,
    );
  },

  verifyAppleTransaction(token: string, signedTransactionInfo: string) {
    return requestJson<{
      replayed: boolean;
      order: AppBillingOrder;
      billing: AppBillingMe;
    }>('/api/influencer/v1/billing/apple/verify', token, {
      method: 'POST',
      body: JSON.stringify({ signed_transaction_info: signedTransactionInfo }),
    });
  },

  restoreApplePurchases(token: string, signedTransactions: string[]) {
    return requestJson<AppBillingRestoreResult>(
      '/api/influencer/v1/billing/apple/restore',
      token,
      {
        method: 'POST',
        body: JSON.stringify({ signed_transactions: signedTransactions }),
      },
    );
  },

  fetchBillingOrders(token: string, page = 1, pageSize = 20) {
    return requestJson<{
      items: AppBillingOrder[];
      total: number;
      page: number;
      page_size: number;
    }>(`/api/influencer/v1/billing/orders?page=${page}&page_size=${pageSize}`, token);
  },

  fetchReferralMe(token: string, deviceId?: string | null) {
    const headers = deviceId?.trim() ? { 'X-Starmiro-Device-Id': deviceId.trim() } : undefined;
    return requestJson<AppReferralMe>(
      '/api/influencer/v1/referral/me',
      token,
      headers ? { headers } : undefined,
      { timeoutMs: DEFAULT_READ_TIMEOUT_MS },
    );
  },

  bindReferralCode(
    token: string,
    payload: { code: string; device_id?: string | null },
  ) {
    const cleanDeviceId = payload.device_id?.trim() || '';
    const body: { code: string; device_id?: string } = { code: payload.code };
    if (cleanDeviceId) {
      body.device_id = cleanDeviceId;
    }
    return requestJson<AppReferralBindResponse>(
      '/api/influencer/v1/referral/bind',
      token,
      {
        method: 'POST',
        headers: cleanDeviceId ? { 'X-Starmiro-Device-Id': cleanDeviceId } : undefined,
        body: JSON.stringify(body),
      },
      { timeoutMs: DEFAULT_MUTATION_TIMEOUT_MS },
    );
  },

  async checkFilesStatus(
    token: string,
    fileIds: readonly string[],
  ): Promise<Record<string, GatewayFileStatusEntry>> {
    const chunks = chunkFileIdsForStatusProbe(fileIds);
    if (chunks.length === 0) return {};
    const merged: Record<string, GatewayFileStatusEntry> = {};
    const nowMs = Date.now();
    for (const chunk of chunks) {
      const res = await requestJson<{ items?: Record<string, unknown> }>(
        '/api/influencer/v1/files/status',
        token,
        {
          method: 'POST',
          body: JSON.stringify({ file_ids: chunk }),
        },
        { timeoutMs: DEFAULT_READ_TIMEOUT_MS },
      );
      Object.assign(merged, parseGatewayFileStatusResponse(res, nowMs));
    }
    return merged;
  },
};
