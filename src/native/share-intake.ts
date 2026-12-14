import { classifyExtractUrl } from '@/domain/influencer/research-video';

export type IncomingSharedMedia =
  | {
      kind: 'video' | 'image';
      uri: string;
      sourceApp?: string;
    }
  | {
      kind: 'extract_link';
      url: string;
      platformLabel: string;
      sourceApp?: string;
    };

function resolveRouteKind(parsed: URL): 'share' | 'extract' | null {
  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname
    .split('/')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s && s !== '--');

  if (host === 'share' || segments[0] === 'share') return 'share';
  if (host === 'extract' || segments[0] === 'extract') return 'extract';
  return null;
}

/**
 * Parses deep links sent by iOS Share Extension / Android Intent filter:
 * - xingjingpai://share?uri=...&kind=video
 * - xingjingpai://extract?url=...
 */
export function parseShareDeepLink(rawUrl: string): IncomingSharedMedia | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const routeKind = resolveRouteKind(parsed);
    if (!routeKind) return null;

    const sourceApp = parsed.searchParams.get('src')?.trim() || undefined;
    const rawTarget =
      (routeKind === 'extract'
        ? parsed.searchParams.get('url') ?? parsed.searchParams.get('uri')
        : parsed.searchParams.get('uri') ?? parsed.searchParams.get('url')
      )?.trim() ?? '';
    if (!rawTarget) return null;

    const requestedMediaKind = parsed.searchParams.get('kind') === 'image' ? 'image' : 'video';

    if (routeKind === 'extract' || requestedMediaKind !== 'image') {
      const classified = classifyExtractUrl(rawTarget);
      if (classified.ok) {
        return {
          kind: 'extract_link',
          url: classified.url,
          platformLabel: classified.label,
          sourceApp,
        };
      }
      if (routeKind === 'extract') {
        return {
          kind: 'extract_link',
          url: rawTarget,
          platformLabel: '视频',
          sourceApp,
        };
      }
    }

    return {
      kind: requestedMediaKind,
      uri: rawTarget,
      sourceApp,
    };
  } catch {
    return null;
  }
}
