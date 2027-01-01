import { fromCnWireModelId } from './cn-model-compliance';
import { isHttpSchemeUrl, isPublicHttpsMediaUrl } from './remote-media-expiry';
import {
  getIdentityModelMeta,
  getViewModeSpec,
  type ImageModelPriceEntry,
} from './identity-design';
import { VIDEO_GENERATION_RESOLUTIONS, VIDEO_QUALITY_TIERS } from './pricing';
import { isLocalImportedTask } from './local-works';
import type {
  ExploreTemplateSource,
  IdentityAspectRatio,
  IdentityFraming,
  IdentityModelOption,
  IdentityModelVersion,
  IdentityResolution,
  ImageUpscaleCapabilityOptions,
  InfluencerTask,
  MotionMode,
  PolishLevel,
  Selection,
  StreamerIdentity,
  StyleDimensionId,
  StyleExtractCapabilityOptions,
  StylingCapabilityOptions,
  StylingModelOption,
  StylingPromptMode,
  StylingRefSlot,
  StylingTaxonomyData,
  VideoGenerationResolution,
  VideoQualityTier,
  VideoUpscaleCapabilityOptions,
} from './types';
import { isValidIdentityAspectRatio } from './styling';
import {
  STYLE_EXTRACT_ASPECT_RATIO,
  STYLE_EXTRACT_DEFAULT_CREDITS,
  STYLE_EXTRACT_DIMENSIONS,
  STYLE_EXTRACT_DIM_META,
  STYLE_EXTRACT_MODEL,
  STYLE_EXTRACT_MODEL_VERSION,
  isStyleExtractDimension,
  quoteStyleExtractCredits,
} from './style-extract';
import {
  VIDEO_UPSCALE_SCENE_LABELS,
  VIDEO_UPSCALE_STYLE_LABELS,
  getImageUpscaleModelLabel,
  getVideoUpscaleModelLabel,
  isVideoTaskKind,
  parseUpscaleCapabilities,
} from './upscale';

export type { VideoGenerationResolution, VideoQualityTier };

export interface LivePricingConfig {
  videoPricePerSecUsd: number;
  characterUnitPriceUsd: number;
  groupRatio: number;
  isLiveSynced: boolean;
}

export const DEFAULT_PRICING_CONFIG: LivePricingConfig = {
  videoPricePerSecUsd: 0.2132352,
  characterUnitPriceUsd: 0.4,
  groupRatio: 1,
  isLiveSynced: false,
};

export interface GatewayCapabilities {
  creationEnabled: boolean | null;
  video1080pAvailable: boolean | null;
  videoDefaultResolution?: VideoGenerationResolution | null;
  videoResolutions?: Partial<Record<VideoGenerationResolution, boolean>>;
  videoDefaultQualityTier?: VideoQualityTier | null;
  videoQualityTiers?: Partial<Record<VideoQualityTier, boolean>>;
  videoSupportsImageTags?: boolean;
  videoMaxImageTagCharacters?: number;
  characterAvailable: boolean | null;
  referenceImageAvailable: boolean | null;
  multiviewAvailable: boolean | null;
  stylingAvailable?: boolean | null;
  styleExtractAvailable?: boolean | null;
  videoUpscaleAvailable?: boolean | null;
  imageUpscaleAvailable?: boolean | null;
  identityModels?: IdentityModelOption[];
  supportsIdentityDesign?: boolean;
  styling?: StylingCapabilityOptions;
  styleExtract?: StyleExtractCapabilityOptions;
  videoUpscale?: VideoUpscaleCapabilityOptions;
  imageUpscale?: ImageUpscaleCapabilityOptions;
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

export function isActiveTaskStatus(status: string | undefined | null): boolean {
  return typeof status === 'string' && ACTIVE_STATUSES.has(status);
}

export function prependTaskToWorks(
  works: InfluencerTask[],
  task: InfluencerTask,
): InfluencerTask[] {
  if (!task.task_id) return works;
  return [task, ...works.filter((item) => item.task_id !== task.task_id)];
}

export function areTaskListsEqual(a: InfluencerTask[], b: InfluencerTask[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === right) continue;
    if (
      left.task_id !== right.task_id ||
      left.kind !== right.kind ||
      left.status !== right.status ||
      left.artifact_status !== right.artifact_status ||
      left.stage !== right.stage ||
      left.delivered_resolution !== right.delivered_resolution ||
      left.resolution_degraded !== right.resolution_degraded ||
      left.submission_phase !== right.submission_phase ||
      left.progress !== right.progress ||
      left.title !== right.title ||
      left.exploreTemplate?.id !== right.exploreTemplate?.id ||
      left.exploreTemplate?.title !== right.exploreTemplate?.title ||
      left.exploreTemplate?.category !== right.exploreTemplate?.category ||
      left.input?.source_task_id !== right.input?.source_task_id ||
      left.image_uri !== right.image_uri ||
      left.video_uri !== right.video_uri ||
      left.multiview_uri !== right.multiview_uri ||
      left.cached_image_uri !== right.cached_image_uri ||
      left.cached_video_uri !== right.cached_video_uri ||
      left.cached_multiview_uri !== right.cached_multiview_uri ||
      left.multiview_status !== right.multiview_status ||
      left.fail_reason !== right.fail_reason ||
      left.needed_credits !== right.needed_credits ||
      left.duration_sec !== right.duration_sec ||
      left.mode !== right.mode
    ) {
      return false;
    }
  }
  return true;
}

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

function normalizeVideoResolution(raw: unknown): VideoGenerationResolution | null {
  const value = String(raw ?? '').trim().toLowerCase();
  if (value === '480p' || value === '720p' || value === '1080p') {
    return value;
  }
  return null;
}

function normalizeVideoQualityTier(raw: unknown): VideoQualityTier | null {
  const value = String(raw ?? '').trim().toLowerCase();
  if (value === 'fast' || value === 'pro') {
    return value;
  }
  return null;
}

export function resolvePreferredVideoResolution(
  capabilities: Pick<
    GatewayCapabilities,
    'video1080pAvailable' | 'videoDefaultResolution' | 'videoResolutions'
  >,
): VideoGenerationResolution | null {
  const resolutions = capabilities.videoResolutions;
  if (resolutions && Object.keys(resolutions).length > 0) {
    if (capabilities.videoDefaultResolution && resolutions[capabilities.videoDefaultResolution] === true) {
      return capabilities.videoDefaultResolution;
    }
    for (const candidate of ['720p', '1080p', '480p'] as const) {
      if (resolutions[candidate] === true) {
        return candidate;
      }
    }
    return null;
  }

  if (capabilities.videoDefaultResolution) {
    return capabilities.videoDefaultResolution;
  }
  return '720p';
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

  const defaultsObj =
    optionsPayload.defaults && typeof optionsPayload.defaults === 'object'
      ? (optionsPayload.defaults as Record<string, unknown>)
      : null;
  const videoDefaultResolution = defaultsObj
    ? normalizeVideoResolution(defaultsObj.resolution)
    : null;

  const videoObj = optionsPayload.video;
  const resolutions =
    videoObj && typeof videoObj === 'object'
      ? (videoObj as Record<string, unknown>).resolutions
      : undefined;
  const parsedVideoResolutions: Partial<Record<VideoGenerationResolution, boolean>> = {};
  if (resolutions && typeof resolutions === 'object') {
    for (const res of ['480p', '720p', '1080p'] as const) {
      const entry = (resolutions as Record<string, unknown>)[res];
      if (entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>).available === 'boolean') {
        parsedVideoResolutions[res] = (entry as Record<string, unknown>).available as boolean;
      }
    }
  }
  const hasParsedVideoResolutions = Object.keys(parsedVideoResolutions).length > 0;
  const videoDefaultQualityTier =
    (videoObj && typeof videoObj === 'object'
      ? normalizeVideoQualityTier((videoObj as Record<string, unknown>).default_quality_tier)
      : null) ??
    (defaultsObj ? normalizeVideoQualityTier(defaultsObj.quality_tier) : null);
  const qualityTiersObj =
    videoObj && typeof videoObj === 'object'
      ? (videoObj as Record<string, unknown>).quality_tiers
      : undefined;
  const parsedVideoQualityTiers: Partial<Record<VideoQualityTier, boolean>> = {};
  if (qualityTiersObj && typeof qualityTiersObj === 'object' && !Array.isArray(qualityTiersObj)) {
    for (const tier of VIDEO_QUALITY_TIERS) {
      const entry = (qualityTiersObj as Record<string, unknown>)[tier];
      if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as Record<string, unknown>).available === 'boolean'
      ) {
        parsedVideoQualityTiers[tier] = (entry as Record<string, unknown>).available as boolean;
      }
    }
  }
  const hasParsedVideoQualityTiers = Object.keys(parsedVideoQualityTiers).length > 0;
  const video1080pAvailable =
    typeof parsedVideoResolutions['1080p'] === 'boolean'
      ? parsedVideoResolutions['1080p']
      : null;
  const videoSupportsImageTags =
    videoObj &&
    typeof videoObj === 'object' &&
    typeof (videoObj as Record<string, unknown>).supports_image_tags === 'boolean'
      ? ((videoObj as Record<string, unknown>).supports_image_tags as boolean)
      : undefined;
  const rawMaxImageTagChars =
    videoObj && typeof videoObj === 'object'
      ? (videoObj as Record<string, unknown>).max_image_tag_characters
      : undefined;
  const videoMaxImageTagCharacters =
    typeof rawMaxImageTagChars === 'number' &&
    Number.isFinite(rawMaxImageTagChars) &&
    Number.isInteger(rawMaxImageTagChars) &&
    rawMaxImageTagChars > 0
      ? rawMaxImageTagChars
      : undefined;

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
  const stylingAvailable =
    availabilityObj && typeof availabilityObj.styling === 'boolean'
      ? availabilityObj.styling
      : undefined;
  const styleExtractObj =
    optionsPayload.style_extract && typeof optionsPayload.style_extract === 'object'
      ? (optionsPayload.style_extract as Record<string, unknown>)
      : null;
  const styleExtractAvailable =
    availabilityObj && typeof availabilityObj.style_extract === 'boolean'
      ? availabilityObj.style_extract
      : styleExtractObj && typeof styleExtractObj.available === 'boolean'
        ? styleExtractObj.available
        : undefined;

  let styleExtract: StyleExtractCapabilityOptions | undefined;
  if (styleExtractObj) {
    const rawDims = Array.isArray(styleExtractObj.dimensions)
      ? styleExtractObj.dimensions.filter((d): d is StyleDimensionId => isStyleExtractDimension(d))
      : [];
    const unitPriceUsd = readPositiveNumber(styleExtractObj.unit_price_usd) ?? undefined;
    const creditsPerExtract = quoteStyleExtractCredits(
      unitPriceUsd,
      1,
      readPositiveNumber(styleExtractObj.credits_per_extract),
    );
    styleExtract = {
      model:
        typeof styleExtractObj.model === 'string' && styleExtractObj.model.trim()
          ? fromCnWireModelId(styleExtractObj.model.trim())
          : STYLE_EXTRACT_MODEL,
      modelVersion:
        typeof styleExtractObj.model_version === 'string' && styleExtractObj.model_version.trim()
          ? styleExtractObj.model_version.trim()
          : STYLE_EXTRACT_MODEL_VERSION,
      aspectRatio:
        typeof styleExtractObj.aspect_ratio === 'string' && styleExtractObj.aspect_ratio.trim()
          ? styleExtractObj.aspect_ratio.trim()
          : STYLE_EXTRACT_ASPECT_RATIO,
      dimensions: rawDims.length > 0 ? rawDims : [...STYLE_EXTRACT_DIMENSIONS],
      creditsPerExtract: creditsPerExtract || STYLE_EXTRACT_DEFAULT_CREDITS,
      ...(unitPriceUsd !== undefined ? { unitPriceUsd } : {}),
    };
  }

  const parseVersions = (
    rawVers: unknown,
    rawDef: unknown,
  ): { versions?: IdentityModelVersion[]; defaultVersion?: IdentityModelVersion } => {
    const versions: IdentityModelVersion[] = [];
    if (Array.isArray(rawVers)) {
      for (const v of rawVers) {
        const norm = typeof v === 'string' ? v.trim().toLowerCase() : '';
        if ((norm === 'flare' || norm === 'sunburst') && !versions.includes(norm)) {
          versions.push(norm);
        }
      }
    }
    if (versions.length === 0) return {};
    const normDef = typeof rawDef === 'string' ? rawDef.trim().toLowerCase() : '';
    const defaultVersion: IdentityModelVersion =
      normDef === 'flare' || normDef === 'sunburst'
        ? normDef
        : versions.includes('flare')
          ? 'flare'
          : versions[0];
    return { versions, defaultVersion };
  };

  const charObj =
    optionsPayload.character && typeof optionsPayload.character === 'object'
      ? (optionsPayload.character as Record<string, unknown>)
      : null;

  const hasDesignViewModes =
    Array.isArray(charObj?.view_modes) && charObj.view_modes.length > 0;

  const rawModels = Array.isArray(charObj?.models) ? charObj.models : [];
  const identityModels: IdentityModelOption[] = [];
  for (const row of rawModels) {
    if (!row || typeof row !== 'object') continue;
    const obj = row as Record<string, unknown>;
    const id = fromCnWireModelId(typeof obj.id === 'string' ? obj.id.trim() : '');
    if (!id) continue;
    const meta = getIdentityModelMeta(id);
    const rawResolutions = Array.isArray(obj.resolutions)
      ? obj.resolutions.filter(
          (r): r is IdentityResolution => r === '1K' || r === '1.5K' || r === '2K',
        )
      : [];
    const defaultResRaw = obj.default_resolution;
    const defaultResolution: IdentityResolution =
      defaultResRaw === '1K' || defaultResRaw === '1.5K' || defaultResRaw === '2K'
        ? defaultResRaw
        : (rawResolutions[0] ?? '1K');
    const rawAspectRatios = Array.isArray(obj.aspect_ratios)
      ? obj.aspect_ratios.filter((a): a is IdentityAspectRatio => isValidIdentityAspectRatio(a))
      : [];

    const supportsReference =
      typeof obj.supports_reference === 'boolean' ? obj.supports_reference : true;
    const verInfo = parseVersions(obj.versions, obj.default_version);
    identityModels.push({
      id,
      label: meta.label,
      tag: meta.tag,
      available: typeof obj.available === 'boolean' ? obj.available : false,
      ...(verInfo.versions ? { versions: verInfo.versions, defaultVersion: verInfo.defaultVersion } : {}),
      supportsReference,
      maxReferenceImages:
        typeof obj.max_reference_images === 'number' &&
        Number.isFinite(obj.max_reference_images) &&
        obj.max_reference_images >= 0
          ? obj.max_reference_images
          : supportsReference
            ? 4
            : 0,
      resolutions: rawResolutions.length > 0 ? rawResolutions : ['1K', '2K'],
      defaultResolution,
      aspectRatios:
        rawAspectRatios.length > 0 ? rawAspectRatios : ['16:9', '3:4', '9:16', '1:1'],
    });
  }

  let styling: StylingCapabilityOptions | undefined;
  const stylingObj =
    optionsPayload.styling && typeof optionsPayload.styling === 'object'
      ? (optionsPayload.styling as Record<string, unknown>)
      : null;
  if (stylingObj) {
    const rawStylingModels = Array.isArray(stylingObj.models) ? stylingObj.models : [];
    const stylingModels: StylingModelOption[] = [];
    for (const row of rawStylingModels) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const id = fromCnWireModelId(typeof obj.id === 'string' ? obj.id.trim() : '');
      if (!id) continue;
      const rawResolutions = Array.isArray(obj.resolutions)
        ? obj.resolutions.filter(
            (r): r is IdentityResolution => r === '1K' || r === '1.5K' || r === '2K',
          )
        : [];
      const defaultResRaw = obj.default_resolution;
      const defaultResolution: IdentityResolution =
        defaultResRaw === '1K' || defaultResRaw === '1.5K' || defaultResRaw === '2K'
          ? defaultResRaw
          : (rawResolutions[0] ?? '1K');
      const rawAspectRatios = Array.isArray(obj.aspect_ratios)
        ? obj.aspect_ratios.filter((a): a is IdentityAspectRatio => isValidIdentityAspectRatio(a))
        : [];
      const verInfo = parseVersions(obj.versions, obj.default_version);
      stylingModels.push({
        id,
        available: typeof obj.available === 'boolean' ? obj.available : false,
        ...(verInfo.versions
          ? { versions: verInfo.versions, defaultVersion: verInfo.defaultVersion }
          : {}),
        maxReferenceImages:
          typeof obj.max_reference_images === 'number' &&
          Number.isFinite(obj.max_reference_images) &&
          obj.max_reference_images >= 0
            ? obj.max_reference_images
            : 14,
        resolutions: rawResolutions.length > 0 ? rawResolutions : ['1K', '2K'],
        defaultResolution,
        aspectRatios:
          rawAspectRatios.length > 0 ? rawAspectRatios : ['auto', '3:4', '9:16', '1:1', '16:9'],
      });
    }

    const validRatios = Array.isArray(stylingObj.aspect_ratios)
      ? stylingObj.aspect_ratios.filter((a): a is IdentityAspectRatio =>
          isValidIdentityAspectRatio(a),
        )
      : [];
    const validModes = Array.isArray(stylingObj.modes)
      ? stylingObj.modes.filter(
          (m): m is StylingPromptMode => m === 'styling' || m === 'retouch',
        )
      : [];
    const validFramings = Array.isArray(stylingObj.framings)
      ? stylingObj.framings.filter(
          (f): f is IdentityFraming =>
            f === 'closeup' || f === 'half_body' || f === 'full_body',
        )
      : [];
    const validSlots = Array.isArray(stylingObj.reference_slots)
      ? stylingObj.reference_slots.filter(
          (s): s is StylingRefSlot =>
            s === 'makeup' ||
            s === 'hair' ||
            s === 'costume' ||
            s === 'pose' ||
            s === 'scene' ||
            s === 'style' ||
            s === 'accessory' ||
            s === 'furniture' ||
            s === 'animal',
        )
      : [];

    const rawTax =
      stylingObj.taxonomy && typeof stylingObj.taxonomy === 'object'
        ? (stylingObj.taxonomy as StylingTaxonomyData)
        : undefined;

    styling = {
      ...(rawTax && Array.isArray(rawTax.categories) ? { taxonomy: rawTax } : {}),
      ...(typeof stylingObj.taxonomy_etag === 'string' && stylingObj.taxonomy_etag
        ? { taxonomyEtag: stylingObj.taxonomy_etag }
        : {}),
      defaultModel:
        typeof stylingObj.default_model === 'string' && stylingObj.default_model
          ? fromCnWireModelId(stylingObj.default_model)
          : 'gpt-image-2.6',
      ...(validModes.length > 0 ? { modes: validModes } : {}),
      aspectRatios:
        validRatios.length > 0
          ? validRatios
          : ['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '5:4', '4:5', '16:9', '9:16', '21:9'],
      defaultAspectRatio: isValidIdentityAspectRatio(stylingObj.default_aspect_ratio)
        ? stylingObj.default_aspect_ratio
        : 'auto',
      framings: validFramings.length > 0 ? validFramings : ['closeup', 'half_body', 'full_body'],
      defaultFraming:
        stylingObj.default_framing === 'closeup' || stylingObj.default_framing === 'full_body'
          ? stylingObj.default_framing
          : 'half_body',
      referenceSlots:
        validSlots.length > 0
          ? validSlots
          : ['costume', 'pose', 'scene', 'style', 'accessory', 'furniture', 'animal'],
      maxSubjectImages:
        typeof stylingObj.max_subject_images === 'number' && stylingObj.max_subject_images > 0
          ? stylingObj.max_subject_images
          : 3,
      maxReferenceImages:
        typeof stylingObj.max_reference_images === 'number' && stylingObj.max_reference_images > 0
          ? stylingObj.max_reference_images
          : 7,
      ...(typeof stylingObj.retouch_supports_multiple_references === 'boolean'
        ? { retouchSupportsMultipleReferences: stylingObj.retouch_supports_multiple_references }
        : {}),
      ...(typeof stylingObj.retouch_max_reference_images === 'number' &&
      Number.isInteger(stylingObj.retouch_max_reference_images) &&
      stylingObj.retouch_max_reference_images > 0
        ? { retouchMaxReferenceImages: stylingObj.retouch_max_reference_images }
        : {}),
      ...(typeof stylingObj.retouch_max_total_images === 'number' &&
      Number.isInteger(stylingObj.retouch_max_total_images) &&
      stylingObj.retouch_max_total_images > 0
        ? { retouchMaxTotalImages: stylingObj.retouch_max_total_images }
        : {}),
      maxPromptCharacters:
        typeof stylingObj.max_prompt_characters === 'number' && stylingObj.max_prompt_characters > 0
          ? stylingObj.max_prompt_characters
          : 2000,
      models: stylingModels,
    };
  }

  const upscaleCaps = parseUpscaleCapabilities(optionsPayload);

  return {
    creationEnabled,
    video1080pAvailable,
    ...(videoDefaultResolution ? { videoDefaultResolution } : {}),
    ...(hasParsedVideoResolutions ? { videoResolutions: parsedVideoResolutions } : {}),
    ...(videoDefaultQualityTier ? { videoDefaultQualityTier } : {}),
    ...(hasParsedVideoQualityTiers ? { videoQualityTiers: parsedVideoQualityTiers } : {}),
    ...(videoSupportsImageTags !== undefined ? { videoSupportsImageTags } : {}),
    ...(videoMaxImageTagCharacters !== undefined ? { videoMaxImageTagCharacters } : {}),
    characterAvailable,
    referenceImageAvailable,
    multiviewAvailable,
    ...(stylingAvailable !== undefined ? { stylingAvailable } : {}),
    ...(styleExtractAvailable !== undefined ? { styleExtractAvailable } : {}),
    ...(upscaleCaps.videoUpscaleAvailable !== undefined
      ? { videoUpscaleAvailable: upscaleCaps.videoUpscaleAvailable }
      : {}),
    ...(upscaleCaps.imageUpscaleAvailable !== undefined
      ? { imageUpscaleAvailable: upscaleCaps.imageUpscaleAvailable }
      : {}),
    ...(identityModels.length > 0 ? { identityModels } : {}),
    ...(hasDesignViewModes ? { supportsIdentityDesign: true } : {}),
    ...(styling ? { styling } : {}),
    ...(styleExtract ? { styleExtract } : {}),
    ...(upscaleCaps.videoUpscale ? { videoUpscale: upscaleCaps.videoUpscale } : {}),
    ...(upscaleCaps.imageUpscale ? { imageUpscale: upscaleCaps.imageUpscale } : {}),
  };
}

function isMotionMode(val: unknown): val is MotionMode {
  return val === 'motion' || val === 'replace' || val === 'recreate';
}

export function normalizeGatewayTask(task: InfluencerTask): InfluencerTask {
  const rawArtifacts = task.artifacts;
  const rawInput = task.input && typeof task.input === 'object' ? task.input : undefined;
  const canonicalInputModel =
    rawInput && typeof rawInput.model === 'string' && rawInput.model.trim()
      ? fromCnWireModelId(rawInput.model.trim())
      : undefined;
  const input =
    rawInput && canonicalInputModel && canonicalInputModel !== rawInput.model
      ? { ...rawInput, model: canonicalInputModel }
      : rawInput;

  const mode = task.mode ?? (isMotionMode(input?.mode) ? input.mode : undefined);
  const durationSec = task.duration_sec ?? input?.duration_sec;
  const tier = task.tier ?? input?.tier;
  const parentTaskId = task.parent_task_id ?? input?.parent_task_id;
  const resolution = input?.resolution;

  let videoUri = task.video_uri;
  let imageUri = task.image_uri;
  let multiviewUri = task.multiview_uri;
  let multiviewStatus = task.multiview_status;

  if (Array.isArray(rawArtifacts) && rawArtifacts.length > 0) {
    for (let i = 0; i < rawArtifacts.length; i += 1) {
      const art = rawArtifacts[i];
      const mime = art.mime_type;
      const isVideo = art.type === 'video' || (mime !== undefined && mime.startsWith('video/'));
      if (isVideo && !videoUri && art.content_url) {
        videoUri = art.content_url;
      }
      if (!imageUri && art.thumbnail_url) {
        imageUri = art.thumbnail_url;
      }
      const isImage = art.type === 'image' || (mime !== undefined && mime.startsWith('image/'));
      if (isImage) {
        const key = art.key;
        const keyLower = key ? key.toLowerCase() : '';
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
  }

  let params = task.params;
  if (!params || params.length === 0) {
    const built: string[] = [];
    if (task.kind === 'video') {
      const effectiveResolution = task.delivered_resolution || resolution || '720p';
      const tierLabel =
        input?.quality_tier === 'fast'
          ? '720P 快速'
          : input?.quality_tier === 'pro'
            ? '720P 精修'
            : effectiveResolution;
      built.push((mode && MODE_LABELS[mode]) || '视频复刻');
      if (tierLabel) built.push(tierLabel);
      if (typeof durationSec === 'number' && durationSec > 0) built.push(`${durationSec} 秒`);
    } else if (task.kind === 'character') {
      if (input?.view_mode || input?.model) {
        built.push(input.view_mode ? getViewModeSpec(input.view_mode).label : '形象设计');
        if (input.model) {
          const modelLabel = getIdentityModelMeta(input.model).label;
          if (modelLabel) built.push(modelLabel);
        }
        if (resolution) built.push(resolution);
        if (multiviewStatus === 'succeeded') built.push('360° 锁脸');
      } else {
        built.push(tier || 'normal');
        if (multiviewStatus === 'succeeded') built.push('360° 锁脸');
      }
    } else if (task.kind === 'styling') {
      built.push(input?.mode === 'retouch' ? 'AI 修图' : '真人妆造');
      if (input?.model) {
        const modelLabel = getIdentityModelMeta(input.model).label;
        if (modelLabel) built.push(modelLabel);
      }
      if (input?.model_version) built.push(input.model_version);
      if (resolution) built.push(resolution);
    } else if (task.kind === 'style_extract') {
      built.push('元素提取');
      if (input?.dimension && isStyleExtractDimension(input.dimension)) {
        const dimLabel = STYLE_EXTRACT_DIM_META[input.dimension].label;
        if (dimLabel) built.push(dimLabel);
      }
      const extractModelLabel = getIdentityModelMeta(input?.model || STYLE_EXTRACT_MODEL).label;
      if (extractModelLabel) built.push(extractModelLabel);
    } else if (task.kind === 'video_upscale') {
      built.push(input?.model ? getVideoUpscaleModelLabel(input.model) : '超清视频');
      if (input?.resolution_limit) {
        built.push(`短边 ${input.resolution_limit}px`);
      } else if (resolution) {
        built.push(resolution.toUpperCase());
      }
      if (typeof input?.fps === 'number' && input.fps > 0) built.push(`${input.fps} fps`);
      if (input?.scene) {
        const sceneLabel = VIDEO_UPSCALE_SCENE_LABELS[input.scene] ?? input.scene;
        if (sceneLabel) built.push(sceneLabel);
      }
      if (input?.enhance_style) {
        const styleLabel = VIDEO_UPSCALE_STYLE_LABELS[input.enhance_style] ?? input.enhance_style;
        if (styleLabel) built.push(styleLabel);
      }
    } else if (task.kind === 'image_upscale') {
      built.push(input?.model ? getImageUpscaleModelLabel(input.model) : '超清图片');
      if (input?.model === 'volc-image-upscale') {
        built.push('2 倍');
      } else if (resolution) {
        built.push(resolution);
      }
      if (input?.output_format) built.push(input.output_format.toUpperCase());
    }
    params = built;
  }

  const fallbackTitle =
    task.kind === 'character'
      ? '专属形象'
      : task.kind === 'styling'
        ? input?.mode === 'retouch'
          ? 'AI 修图'
          : '形象妆造'
        : task.kind === 'style_extract'
          ? '元素提取'
          : task.kind === 'multiview'
          ? '360° 定妆图'
          : task.kind === 'video_upscale'
            ? '超清视频'
            : task.kind === 'image_upscale'
              ? '超清图片'
              : '爆款成片';

  const progress =
    typeof task.progress === 'number'
      ? task.progress
      : task.stage === 'upscaling'
        ? 85
        : (DEFAULT_PROGRESS_BY_STATUS[task.status] ?? 0);

  return {
    ...task,
    ...(input !== undefined && input !== task.input ? { input } : {}),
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

export interface LocalTaskMetadata {
  title: string;
  cover?: string | number;
  exploreTemplate?: ExploreTemplateSource;
}

export function restoreLocalExploreTemplateMetadata(
  current: Record<string, LocalTaskMetadata>,
  sameAccountWorks: readonly InfluencerTask[],
): Record<string, LocalTaskMetadata> {
  let restored: Record<string, LocalTaskMetadata> | undefined;
  for (const task of sameAccountWorks) {
    if (
      task.kind !== 'video' ||
      task.status !== 'succeeded' ||
      isLocalImportedTask(task) ||
      typeof task.exploreTemplate?.id !== 'string' ||
      !task.exploreTemplate.id.trim() ||
      Object.hasOwn(current, task.task_id) ||
      (restored && Object.hasOwn(restored, task.task_id))
    ) {
      continue;
    }
    restored ??= {};
    restored[task.task_id] = { title: task.title, exploreTemplate: task.exploreTemplate };
  }
  // Pending template persistence retains the last entries. Put older cached
  // associations before the current account's outstanding submissions.
  return restored ? { ...restored, ...current } : current;
}

export function mergeLocalVideoTaskMetadata(
  tasks: InfluencerTask[],
  metaByTaskId: Record<string, LocalTaskMetadata>,
): InfluencerTask[] {
  if (!metaByTaskId || Object.keys(metaByTaskId).length === 0) {
    return tasks;
  }
  return tasks.map((task) => {
    const localMeta = metaByTaskId[task.task_id];
    if (!localMeta) return task;
    const shouldReplaceTitle =
      !task.title ||
      task.title === '爆款成片' ||
      task.title === '专属形象' ||
      task.title === '形象妆造' ||
      task.title === 'AI 修图' ||
      task.title === '360° 定妆图' ||
      task.title === '超清视频' ||
      task.title === '超清图片';
    const shouldApplyPlaceholderCover =
      isActiveTaskStatus(task.status) &&
      task.image_uri === undefined &&
      localMeta.cover !== undefined;
    return {
      ...task,
      title: shouldReplaceTitle && localMeta.title ? localMeta.title : task.title,
      ...(shouldApplyPlaceholderCover ? { image_uri: localMeta.cover } : {}),
      ...(task.kind === 'video' && localMeta.exploreTemplate
        ? { exploreTemplate: localMeta.exploreTemplate }
        : {}),
    };
  });
}

export function hasActiveGatewayTasks(tasks: InfluencerTask[]): boolean {
  return tasks.some(
    (t) => isActiveTaskStatus(t.status) || t.multiview_status === 'running',
  );
}

export function mergeGatewayCharactersIntoIdentities(
  localIdentities: StreamerIdentity[],
  gatewayTasks: InfluencerTask[],
  localMetaByTaskId?: Record<string, LocalTaskMetadata>,
  opts?: { alreadyNormalized?: boolean },
): StreamerIdentity[] {
  let next: StreamerIdentity[] | null = null;
  const byGatewayTaskId = new Map<string, number>();
  const byId = new Map<string, number>();

  const ensureIndex = () => {
    if (byGatewayTaskId.size > 0 || byId.size > 0 || localIdentities.length === 0) return;
    for (let i = 0; i < localIdentities.length; i += 1) {
      const item = localIdentities[i];
      if (item.gatewayTaskId && !byGatewayTaskId.has(item.gatewayTaskId)) {
        byGatewayTaskId.set(item.gatewayTaskId, i);
      }
      if (!byId.has(item.id)) {
        byId.set(item.id, i);
      }
    }
  };

  for (const rawTask of gatewayTasks) {
    const task = opts?.alreadyNormalized ? rawTask : normalizeGatewayTask(rawTask);
    if (task.kind !== 'character' || task.status !== 'succeeded') continue;
    if (typeof task.image_uri !== 'string' || !task.image_uri) continue;

    ensureIndex();
    if (!next) {
      next = localIdentities.map((item) => ({ ...item }));
    }

    const existingIdx =
      byGatewayTaskId.get(task.task_id) ?? byId.get(`gw_${task.task_id}`) ?? -1;

    const viewMode = task.input?.view_mode;
    const modelId = task.input?.model;
    const prompt = task.input?.prompt;
    const aspectRatio = task.input?.aspect_ratio as IdentityAspectRatio | undefined;
    const framing = task.input?.framing;
    const resolution = task.input?.resolution as IdentityResolution | undefined;
    const identityLock = task.input?.identity_lock;
    const localMeta = localMetaByTaskId?.[task.task_id];

    const rawMultiviewUrl =
      typeof task.multiview_uri === 'string' && task.multiview_uri
        ? task.multiview_uri
        : undefined;
    const multiviewUrl =
      rawMultiviewUrl ??
      (viewMode === 'multiview_8' && typeof task.image_uri === 'string'
        ? task.image_uri
        : undefined);

    if (existingIdx >= 0) {
      const curr = next[existingIdx];
      const taskImageIsPublicHttps = isPublicHttpsMediaUrl(task.image_uri);
      const cleanRemoteShots: Partial<Record<'front' | 'half' | 'full' | 'side_full', string>> = {};
      if (curr.remoteShots) {
        for (const slot of ['front', 'half', 'full', 'side_full'] as const) {
          const val = curr.remoteShots[slot];
          if (typeof val === 'string' && isPublicHttpsMediaUrl(val)) {
            cleanRemoteShots[slot] = val.trim();
          }
        }
      }
      const nextRemoteFront =
        cleanRemoteShots.front ?? (taskImageIsPublicHttps ? task.image_uri.trim() : undefined);
      const nextRemoteShots = {
        ...cleanRemoteShots,
        ...(nextRemoteFront ? { front: nextRemoteFront } : {}),
      };
      const currFrontShot = curr.shots.front;
      const shouldKeepCurrFrontShot =
        currFrontShot !== undefined &&
        currFrontShot !== '' &&
        (typeof currFrontShot !== 'string' ||
          !isHttpSchemeUrl(currFrontShot) ||
          isPublicHttpsMediaUrl(currFrontShot));
      const nextShotExpiresAt: Partial<Record<'front' | 'half' | 'full' | 'side_full', number>> = {};
      if (curr.remoteShotExpiresAt) {
        for (const slot of ['front', 'half', 'full', 'side_full'] as const) {
          const nextUrl = nextRemoteShots[slot];
          const prevUrl = curr.remoteShots?.[slot];
          const val = curr.remoteShotExpiresAt[slot];
          if (nextUrl && prevUrl?.trim() === nextUrl && typeof val === 'number') {
            nextShotExpiresAt[slot] = val;
          }
        }
      }
      const nextShotFileIds: Partial<Record<'front' | 'half' | 'full' | 'side_full', string>> = {};
      if (curr.remoteShotFileIds) {
        for (const slot of ['front', 'half', 'full', 'side_full'] as const) {
          const nextUrl = nextRemoteShots[slot];
          const prevUrl = curr.remoteShots?.[slot];
          const val = curr.remoteShotFileIds[slot];
          if (nextUrl && prevUrl?.trim() === nextUrl && typeof val === 'string' && val.trim()) {
            nextShotFileIds[slot] = val;
          }
        }
      }
      next[existingIdx] = {
        ...curr,
        previewAsset: task.image_uri,
        has360: Boolean(multiviewUrl ?? curr.has360) || viewMode === 'multiview_8',
        ...(multiviewUrl ? { multiviewAsset: multiviewUrl } : {}),
        ...(viewMode && !curr.viewMode ? { viewMode } : {}),
        ...(modelId && !curr.modelId ? { modelId } : {}),
        ...(prompt && !curr.prompt ? { prompt } : {}),
        ...(aspectRatio && !curr.aspectRatio ? { aspectRatio } : {}),
        ...(framing && !curr.framing ? { framing } : {}),
        ...(resolution && !curr.resolution ? { resolution } : {}),
        ...(typeof identityLock === 'boolean' && curr.identityLock === undefined
          ? { identityLock }
          : {}),
        ...((viewMode || modelId) && !curr.sourceType ? { sourceType: 'generated' as const } : {}),
        remoteShots: Object.keys(nextRemoteShots).length > 0 ? nextRemoteShots : undefined,
        remoteShotExpiresAt:
          Object.keys(nextShotExpiresAt).length > 0 ? nextShotExpiresAt : undefined,
        remoteShotFileIds: Object.keys(nextShotFileIds).length > 0 ? nextShotFileIds : undefined,
        shots: {
          ...curr.shots,
          front: shouldKeepCurrFrontShot ? currFrontShot : task.image_uri,
        },
      };
    } else {
      const viewSpec = viewMode ? getViewModeSpec(viewMode) : null;
      const addedIdx = next.length;
      const taskImageIsPublicHttps = isPublicHttpsMediaUrl(task.image_uri);
      next.push({
        id: `gw_${task.task_id}`,
        gatewayTaskId: task.task_id,
        name: localMeta?.title || task.title || '专属形象',
        shotsCount: 1,
        has360: Boolean(multiviewUrl) || viewMode === 'multiview_8',
        polishLevel: 'studio',
        polishLabel: viewSpec ? viewSpec.badge : '云端形象',
        makeupId: modelId || 'raw',
        makeupLabel: modelId ? getIdentityModelMeta(modelId).label : '已建档',
        previewAsset: task.image_uri,
        shots: { front: task.image_uri },
        ...(taskImageIsPublicHttps ? { remoteShots: { front: task.image_uri.trim() } } : {}),
        ...(viewMode || modelId ? { sourceType: 'generated' as const } : {}),
        ...(viewMode ? { viewMode } : {}),
        ...(modelId ? { modelId } : {}),
        ...(prompt ? { prompt } : {}),
        ...(aspectRatio ? { aspectRatio } : {}),
        ...(framing ? { framing } : {}),
        ...(resolution ? { resolution } : {}),
        ...(typeof identityLock === 'boolean' ? { identityLock } : {}),
        ...(multiviewUrl ? { multiviewAsset: multiviewUrl } : {}),
        isDemo: false,
      });
      byGatewayTaskId.set(task.task_id, addedIdx);
      byId.set(`gw_${task.task_id}`, addedIdx);
    }
  }

  return next ?? localIdentities;
}

/** Builds a persisted StreamerIdentity record from a completed character or styling task. */
export function buildIdentityFromCompletedTask(task: InfluencerTask): StreamerIdentity | null {
  if (task.status !== 'succeeded' || !task.image_uri) {
    return null;
  }
  if (task.kind !== 'styling' && task.kind !== 'character') {
    return null;
  }

  const newId = `gw_${task.task_id}`;
  const modelId = fromCnWireModelId(task.input?.model || 'gpt-image-2.6');
  const viewMode = task.input?.view_mode ?? 'portrait';
  const viewSpec = getViewModeSpec(viewMode);
  const multiviewAsset =
    task.multiview_uri ??
    (viewMode === 'multiview_8' ? task.image_uri : undefined);

  return {
    id: newId,
    gatewayTaskId: task.task_id,
    name: task.title || (task.kind === 'styling' ? '定制妆造形象' : '专属形象'),
    shotsCount: 1,
    has360: Boolean(multiviewAsset) || viewMode === 'multiview_8',
    polishLevel: 'studio',
    polishLabel: task.kind === 'styling' ? '真人妆造' : viewSpec.badge,
    makeupId: modelId,
    makeupLabel: getIdentityModelMeta(modelId).label,
    previewAsset: task.image_uri,
    shots: { front: task.image_uri },
    ...(typeof task.image_uri === 'string' && isPublicHttpsMediaUrl(task.image_uri)
      ? { remoteShots: { front: task.image_uri.trim() } }
      : {}),
    ...(multiviewAsset ? { multiviewAsset } : {}),
    sourceType: 'generated',
    viewMode,
    modelId,
    ...(task.input?.prompt ? { prompt: task.input.prompt } : {}),
    ...(task.input?.aspect_ratio ? { aspectRatio: task.input.aspect_ratio as IdentityAspectRatio } : {}),
    ...(task.input?.framing ? { framing: task.input.framing } : {}),
    ...(task.input?.resolution ? { resolution: task.input.resolution as IdentityResolution } : {}),
    identityLock: task.input?.identity_lock ?? true,
    isDemo: false,
  };
}

/** Reconciles completed/failed tasks queued for auto-saving as the default identity. */
export function reconcileAutoDefaultIdentityTasks(input: {
  identities: StreamerIdentity[];
  tasks: InfluencerTask[];
  pendingTaskIds: Record<string, boolean>;
}): {
  identities: StreamerIdentity[];
  promotedIdentityId: string | null;
  promotedTitle: string | null;
  pendingTaskIds: Record<string, boolean>;
  pendingChanged: boolean;
} {
  if (Object.keys(input.pendingTaskIds).length === 0) {
    return {
      identities: input.identities,
      promotedIdentityId: null,
      promotedTitle: null,
      pendingTaskIds: input.pendingTaskIds,
      pendingChanged: false,
    };
  }
  const nextIdentities = input.identities.map((item) => ({ ...item }));
  const nextPending = { ...input.pendingTaskIds };
  let promotedIdentityId: string | null = null;
  let promotedTitle: string | null = null;
  let pendingChanged = false;

  for (const task of input.tasks) {
    if (!nextPending[task.task_id]) continue;
    if (task.status === 'failed' || task.status === 'failed_credits') {
      delete nextPending[task.task_id];
      pendingChanged = true;
      continue;
    }
    if (task.status === 'succeeded' && task.image_uri) {
      delete nextPending[task.task_id];
      pendingChanged = true;
      const existing = nextIdentities.find(
        (item) => item.id === `gw_${task.task_id}` || item.gatewayTaskId === task.task_id,
      );
      if (existing) {
        promotedIdentityId ??= existing.id;
        promotedTitle ??= existing.name;
        continue;
      }
      const record = buildIdentityFromCompletedTask(task);
      if (record) {
        nextIdentities.unshift(record);
        promotedIdentityId ??= record.id;
        promotedTitle ??= record.name;
      }
    }
  }

  return {
    identities: nextIdentities,
    promotedIdentityId,
    promotedTitle,
    pendingTaskIds: nextPending,
    pendingChanged,
  };
}

function readPositiveNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
}

function readGroupUnitUsd(
  groupsObj: Record<string, unknown> | undefined,
  preferredGroupSubstr?: string | string[],
): number | null {
  if (!groupsObj || typeof groupsObj !== 'object') return null;

  const substrs = Array.isArray(preferredGroupSubstr)
    ? preferredGroupSubstr
    : preferredGroupSubstr
      ? [preferredGroupSubstr]
      : [];
  for (const substr of substrs) {
    const target = substr.toLowerCase();
    for (const [groupName, groupVal] of Object.entries(groupsObj)) {
      if (!groupName.toLowerCase().includes(target)) continue;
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
function readVideoBillingQuoteUsd(
  billingQuote: unknown,
  preferredResolution: VideoGenerationResolution = '720p',
): number | null {
  if (!billingQuote || typeof billingQuote !== 'object') return null;
  const bq = billingQuote as Record<string, unknown>;
  if (bq.unit !== 'second') return null;

  const kind = String(bq.kind ?? '').toLowerCase();
  if (kind === 'tiered' && Array.isArray(bq.tiers)) {
    const tiers = bq.tiers.filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'));
    const matchTier =
      tiers.find((t) => {
        const w = (t.when ?? {}) as Record<string, unknown>;
        return String(w.resolution ?? '').toLowerCase() === preferredResolution && w.input_media === 'with_input';
      }) ??
      tiers.find((t) => {
        const w = (t.when ?? {}) as Record<string, unknown>;
        return String(w.resolution ?? '').toLowerCase() === preferredResolution;
      }) ??
      tiers[0];

    if (matchTier) {
      const price = readPositiveNumber(matchTier.unit_usd ?? matchTier.base_usd);
      if (price !== null) return price;
    }
  }

  if (kind === 'linear') {
    const fromGroups = readGroupUnitUsd(bq.groups as Record<string, unknown> | undefined, [
      `${preferredResolution}-plus`,
      preferredResolution,
    ]);
    if (fromGroups !== null) return fromGroups;
    const baseUsd = readPositiveNumber(bq.base_usd);
    if (baseUsd !== null) return baseUsd;
  }

  return null;
}

const VIDEO_RESOLUTION_GROUP_KEY_RE = /(?:480p|720p|1080p)/i;

function readVideoBillingQuoteUsdForResolution(
  billingQuote: unknown,
  targetResolution: VideoGenerationResolution,
): number | null {
  if (!billingQuote || typeof billingQuote !== 'object' || Array.isArray(billingQuote)) {
    return null;
  }
  const bq = billingQuote as Record<string, unknown>;
  if (bq.unit !== 'second') return null;

  const kind = String(bq.kind ?? '').toLowerCase();
  if (kind === 'tiered' && Array.isArray(bq.tiers)) {
    const tiers = bq.tiers.filter(
      (t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'),
    );
    const hasResDim = tiers.some((t) =>
      Boolean((t.when as Record<string, unknown> | undefined)?.resolution),
    );
    if (hasResDim) {
      const matchTier =
        tiers.find((t) => {
          const w = (t.when ?? {}) as Record<string, unknown>;
          return (
            String(w.resolution ?? '').toLowerCase() === targetResolution &&
            w.input_media === 'with_input'
          );
        }) ??
        tiers.find((t) => {
          const w = (t.when ?? {}) as Record<string, unknown>;
          return String(w.resolution ?? '').toLowerCase() === targetResolution;
        });
      return matchTier ? readPositiveNumber(matchTier.unit_usd ?? matchTier.base_usd) : null;
    }
    const matchTier =
      tiers.find((t) => (t.when as Record<string, unknown> | undefined)?.input_media === 'with_input') ??
      tiers[0];
    return matchTier ? readPositiveNumber(matchTier.unit_usd ?? matchTier.base_usd) : null;
  }

  if (kind === 'linear' || kind === 'fixed') {
    const groupsObj =
      bq.groups && typeof bq.groups === 'object' && !Array.isArray(bq.groups)
        ? (bq.groups as Record<string, unknown>)
        : undefined;
    const hasResolutionKeyedGroups = Boolean(
      groupsObj && Object.keys(groupsObj).some((key) => VIDEO_RESOLUTION_GROUP_KEY_RE.test(key)),
    );

    if (hasResolutionKeyedGroups && groupsObj) {
      const entries = Object.entries(groupsObj);
      const readEntryUsd = (groupVal: unknown): number | null => {
        if (!groupVal || typeof groupVal !== 'object') return null;
        return readPositiveNumber((groupVal as Record<string, unknown>).unit_usd);
      };
      const plusMatch = entries.find(([key, val]) => {
        const lower = key.toLowerCase();
        return lower.includes(`${targetResolution}-plus`) && readEntryUsd(val) !== null;
      });
      if (plusMatch) return readEntryUsd(plusMatch[1]);

      const standardMatch = entries.find(([key, val]) => {
        const lower = key.toLowerCase();
        return lower.includes(targetResolution) && !lower.includes('eco') && readEntryUsd(val) !== null;
      });
      if (standardMatch) return readEntryUsd(standardMatch[1]);

      const anyMatch = entries.find(([key, val]) => {
        const lower = key.toLowerCase();
        return lower.includes(targetResolution) && readEntryUsd(val) !== null;
      });
      return anyMatch ? readEntryUsd(anyMatch[1]) : null;
    }

    const fromGroups = readGroupUnitUsd(groupsObj);
    if (fromGroups !== null) return fromGroups;
    return readPositiveNumber(bq.base_usd);
  }

  return null;
}

function getImageTierRoutePriority(tierObj: Record<string, unknown>): 1 | 2 | 3 {
  const w = (tierObj.when ?? {}) as Record<string, unknown>;
  const ver = String(w.version ?? '').trim().toLowerCase();
  const route = String(w.route ?? '').trim().toLowerCase();
  if (ver === 'flare' || route === 'ext') return 3;
  if (ver === '' && (route === '' || route === 'default')) return 2;
  return 1;
}

function pickPreferredImageTierUsd(
  tiers: readonly Record<string, unknown>[],
  targetRes?: '2k' | '1k',
): number | null {
  let bestPrice: number | null = null;
  let bestPriority = 0;
  for (const t of tiers) {
    const price = readPositiveNumber(t.unit_usd ?? t.base_usd);
    if (price === null) continue;
    if (targetRes) {
      const w = (t.when ?? {}) as Record<string, unknown>;
      const tierName = String(t.tier ?? '').trim().toLowerCase();
      const res = String(w.resolution ?? w.size ?? '').trim().toLowerCase();
      if (res !== targetRes && tierName !== targetRes) continue;
    }
    const priority = getImageTierRoutePriority(t);
    if (priority > bestPriority) {
      bestPrice = price;
      bestPriority = priority;
      if (bestPriority === 3) break;
    }
  }
  return bestPrice;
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
    const price =
      pickPreferredImageTierUsd(tiers, '2k') ??
      pickPreferredImageTierUsd(tiers, '1k') ??
      pickPreferredImageTierUsd(tiers);
    if (price !== null) return price;
  }

  if (kind === 'linear') {
    const baseUsd = readPositiveNumber(bq.base_usd);
    if (baseUsd !== null) return baseUsd;
    const fromGroups = readGroupUnitUsd(bq.groups as Record<string, unknown> | undefined);
    if (fromGroups !== null) return fromGroups;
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
    if (typeof v === 'string' && v.trim()) return fromCnWireModelId(v.trim()).toLowerCase();
  }
  return null;
}

function resolveScopedOptionsQuoteGroup(
  bq: Record<string, unknown>,
): Record<string, unknown> | null {
  const groups = bq.groups;
  if (!groups || typeof groups !== 'object' || Array.isArray(groups)) return null;
  const groupMap = groups as Record<string, unknown>;
  const def = groupMap.default;
  if (def && typeof def === 'object' && !Array.isArray(def)) {
    return def as Record<string, unknown>;
  }
  const entries = Object.values(groupMap).filter(
    (entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object' && !Array.isArray(entry)),
  );
  return entries.length === 1 ? entries[0] : null;
}

function resolveQuoteMultiplier(
  group: Record<string, unknown> | null,
  useScopedGroup: boolean,
  fallbackGroupRatio: number,
): number | null {
  const safeFallback =
    Number.isFinite(fallbackGroupRatio) && fallbackGroupRatio > 0 ? fallbackGroupRatio : 1;
  if (!useScopedGroup || group === null) return safeFallback;
  if ('ratio' in group && group.ratio !== undefined && group.ratio !== null) {
    return readPositiveNumber(group.ratio);
  }
  return 1;
}

function readTierListUnitUsd(
  tier: Record<string, unknown>,
  preferScaled: boolean,
  ratio: number = 1,
): number | null {
  if (preferScaled) {
    if ('unit_usd' in tier && tier.unit_usd !== undefined && tier.unit_usd !== null) {
      return readPositiveNumber(tier.unit_usd);
    }
    const base = readPositiveNumber(tier.base_usd);
    return base !== null ? base * ratio : null;
  }
  const raw = readPositiveNumber(tier.base_usd ?? tier.unit_usd);
  return raw !== null ? raw * ratio : null;
}

function readScopedVideoQuoteUsd(
  billingQuote: unknown,
  preferredResolution: VideoGenerationResolution = '720p',
  fallbackGroupRatio: number = 1,
): number | null {
  if (!billingQuote || typeof billingQuote !== 'object' || Array.isArray(billingQuote)) return null;
  const bq = billingQuote as Record<string, unknown>;
  if (bq.unit !== 'second') return null;

  const group = resolveScopedOptionsQuoteGroup(bq);
  const ratio = resolveQuoteMultiplier(group, true, fallbackGroupRatio);
  if (ratio === null) return null;
  const kind = String(bq.kind ?? '').toLowerCase();

  if (kind === 'tiered') {
    const groupTiers = Array.isArray(group?.tiers)
      ? (group!.tiers as unknown[]).filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      : [];
    const topTiers = Array.isArray(bq.tiers)
      ? bq.tiers.filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      : [];
    const tiers = groupTiers.length > 0 ? groupTiers : topTiers;
    const preferScaled = groupTiers.length > 0;
    const hasResDim = tiers.some((t) =>
      Boolean((t.when as Record<string, unknown> | undefined)?.resolution),
    );
    const matchTier =
      tiers.find((t) => {
        const w = (t.when ?? {}) as Record<string, unknown>;
        return String(w.resolution ?? '').toLowerCase() === preferredResolution && w.input_media === 'with_input';
      }) ??
      tiers.find((t) => {
        const w = (t.when ?? {}) as Record<string, unknown>;
        return (!hasResDim || !w.resolution) && w.input_media === 'with_input';
      }) ??
      tiers.find((t) => {
        const w = (t.when ?? {}) as Record<string, unknown>;
        return String(w.resolution ?? '').toLowerCase() === preferredResolution;
      }) ??
      tiers[0];
    if (matchTier) {
      return readTierListUnitUsd(matchTier, preferScaled, ratio);
    }
  }

  if (kind === 'linear' || kind === 'fixed') {
    if (group !== null && 'unit_usd' in group && group.unit_usd !== undefined && group.unit_usd !== null) {
      return readPositiveNumber(group.unit_usd);
    }
    const baseUsd = readPositiveNumber(bq.base_usd);
    if (baseUsd !== null) return baseUsd * ratio;
  }

  return null;
}

function parseImageQuoteFromBillingQuote(
  billingQuote: unknown,
  { useScopedGroup, scaleFallbackBy = 1 }: { useScopedGroup: boolean; scaleFallbackBy?: number },
): {
  priceEntry?: ImageModelPriceEntry;
  versionPrices?: Partial<Record<string, Partial<Record<IdentityResolution, number>>>>;
} {
  if (!billingQuote || typeof billingQuote !== 'object' || Array.isArray(billingQuote)) return {};
  const bq = billingQuote as Record<string, unknown>;
  if (bq.unit !== 'image' && bq.unit !== 'count') return {};

  const group = useScopedGroup ? resolveScopedOptionsQuoteGroup(bq) : null;
  const ratio = resolveQuoteMultiplier(group, useScopedGroup, scaleFallbackBy);
  if (ratio === null) return {};
  const kind = String(bq.kind ?? '').toLowerCase();

  let defaultUsd: number | null = null;
  const byResolution: Partial<Record<IdentityResolution, number>> = {};
  const byVersion: Partial<Record<string, Partial<Record<IdentityResolution, number>>>> = {};

  if (kind === 'tiered') {
    const groupTiers =
      useScopedGroup && Array.isArray(group?.tiers)
        ? (group!.tiers as unknown[]).filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
        : [];
    const topTiers = Array.isArray(bq.tiers)
      ? bq.tiers.filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      : [];
    const tiers = groupTiers.length > 0 ? groupTiers : topTiers;
    const preferScaled = groupTiers.length > 0;

    let firstUsd: number | null = null;
    let firstUsdPriority = 0;
    const byResolutionPriority: Partial<Record<IdentityResolution, number>> = {};
    for (const tierObj of tiers) {
      const price = readTierListUnitUsd(tierObj, preferScaled, ratio);
      if (price === null) continue;
      const tierPriority = getImageTierRoutePriority(tierObj);
      if (tierPriority > firstUsdPriority) {
        firstUsd = price;
        firstUsdPriority = tierPriority;
      }
      const w = (tierObj.when ?? {}) as Record<string, unknown>;
      const resKey =
        normalizeImageResolutionKey(w.resolution ?? w.size) ??
        normalizeImageResolutionKey(tierObj.tier);
      if (!resKey) continue;

      if (tierPriority > (byResolutionPriority[resKey] ?? 0)) {
        byResolution[resKey] = price;
        byResolutionPriority[resKey] = tierPriority;
      }

      const ver = typeof w.version === 'string' ? w.version.trim().toLowerCase() : '';
      if (ver) {
        byVersion[ver] ??= {};
        if (byVersion[ver]![resKey] === undefined) {
          byVersion[ver]![resKey] = price;
        }
      }
    }
    defaultUsd = byResolution['1K'] ?? byResolution['1.5K'] ?? byResolution['2K'] ?? firstUsd;
  } else if (kind === 'linear' || kind === 'fixed') {
    if (useScopedGroup) {
      if (group !== null && 'unit_usd' in group && group.unit_usd !== undefined && group.unit_usd !== null) {
        defaultUsd = readPositiveNumber(group.unit_usd);
      } else {
        const base = readPositiveNumber(bq.base_usd);
        defaultUsd = base !== null ? base * ratio : null;
      }
    } else {
      const scalar =
        readPositiveNumber(bq.base_usd) ??
        readGroupUnitUsd(bq.groups as Record<string, unknown> | undefined);
      defaultUsd = scalar !== null ? scalar * ratio : null;
    }
  }

  return {
    ...(defaultUsd !== null
      ? {
          priceEntry: {
            defaultUsd,
            ...(Object.keys(byResolution).length > 0 ? { byResolution } : {}),
          },
        }
      : {}),
    ...(Object.keys(byVersion).length > 0 ? { versionPrices: byVersion } : {}),
  };
}

function collectOptionsModelEntries(
  optionsPayload: Record<string, unknown> | null | undefined,
): { id: string; billingQuote: Record<string, unknown>; available: boolean }[] {
  if (!optionsPayload || typeof optionsPayload !== 'object') return [];
  const entries: { id: string; billingQuote: Record<string, unknown>; available: boolean }[] = [];
  for (const sectionKey of ['character', 'styling'] as const) {
    const section = optionsPayload[sectionKey];
    if (!section || typeof section !== 'object') continue;
    const rawModels = (section as Record<string, unknown>).models;
    if (!Array.isArray(rawModels)) continue;
    for (const row of rawModels) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const id = fromCnWireModelId(typeof obj.id === 'string' ? obj.id.trim() : '');
      const bq = obj.billing_quote;
      if (!id || !bq || typeof bq !== 'object' || Array.isArray(bq)) continue;
      entries.push({
        id,
        billingQuote: bq as Record<string, unknown>,
        available: obj.available === true,
      });
    }
  }
  return [
    ...entries.filter((e) => !e.available),
    ...entries.filter((e) => e.available),
  ];
}

export function hasOptionsBillingQuotes(
  optionsPayload: Record<string, unknown> | null | undefined,
): boolean {
  if (!optionsPayload || typeof optionsPayload !== 'object') return false;
  for (const item of collectOptionsModelEntries(optionsPayload)) {
    const parsed = parseImageQuoteFromBillingQuote(item.billingQuote, { useScopedGroup: true });
    if (
      parsed.priceEntry !== undefined ||
      (parsed.versionPrices !== undefined && Object.keys(parsed.versionPrices).length > 0)
    ) {
      return true;
    }
  }
  const video = optionsPayload.video;
  if (video && typeof video === 'object' && !Array.isArray(video)) {
    const qualityTiers = (video as Record<string, unknown>).quality_tiers;
    if (qualityTiers && typeof qualityTiers === 'object' && !Array.isArray(qualityTiers)) {
      for (const tier of VIDEO_QUALITY_TIERS) {
        const tierVal = (qualityTiers as Record<string, unknown>)[tier];
        if (!tierVal || typeof tierVal !== 'object' || Array.isArray(tierVal)) continue;
        const bq = (tierVal as Record<string, unknown>).billing_quote;
        if (!bq || typeof bq !== 'object' || Array.isArray(bq)) continue;
        if (readScopedVideoQuoteUsd(bq, '720p') !== null) {
          return true;
        }
      }
    }
    const resolutions = (video as Record<string, unknown>).resolutions;
    if (resolutions && typeof resolutions === 'object' && !Array.isArray(resolutions)) {
      for (const [resKey, resVal] of Object.entries(resolutions as Record<string, unknown>)) {
        if (!resVal || typeof resVal !== 'object' || Array.isArray(resVal)) continue;
        const bq = (resVal as Record<string, unknown>).billing_quote;
        if (!bq || typeof bq !== 'object' || Array.isArray(bq)) continue;
        const targetRes = normalizeVideoResolution(resKey) ?? '720p';
        if (readScopedVideoQuoteUsd(bq, targetRes) !== null) {
          return true;
        }
      }
    }
  }
  return false;
}

export function readDefaultGroupRatio(
  groupsPayload: Record<string, { ratio: number; desc?: string }> | null | undefined,
): number | null {
  if (!groupsPayload || typeof groupsPayload !== 'object') return null;
  const defaultGroupRatio = readPositiveNumber(groupsPayload.default?.ratio);
  if (defaultGroupRatio !== null) return defaultGroupRatio;
  for (const entry of Object.values(groupsPayload)) {
    const candidate = readPositiveNumber(entry?.ratio);
    if (candidate !== null) return candidate;
  }
  return null;
}

export function extractGatewayPricing(
  pricingPayload: Record<string, unknown> | unknown[] | null,
  groupsPayload: Record<string, { ratio: number; desc?: string }> | null,
  optionsPayload?: Record<string, unknown> | null,
): LivePricingConfig {
  const optionsQuoted = hasOptionsBillingQuotes(optionsPayload);
  const userGroupRatio = readDefaultGroupRatio(groupsPayload);
  const fallbackGroupRatio = userGroupRatio ?? DEFAULT_PRICING_CONFIG.groupRatio;

  let groupRatio = optionsQuoted ? 1 : fallbackGroupRatio;
  let synced = optionsQuoted || userGroupRatio !== null;

  let videoPricePerSecUsd = DEFAULT_PRICING_CONFIG.videoPricePerSecUsd;
  let characterUnitPriceUsd = DEFAULT_PRICING_CONFIG.characterUnitPriceUsd;
  let matchedOptionsVideo = false;
  let matchedOptionsChar = false;

  const preferredVideoRes =
    resolvePreferredVideoResolution(parseGatewayCapabilities(optionsPayload)) ?? '720p';
  const explicitVideoModel = readOptionModelId(optionsPayload, ['video_model', 'motion_model']);
  const explicitCharModel = readOptionModelId(optionsPayload, [
    'character_model',
    'image_model',
    'multiview_model',
  ]);

  if (optionsPayload && typeof optionsPayload === 'object') {
    const videoObj = optionsPayload.video;
    const resolutions =
      videoObj && typeof videoObj === 'object'
        ? ((videoObj as Record<string, unknown>).resolutions as Record<string, unknown> | undefined)
        : undefined;
    if (resolutions && typeof resolutions === 'object') {
      const candidateResolutions: string[] = [
        preferredVideoRes,
        '720p',
        '1080p',
        '480p',
        ...Object.keys(resolutions),
      ];
      for (const res of candidateResolutions) {
        const entry = resolutions[res];
        if (!entry || typeof entry !== 'object') continue;
        const eObj = entry as Record<string, unknown>;
        if (eObj.available === false && res !== preferredVideoRes) continue;
        const targetRes = normalizeVideoResolution(res) ?? preferredVideoRes;
        const quotedVideo = readScopedVideoQuoteUsd(
          eObj.billing_quote,
          targetRes,
          fallbackGroupRatio,
        );
        if (quotedVideo !== null) {
          videoPricePerSecUsd = quotedVideo;
          matchedOptionsVideo = true;
          synced = true;
          break;
        }
      }
    }

    const charObj = optionsPayload.character;
    const charModels =
      charObj && typeof charObj === 'object' && Array.isArray((charObj as Record<string, unknown>).models)
        ? ((charObj as Record<string, unknown>).models as unknown[])
        : [];
    let bestCharPriority = 0;
    for (const row of charModels) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const modelId = fromCnWireModelId(String(obj.id ?? '').trim()).toLowerCase();
      if (!modelId || obj.available === false) continue;
      const parsed = parseImageQuoteFromBillingQuote(obj.billing_quote, {
        useScopedGroup: true,
        scaleFallbackBy: fallbackGroupRatio,
      });
      const quoteUsd =
        parsed.priceEntry?.byResolution?.['2K'] ??
        parsed.priceEntry?.byResolution?.['1K'] ??
        parsed.priceEntry?.defaultUsd ??
        null;
      if (quoteUsd === null) continue;
      let priority = 0;
      if (explicitCharModel && modelId === explicitCharModel) priority = 5;
      else if (modelId === 'gpt-image-2.5-sunburst') priority = 4;
      else if (modelId === 'gpt-image-2.6') priority = 3;
      else if (modelId === 'nano-banana-2-1') priority = 2;
      else priority = 1;
      if (priority > bestCharPriority) {
        characterUnitPriceUsd = quoteUsd;
        bestCharPriority = priority;
        matchedOptionsChar = true;
        synced = true;
      }
    }
  }

  if (pricingPayload && typeof pricingPayload === 'object') {
    const fallbackScale = optionsQuoted ? fallbackGroupRatio : 1;
    if (!Array.isArray(pricingPayload)) {
      if (!matchedOptionsVideo) {
        const directVideo = readPositiveNumber(pricingPayload.video_per_second_usd);
        if (directVideo !== null) {
          videoPricePerSecUsd = directVideo * fallbackScale;
          synced = true;
        }
      }
      if (!matchedOptionsChar) {
        const directChar = readPositiveNumber(pricingPayload.character_usd);
        if (directChar !== null) {
          characterUnitPriceUsd = directChar * fallbackScale;
          synced = true;
        }
      }
    }

    const candidates = Array.isArray(pricingPayload)
      ? pricingPayload
      : Array.isArray(pricingPayload.data)
        ? pricingPayload.data
        : Array.isArray(pricingPayload.models)
          ? pricingPayload.models
          : [];

    let matchedVideoPriority = 0;
    let matchedCharPriority = 0;

    for (const row of candidates) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const modelId = fromCnWireModelId(
        String(obj.model_name ?? obj.id ?? obj.name ?? '').trim(),
      ).toLowerCase();
      if (!modelId) continue;

      const bq = obj.billing_quote as Record<string, unknown> | undefined;
      const legacyPrice = readPositiveNumber(obj.model_price ?? obj.price ?? obj.quota_price);
      if (legacyPrice !== null && bq?.unit !== 'request') {
        if (!matchedOptionsChar && (modelId.includes('character') || modelId.includes('multiview'))) {
          if (matchedCharPriority < 2) {
            characterUnitPriceUsd = legacyPrice * fallbackScale;
            matchedCharPriority = 2;
            synced = true;
          }
        } else if (!matchedOptionsVideo && (modelId.includes('influencer') || modelId.includes('video'))) {
          if (matchedVideoPriority < 2) {
            videoPricePerSecUsd = legacyPrice * fallbackScale;
            matchedVideoPriority = 2;
            synced = true;
          }
        }
      }

      if (!matchedOptionsVideo) {
        const quoteVideoUsd = readVideoBillingQuoteUsd(bq, preferredVideoRes);
        if (quoteVideoUsd !== null) {
          let priority = 0;
          if (explicitVideoModel && modelId === explicitVideoModel) priority = 5;
          else if (modelId === 'seedance-2-5') priority = 4;
          else if (modelId === 'magi-2') priority = 3;
          else if (modelId === 'seedance-2-0') priority = 2;

          if (priority > matchedVideoPriority) {
            videoPricePerSecUsd = quoteVideoUsd * fallbackScale;
            matchedVideoPriority = priority;
            synced = true;
          }
        }
      }

      if (!matchedOptionsChar) {
        const quoteImgUsd = readImageBillingQuoteUsd(bq);
        if (quoteImgUsd !== null) {
          let priority = 0;
          if (explicitCharModel && modelId === explicitCharModel) priority = 5;
          else if (modelId === 'gpt-image-2.5-sunburst' || modelId === 'gpt-image-2.5') priority = 4;
          else if (modelId === 'gpt-image-2.6') priority = 3;
          else if (modelId === 'nano-banana-2-1') priority = 2;
          else if (modelId === 'nano-banana-2-lite') priority = 1;

          if (priority > matchedCharPriority) {
            characterUnitPriceUsd = quoteImgUsd * fallbackScale;
            matchedCharPriority = priority;
            synced = true;
          }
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

function normalizeImageResolutionKey(raw: unknown): IdentityResolution | null {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === '1K' || s === '1.5K' || s === '2K') return s as IdentityResolution;
  return null;
}

function mergeImagePriceEntries(
  prev: ImageModelPriceEntry | undefined,
  next: ImageModelPriceEntry,
  replacePrev: boolean,
): ImageModelPriceEntry {
  if (!prev || replacePrev) return next;
  const mergedByRes = { ...(next.byResolution ?? {}), ...(prev.byResolution ?? {}) };
  return {
    defaultUsd: prev.defaultUsd,
    ...(Object.keys(mergedByRes).length > 0 ? { byResolution: mergedByRes } : {}),
  };
}

function mergeVersionedImagePrices(
  prev: Partial<Record<string, Partial<Record<IdentityResolution, number>>>> | undefined,
  next: Partial<Record<string, Partial<Record<IdentityResolution, number>>>>,
  replacePrev: boolean,
): Partial<Record<string, Partial<Record<IdentityResolution, number>>>> {
  if (!prev || replacePrev) return next;
  const merged: Partial<Record<string, Partial<Record<IdentityResolution, number>>>> = { ...prev };
  for (const [ver, nextResMap] of Object.entries(next)) {
    if (!nextResMap) continue;
    const prevResMap = merged[ver];
    merged[ver] = prevResMap ? { ...nextResMap, ...prevResMap } : { ...nextResMap };
  }
  return merged;
}

export function extractGatewayImageModelPrices(
  pricingPayload: Record<string, unknown> | unknown[] | null | undefined,
  optionsPayload?: Record<string, unknown> | null,
  fallbackGroupRatio: number = 1,
): Record<string, ImageModelPriceEntry> {
  const out: Record<string, ImageModelPriceEntry> = {};
  const safeFallbackRatio =
    Number.isFinite(fallbackGroupRatio) && fallbackGroupRatio > 0 ? fallbackGroupRatio : 1;

  if (pricingPayload && typeof pricingPayload === 'object') {
    const candidates = Array.isArray(pricingPayload)
      ? pricingPayload
      : Array.isArray(pricingPayload.data)
        ? pricingPayload.data
        : Array.isArray(pricingPayload.models)
          ? pricingPayload.models
          : [];

    for (const row of candidates) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const rawId = fromCnWireModelId(String(obj.model_name ?? obj.id ?? obj.name ?? '').trim());
      if (!rawId) continue;
      const parsed = parseImageQuoteFromBillingQuote(obj.billing_quote, {
        useScopedGroup: false,
        scaleFallbackBy: safeFallbackRatio,
      });
      if (parsed.priceEntry) {
        out[rawId] = parsed.priceEntry;
        const lower = rawId.toLowerCase();
        if (lower !== rawId && !(lower in out)) {
          out[lower] = parsed.priceEntry;
        }
      }
    }
  }

  const optionsAvail = new Map<string, boolean>();
  for (const item of collectOptionsModelEntries(optionsPayload)) {
    const parsed = parseImageQuoteFromBillingQuote(item.billingQuote, {
      useScopedGroup: true,
      scaleFallbackBy: safeFallbackRatio,
    });
    if (!parsed.priceEntry) continue;
    const lower = item.id.toLowerCase();
    const prevAvail = optionsAvail.get(lower);
    const prevEntry = prevAvail !== undefined ? (out[lower] ?? out[item.id]) : undefined;
    const merged = mergeImagePriceEntries(
      prevEntry,
      parsed.priceEntry,
      prevAvail === undefined || (!prevAvail && item.available),
    );
    out[item.id] = merged;
    if (lower !== item.id) {
      out[lower] = merged;
    }
    optionsAvail.set(lower, Boolean(prevAvail) || item.available);
  }

  return out;
}

export function extractGatewayVersionedImagePrices(
  pricingPayload: Record<string, unknown> | unknown[] | null | undefined,
  optionsPayload?: Record<string, unknown> | null,
  fallbackGroupRatio: number = 1,
): Record<string, Partial<Record<string, Partial<Record<IdentityResolution, number>>>>> {
  const out: Record<
    string,
    Partial<Record<string, Partial<Record<IdentityResolution, number>>>>
  > = {};
  const safeFallbackRatio =
    Number.isFinite(fallbackGroupRatio) && fallbackGroupRatio > 0 ? fallbackGroupRatio : 1;

  if (pricingPayload && typeof pricingPayload === 'object') {
    const candidates = Array.isArray(pricingPayload)
      ? pricingPayload
      : Array.isArray(pricingPayload.data)
        ? pricingPayload.data
        : Array.isArray(pricingPayload.models)
          ? pricingPayload.models
          : [];

    for (const row of candidates) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const rawId = fromCnWireModelId(String(obj.model_name ?? obj.id ?? obj.name ?? '').trim());
      if (!rawId) continue;
      const parsed = parseImageQuoteFromBillingQuote(obj.billing_quote, {
        useScopedGroup: false,
        scaleFallbackBy: safeFallbackRatio,
      });
      if (parsed.versionPrices) {
        out[rawId] = parsed.versionPrices;
        const lower = rawId.toLowerCase();
        if (lower !== rawId && !(lower in out)) {
          out[lower] = parsed.versionPrices;
        }
      }
    }
  }

  const optionsAvail = new Map<string, boolean>();
  for (const item of collectOptionsModelEntries(optionsPayload)) {
    const parsed = parseImageQuoteFromBillingQuote(item.billingQuote, {
      useScopedGroup: true,
      scaleFallbackBy: safeFallbackRatio,
    });
    if (!parsed.versionPrices) continue;
    const lower = item.id.toLowerCase();
    const prevAvail = optionsAvail.get(lower);
    const prevEntry = prevAvail !== undefined ? (out[lower] ?? out[item.id]) : undefined;
    const merged = mergeVersionedImagePrices(
      prevEntry,
      parsed.versionPrices,
      prevAvail === undefined || (!prevAvail && item.available),
    );
    out[item.id] = merged;
    if (lower !== item.id) {
      out[lower] = merged;
    }
    optionsAvail.set(lower, Boolean(prevAvail) || item.available);
  }

  return out;
}

export function extractGatewayVideoResolutionPrices(
  pricingPayload: Record<string, unknown> | unknown[] | null | undefined,
  optionsPayload?: Record<string, unknown> | null,
  fallbackGroupRatio: number = 1,
): Partial<Record<VideoGenerationResolution, number>> {
  const out: Partial<Record<VideoGenerationResolution, number>> = {};
  const bestPriority: Record<VideoGenerationResolution, number> = {
    '480p': 0,
    '720p': 0,
    '1080p': 0,
  };
  const safeFallbackRatio =
    Number.isFinite(fallbackGroupRatio) && fallbackGroupRatio > 0 ? fallbackGroupRatio : 1;
  const explicitVideoModel = readOptionModelId(optionsPayload, ['video_model', 'motion_model']);

  if (pricingPayload && typeof pricingPayload === 'object') {
    if (!Array.isArray(pricingPayload)) {
      const directVideo = readPositiveNumber(pricingPayload.video_per_second_usd);
      if (directVideo !== null) {
        const scaled = directVideo * safeFallbackRatio;
        for (const res of VIDEO_GENERATION_RESOLUTIONS) {
          out[res] = scaled;
          bestPriority[res] = 1;
        }
      }
    }

    const candidates = Array.isArray(pricingPayload)
      ? pricingPayload
      : Array.isArray(pricingPayload.data)
        ? pricingPayload.data
        : Array.isArray(pricingPayload.models)
          ? pricingPayload.models
          : [];

    for (const row of candidates) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const modelId = fromCnWireModelId(
        String(obj.model_name ?? obj.id ?? obj.name ?? '').trim(),
      ).toLowerCase();
      if (!modelId) continue;

      const bq = obj.billing_quote as Record<string, unknown> | undefined;
      const legacyPrice = readPositiveNumber(obj.model_price ?? obj.price ?? obj.quota_price);
      if (
        legacyPrice !== null &&
        bq?.unit !== 'request' &&
        (modelId.includes('influencer') || modelId.includes('video'))
      ) {
        const mentionedResolutions = VIDEO_GENERATION_RESOLUTIONS.filter((res) =>
          modelId.includes(res),
        );
        const targetResolutions =
          mentionedResolutions.length > 0 ? mentionedResolutions : VIDEO_GENERATION_RESOLUTIONS;
        const scaled = legacyPrice * safeFallbackRatio;
        for (const res of targetResolutions) {
          if (bestPriority[res] < 1) {
            out[res] = scaled;
            bestPriority[res] = 1;
          }
        }
      }

      let priority = 0;
      if (explicitVideoModel && modelId === explicitVideoModel) priority = 5;
      else if (modelId === 'seedance-2-5') priority = 4;
      else if (modelId === 'magi-2') priority = 3;
      else if (modelId === 'seedance-2-0') priority = 2;

      if (priority > 0) {
        for (const res of VIDEO_GENERATION_RESOLUTIONS) {
          if (priority <= bestPriority[res]) continue;
          const quoteUsd = readVideoBillingQuoteUsdForResolution(bq, res);
          if (quoteUsd !== null) {
            out[res] = quoteUsd * safeFallbackRatio;
            bestPriority[res] = priority;
          }
        }
      }
    }
  }

  if (optionsPayload && typeof optionsPayload === 'object') {
    const videoObj = optionsPayload.video;
    const resolutions =
      videoObj && typeof videoObj === 'object' && !Array.isArray(videoObj)
        ? ((videoObj as Record<string, unknown>).resolutions as Record<string, unknown> | undefined)
        : undefined;
    if (resolutions && typeof resolutions === 'object' && !Array.isArray(resolutions)) {
      for (const res of VIDEO_GENERATION_RESOLUTIONS) {
        const entry = resolutions[res];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const quoted = readScopedVideoQuoteUsd(
          (entry as Record<string, unknown>).billing_quote,
          res,
          safeFallbackRatio,
        );
        if (quoted !== null) {
          out[res] = quoted;
        }
      }
    }
  }

  return out;
}

export function extractGatewayVideoQualityTierPrices(
  optionsPayload?: Record<string, unknown> | null,
  videoResolutionPricesUsd?: Partial<Record<VideoGenerationResolution, number>>,
  fallbackGroupRatio: number = 1,
): Partial<Record<VideoQualityTier, number>> {
  const out: Partial<Record<VideoQualityTier, number>> = {};
  const safeFallbackRatio =
    Number.isFinite(fallbackGroupRatio) && fallbackGroupRatio > 0 ? fallbackGroupRatio : 1;

  const videoObj =
    optionsPayload && typeof optionsPayload === 'object' ? optionsPayload.video : undefined;
  const qualityTiers =
    videoObj && typeof videoObj === 'object' && !Array.isArray(videoObj)
      ? ((videoObj as Record<string, unknown>).quality_tiers as Record<string, unknown> | undefined)
      : undefined;

  const hasQualityTiersObj = Boolean(
    qualityTiers && typeof qualityTiers === 'object' && !Array.isArray(qualityTiers) && Object.keys(qualityTiers).length > 0,
  );
  if (hasQualityTiersObj && qualityTiers) {
    for (const tier of VIDEO_QUALITY_TIERS) {
      const entry = qualityTiers[tier];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const entryObj = entry as Record<string, unknown>;
      const targetRes = normalizeVideoResolution(entryObj.resolution) ?? '720p';
      const quoted = readScopedVideoQuoteUsd(
        entryObj.billing_quote,
        targetRes,
        safeFallbackRatio,
      );
      if (quoted !== null) {
        out[tier] = quoted;
      }
    }
  }

  // Only inherit 720p price onto "pro" when an older Gateway omits quality_tiers;
  // never fabricate a "fast" price when the backend did not advertise quality_tiers.
  if (out.pro === undefined && !hasQualityTiersObj) {
    const res720p = videoResolutionPricesUsd?.['720p'];
    if (res720p !== undefined && Number.isFinite(res720p) && res720p > 0) {
      out.pro = res720p;
    }
  }

  return out;
}

export function selectRecentCompletedVideos(
  works: InfluencerTask[],
  limit: number = 4,
): InfluencerTask[] {
  const cap = Math.max(0, limit);
  if (cap === 0 || !Array.isArray(works)) return [];
  const result: InfluencerTask[] = [];
  for (const item of works) {
    if (item && isVideoTaskKind(item.kind) && item.status === 'succeeded') {
      result.push(item);
      if (result.length >= cap) break;
    }
  }
  return result;
}

export function filterVisibleWorkTasks(tasks: InfluencerTask[]): InfluencerTask[] {
  if (!Array.isArray(tasks)) return [];
  return tasks.filter((task) => task.kind !== 'style_extract');
}

export function selectHomeRecentWorks(
  works: InfluencerTask[],
  limit: number = 8,
): InfluencerTask[] {
  const cap = Math.max(0, limit);
  if (cap === 0 || !Array.isArray(works) || works.length === 0) return [];
  const active: InfluencerTask[] = [];
  const completed: InfluencerTask[] = [];
  for (let i = 0; i < works.length; i += 1) {
    const item = works[i];
    if (!item || item.kind === 'style_extract') continue;
    if (isActiveTaskStatus(item.status) || item.multiview_status === 'running') {
      active.push(item);
      if (active.length >= cap) {
        return active;
      }
    } else if (item.status === 'succeeded' && completed.length < cap - active.length) {
      completed.push(item);
    }
  }
  const remaining = cap - active.length;
  for (let i = 0; i < completed.length && i < remaining; i += 1) {
    active.push(completed[i]);
  }
  return active;
}
