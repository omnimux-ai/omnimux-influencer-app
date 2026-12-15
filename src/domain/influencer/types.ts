export type WorkbenchSurface = 'video' | 'character';

export type MotionMode = 'motion' | 'replace' | 'recreate';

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

export type TaskKind = 'character' | 'multiview' | 'video' | 'styling';

export type TaskStatus =
  | 'waiting'
  | 'submitting'
  | 'reconciling'
  | 'queued'
  | 'analyzing'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'failed_credits';

export interface TaskArtifact {
  key?: string;
  type: 'image' | 'video' | string;
  mime_type?: string;
  thumbnail_url?: string;
  content_url?: string;
}

export interface GatewayTaskInput {
  mode?: MotionMode;
  prompt?: string;
  resolution?: string;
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
}

export interface InfluencerTask {
  task_id: string;
  request_id?: string;
  kind: TaskKind;
  status: TaskStatus;
  progress: number;
  title: string;
  mode?: MotionMode;
  duration_sec?: number;
  tier?: CharacterTier;
  parent_task_id?: string;
  image_uri?: string | number;
  video_uri?: string;
  multiview_uri?: string | number;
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
  sourceUrl?: string;
  sourcePlatform?: ExtractSourceKind;
  sourcePlatformLabel?: string;
  downloadUrl?: string;
  mediaExpiresAt?: string;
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

export type IdentityKind = 'self' | 'virtual';

export type ShotSlotId = 'front' | 'half' | 'full' | 'side_full';

export type IdentityShots = Partial<Record<ShotSlotId, string | number>>;

export type IdentityViewMode =
  | 'portrait'
  | 'dual_sheet'
  | 'turnaround_3'
  | 'expression_4'
  | 'multiview_8';

export type IdentityFraming = 'closeup' | 'half_body' | 'full_body';

export type IdentityAspectRatio = '3:4' | '9:16' | '1:1' | '16:9';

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
  market?: 'cn';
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
  aspectRatios: IdentityAspectRatio[];
  defaultAspectRatio: IdentityAspectRatio;
  framings: IdentityFraming[];
  defaultFraming: IdentityFraming;
  referenceSlots: StylingRefSlot[];
  maxSubjectImages: number;
  maxReferenceImages: number;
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
  market?: 'cn';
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

export type StyleDimensionId = 'outfit' | 'hair' | 'scene' | 'style';

export type StyleOverrides = Record<StyleDimensionId, string>;

export type StyleCustomImages = Partial<Record<StyleDimensionId, RefImageItem>>;

export interface StreamerIdentity {
  id: string;
  kind: IdentityKind;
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
  cachedLocalUris?: Record<string, string>;
  savedToAlbum: boolean;
  isMock: boolean;
}
