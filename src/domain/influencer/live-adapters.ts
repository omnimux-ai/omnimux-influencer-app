import type {
  InfluencerTask,
  PolishLevel,
  Selection,
  StreamerIdentity,
} from './types';

export interface LivePricingConfig {
  videoPricePerSecUsd: number;
  characterUnitPriceUsd: number;
  groupRatio: number;
  isLiveSynced: boolean;
}

export const DEFAULT_PRICING_CONFIG: LivePricingConfig = {
  videoPricePerSecUsd: 0.11,
  characterUnitPriceUsd: 0.4,
  groupRatio: 1,
  isLiveSynced: false,
};

export interface GatewayCapabilities {
  creationEnabled: boolean | null;
  video1080pAvailable: boolean | null;
  characterAvailable: boolean | null;
  referenceImageAvailable: boolean | null;
  multiviewAvailable: boolean | null;
}

const CHARACTER_ROUTE_UNAVAILABLE_CODES = new Set([
  'creation_route_unavailable',
  'generation_route_unavailable',
  'reference_route_unavailable',
  'influencer_creation_disabled',
]);

export function shouldUseDirectPhotoIdentityFallback(caps: GatewayCapabilities): boolean {
  return caps.characterAvailable === false || caps.referenceImageAvailable === false;
}

export function isCharacterRouteUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { status?: unknown; code?: unknown };
  if (candidate.status === 503) return true;
  return (
    typeof candidate.code === 'string' &&
    CHARACTER_ROUTE_UNAVAILABLE_CODES.has(candidate.code)
  );
}

const DEFAULT_PROGRESS_BY_STATUS: Record<string, number> = {
  waiting: 12,
  submitting: 28,
  queued: 38,
  analyzing: 45,
  running: 68,
  reconciling: 82,
  succeeded: 100,
  failed: 0,
  failed_credits: 0,
};

const MODE_LABELS: Record<string, string> = {
  motion: '深度动捕',
  replace: '对象替换',
  recreate: '爆款复刻',
};

const ACTIVE_STATUSES = new Set<string>([
  'waiting',
  'submitting',
  'reconciling',
  'queued',
  'analyzing',
  'running',
]);

/**
 * Maps streamer polish & makeup picks strictly onto valid normal-tier gateway taxonomy IDs.
 */
export function buildStreamerCharacterSelection(
  polishLevel: PolishLevel,
  makeupId: string,
): Selection {
  return {
    gender: ['female'],
    ethnicity_origin_base: ['east_asian'],
    age: ['adult'],
    skin_tone: polishLevel === 'porcelain' ? ['st_porcelain'] : ['st_fair'],
    hair: ['hair_long'],
    hair_colour: makeupId === 'kpop' ? ['hc_chestnut'] : ['hc_black'],
    aesthetic: makeupId === 'gala' || makeupId === 'cn' ? ['retro'] : ['casual'],
    accessory: makeupId === 'gala' ? ['acc_jewelry'] : ['acc_none'],
  };
}

export function parseGatewayCapabilities(
  optionsPayload: Record<string, unknown> | null | undefined,
): GatewayCapabilities {
  if (!optionsPayload || typeof optionsPayload !== 'object') {
    return {
      creationEnabled: null,
      video1080pAvailable: null,
      characterAvailable: null,
      referenceImageAvailable: null,
      multiviewAvailable: null,
    };
  }
  const creationEnabled =
    typeof optionsPayload.creation_enabled === 'boolean'
      ? optionsPayload.creation_enabled
      : null;

  const videoObj = optionsPayload.video;
  const resolutions =
    videoObj && typeof videoObj === 'object'
      ? (videoObj as Record<string, unknown>).resolutions
      : undefined;
  const res1080 =
    resolutions && typeof resolutions === 'object'
      ? (resolutions as Record<string, unknown>)['1080p']
      : undefined;
  const video1080pAvailable =
    res1080 && typeof res1080 === 'object' && typeof (res1080 as Record<string, unknown>).available === 'boolean'
      ? ((res1080 as Record<string, unknown>).available as boolean)
      : null;

  const availabilityObj =
    optionsPayload.availability && typeof optionsPayload.availability === 'object'
      ? (optionsPayload.availability as Record<string, unknown>)
      : null;
  const characterAvailable =
    availabilityObj && typeof availabilityObj.character === 'boolean'
      ? availabilityObj.character
      : null;
  const referenceImageAvailable =
    availabilityObj && typeof availabilityObj.reference_image === 'boolean'
      ? availabilityObj.reference_image
      : null;
  const multiviewAvailable =
    availabilityObj && typeof availabilityObj.multiview === 'boolean'
      ? availabilityObj.multiview
      : null;

  return {
    creationEnabled,
    video1080pAvailable,
    characterAvailable,
    referenceImageAvailable,
    multiviewAvailable,
  };
}

export function normalizeGatewayTask(task: InfluencerTask): InfluencerTask {
  const artifacts = Array.isArray(task.artifacts) ? task.artifacts : [];
  const input = task.input && typeof task.input === 'object' ? task.input : undefined;

  const mode = task.mode ?? input?.mode;
  const durationSec = task.duration_sec ?? input?.duration_sec;
  const tier = task.tier ?? input?.tier;
  const parentTaskId = task.parent_task_id ?? input?.parent_task_id;
  const resolution = input?.resolution;

  let videoUri = task.video_uri;
  let imageUri = task.image_uri;
  let multiviewUri = task.multiview_uri;
  let multiviewStatus = task.multiview_status;

  for (const art of artifacts) {
    const keyLower = (art.key ?? '').toLowerCase();
    const isVideo = art.type === 'video' || (art.mime_type ?? '').startsWith('video/');
    if (isVideo && !videoUri && art.content_url) {
      videoUri = art.content_url;
    }
    if (!imageUri && art.thumbnail_url) {
      imageUri = art.thumbnail_url;
    }
    const isImage = art.type === 'image' || (art.mime_type ?? '').startsWith('image/');
    if (isImage) {
      const isMultiview = keyLower.includes('multiview') || keyLower.includes('sheet');
      if (isMultiview && art.content_url) {
        multiviewUri = art.content_url;
        multiviewStatus = 'succeeded';
      } else if (!imageUri && art.content_url) {
        imageUri = art.content_url;
      } else if (
        task.kind === 'character' &&
        !multiviewUri &&
        art.content_url &&
        art.content_url !== imageUri
      ) {
        multiviewUri = art.content_url;
        multiviewStatus = 'succeeded';
      }
    }
  }

  let params = task.params;
  if (!params || params.length === 0) {
    if (task.kind === 'video') {
      params = [
        (mode && MODE_LABELS[mode]) || '视频复刻',
        resolution || '1080p',
        typeof durationSec === 'number' && durationSec > 0 ? `${durationSec} 秒` : '',
      ].filter(Boolean);
    } else if (task.kind === 'character') {
      params = [
        tier || 'normal',
        multiviewStatus === 'succeeded' ? '360° 锁脸' : '',
      ].filter(Boolean);
    }
  }

  const fallbackTitle =
    task.kind === 'character'
      ? '专属形象'
      : task.kind === 'multiview'
        ? '360° 定妆图'
        : '爆款成片';

  const progress =
    typeof task.progress === 'number'
      ? task.progress
      : (DEFAULT_PROGRESS_BY_STATUS[task.status] ?? 0);

  return {
    ...task,
    title: task.title || fallbackTitle,
    progress,
    ...(mode !== undefined ? { mode } : {}),
    ...(durationSec !== undefined ? { duration_sec: durationSec } : {}),
    ...(tier !== undefined ? { tier } : {}),
    ...(parentTaskId !== undefined ? { parent_task_id: parentTaskId } : {}),
    ...(params !== undefined ? { params } : {}),
    ...(imageUri !== undefined ? { image_uri: imageUri } : {}),
    ...(videoUri !== undefined ? { video_uri: videoUri } : {}),
    ...(multiviewUri !== undefined ? { multiview_uri: multiviewUri } : {}),
    ...(multiviewStatus !== undefined ? { multiview_status: multiviewStatus } : {}),
  };
}

export function hydrateMultiviewTasks(tasks: InfluencerTask[]): InfluencerTask[] {
  const mvByParent = new Map<string, InfluencerTask>();
  for (const task of tasks) {
    if (task.kind !== 'multiview' || !task.parent_task_id) continue;
    if (!mvByParent.has(task.parent_task_id)) {
      mvByParent.set(task.parent_task_id, task);
    }
  }

  return tasks.map((task) => {
    if (task.kind !== 'character') return task;
    const mv = mvByParent.get(task.task_id);
    if (!mv) return task;

    if (mv.status === 'succeeded' && mv.image_uri && !task.multiview_uri) {
      const nextParams = Array.isArray(task.params) ? [...task.params] : [];
      if (!nextParams.includes('360° 锁脸')) nextParams.push('360° 锁脸');
      return {
        ...task,
        multiview_uri: mv.image_uri,
        multiview_status: 'succeeded',
        params: nextParams,
      };
    }

    if (
      ACTIVE_STATUSES.has(mv.status) &&
      task.multiview_status !== 'succeeded'
    ) {
      return {
        ...task,
        multiview_status: 'running',
      };
    }

    if (
      mv.status === 'failed' &&
      !task.multiview_uri &&
      task.multiview_status !== 'running'
    ) {
      return {
        ...task,
        multiview_status: 'failed',
      };
    }

    return task;
  });
}

export function mergeLocalVideoTaskMetadata(
  tasks: InfluencerTask[],
  metaByTaskId: Record<string, { title: string; cover?: string | number }>,
): InfluencerTask[] {
  if (!metaByTaskId || Object.keys(metaByTaskId).length === 0) {
    return tasks;
  }
  return tasks.map((task) => {
    const localMeta = metaByTaskId[task.task_id];
    if (!localMeta) return task;
    const shouldReplaceTitle =
      !task.title || task.title === '爆款成片' || task.title === '专属形象';
    return {
      ...task,
      title: shouldReplaceTitle && localMeta.title ? localMeta.title : task.title,
      ...(task.image_uri === undefined && localMeta.cover !== undefined
        ? { image_uri: localMeta.cover }
        : {}),
    };
  });
}

export function hasActiveGatewayTasks(tasks: InfluencerTask[]): boolean {
  return tasks.some(
    (t) => ACTIVE_STATUSES.has(t.status) || t.multiview_status === 'running',
  );
}

export function mergeGatewayCharactersIntoIdentities(
  localIdentities: StreamerIdentity[],
  gatewayTasks: InfluencerTask[],
): StreamerIdentity[] {
  const next = localIdentities.map((item) => ({ ...item }));

  for (const rawTask of gatewayTasks) {
    const task = normalizeGatewayTask(rawTask);
    if (task.kind !== 'character' || task.status !== 'succeeded') continue;
    if (typeof task.image_uri !== 'string' || !task.image_uri) continue;

    const existingIdx = next.findIndex(
      (item) => item.gatewayTaskId === task.task_id || item.id === `gw_${task.task_id}`,
    );

    const multiviewUrl =
      typeof task.multiview_uri === 'string' && task.multiview_uri
        ? task.multiview_uri
        : undefined;

    if (existingIdx >= 0) {
      const curr = next[existingIdx];
      next[existingIdx] = {
        ...curr,
        previewAsset: task.image_uri,
        has360: Boolean(multiviewUrl ?? curr.has360),
        ...(multiviewUrl ? { multiviewAsset: multiviewUrl } : {}),
        remoteShots: {
          ...curr.remoteShots,
          front: curr.remoteShots?.front ?? task.image_uri,
        },
        shots: {
          ...curr.shots,
          front: curr.shots.front ?? task.image_uri,
        },
      };
    } else {
      next.push({
        id: `gw_${task.task_id}`,
        gatewayTaskId: task.task_id,
        kind: 'self',
        name: task.title || '专属形象',
        shotsCount: 1,
        has360: Boolean(multiviewUrl),
        polishLevel: 'studio',
        polishLabel: '云端形象',
        makeupId: 'raw',
        makeupLabel: '已建档',
        previewAsset: task.image_uri,
        shots: { front: task.image_uri },
        remoteShots: { front: task.image_uri },
        ...(multiviewUrl ? { multiviewAsset: multiviewUrl } : {}),
        isDemo: false,
      });
    }
  }

  return next;
}

function readPositiveNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
}

function readGroupUnitUsd(
  groupsObj: Record<string, unknown> | undefined,
  preferredGroupSubstr?: string,
): number | null {
  if (!groupsObj || typeof groupsObj !== 'object') return null;

  if (preferredGroupSubstr) {
    for (const [groupName, groupVal] of Object.entries(groupsObj)) {
      if (!groupName.toLowerCase().includes(preferredGroupSubstr)) continue;
      if (!groupVal || typeof groupVal !== 'object') continue;
      const directUsd = readPositiveNumber((groupVal as Record<string, unknown>).unit_usd);
      if (directUsd !== null) return directUsd;
    }
  }

  const def = groupsObj.default;
  if (def && typeof def === 'object') {
    const defUsd = readPositiveNumber((def as Record<string, unknown>).unit_usd);
    if (defUsd !== null) return defUsd;
  }

  for (const groupVal of Object.values(groupsObj)) {
    if (!groupVal || typeof groupVal !== 'object') continue;
    const usd = readPositiveNumber((groupVal as Record<string, unknown>).unit_usd);
    if (usd !== null) return usd;
  }

  return null;
}

/**
 * Extracts per-second USD price from OmniMux live `billing_quote` objects.
 * Ignores fixed/per-request scraper models (e.g. `unit === 'request'`).
 */
function readVideoBillingQuoteUsd(billingQuote: unknown): number | null {
  if (!billingQuote || typeof billingQuote !== 'object') return null;
  const bq = billingQuote as Record<string, unknown>;
  if (bq.unit !== 'second') return null;

  const kind = String(bq.kind ?? '').toLowerCase();
  if (kind === 'tiered' && Array.isArray(bq.tiers)) {
    const tiers = bq.tiers.filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'));
    const matchTier =
      tiers.find((t) => {
        const w = (t.when ?? {}) as Record<string, unknown>;
        return String(w.resolution ?? '').toLowerCase() === '1080p' && w.input_media === 'with_input';
      }) ??
      tiers.find((t) => {
        const w = (t.when ?? {}) as Record<string, unknown>;
        return String(w.resolution ?? '').toLowerCase() === '1080p';
      }) ??
      tiers[0];

    if (matchTier) {
      const price = readPositiveNumber(matchTier.unit_usd ?? matchTier.base_usd);
      if (price !== null) return price;
    }
  }

  if (kind === 'linear') {
    const fromGroups = readGroupUnitUsd(bq.groups as Record<string, unknown> | undefined, '1080p');
    if (fromGroups !== null) return fromGroups;
    const baseUsd = readPositiveNumber(bq.base_usd);
    if (baseUsd !== null) return baseUsd;
  }

  return null;
}

/**
 * Extracts per-image / per-character USD unit price from live `billing_quote`.
 */
function readImageBillingQuoteUsd(billingQuote: unknown): number | null {
  if (!billingQuote || typeof billingQuote !== 'object') return null;
  const bq = billingQuote as Record<string, unknown>;
  if (bq.unit !== 'image' && bq.unit !== 'count') return null;

  const kind = String(bq.kind ?? '').toLowerCase();
  if (kind === 'tiered' && Array.isArray(bq.tiers)) {
    const tiers = bq.tiers.filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'));
    const matchTier =
      tiers.find((t) => {
        const w = (t.when ?? {}) as Record<string, unknown>;
        const tierName = String(t.tier ?? '').toLowerCase();
        const res = String(w.resolution ?? w.size ?? '').toLowerCase();
        return res === '2k' || tierName === '2k';
      }) ??
      tiers.find((t) => {
        const w = (t.when ?? {}) as Record<string, unknown>;
        const tierName = String(t.tier ?? '').toLowerCase();
        const res = String(w.resolution ?? w.size ?? '').toLowerCase();
        return res === '1k' || tierName === '1k';
      }) ??
      tiers[0];

    if (matchTier) {
      const price = readPositiveNumber(matchTier.unit_usd ?? matchTier.base_usd);
      if (price !== null) return price;
    }
  }

  if (kind === 'linear') {
    const fromGroups = readGroupUnitUsd(bq.groups as Record<string, unknown> | undefined);
    if (fromGroups !== null) return fromGroups;
    const baseUsd = readPositiveNumber(bq.base_usd);
    if (baseUsd !== null) return baseUsd;
  }

  return null;
}

function readOptionModelId(
  optionsPayload: Record<string, unknown> | null | undefined,
  keys: string[],
): string | null {
  if (!optionsPayload || typeof optionsPayload !== 'object') return null;
  for (const k of keys) {
    const v = optionsPayload[k];
    if (typeof v === 'string' && v.trim()) return v.trim().toLowerCase();
  }
  return null;
}

export function extractGatewayPricing(
  pricingPayload: Record<string, unknown> | unknown[] | null,
  groupsPayload: Record<string, { ratio: number; desc?: string }> | null,
  optionsPayload?: Record<string, unknown> | null,
): LivePricingConfig {
  let groupRatio = DEFAULT_PRICING_CONFIG.groupRatio;
  let synced = false;

  if (groupsPayload && typeof groupsPayload === 'object') {
    const defaultGroupRatio = readPositiveNumber(groupsPayload.default?.ratio);
    if (defaultGroupRatio !== null) {
      groupRatio = defaultGroupRatio;
      synced = true;
    } else {
      for (const entry of Object.values(groupsPayload)) {
        const candidate = readPositiveNumber(entry?.ratio);
        if (candidate !== null) {
          groupRatio = candidate;
          synced = true;
          break;
        }
      }
    }
  }

  let videoPricePerSecUsd = DEFAULT_PRICING_CONFIG.videoPricePerSecUsd;
  let characterUnitPriceUsd = DEFAULT_PRICING_CONFIG.characterUnitPriceUsd;

  if (pricingPayload && typeof pricingPayload === 'object') {
    if (!Array.isArray(pricingPayload)) {
      const directVideo = readPositiveNumber(pricingPayload.video_per_second_usd);
      const directChar = readPositiveNumber(pricingPayload.character_usd);
      if (directVideo !== null) {
        videoPricePerSecUsd = directVideo;
        synced = true;
      }
      if (directChar !== null) {
        characterUnitPriceUsd = directChar;
        synced = true;
      }
    }

    const candidates = Array.isArray(pricingPayload)
      ? pricingPayload
      : Array.isArray(pricingPayload.data)
        ? pricingPayload.data
        : Array.isArray(pricingPayload.models)
          ? pricingPayload.models
          : [];

    const explicitVideoModel = readOptionModelId(optionsPayload, ['video_model', 'motion_model']);
    const explicitCharModel = readOptionModelId(optionsPayload, [
      'character_model',
      'image_model',
      'multiview_model',
    ]);

    let matchedVideoPriority = 0;
    let matchedCharPriority = 0;

    for (const row of candidates) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const modelId = String(obj.model_name ?? obj.id ?? obj.name ?? '').toLowerCase();
      if (!modelId) continue;

      const bq = obj.billing_quote as Record<string, unknown> | undefined;
      const legacyPrice = readPositiveNumber(obj.model_price ?? obj.price ?? obj.quota_price);
      if (legacyPrice !== null && bq?.unit !== 'request') {
        if (modelId.includes('character') || modelId.includes('multiview')) {
          if (matchedCharPriority < 2) {
            characterUnitPriceUsd = legacyPrice;
            matchedCharPriority = 2;
            synced = true;
          }
        } else if (modelId.includes('influencer') || modelId.includes('video')) {
          if (matchedVideoPriority < 2) {
            videoPricePerSecUsd = legacyPrice;
            matchedVideoPriority = 2;
            synced = true;
          }
        }
      }

      const quoteVideoUsd = readVideoBillingQuoteUsd(bq);
      if (quoteVideoUsd !== null) {
        let priority = 0;
        if (explicitVideoModel && modelId === explicitVideoModel) priority = 5;
        else if (modelId === 'magi-2') priority = 4;
        else if (modelId === 'seedance-2-0') priority = 3;
        else if (modelId === 'seedance-2-5') priority = 1;

        if (priority > matchedVideoPriority) {
          videoPricePerSecUsd = quoteVideoUsd;
          matchedVideoPriority = priority;
          synced = true;
        }
      }

      const quoteImgUsd = readImageBillingQuoteUsd(bq);
      if (quoteImgUsd !== null) {
        let priority = 0;
        if (explicitCharModel && modelId === explicitCharModel) priority = 5;
        else if (modelId === 'gpt-image-2.5-sunburst' || modelId === 'gpt-image-2.5') priority = 4;
        else if (modelId === 'nano-banana-2-1') priority = 3;
        else if (modelId === 'gpt-image-2.6') priority = 2;
        else if (modelId === 'nano-banana-2-lite') priority = 1;

        if (priority > matchedCharPriority) {
          characterUnitPriceUsd = quoteImgUsd;
          matchedCharPriority = priority;
          synced = true;
        }
      }
    }
  }

  return {
    videoPricePerSecUsd,
    characterUnitPriceUsd,
    groupRatio,
    isLiveSynced: synced,
  };
}

export function selectRecentCompletedVideos(
  works: InfluencerTask[],
  limit: number = 4,
): InfluencerTask[] {
  const cap = Math.max(0, limit);
  if (cap === 0 || !Array.isArray(works)) return [];
  const result: InfluencerTask[] = [];
  for (const item of works) {
    if (item && item.kind === 'video' && item.status === 'succeeded') {
      result.push(item);
      if (result.length >= cap) break;
    }
  }
  return result;
}
