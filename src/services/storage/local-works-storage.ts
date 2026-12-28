import { getActiveLocale } from '@/domain/i18n';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { IdentityStorageScope } from '@/domain/influencer/identity-scope';
import { getLocalWorksStorageFileName } from '@/domain/influencer/identity-scope';
import {
  PERSISTED_LOCAL_WORKS_DIR_NAME,
  extractPersistedLocalWorkFileName,
  filterLocalWorksForScope,
  inferLocalWorkFileExtension,
  reanchorPersistedLocalWorkUri,
  type LocalWorkMediaType,
} from '@/domain/influencer/local-works';
import { isResearchMediaExpired } from '@/domain/influencer/research-video';
import { isValidResearchImportId } from '@/domain/influencer/link-telemetry';
import type { InfluencerTask } from '@/domain/influencer/types';
import { isImageTaskKind, isVideoTaskKind } from '@/domain/influencer/upscale';
import { EXTRACT_COVERS } from '@/services/api/starmiro-catalog';
import { readWebStorage, writeWebStorage } from '@/services/web/web-storage';

function getStorageFile(scope: IdentityStorageScope): File {
  return new File(Paths.document, getLocalWorksStorageFileName(scope));
}

function getLocalWorksDir(): Directory {
  return new Directory(Paths.document, PERSISTED_LOCAL_WORKS_DIR_NAME);
}

function isEphemeralBlobUri(uri: unknown): boolean {
  return typeof uri === 'string' && uri.trim().startsWith('blob:');
}

function isMockCoverKey(
  value: unknown,
): value is keyof typeof EXTRACT_COVERS {
  return typeof value === 'string' && value in EXTRACT_COVERS;
}

/**
 * Copies a local picked or downloaded `file://` media asset into the app's
 * persistent documents folder so imported works survive cache eviction.
 */
export async function persistLocalWorkMediaFile(params: {
  taskId: string;
  sourceUri: string;
  mediaType: LocalWorkMediaType;
  mimeType?: string;
  fileName?: string;
  role?: 'media' | 'cover';
}): Promise<string> {
  const cleanSource = params.sourceUri.trim();
  if (Platform.OS === 'web' || !cleanSource.startsWith('file://')) {
    return cleanSource;
  }

  const dir = getLocalWorksDir();
  try {
    dir.create({ intermediates: true, idempotent: true });
  } catch {
    throw new Error(
      getActiveLocale() === 'en'
        ? 'Could not create local works folder. Check storage space and retry.'
        : '无法创建本地作品存储目录，请检查存储空间后重试',
    );
  }

  const ext = inferLocalWorkFileExtension(
    params.mediaType,
    params.mimeType,
    params.fileName ?? cleanSource,
  );
  const destName =
    params.role === 'cover' ? `${params.taskId}-cover.${ext}` : `${params.taskId}.${ext}`;
  const destFile = new File(dir, destName);

  if (cleanSource === destFile.uri) {
    return destFile.uri;
  }

  try {
    await new File(cleanSource).copy(destFile, { overwrite: true });
    return destFile.uri;
  } catch {
    throw new Error(
      getActiveLocale() === 'en'
        ? 'Could not save file on this device. Check storage space and retry.'
        : '保存文件到本机失败，请检查存储空间后重试',
    );
  }
}

/**
 * Best-effort download and persistence of an extracted link's cover image.
 * Returns `undefined` when unavailable or failed so video cards fall back to thumbnail extraction.
 */
export async function downloadAndPersistLocalWorkCover(params: {
  taskId: string;
  coverUrl?: string;
  expiresAt?: string;
}): Promise<string | undefined> {
  const cleanUrl = params.coverUrl?.trim();
  if (!cleanUrl || isResearchMediaExpired(params.expiresAt)) {
    return undefined;
  }
  if (Platform.OS === 'web') {
    return cleanUrl;
  }

  const dir = getLocalWorksDir();
  try {
    dir.create({ intermediates: true, idempotent: true });
  } catch {
    return undefined;
  }

  const ext = inferLocalWorkFileExtension('image', undefined, cleanUrl);
  const safeExt = ext === 'png' || ext === 'webp' ? ext : 'jpg';
  const destFile = new File(dir, `${params.taskId}-cover.${safeExt}`);

  try {
    const downloaded = await File.downloadFileAsync(cleanUrl, destFile, { idempotent: true });
    const info = downloaded.info();
    const bytes = typeof info.size === 'number' && info.size > 0 ? info.size : downloaded.size;
    if (!info.exists || bytes <= 0) {
      if (destFile.exists) destFile.delete();
      return undefined;
    }
    return downloaded.uri;
  } catch {
    try {
      if (destFile.exists) destFile.delete();
    } catch {
      // Best-effort cover cleanup.
    }
    return undefined;
  }
}

export function cleanupTempLocalFile(uri?: string | null): void {
  if (Platform.OS === 'web' || !uri) return;
  const trimmed = uri.trim();
  if (!trimmed.startsWith('file://')) return;
  try {
    const file = new File(trimmed);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Best-effort cleanup of temporary cache file.
  }
}

export function deletePersistedLocalWorkFiles(
  task: Pick<InfluencerTask, 'video_uri' | 'image_uri'>,
): void {
  if (Platform.OS === 'web') return;
  const dir = getLocalWorksDir();
  const candidates = [
    task.video_uri,
    typeof task.image_uri === 'string' ? task.image_uri : undefined,
  ];

  for (const uri of candidates) {
    if (!uri) continue;
    const fileName = extractPersistedLocalWorkFileName(uri);
    if (!fileName) continue;
    try {
      const target = new File(dir, fileName);
      if (target.exists) {
        target.delete();
      }
    } catch {
      // File cleanup is best-effort so delete remains responsive.
    }
  }
}

function parsePersistedLocalWorksPayload(
  raw: string,
  scope: IdentityStorageScope,
  currentDirUri?: string,
): InfluencerTask[] {
  const parsed = JSON.parse(raw) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { tasks?: unknown }).tasks)
      ? (parsed as { tasks: unknown[] }).tasks
      : [];

  const items: InfluencerTask[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Partial<InfluencerTask>;
    if (typeof obj.task_id !== 'string' || !obj.task_id.trim()) continue;
    if (typeof obj.kind !== 'string' || (!isVideoTaskKind(obj.kind) && !isImageTaskKind(obj.kind))) {
      continue;
    }
    if (typeof obj.title !== 'string' || !obj.title.trim()) continue;

    let videoUri = typeof obj.video_uri === 'string' ? obj.video_uri.trim() : undefined;
    let imageUri: string | number | undefined =
      typeof obj.image_uri === 'string' && obj.image_uri.trim()
        ? obj.image_uri.trim()
        : undefined;

    if (Platform.OS === 'web') {
      if (isEphemeralBlobUri(videoUri)) continue;
      if (isVideoTaskKind(obj.kind) && !videoUri && !isMockCoverKey(obj.mock_cover_key)) {
        continue;
      }
      if (isImageTaskKind(obj.kind) && (!imageUri || isEphemeralBlobUri(imageUri))) {
        continue;
      }
    } else if (currentDirUri) {
      if (videoUri) {
        videoUri = reanchorPersistedLocalWorkUri(videoUri, currentDirUri);
        if (extractPersistedLocalWorkFileName(videoUri) && !new File(videoUri).exists) {
          continue;
        }
      }
      if (typeof imageUri === 'string') {
        imageUri = reanchorPersistedLocalWorkUri(imageUri, currentDirUri);
        if (extractPersistedLocalWorkFileName(imageUri) && !new File(imageUri).exists) {
          if (isImageTaskKind(obj.kind)) {
            continue;
          }
          imageUri = undefined;
        }
      }
    }

    if (scope === 'mock' && imageUri === undefined && isMockCoverKey(obj.mock_cover_key)) {
      imageUri = EXTRACT_COVERS[obj.mock_cover_key];
    }

    if (isVideoTaskKind(obj.kind) && !videoUri) continue;
    if (isImageTaskKind(obj.kind) && imageUri === undefined) continue;

    items.push({
      task_id: obj.task_id,
      kind: obj.kind,
      status: 'succeeded',
      progress: 100,
      title: obj.title.trim(),
      storage_origin: 'local',
      import_source: obj.import_source === 'link' ? 'link' : 'album',
      ...(videoUri ? { video_uri: videoUri } : {}),
      ...(imageUri !== undefined ? { image_uri: imageUri } : {}),
      ...(typeof obj.duration_sec === 'number' && Number.isFinite(obj.duration_sec) && obj.duration_sec > 0
        ? { duration_sec: Math.round(obj.duration_sec) }
        : {}),
      ...(typeof obj.created_at === 'number' && Number.isFinite(obj.created_at) && obj.created_at > 0
        ? { created_at: obj.created_at }
        : {}),
      ...(obj.input && typeof obj.input === 'object' ? { input: obj.input } : {}),
      ...(typeof obj.source_url === 'string' && obj.source_url ? { source_url: obj.source_url } : {}),
      ...(typeof obj.source_platform === 'string' ? { source_platform: obj.source_platform } : {}),
      ...(isValidResearchImportId(obj.source_import_id)
        ? { source_import_id: obj.source_import_id.trim() }
        : {}),
      ...(typeof obj.media_mime_type === 'string' ? { media_mime_type: obj.media_mime_type } : {}),
      ...(typeof obj.media_bytes === 'number' && Number.isFinite(obj.media_bytes) && obj.media_bytes > 0
        ? { media_bytes: Math.round(obj.media_bytes) }
        : {}),
      ...(typeof obj.media_width === 'number' && Number.isFinite(obj.media_width) && obj.media_width > 0
        ? { media_width: Math.round(obj.media_width) }
        : {}),
      ...(typeof obj.media_height === 'number' && Number.isFinite(obj.media_height) && obj.media_height > 0
        ? { media_height: Math.round(obj.media_height) }
        : {}),
      ...(isMockCoverKey(obj.mock_cover_key) ? { mock_cover_key: obj.mock_cover_key } : {}),
    });
  }

  return filterLocalWorksForScope(items, scope);
}

export async function loadPersistedLocalWorks(
  scope: IdentityStorageScope | null,
): Promise<InfluencerTask[]> {
  if (!scope) {
    return [];
  }
  try {
    if (Platform.OS === 'web') {
      const raw = readWebStorage(getLocalWorksStorageFileName(scope));
      if (!raw) return [];
      return parsePersistedLocalWorksPayload(raw, scope);
    }

    const file = getStorageFile(scope);
    if (!file.exists) {
      return [];
    }
    const raw = await file.text();
    if (!raw) return [];
    return parsePersistedLocalWorksPayload(raw, scope, getLocalWorksDir().uri);
  } catch {
    return [];
  }
}

export async function savePersistedLocalWorks(
  scope: IdentityStorageScope | null,
  localWorks: readonly InfluencerTask[],
): Promise<void> {
  if (!scope) {
    return;
  }
  try {
    const scoped = filterLocalWorksForScope(localWorks, scope).filter((item) => {
      if (Platform.OS !== 'web') return true;
      const primaryUri = isVideoTaskKind(item.kind) ? item.video_uri : item.image_uri;
      return !isEphemeralBlobUri(primaryUri);
    });

    const serializable = scoped.map((item) => ({
      task_id: item.task_id,
      kind: item.kind,
      status: item.status,
      progress: item.progress,
      title: item.title,
      storage_origin: 'local' as const,
      import_source: item.import_source ?? 'album',
      ...(item.video_uri ? { video_uri: item.video_uri } : {}),
      ...(typeof item.image_uri === 'string' ? { image_uri: item.image_uri } : {}),
      ...(item.duration_sec !== undefined ? { duration_sec: item.duration_sec } : {}),
      ...(item.created_at !== undefined ? { created_at: item.created_at } : {}),
      ...(item.input ? { input: item.input } : {}),
      ...(item.source_url ? { source_url: item.source_url } : {}),
      ...(item.source_platform ? { source_platform: item.source_platform } : {}),
      ...(isValidResearchImportId(item.source_import_id)
        ? { source_import_id: item.source_import_id.trim() }
        : {}),
      ...(item.media_mime_type ? { media_mime_type: item.media_mime_type } : {}),
      ...(item.media_bytes !== undefined ? { media_bytes: item.media_bytes } : {}),
      ...(item.media_width !== undefined ? { media_width: item.media_width } : {}),
      ...(item.media_height !== undefined ? { media_height: item.media_height } : {}),
      ...(item.mock_cover_key ? { mock_cover_key: item.mock_cover_key } : {}),
    }));

    const payload = JSON.stringify({ tasks: serializable });

    if (Platform.OS === 'web') {
      writeWebStorage(getLocalWorksStorageFileName(scope), payload);
      return;
    }

    const file = getStorageFile(scope);
    file.create({ intermediates: true, overwrite: true });
    await file.write(payload);
  } catch {
    // Persistence is best-effort so offline/web contexts never crash on file I/O.
  }
}
