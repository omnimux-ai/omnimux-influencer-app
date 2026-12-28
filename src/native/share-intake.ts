export type IncomingSharedMedia = {
  kind: 'video' | 'image';
  uri: string;
  sourceApp?: string;
};

function isShareRoute(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname
    .split('/')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s && s !== '--');

  return host === 'share' || segments[0] === 'share';
}

/**
 * Parses share deep links sent by iOS Share Extension / Android Intent filter:
 * - starmiro://share?uri=...&kind=video|image
 * - xingjingpai://share?uri=...&kind=video|image
 */
export function parseShareDeepLink(rawUrl: string): IncomingSharedMedia | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (!isShareRoute(parsed)) return null;

    const sourceApp = parsed.searchParams.get('src')?.trim() || undefined;
    const rawTarget = (parsed.searchParams.get('uri') ?? parsed.searchParams.get('url'))?.trim() ?? '';
    if (!rawTarget) return null;

    const requestedMediaKind = parsed.searchParams.get('kind') === 'image' ? 'image' : 'video';

    return {
      kind: requestedMediaKind,
      uri: rawTarget,
      sourceApp,
    };
  } catch {
    return null;
  }
}
