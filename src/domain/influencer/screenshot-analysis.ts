import {
  isValidAestheticStyle,
  isValidTemplateFraming,
  type AestheticStyleTag,
  type CreatorRoleId,
  type GatewayCreatorRoleId,
  type TemplateFramingTag,
} from './recommendation-taxonomy';

export const SCREENSHOT_ANALYSIS_TIMEOUT_MS = 2500;
export const MAX_INFERRED_AESTHETIC_STYLES = 2;

export interface ScreenshotAnalysisRequestDto {
  image_url: string;
  creator_role?: GatewayCreatorRoleId | null;
  creator_track?: CreatorRoleId | null;
  surface?: 'app';
}

export interface ScreenshotAnalysisResult {
  usableFemaleSubject: boolean;
  framing: TemplateFramingTag | null;
  inferredStyleTags: AestheticStyleTag[];
  source: 'ai' | 'fallback';
  analyzedAt: number;
}

function normalizeInferredAestheticStyles(raw: unknown): AestheticStyleTag[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AestheticStyleTag>();
  const out: AestheticStyleTag[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const key = item.trim().toLowerCase();
    if (!isValidAestheticStyle(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= MAX_INFERRED_AESTHETIC_STYLES) break;
  }
  return out;
}

/**
 * Defensively parses `POST /api/influencer/v1/profile/analyze-screenshot` payloads.
 * Returns `null` when the payload is malformed or reports no usable female subject,
 * ensuring invalid results never pollute cold-start preferences.
 */
export function parseScreenshotAnalysisDto(
  raw: unknown,
  nowMs: number = Date.now(),
): ScreenshotAnalysisResult | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.usable_female_subject === false) {
    return null;
  }
  const framing = isValidTemplateFraming(obj.framing)
    ? (obj.framing.trim() as TemplateFramingTag)
    : null;
  const inferredStyleTags = normalizeInferredAestheticStyles(
    obj.aesthetic_styles ?? obj.suggested_styles,
  );
  if (!framing && inferredStyleTags.length === 0) {
    return null;
  }
  const source: 'ai' | 'fallback' = obj.source === 'fallback' ? 'fallback' : 'ai';
  return {
    usableFemaleSubject: true,
    framing,
    inferredStyleTags,
    source,
    analyzedAt: Math.round(nowMs),
  };
}

/**
 * Produces deterministic women-only mock screenshot analysis signals aligned
 * with unified Gateway recommendation tags so Mock mode exercises the full flow.
 */
export function buildMockScreenshotAnalysis(
  creatorRole: CreatorRoleId | null | undefined,
  nowMs: number = Date.now(),
): ScreenshotAnalysisResult {
  switch (creatorRole) {
    case 'group_streamer':
      return {
        usableFemaleSubject: true,
        framing: 'full_body',
        inferredStyleTags: ['kpop_idol'],
        source: 'ai',
        analyzedAt: Math.round(nowMs),
      };
    case 'commerce_streamer':
      return {
        usableFemaleSubject: true,
        framing: 'full_body',
        inferredStyleTags: ['quiet_luxury'],
        source: 'ai',
        analyzedAt: Math.round(nowMs),
      };
    case 'short_video_creator':
      return {
        usableFemaleSubject: true,
        framing: 'half_body',
        inferredStyleTags: ['cool_guofeng'],
        source: 'ai',
        analyzedAt: Math.round(nowMs),
      };
    case 'talent_streamer':
      return {
        usableFemaleSubject: true,
        framing: 'half_body',
        inferredStyleTags: ['hk_retro'],
        source: 'ai',
        analyzedAt: Math.round(nowMs),
      };
    case 'mcn_operator':
      return {
        usableFemaleSubject: true,
        framing: 'half_body',
        inferredStyleTags: ['old_money_gala'],
        source: 'ai',
        analyzedAt: Math.round(nowMs),
      };
    case 'chat_beauty_streamer':
    default:
      return {
        usableFemaleSubject: true,
        framing: 'half_body',
        inferredStyleTags: ['pure_desire'],
        source: 'ai',
        analyzedAt: Math.round(nowMs),
      };
  }
}
