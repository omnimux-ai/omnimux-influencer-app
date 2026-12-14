import * as Linking from 'expo-linking';

export interface IncomingSharedMedia {
  uri: string;
  kind: 'video' | 'image';
  sourceApp?: string;
}

/**
 * Parses deep links sent by iOS Share Extension / Android Intent filter:
 * omnimux-influencer://share?uri=...&kind=video
 */
export function parseShareDeepLink(url: string): IncomingSharedMedia | null {
  try {
    const parsed = Linking.parse(url);
    if (parsed.path !== 'share' && parsed.hostname !== 'share') return null;
    const uri = typeof parsed.queryParams?.uri === 'string' ? parsed.queryParams.uri : '';
    if (!uri) return null;
    const kind = parsed.queryParams?.kind === 'image' ? 'image' : 'video';
    return {
      uri,
      kind,
      sourceApp: typeof parsed.queryParams?.src === 'string' ? parsed.queryParams.src : undefined,
    };
  } catch {
    return null;
  }
}
