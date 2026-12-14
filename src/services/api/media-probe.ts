import { File } from 'expo-file-system';

export function inferMimeFromUri(uri: string, fallback: string): string {
  const clean = uri.split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.mov')) return 'video/quicktime';
  if (clean.endsWith('.mp4')) return 'video/mp4';
  return fallback;
}

export async function resolveLocalFileMeta(params: {
  uri: string;
  knownBytes?: number;
  knownMime?: string;
  fallbackMime: string;
}): Promise<{ bytes: number; mimeType: string }> {
  const mimeType = (params.knownMime && params.knownMime.trim()) || inferMimeFromUri(params.uri, params.fallbackMime);

  if (params.knownBytes != null && Number.isFinite(params.knownBytes) && params.knownBytes > 0) {
    return { bytes: Math.round(params.knownBytes), mimeType };
  }

  try {
    const info = new File(params.uri).info();
    if (info.exists && typeof info.size === 'number' && info.size > 0) {
      return { bytes: Math.round(info.size), mimeType };
    }
  } catch {
    // Fallback to fetch blob inspection when File.info() cannot read URI directly.
  }

  try {
    const res = await fetch(params.uri);
    const blob = await res.blob();
    if (blob && typeof blob.size === 'number' && blob.size > 0) {
      return { bytes: Math.round(blob.size), mimeType: blob.type || mimeType };
    }
  } catch {
    // Let caller handle 0 byte count via explicit validation.
  }

  return { bytes: 0, mimeType };
}
