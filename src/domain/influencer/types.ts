import type { PublicAssetMarket } from './app-edition';

export type WorkbenchSurface = 'video' | 'character';

export type MotionMode = 'motion' | 'replace' | 'recreate';

export type VideoGenerationResolution = '480p' | '720p' | '1080p';

export type VideoQualityTier = 'fast' | 'pro';

export type CharacterTier = 'normal' | 'freak' | 'total' | 'cats' | 'dogs';

export type Selection = Record<string, string[]>;

/**
 * Only explicit user picks write to LookLocks.
 * Applying a preset, saved task, or draft clears or preserves existing locks
 * via applyLook() without turning preset values into locks.
 */
export type LookLocks = Record<string, string[]>;

export interface TaxonomyOption {
  id: string;
  label: string;
  visibleIn: CharacterTier[];
  swatch?: string;
}

export interface TaxonomyCategory {
  id: string;
  label: string;
  kind: 'media' | 'color' | 'text';
  max: number;
  options: TaxonomyOption[];
}

export interface TierMeta {
  id: CharacterTier;
  label: string;
}

export type TaskKind =
  | 'character'
  | 'multiview'
  | 'video'
  | 'styling'
  | 'style_extract'
  | 'video_upscale'
  | 'image_upscale';

export type WorkStorageOrigin = 'gateway' | 'local';

export type LocalWorkImportSource = 'link' | 'album';

export type UpscaleMediaType = 'video' | 'image';

export type VideoUpscaleModelId =
  | 'volc-video-upscale-gen'
  | 'volc-video-upscale-standard'
  | 'volc-video-upscale-fast';

export type ImageUpscaleModelId = 'nano-banana-3' | 'volc-image-upscale';

export type VideoUpscaleResolution =
  | '240p'
  | '360p'
  | '480p'
  | '540p'
  | '720p'
  | '1080p'
  | '2k'
  | '4k';

export type ImageUpscaleResolution = '2K' | '4K' | '8K';

export type ImageUpscaleOutputFormat = 'png' | 'jpeg';

export type VideoUpscaleBitrateLevel = 'low' | 'medium' | 'high';

export type VideoUpscaleScene = 'common' | 'ugc' | 'short_series' | 'aigc' | 'old_film';

export type VideoUpscaleEnhanceStyle = 'hd' | 'natural';

export interface UpscaleBillingQuoteTier {
  tier?: string;
  when: Record<string, unknown>;
  base_usd: number;
}

export interface UpscaleBillingQuoteGroupTier {
  tier?: string;
  when: Record<string, unknown>;
  unit_usd: number;
}

export interface UpscaleBillingQuoteGroup {
  ratio: number;
  unit_usd?: number;
  tiers?: UpscaleBillingQuoteGroupTier[];
}

export interface UpscaleBillingQuote {
  kind: 'fixed' | 'linear' | 'tiered' | 'token' | 'dynamic' | string;
  unit?: string;
  quantity_field?: string;
  base_usd?: number;
  dimensions?: string[];
  tiers?: UpscaleBillingQuoteTier[];
  groups: Record<string, UpscaleBillingQuoteGroup>;
}

export interface VideoUpscaleModelOption {
  id: VideoUpscaleModelId | string;
  available: boolean;
  resolutions: string[];
  defaultResolution?: string;
  supportsResolutionLimit: boolean;
  resolutionLimitMin?: number;
  resolutionLimitMax?: number;
  fpsMin: number;
  fpsMax: number;
  bitrateLevels: string[];
  bitrateMinKbps: number;
  bitrateMaxKbps: number;
  scenes: string[];
  enhanceStyles: string[];
  requireSdr: boolean;
  minShortEdge?: number;
  maxShortEdge?: number;
  minLongEdge?: number;
  maxLongEdge?: number;
  billingQuote?: UpscaleBillingQuote;
}

export interface VideoUpscaleCapabilityOptions {
  defaultModel: string;
  maxInputBytes: number;
  maxInputSeconds: number;
  containers: string[];
  models: VideoUpscaleModelOption[];
}

export interface ImageUpscaleModelOption {
  id: ImageUpscaleModelId | string;
  available: boolean;
  maxImages: number;
  resolutions: string[];
  defaultResolution?: string;
  outputFormats: string[];
  formats: string[];
  maxBytes: number;
  scaleFactor?: number;
  minWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  maxHeight?: number;
  billingQuote?: UpscaleBillingQuote;
}

export interface ImageUpscaleCapabilityOptions {
  defaultModel: string;
  models: ImageUpscaleModelOption[];
}

export type UpscaleVideoSource =
  | {
      kind: 'local';
      uri: string;
      fileName: string;
      container: string;
      durationSec?: number;
      width?: number;
      height?: number;
      bytes?: number;
      mimeType?: string;
      cover?: string | number;
      uploadedGatewayUrl?: string;
      uploadedGatewayFileId?: string;
      uploadedGatewayUrlExpiresAt?: number;
      isMock?: boolean;
    }
  | {
      kind: 'task';
      taskId: string;
      title: string;
      videoUri?: string;
      cover?: string | number;
      durationSec?: number;
      isMock?: boolean;
    };

export interface UpscaleImageItem {
  id: string;
  uri: string | number;
  fileName: string;
  bytes?: number;
  mimeType?: string;
  width?: number;
  height?: number;
  remoteUrl?: string;
  remoteFileId?: string;
  remoteUrlExpiresAt?: number;
  isMock?: boolean;
}

export type UpscaleImageSource =
  | {
      kind: 'local';
      items: UpscaleImageItem[];
    }
  | {
      kind: 'task';
      taskId: string;
      title: string;
      imageUri: string | number;
      isMock?: boolean;
    };

export type TaskStatus =
  | 'waiting'
  | 'submitting'
  | 'reconciling'
  | 'queued'
  | 'analyzing'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'failed_credits'
  | 'unknown';

export type OptimisticSubmissionPhase = 'uploading' | 'creating';

export interface TaskArtifact {
  key?: string;
  type: 'image' | 'video' | string;
  mime_type?: string;
  thumbnail_url?: string;
  content_url?: string;
}

/** Local metadata from the template actually selected for this video. */
export interface ExploreTemplateSource {
  id: string;
  title: string;
  category?: string;
}

export interface GatewayTaskInput {
  mode?: MotionMode | StylingPromptMode;
  prompt?: string;
  resolution?: string;
  quality_tier?: VideoQualityTier;
  duration_sec?: number;
  aspect_ratio?: string;
  character_task_id?: string;
  tier?: CharacterTier;
  brief?: string;
  parent_task_id?: string;
  image_url?: string;
  model?: string;
  model_version?: IdentityModelVersion;
  view_mode?: IdentityViewMode;
  framing?: IdentityFraming;
  identity_lock?: boolean;
  reference_images?: IdentityReferenceUpload[];
  subject_images?: string[];
  references?: StylingReferenceInput[];
  preset_id?: string;
  dimension?: StyleDimensionId | string;
  media_type?: UpscaleMediaType;
  source_task_id?: string;
  video_url?: string;
  image_urls?: string[];
  resolution_limit?: number;
  output_format?: string;
  fps?: number;
  bitrate_level?: string;
  bitrate?: number;
  scene?: string;
  enhance_style?: string;
}

export interface InfluencerTask {
  task_id: string;
  request_id?: string;
  kind: TaskKind;
  status: TaskStatus;
  stage?: 'upscaling';
  delivered_resolution?: VideoGenerationResolution;
  resolution_degraded?: boolean;
  submission_phase?: OptimisticSubmissionPhase;
  progress: number;
  title: string;
  mode?: MotionMode;
  duration_sec?: number;
  tier?: CharacterTier;
  parent_task_id?: string;
  image_uri?: string | number;
  video_uri?: string;
  multiview_uri?: string | number;
  cached_image_uri?: string;
  cached_video_uri?: string;
  cached_multiview_uri?: string;
  multiview_status?: 'none' | 'running' | 'succeeded' | 'failed';
  fail_reason?: string;
  needed_credits?: number;
  params?: string[];
  artifacts?: TaskArtifact[];
  input?: GatewayTaskInput;
  credits?: number;
  artifact_status?: string;
  raw_status?: string;
  created_at?: number;
  finished_at?: number;
  storage_origin?: WorkStorageOrigin;
  import_source?: LocalWorkImportSource;
  source_url?: string;
  source_platform?: ExtractSourceKind;
  source_import_id?: string;
  media_mime_type?: string;
  media_bytes?: number;
  media_width?: number;
  media_height?: number;
  mock_cover_key?: 'kpop' | 'knit' | 'beach' | 'gala';
  exploreTemplate?: ExploreTemplateSource;
}

export interface MediaVideoMeta {
  uri: string;
  fileName: string;
  container: 'mp4' | 'mov' | 'other';
  codec?: string;
  durationSec: number;
  rawDurationSec: number;
  width: number;
  height: number;
  fps?: number;
  cover?: string | number;
  bytes?: number;
  mimeType?: string;
  sourceKind?: 'explore' | 'album' | 'work' | 'extract' | 'mock';
  uploadedGatewayUrl?: string;
  uploadedGatewayFileId?: string;
  uploadedGatewayUrlExpiresAt?: number;
  normalizedVerified?: boolean;
  sourceUrl?: string;
  sourcePlatform?: ExtractSourceKind;
  sourcePlatformLabel?: string;
  downloadUrl?: string;
  mediaExpiresAt?: string;
  sourceImportId?: string;
  recTraceId?: string;
  exploreTemplate?: ExploreTemplateSource;
}

export interface RefImageItem {
  id: string;
  dim?: StyleDimensionId;
  label: string;
  uri: string;
  localAsset?: number;
  bytes?: number;
  mimeType?: string;
  remoteUrl?: string;
  remoteFileId?: string;
  remoteUrlExpiresAt?: number;
  uploading?: boolean;
  progress?: number;
}

export interface ExploreVideoItem {
  id: string;
  title: string;
  mode: MotionMode;
  duration: number;
  coverAsset: number;
  remoteVideoUrl?: string;
}

export interface ExplorePresetItem {
  id: string;
  name: string;
  tier: CharacterTier;
  tierLabel: string;
  previewAsset: number;
  sheetAsset: number;
  selection: Selection;
}

export type ShotSlotId = 'front' | 'half' | 'full' | 'side_full';

export type IdentityShots = Partial<Record<ShotSlotId, string | number>>;

export type IdentityViewMode =
  | 'portrait'
  | 'dual_sheet'
  | 'turnaround_3'
  | 'expression_4'
  | 'multiview_8';

export type IdentityFraming = 'closeup' | 'half_body' | 'full_body';

export type IdentityAspectRatio =
  | 'auto'
  | '1:1'
  | '3:2'
  | '2:3'
  | '4:3'
  | '3:4'
  | '5:4'
  | '4:5'
  | '16:9'
  | '9:16'
  | '21:9';

export type StylingPromptMode = 'styling' | 'retouch';

export type IdentityResolution = '1K' | '1.5K' | '2K';

export type IdentityImageModelId =
  | 'nano-banana-3'
  | 'gpt-image-2.6'
  | 'nano-banana-2-lite'
  | 'nano-banana-2-1'
  | 'nano-banana-2'
  | 'nano-banana-pro'
  | 'seedream-5-5'
  | 'gpt-image-2.5-sunburst';

export type IdentityModelVersion = 'flare' | 'sunburst';

export type StylingRefSlot =
  | 'makeup'
  | 'hair'
  | 'costume'
  | 'pose'
  | 'scene'
  | 'style'
  | 'accessory'
  | 'furniture'
  | 'animal';

export interface StylingReferenceInput {
  slot: StylingRefSlot;
  url: string;
  market?: PublicAssetMarket;
  sourcePresetId?: string;
  template_id?: string;
  revision?: string;
  variant?: string;
  title?: string;
}

export interface StylingTaxonomyOption {
  id: string;
  label_en: string;
  fragment?: string;
  imageUrl?: string;
  swatch?: string;
}

export interface StylingTaxonomyFraming {
  id: IdentityFraming;
  label_en: string;
  fragment?: string;
}

export interface StylingTaxonomyCategory {
  id: string;
  label_en: string;
  kind: 'media' | 'color' | 'text' | string;
  max: number;
  default_open: boolean;
  template_slot?: StylingRefSlot;
  options: StylingTaxonomyOption[];
}

export interface StylingTaxonomyData {
  version: number;
  aspect_ratios: IdentityAspectRatio[];
  framings: StylingTaxonomyFraming[];
  category_priority: string[];
  categories: StylingTaxonomyCategory[];
}

export interface StylingModelOption {
  id: IdentityImageModelId | string;
  available: boolean;
  versions?: IdentityModelVersion[];
  defaultVersion?: IdentityModelVersion;
  maxReferenceImages: number;
  resolutions: IdentityResolution[];
  defaultResolution: IdentityResolution;
  aspectRatios: IdentityAspectRatio[];
}

export interface StylingCapabilityOptions {
  taxonomy?: StylingTaxonomyData;
  taxonomyEtag?: string;
  defaultModel: string;
  modes?: StylingPromptMode[];
  aspectRatios: IdentityAspectRatio[];
  defaultAspectRatio: IdentityAspectRatio;
  framings: IdentityFraming[];
  defaultFraming: IdentityFraming;
  referenceSlots: StylingRefSlot[];
  maxSubjectImages: number;
  maxReferenceImages: number;
  retouchSupportsMultipleReferences?: boolean;
  retouchMaxReferenceImages?: number;
  retouchMaxTotalImages?: number;
  maxPromptCharacters: number;
  models: StylingModelOption[];
}

export interface ReferenceTemplateVariant {
  key: string;
  label_key?: string;
  label?: string;
  thumb_url?: string;
  url: string;
  modality?: string;
  angle?: string;
}

export interface ReferenceTemplateItem {
  id: string;
  market?: PublicAssetMarket;
  revision?: string;
  default_variant?: string;
  slot: StylingRefSlot | string;
  title_key?: string;
  title?: string;
  title_zh?: string;
  thumb_url?: string;
  aspect?: string;
  variants?: ReferenceTemplateVariant[];
}

export interface ReferenceTemplateCatalog {
  items: ReferenceTemplateItem[];
  total: number;
  etag?: string;
}

export interface IdentityReferenceUpload {
  url: string;
  slot?: ShotSlotId;
}

export interface IdentityModelOption {
  id: IdentityImageModelId | string;
  label: string;
  tag: string;
  available: boolean;
  versions?: IdentityModelVersion[];
  defaultVersion?: IdentityModelVersion;
  supportsReference: boolean;
  maxReferenceImages: number;
  resolutions: IdentityResolution[];
  defaultResolution: IdentityResolution;
  aspectRatios: IdentityAspectRatio[];
}

export type PolishLevel = 'natural' | 'studio' | 'porcelain';

export type StyleDimensionId = 'outfit' | 'hair' | 'accessory' | 'scene';

export type StyleOverrides = Record<StyleDimensionId, string>;

export type StyleCustomImages = Partial<Record<StyleDimensionId, RefImageItem>>;

export type StyleExtractStatus = 'idle' | 'submitting' | 'running' | 'succeeded' | 'failed';

export interface StyleExtractRecord {
  dim: StyleDimensionId;
  status: StyleExtractStatus;
  progress: number;
  sourceKind: 'video_frame' | 'album' | 'preset';
  sourceLabel: string;
  sourceUri: string;
  sourceTimeSec?: number;
  sourceDurationSec?: number;
  sourceAspectRatio?: string;
  sourceMimeType?: string;
  sourceBytes?: number;
  sourceRemoteUrl?: string;
  sourceRemoteFileId?: string;
  sourceRemoteUrlExpiresAt?: number;
  taskId?: string;
  requestId?: string;
  extractedUri?: string;
  extractedRemoteUrl?: string;
  extractedRemoteFileId?: string;
  extractedRemoteUrlExpiresAt?: number;
  viewMode: 'extracted' | 'original';
  creditsCost?: number;
  errorMessage?: string;
  updatedAt: number;
}

export interface StyleReferenceHistoryItem {
  id: string;
  dim: StyleDimensionId;
  label: string;
  sourceKind: 'video_frame' | 'album' | 'preset';
  uri: string;
  remoteUrl?: string;
  remoteFileId?: string;
  remoteUrlExpiresAt?: number;
  mimeType?: string;
  bytes?: number;
  sourceUri: string;
  sourceRemoteUrl?: string;
  sourceRemoteFileId?: string;
  sourceRemoteUrlExpiresAt?: number;
  sourceMimeType?: string;
  sourceBytes?: number;
  sourceTimeSec?: number;
  sourceDurationSec?: number;
  sourceAspectRatio?: string;
  extractedUri?: string;
  extractedRemoteUrl?: string;
  extractedRemoteFileId?: string;
  extractedRemoteUrlExpiresAt?: number;
  extractTaskId?: string;
  viewMode: 'extracted' | 'original';
  createdAt: number;
  lastUsedAt: number;
}

export type StyleReferenceHistoryByDim = Record<StyleDimensionId, StyleReferenceHistoryItem[]>;

export interface StyleExtractCapabilityOptions {
  model: string;
  modelVersion: string;
  aspectRatio: string;
  dimensions: StyleDimensionId[];
  creditsPerExtract: number;
  unitPriceUsd?: number;
}

export type FemaleBodyPresetId =
  | 'female_158_petite'
  | 'female_164_standard'
  | 'female_164_curvy'
  | 'female_168_balanced'
  | 'female_175_tall';

export interface StreamerIdentity {
  id: string;
  name: string;
  shotsCount: number;
  has360: boolean;
  polishLevel: PolishLevel;
  polishLabel: string;
  makeupId: string;
  makeupLabel: string;
  previewAsset: string | number;
  shots: IdentityShots;
  multiviewAsset?: string | number;
  gatewayTaskId?: string;
  remoteShots?: Partial<Record<ShotSlotId, string>>;
  remoteShotFileIds?: Partial<Record<ShotSlotId, string>>;
  remoteShotExpiresAt?: Partial<Record<ShotSlotId, number>>;
  shotMeta?: Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>>;
  sourceType?: 'generated' | 'photo';
  viewMode?: IdentityViewMode;
  modelId?: string;
  prompt?: string;
  aspectRatio?: IdentityAspectRatio;
  framing?: IdentityFraming;
  resolution?: IdentityResolution;
  identityLock?: boolean;
  isDemo?: boolean;
}

export type ResearchVideoPlatform =
  | 'douyin'
  | 'wechat_channels'
  | 'xiaohongshu'
  | 'kuaishou'
  | 'tiktok'
  | 'bilibili'
  | 'instagram'
  | 'x';

export type ExtractSourceKind = ResearchVideoPlatform | 'direct';

export interface ExtractedVideoVariant {
  spec: string;
  width?: number;
  height?: number;
  codec?: string;
  bitrateKbps?: number;
  fileSizeBytes?: number;
  streamUrl: string;
  downloadUrl: string;
}

export interface ExtractedVideoInfo {
  id: string;
  url: string;
  canonicalUrl: string;
  platformKey: ExtractSourceKind;
  platform: string;
  title: string;
  authorName?: string;
  durationSec: number | null;
  width?: number;
  height?: number;
  codec?: string;
  bitrateKbps?: number;
  fileSizeBytes?: number;
  coverUrl?: string;
  coverAsset: number;
  streamUrl?: string;
  downloadUrl?: string;
  expiresAt?: string;
  selectedQuality: string;
  variants: ExtractedVideoVariant[];
  warnings: string[];
  costUsd?: number;
  importId?: string;
  cachedLocalUris?: Record<string, string>;
  savedToAlbum: boolean;
  isMock: boolean;
}
