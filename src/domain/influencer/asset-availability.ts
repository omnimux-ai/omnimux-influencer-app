import {
  GATEWAY_TEMP_UPLOAD_SAFETY_MARGIN_MS,
  extractGatewayFileIdFromUrl,
  isTemporaryGatewayUploadUrl,
  resolveReusableRemoteUrl,
} from './remote-media-expiry';
import type { StyleDimensionId, StyleReferenceHistoryItem } from './types';

export const GATEWAY_FILE_STATUS_BATCH_MAX = 50;
export const GATEWAY_FILE_ID_RE = /^file_[0-9a-zA-Z_-]{8,56}$/;

export type GatewayFileCloudStatus = 'active' | 'archived' | 'expired' | 'missing';

export type GatewayFileRetentionClass = 'ephemeral' | 'reference_video' | 'reusable_image';

export interface GatewayFileStatusEntry {
  status: GatewayFileCloudStatus;
  retentionClass?: GatewayFileRetentionClass;
  expiresAt?: number;
  archivedAt?: number;
  checkedAt: number;
}

export type AssetAvailabilityState =
  | 'ready_cloud'
  | 'local_recoverable'
  | 'syncing'
  | 'archived_missing'
  | 'unknown_offline';

export type ArchivedRemakeSlotKind =
  | 'identity'
  | 'video'
  | 'outfit'
  | 'hair'
  | 'accessory'
  | 'scene'
  | 'custom';

export interface ArchivedRemakeSlotInfo {
  key: string;
  kind: ArchivedRemakeSlotKind;
  label: string;
  title: string;
  imageSource?: string | number;
  dim?: StyleDimensionId;
  historyId?: string;
  customImageId?: string;
  isDefault?: boolean;
  canFallbackToOriginal?: boolean;
}

export function isValidGatewayFileId(raw: string | null | undefined): raw is string {
  return typeof raw === 'string' && GATEWAY_FILE_ID_RE.test(raw.trim());
}

/**
 * Resolves a probeable gateway `file_id` from an explicit field or legacy upload URL.
 */
export function resolveAssetFileId(
  remoteFileId?: string | null,
  remoteUrl?: string | null,
): string | undefined {
  if (typeof remoteFileId === 'string') {
    const trimmed = remoteFileId.trim();
    if (GATEWAY_FILE_ID_RE.test(trimmed)) {
      return trimmed;
    }
  }
  const extracted = extractGatewayFileIdFromUrl(remoteUrl);
  return extracted && GATEWAY_FILE_ID_RE.test(extracted) ? extracted : undefined;
}

/**
 * Collects unique valid gateway `file_id`s for batched status probing.
 */
export function collectProbeableFileIds(
  candidates: readonly { remoteFileId?: string | null; remoteUrl?: string | null }[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const cand of candidates) {
    const id = resolveAssetFileId(cand.remoteFileId, cand.remoteUrl);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Splits a list of `file_id`s into chunks accepted by `POST /api/influencer/v1/files/status`.
 */
export function chunkFileIdsForStatusProbe(fileIds: readonly string[]): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < fileIds.length; i += GATEWAY_FILE_STATUS_BATCH_MAX) {
    chunks.push(fileIds.slice(i, i + GATEWAY_FILE_STATUS_BATCH_MAX));
  }
  return chunks;
}

/**
 * Computes user-visible availability from cloud probe state and local file existence.
 * Assets with a surviving local copy stay silently recoverable instead of showing errors.
 */
export function resolveAssetAvailability(params: {
  remoteUrl?: string | null;
  remoteFileId?: string | null;
  remoteUrlExpiresAt?: number | null;
  hasLocalFile: boolean | (() => boolean);
  cloudProbe?: GatewayFileStatusEntry | null;
  isSyncing?: boolean;
  nowMs?: number;
  safetyMarginMs?: number;
}): AssetAvailabilityState {
  let cachedLocalFile: boolean | undefined;
  const checkHasLocal = (): boolean => {
    if (cachedLocalFile !== undefined) return cachedLocalFile;
    cachedLocalFile =
      typeof params.hasLocalFile === 'function' ? params.hasLocalFile() : params.hasLocalFile;
    return cachedLocalFile;
  };
  const nowMs = params.nowMs ?? Date.now();
  const marginMs = Math.max(0, params.safetyMarginMs ?? GATEWAY_TEMP_UPLOAD_SAFETY_MARGIN_MS);
  const trimmedRemote = typeof params.remoteUrl === 'string' ? params.remoteUrl.trim() : '';
  const hasExplicitFileId = Boolean(resolveAssetFileId(params.remoteFileId, null));

  if (
    trimmedRemote &&
    (trimmedRemote.startsWith('http://') || trimmedRemote.startsWith('https://')) &&
    !isTemporaryGatewayUploadUrl(trimmedRemote) &&
    !hasExplicitFileId &&
    !params.cloudProbe
  ) {
    return 'ready_cloud';
  }

  if (params.isSyncing) {
    return 'syncing';
  }

  if (params.cloudProbe) {
    if (params.cloudProbe.status === 'active') {
      if (
        typeof params.cloudProbe.expiresAt === 'number' &&
        Number.isFinite(params.cloudProbe.expiresAt) &&
        params.cloudProbe.expiresAt > 0 &&
        nowMs >= params.cloudProbe.expiresAt - marginMs
      ) {
        return checkHasLocal() ? 'local_recoverable' : 'archived_missing';
      }
      return 'ready_cloud';
    }
    return checkHasLocal() ? 'local_recoverable' : 'archived_missing';
  }

  const hasKnownExpiry =
    typeof params.remoteUrlExpiresAt === 'number' &&
    Number.isFinite(params.remoteUrlExpiresAt) &&
    params.remoteUrlExpiresAt > 0;
  if (
    (hasKnownExpiry || !isTemporaryGatewayUploadUrl(trimmedRemote)) &&
    resolveReusableRemoteUrl({
      remoteUrl: trimmedRemote,
      expiresAt: params.remoteUrlExpiresAt,
      hasLocalFallback: false,
      nowMs,
      safetyMarginMs: marginMs,
    })
  ) {
    return 'ready_cloud';
  }

  if (checkHasLocal()) {
    return 'local_recoverable';
  }

  if (
    typeof params.remoteUrlExpiresAt === 'number' &&
    Number.isFinite(params.remoteUrlExpiresAt) &&
    params.remoteUrlExpiresAt > 0 &&
    nowMs >= params.remoteUrlExpiresAt - marginMs
  ) {
    return 'archived_missing';
  }

  return 'unknown_offline';
}

export interface EffectiveStyleHistoryMedia {
  uri: string;
  remoteUrl?: string;
  remoteFileId?: string;
  remoteUrlExpiresAt?: number;
  isExtractedActive: boolean;
}

/**
 * Resolves the active media fields for a style history item based on its `viewMode`.
 */
export function resolveStyleHistoryEffectiveMedia(
  item: StyleReferenceHistoryItem,
): EffectiveStyleHistoryMedia {
  const hasExtracted = Boolean(item.extractedUri || item.extractedRemoteUrl);
  const isExtractedActive = item.viewMode === 'extracted' && hasExtracted;
  const remoteUrl = isExtractedActive
    ? (item.extractedRemoteUrl ?? item.remoteUrl)
    : (item.sourceRemoteUrl ?? (hasExtracted ? undefined : item.remoteUrl));
  const rawFileId = isExtractedActive
    ? (item.extractedRemoteFileId ?? item.remoteFileId)
    : (item.sourceRemoteFileId ?? (hasExtracted ? undefined : item.remoteFileId));
  const remoteUrlExpiresAt = isExtractedActive
    ? (item.extractedRemoteUrl ? item.extractedRemoteUrlExpiresAt : item.remoteUrlExpiresAt)
    : (item.sourceRemoteUrl
        ? item.sourceRemoteUrlExpiresAt
        : (hasExtracted ? undefined : item.remoteUrlExpiresAt));
  const uri = isExtractedActive
    ? (item.extractedUri ?? item.uri)
    : (item.sourceUri || item.uri);

  return {
    uri,
    ...(remoteUrl ? { remoteUrl } : {}),
    ...(resolveAssetFileId(rawFileId, remoteUrl)
      ? { remoteFileId: resolveAssetFileId(rawFileId, remoteUrl) }
      : {}),
    ...(remoteUrl && remoteUrlExpiresAt !== undefined ? { remoteUrlExpiresAt } : {}),
    isExtractedActive,
  };
}

/**
 * Replaces an archived style history item's media in-place while preserving its
 * identity (`id`), dimension, label, and default binding.
 */
export function replaceStyleHistoryItemMedia(
  item: StyleReferenceHistoryItem,
  next: { uri: string; mimeType?: string; bytes?: number; nowMs?: number },
): StyleReferenceHistoryItem {
  const nowMs = next.nowMs ?? Date.now();
  return {
    id: item.id,
    dim: item.dim,
    label: item.label,
    sourceKind: 'album',
    uri: next.uri,
    sourceUri: next.uri,
    ...(next.mimeType ? { mimeType: next.mimeType, sourceMimeType: next.mimeType } : {}),
    ...(next.bytes && next.bytes > 0
      ? { bytes: Math.round(next.bytes), sourceBytes: Math.round(next.bytes) }
      : {}),
    viewMode: 'original',
    createdAt: item.createdAt,
    lastUsedAt: nowMs,
  };
}

export function parseGatewayFileStatusResponse(
  raw: unknown,
  nowMs: number = Date.now(),
): Record<string, GatewayFileStatusEntry> {
  const out: Record<string, GatewayFileStatusEntry> = {};
  if (!raw || typeof raw !== 'object') return out;
  const items = (raw as { items?: unknown }).items;
  if (!items || typeof items !== 'object' || Array.isArray(items)) return out;

  for (const [rawId, rawEntry] of Object.entries(items as Record<string, unknown>)) {
    const id = rawId.trim();
    if (!GATEWAY_FILE_ID_RE.test(id) || !rawEntry || typeof rawEntry !== 'object') continue;
    const entry = rawEntry as {
      status?: unknown;
      retention_class?: unknown;
      expires_at?: unknown;
      archived_at?: unknown;
    };
    const status = entry.status;
    if (status !== 'active' && status !== 'archived' && status !== 'expired' && status !== 'missing') {
      continue;
    }
    const retentionClass =
      entry.retention_class === 'ephemeral' ||
      entry.retention_class === 'reference_video' ||
      entry.retention_class === 'reusable_image'
        ? entry.retention_class
        : undefined;
    const expiresAt =
      typeof entry.expires_at === 'string' && Number.isFinite(Date.parse(entry.expires_at))
        ? Date.parse(entry.expires_at)
        : undefined;
    const archivedAt =
      typeof entry.archived_at === 'string' && Number.isFinite(Date.parse(entry.archived_at))
        ? Date.parse(entry.archived_at)
        : undefined;
    out[id] = {
      status,
      ...(retentionClass ? { retentionClass } : {}),
      ...(expiresAt !== undefined ? { expiresAt } : {}),
      ...(archivedAt !== undefined ? { archivedAt } : {}),
      checkedAt: nowMs,
    };
  }
  return out;
}
