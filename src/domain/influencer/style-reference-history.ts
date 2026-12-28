import { getActiveLocale } from '@/domain/i18n';
import type { IdentityStorageScope } from './identity-scope';
import {
  STYLE_EXTRACT_DIMENSIONS,
  STYLE_EXTRACT_DIM_META,
  isStyleExtractDimension,
} from './style-extract';
import type {
  RefImageItem,
  StyleDimensionId,
  StyleExtractRecord,
  StyleReferenceHistoryByDim,
  StyleReferenceHistoryItem,
} from './types';

export const STYLE_REF_HISTORY_ID_PREFIX = 'sref_';
export const PERSISTED_STYLE_REF_HISTORY_DIR_NAME = 'starmiro-style-ref-history';
export const MAX_STYLE_REF_HISTORY_PER_DIM = 24;

export function createEmptyStyleReferenceHistory(): StyleReferenceHistoryByDim {
  return {
    outfit: [],
    hair: [],
    accessory: [],
    scene: [],
  };
}

export function createStyleRefHistoryId(dim: StyleDimensionId, token: string): string {
  return `${STYLE_REF_HISTORY_ID_PREFIX}${dim}_${token}`;
}

export function isStyleRefHistoryId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(STYLE_REF_HISTORY_ID_PREFIX);
}

export function getStyleRefHistoryDefaultLabel(
  dim: StyleDimensionId,
  opts?: { hasExtracted?: boolean; viewMode?: 'extracted' | 'original' },
): string {
  const dimLabel = STYLE_EXTRACT_DIM_META[dim].label;
  if (opts?.hasExtracted && opts.viewMode !== 'original') {
    return getActiveLocale() === 'en' ? `${dimLabel}` : `提取${dimLabel}`;
  }
  return getActiveLocale() === 'en' ? `Custom ${dimLabel}` : `自选${dimLabel}`;
}

export function inferStyleRefFileExtension(
  mimeType?: string | null,
  uri?: string | null,
): 'png' | 'webp' | 'jpg' {
  const cleanMime = (mimeType ?? '').split(';')[0].trim().toLowerCase();
  const cleanUri = (uri ?? '').split('?')[0].split('#')[0].trim().toLowerCase();
  if (cleanMime === 'image/png' || cleanUri.endsWith('.png')) return 'png';
  if (cleanMime === 'image/webp' || cleanUri.endsWith('.webp')) return 'webp';
  return 'jpg';
}

/**
 * Extracts a safe single-segment filename from a local
 * `file://.../starmiro-style-ref-history/<name>` URI.
 */
export function extractPersistedStyleRefFileName(uri: string): string | null {
  const trimmed = uri.trim();
  if (!trimmed.startsWith('file://')) return null;
  const clean = trimmed.split('?')[0].split('#')[0];
  const marker = `/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/`;
  const idx = clean.lastIndexOf(marker);
  if (idx < 0) return null;

  const fileName = clean.slice(idx + marker.length);
  if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
    return null;
  }

  try {
    const decoded = decodeURIComponent(fileName);
    if (
      !decoded ||
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('..')
    ) {
      return null;
    }
  } catch {
    return null;
  }

  return fileName;
}

/**
 * Re-anchors persisted style reference URIs to the current sandbox document directory
 * across iOS container UUID rotations.
 */
export function reanchorPersistedStyleRefUri(uri: string, currentDirUri: string): string {
  const fileName = extractPersistedStyleRefFileName(uri);
  if (!fileName) return uri;
  const baseDir = currentDirUri.replace(/\/+$/, '');
  return `${baseDir}/${fileName}`;
}

export function collectStyleRefHistoryUris(history: StyleReferenceHistoryByDim): Set<string> {
  const uris = new Set<string>();
  for (const dim of STYLE_EXTRACT_DIMENSIONS) {
    for (const item of history[dim] ?? []) {
      if (item.uri) uris.add(item.uri);
      if (item.sourceUri) uris.add(item.sourceUri);
      if (item.extractedUri) uris.add(item.extractedUri);
    }
  }
  return uris;
}

export function collectStyleRefHistoryPersistedFileNames(
  history: StyleReferenceHistoryByDim,
): Set<string> {
  const names = new Set<string>();
  for (const dim of STYLE_EXTRACT_DIMENSIONS) {
    for (const item of history[dim] ?? []) {
      for (const candidate of [item.uri, item.sourceUri, item.extractedUri]) {
        if (!candidate) continue;
        const name = extractPersistedStyleRefFileName(candidate);
        if (name) names.add(name);
      }
    }
  }
  return names;
}

function isSameStyleHistoryEntry(
  existing: StyleReferenceHistoryItem,
  incoming: StyleReferenceHistoryItem,
): boolean {
  if (existing.id === incoming.id) {
    return true;
  }
  if (
    existing.extractedRemoteUrl &&
    incoming.extractedRemoteUrl &&
    existing.extractedRemoteUrl === incoming.extractedRemoteUrl
  ) {
    return true;
  }
  if (
    !existing.extractedRemoteUrl &&
    !incoming.extractedRemoteUrl &&
    existing.sourceRemoteUrl &&
    incoming.sourceRemoteUrl &&
    existing.sourceRemoteUrl === incoming.sourceRemoteUrl
  ) {
    return true;
  }
  const existingHasExtracted = Boolean(existing.extractedUri || existing.extractedRemoteUrl);
  const incomingHasExtracted = Boolean(incoming.extractedUri || incoming.extractedRemoteUrl);
  if (
    existing.sourceUri &&
    incoming.sourceUri &&
    existing.sourceUri === incoming.sourceUri &&
    (!existingHasExtracted || !incomingHasExtracted)
  ) {
    return true;
  }
  return false;
}

function isNonEmptyHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && value.trim().startsWith('http');
}

function isBlobUri(value: unknown): boolean {
  return typeof value === 'string' && value.trim().startsWith('blob:');
}

function cleanOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function cleanOptionalPositiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function cleanOptionalNonNegativeNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function normalizeSourceKind(value: unknown): StyleReferenceHistoryItem['sourceKind'] {
  if (value === 'video_frame' || value === 'preset') {
    return value;
  }
  return 'album';
}

function cloneHistoryItem(item: StyleReferenceHistoryItem): StyleReferenceHistoryItem {
  return { ...item };
}

function mergeStyleHistoryRecord(
  existing: StyleReferenceHistoryItem,
  incoming: StyleReferenceHistoryItem,
): StyleReferenceHistoryItem {
  const existingHasExtracted = Boolean(existing.extractedUri || existing.extractedRemoteUrl);
  const incomingHasExtracted = Boolean(incoming.extractedUri || incoming.extractedRemoteUrl);
  const preferIncomingView = incomingHasExtracted || !existingHasExtracted;

  const mergedExtractedUri = incoming.extractedUri ?? existing.extractedUri;
  const mergedExtractedRemoteUrl = incoming.extractedRemoteUrl ?? existing.extractedRemoteUrl;
  const mergedExtractedRemoteFileId =
    incoming.extractedRemoteUrl !== undefined && incoming.extractedRemoteUrl !== existing.extractedRemoteUrl
      ? incoming.extractedRemoteFileId
      : (incoming.extractedRemoteFileId ?? existing.extractedRemoteFileId);
  const mergedExtractedRemoteUrlExpiresAt =
    incoming.extractedRemoteUrl !== undefined && incoming.extractedRemoteUrl !== existing.extractedRemoteUrl
      ? incoming.extractedRemoteUrlExpiresAt
      : (incoming.extractedRemoteUrlExpiresAt ?? existing.extractedRemoteUrlExpiresAt);
  const mergedSourceRemoteUrl = incoming.sourceRemoteUrl ?? existing.sourceRemoteUrl;
  const mergedSourceRemoteFileId =
    incoming.sourceRemoteUrl !== undefined && incoming.sourceRemoteUrl !== existing.sourceRemoteUrl
      ? incoming.sourceRemoteFileId
      : (incoming.sourceRemoteFileId ?? existing.sourceRemoteFileId);
  const mergedSourceRemoteUrlExpiresAt =
    incoming.sourceRemoteUrl !== undefined && incoming.sourceRemoteUrl !== existing.sourceRemoteUrl
      ? incoming.sourceRemoteUrlExpiresAt
      : (incoming.sourceRemoteUrlExpiresAt ?? existing.sourceRemoteUrlExpiresAt);
  const mergedSourceUri = incoming.sourceUri || existing.sourceUri;
  const mergedViewMode = preferIncomingView ? incoming.viewMode : existing.viewMode;
  const hasAnyExtracted = Boolean(mergedExtractedUri || mergedExtractedRemoteUrl);

  const activeUri =
    mergedViewMode === 'extracted' && hasAnyExtracted
      ? (mergedExtractedUri || mergedExtractedRemoteUrl || incoming.uri || existing.uri)
      : (mergedSourceUri || mergedSourceRemoteUrl || incoming.uri || existing.uri);
  const activeRemoteUrl =
    mergedViewMode === 'extracted' && hasAnyExtracted
      ? (mergedExtractedRemoteUrl ?? incoming.remoteUrl ?? existing.remoteUrl)
      : (mergedSourceRemoteUrl ?? (incomingHasExtracted ? undefined : (incoming.remoteUrl ?? existing.remoteUrl)));
  const activeRemoteFileId =
    mergedViewMode === 'extracted' && hasAnyExtracted
      ? (mergedExtractedRemoteFileId ??
          (incoming.remoteUrl && incoming.remoteUrl === activeRemoteUrl ? incoming.remoteFileId : undefined) ??
          (existing.remoteUrl && existing.remoteUrl === activeRemoteUrl ? existing.remoteFileId : undefined))
      : (mergedSourceRemoteFileId ??
          (incomingHasExtracted
            ? undefined
            : ((incoming.remoteUrl && incoming.remoteUrl === activeRemoteUrl ? incoming.remoteFileId : undefined) ??
                (existing.remoteUrl && existing.remoteUrl === activeRemoteUrl ? existing.remoteFileId : undefined))));
  const activeRemoteUrlExpiresAt =
    mergedViewMode === 'extracted' && hasAnyExtracted
      ? (mergedExtractedRemoteUrlExpiresAt ??
          (incoming.remoteUrl && incoming.remoteUrl === activeRemoteUrl ? incoming.remoteUrlExpiresAt : undefined) ??
          (existing.remoteUrl && existing.remoteUrl === activeRemoteUrl ? existing.remoteUrlExpiresAt : undefined))
      : (mergedSourceRemoteUrlExpiresAt ??
          (incomingHasExtracted
            ? undefined
            : ((incoming.remoteUrl && incoming.remoteUrl === activeRemoteUrl ? incoming.remoteUrlExpiresAt : undefined) ??
                (existing.remoteUrl && existing.remoteUrl === activeRemoteUrl ? existing.remoteUrlExpiresAt : undefined))));

  const mergedLabel =
    preferIncomingView
      ? (incoming.label || existing.label)
      : (existing.label || incoming.label);

  return {
    ...existing,
    ...incoming,
    id: existing.id,
    dim: existing.dim,
    label: mergedLabel,
    uri: activeUri,
    ...(activeRemoteUrl ? { remoteUrl: activeRemoteUrl } : { remoteUrl: undefined }),
    ...(activeRemoteUrl && activeRemoteFileId ? { remoteFileId: activeRemoteFileId } : { remoteFileId: undefined }),
    ...(activeRemoteUrl && activeRemoteUrlExpiresAt !== undefined
      ? { remoteUrlExpiresAt: activeRemoteUrlExpiresAt }
      : { remoteUrlExpiresAt: undefined }),
    mimeType: preferIncomingView ? (incoming.mimeType ?? existing.mimeType) : (existing.mimeType ?? incoming.mimeType),
    bytes: preferIncomingView ? (incoming.bytes ?? existing.bytes) : (existing.bytes ?? incoming.bytes),
    sourceUri: mergedSourceUri,
    sourceRemoteUrl: mergedSourceRemoteUrl,
    ...(mergedSourceRemoteUrl && mergedSourceRemoteFileId
      ? { sourceRemoteFileId: mergedSourceRemoteFileId }
      : { sourceRemoteFileId: undefined }),
    ...(mergedSourceRemoteUrl && mergedSourceRemoteUrlExpiresAt !== undefined
      ? { sourceRemoteUrlExpiresAt: mergedSourceRemoteUrlExpiresAt }
      : { sourceRemoteUrlExpiresAt: undefined }),
    sourceMimeType: incoming.sourceMimeType ?? existing.sourceMimeType,
    sourceBytes: incoming.sourceBytes ?? existing.sourceBytes,
    sourceTimeSec: incoming.sourceTimeSec ?? existing.sourceTimeSec,
    sourceDurationSec: incoming.sourceDurationSec ?? existing.sourceDurationSec,
    sourceAspectRatio: incoming.sourceAspectRatio ?? existing.sourceAspectRatio,
    extractedUri: mergedExtractedUri,
    extractedRemoteUrl: mergedExtractedRemoteUrl,
    ...(mergedExtractedRemoteUrl && mergedExtractedRemoteFileId
      ? { extractedRemoteFileId: mergedExtractedRemoteFileId }
      : { extractedRemoteFileId: undefined }),
    ...(mergedExtractedRemoteUrl && mergedExtractedRemoteUrlExpiresAt !== undefined
      ? { extractedRemoteUrlExpiresAt: mergedExtractedRemoteUrlExpiresAt }
      : { extractedRemoteUrlExpiresAt: undefined }),
    extractTaskId: incoming.extractTaskId ?? existing.extractTaskId,
    viewMode: hasAnyExtracted ? mergedViewMode : 'original',
    createdAt: Math.min(existing.createdAt, incoming.createdAt),
    lastUsedAt: Math.max(existing.lastUsedAt, incoming.lastUsedAt),
  };
}

export function upsertStyleReferenceHistoryItem(
  history: StyleReferenceHistoryByDim,
  item: StyleReferenceHistoryItem,
  maxPerDim: number = MAX_STYLE_REF_HISTORY_PER_DIM,
  pinnedId?: string | null,
): {
  nextHistory: StyleReferenceHistoryByDim;
  evictedItems: StyleReferenceHistoryItem[];
  storedItem: StyleReferenceHistoryItem;
} {
  const safeMax = Math.max(1, Math.floor(maxPerDim));
  const currentList = history[item.dim] ?? [];
  const matchIdx = currentList.findIndex((existing) => isSameStyleHistoryEntry(existing, item));

  let storedItem: StyleReferenceHistoryItem;
  let remaining: StyleReferenceHistoryItem[];
  if (matchIdx >= 0) {
    storedItem = mergeStyleHistoryRecord(currentList[matchIdx], item);
    remaining = currentList.filter((_, idx) => idx !== matchIdx);
  } else {
    storedItem = cloneHistoryItem(item);
    remaining = currentList;
  }

  const combined = [storedItem, ...remaining];
  let kept: StyleReferenceHistoryItem[];
  let evictedItems: StyleReferenceHistoryItem[];

  if (combined.length <= safeMax) {
    kept = combined;
    evictedItems = [];
  } else {
    const pinnedIdx = pinnedId ? combined.findIndex((entry) => entry.id === pinnedId) : -1;
    if (pinnedIdx >= safeMax) {
      const pinnedItem = combined[pinnedIdx];
      const keepCount = Math.max(0, safeMax - 1);
      kept = [...combined.slice(0, keepCount), pinnedItem];
      evictedItems = combined.filter((_, idx) => idx >= keepCount && idx !== pinnedIdx);
    } else {
      kept = combined.slice(0, safeMax);
      evictedItems = combined.slice(safeMax);
    }
  }

  return {
    nextHistory: {
      ...history,
      [item.dim]: kept,
    },
    evictedItems,
    storedItem,
  };
}

export function removeStyleReferenceHistoryItemFromMap(
  history: StyleReferenceHistoryByDim,
  dim: StyleDimensionId,
  historyId: string,
): {
  nextHistory: StyleReferenceHistoryByDim;
  removedItem: StyleReferenceHistoryItem | null;
} {
  const currentList = history[dim] ?? [];
  const idx = currentList.findIndex((item) => item.id === historyId);
  if (idx < 0) {
    return { nextHistory: history, removedItem: null };
  }
  const removedItem = currentList[idx];
  const nextList = currentList.filter((_, i) => i !== idx);
  return {
    nextHistory: {
      ...history,
      [dim]: nextList,
    },
    removedItem,
  };
}

export function patchStyleReferenceHistoryItem(
  history: StyleReferenceHistoryByDim,
  dim: StyleDimensionId,
  historyId: string,
  updater: (item: StyleReferenceHistoryItem) => StyleReferenceHistoryItem,
): StyleReferenceHistoryByDim {
  const currentList = history[dim] ?? [];
  const idx = currentList.findIndex((item) => item.id === historyId);
  if (idx < 0) {
    return history;
  }
  const updated = updater(currentList[idx]);
  if (updated === currentList[idx]) {
    return history;
  }
  const nextList = [...currentList];
  nextList[idx] = updated;
  return {
    ...history,
    [dim]: nextList,
  };
}

export function buildRefImageFromStyleHistory(item: StyleReferenceHistoryItem): RefImageItem {
  const hasExtracted = Boolean(item.extractedUri || item.extractedRemoteUrl);
  const useExtracted = hasExtracted && item.viewMode === 'extracted';
  const uri = useExtracted
    ? (item.extractedUri || item.extractedRemoteUrl || item.uri)
    : (item.sourceUri || item.sourceRemoteUrl || item.uri);
  const remoteUrl = useExtracted
    ? (item.extractedRemoteUrl ?? item.remoteUrl)
    : (item.sourceRemoteUrl ?? (hasExtracted ? undefined : item.remoteUrl));
  const remoteFileId = useExtracted
    ? (item.extractedRemoteFileId ?? item.remoteFileId)
    : (item.sourceRemoteFileId ?? (hasExtracted ? undefined : item.remoteFileId));
  const remoteUrlExpiresAt = useExtracted
    ? (item.extractedRemoteUrl ? item.extractedRemoteUrlExpiresAt : item.remoteUrlExpiresAt)
    : (item.sourceRemoteUrl
        ? item.sourceRemoteUrlExpiresAt
        : (hasExtracted ? undefined : item.remoteUrlExpiresAt));

  return {
    id: item.id,
    dim: item.dim,
    label: item.label || getStyleRefHistoryDefaultLabel(item.dim, { hasExtracted, viewMode: item.viewMode }),
    uri,
    ...(remoteUrl ? { remoteUrl } : {}),
    ...(remoteUrl && remoteFileId ? { remoteFileId } : {}),
    ...(remoteUrl && remoteUrlExpiresAt !== undefined ? { remoteUrlExpiresAt } : {}),
    ...(useExtracted
      ? { mimeType: 'image/png' }
      : {
          ...(item.sourceMimeType ?? item.mimeType ? { mimeType: item.sourceMimeType ?? item.mimeType } : {}),
          ...(item.sourceBytes ?? item.bytes ? { bytes: item.sourceBytes ?? item.bytes } : {}),
        }),
  };
}

export function buildStyleExtractRecordFromHistory(
  item: StyleReferenceHistoryItem,
): StyleExtractRecord {
  const hasExtracted = Boolean(item.extractedUri || item.extractedRemoteUrl);
  const sourceLabel = getStyleRefHistoryDefaultLabel(item.dim, {
    hasExtracted: false,
    viewMode: 'original',
  });

  if (hasExtracted) {
    return {
      dim: item.dim,
      status: 'succeeded',
      progress: 100,
      sourceKind: item.sourceKind,
      sourceLabel,
      sourceUri: item.sourceUri || item.sourceRemoteUrl || item.uri,
      ...(item.sourceTimeSec !== undefined ? { sourceTimeSec: item.sourceTimeSec } : {}),
      ...(item.sourceDurationSec !== undefined ? { sourceDurationSec: item.sourceDurationSec } : {}),
      ...(item.sourceAspectRatio ? { sourceAspectRatio: item.sourceAspectRatio } : {}),
      ...(item.sourceMimeType ? { sourceMimeType: item.sourceMimeType } : {}),
      ...(item.sourceBytes !== undefined ? { sourceBytes: item.sourceBytes } : {}),
      ...(item.sourceRemoteUrl ? { sourceRemoteUrl: item.sourceRemoteUrl } : {}),
      ...(item.sourceRemoteUrl && item.sourceRemoteFileId
        ? { sourceRemoteFileId: item.sourceRemoteFileId }
        : {}),
      ...(item.sourceRemoteUrl && item.sourceRemoteUrlExpiresAt !== undefined
        ? { sourceRemoteUrlExpiresAt: item.sourceRemoteUrlExpiresAt }
        : {}),
      ...(item.extractTaskId ? { taskId: item.extractTaskId } : {}),
      ...(item.extractedUri ? { extractedUri: item.extractedUri } : {}),
      ...(item.extractedRemoteUrl ? { extractedRemoteUrl: item.extractedRemoteUrl } : {}),
      ...(item.extractedRemoteUrl && item.extractedRemoteFileId
        ? { extractedRemoteFileId: item.extractedRemoteFileId }
        : {}),
      ...(item.extractedRemoteUrl && item.extractedRemoteUrlExpiresAt !== undefined
        ? { extractedRemoteUrlExpiresAt: item.extractedRemoteUrlExpiresAt }
        : {}),
      viewMode: item.viewMode === 'original' ? 'original' : 'extracted',
      updatedAt: item.lastUsedAt,
    };
  }

  return {
    dim: item.dim,
    status: 'idle',
    progress: 0,
    sourceKind: item.sourceKind,
    sourceLabel,
    sourceUri: item.sourceUri || item.sourceRemoteUrl || item.uri,
    ...(item.sourceTimeSec !== undefined ? { sourceTimeSec: item.sourceTimeSec } : {}),
    ...(item.sourceDurationSec !== undefined ? { sourceDurationSec: item.sourceDurationSec } : {}),
    ...(item.sourceAspectRatio ? { sourceAspectRatio: item.sourceAspectRatio } : {}),
    ...(item.sourceMimeType ?? item.mimeType ? { sourceMimeType: item.sourceMimeType ?? item.mimeType } : {}),
    ...(item.sourceBytes ?? item.bytes !== undefined ? { sourceBytes: item.sourceBytes ?? item.bytes } : {}),
    ...(item.sourceRemoteUrl ?? item.remoteUrl ? { sourceRemoteUrl: item.sourceRemoteUrl ?? item.remoteUrl } : {}),
    ...((item.sourceRemoteUrl ? item.sourceRemoteFileId : item.remoteFileId)
      ? {
          sourceRemoteFileId: item.sourceRemoteUrl
            ? item.sourceRemoteFileId
            : item.remoteFileId,
        }
      : {}),
    ...((item.sourceRemoteUrl ? item.sourceRemoteUrlExpiresAt : item.remoteUrlExpiresAt) !== undefined
      ? {
          sourceRemoteUrlExpiresAt: item.sourceRemoteUrl
            ? item.sourceRemoteUrlExpiresAt
            : item.remoteUrlExpiresAt,
        }
      : {}),
    viewMode: 'original',
    updatedAt: item.lastUsedAt,
  };
}

export function filterStyleReferenceHistoryForScope(
  history: StyleReferenceHistoryByDim,
  scope: IdentityStorageScope | null,
): StyleReferenceHistoryByDim {
  if (scope === null) {
    return createEmptyStyleReferenceHistory();
  }
  const out = createEmptyStyleReferenceHistory();
  for (const dim of STYLE_EXTRACT_DIMENSIONS) {
    const list = history[dim] ?? [];
    if (scope === 'mock') {
      out[dim] = list.map(cloneHistoryItem);
      continue;
    }
    out[dim] = list
      .filter((item) => {
        if (item.uri.startsWith('mock://')) return false;
        if (item.sourceUri.startsWith('mock://')) return false;
        return true;
      })
      .map(cloneHistoryItem);
  }
  return out;
}

export function mergeStyleReferenceHistoryByDim(
  primary: StyleReferenceHistoryByDim,
  secondary: StyleReferenceHistoryByDim,
  maxPerDim: number = MAX_STYLE_REF_HISTORY_PER_DIM,
): StyleReferenceHistoryByDim {
  const safeMax = Math.max(1, Math.floor(maxPerDim));
  const out = createEmptyStyleReferenceHistory();

  for (const dim of STYLE_EXTRACT_DIMENSIONS) {
    const combined: StyleReferenceHistoryItem[] = [];
    for (const candidate of [...(primary[dim] ?? []), ...(secondary[dim] ?? [])]) {
      const idx = combined.findIndex((existing) => isSameStyleHistoryEntry(existing, candidate));
      if (idx >= 0) {
        combined[idx] = mergeStyleHistoryRecord(combined[idx], candidate);
      } else {
        combined.push(cloneHistoryItem(candidate));
      }
    }
    combined.sort((a, b) => b.lastUsedAt - a.lastUsedAt);
    out[dim] = combined.slice(0, safeMax);
  }

  return out;
}

function normalizeItemForWebPersistence(
  item: StyleReferenceHistoryItem,
): StyleReferenceHistoryItem | null {
  const remoteExtracted = isNonEmptyHttpUrl(item.extractedRemoteUrl)
    ? item.extractedRemoteUrl.trim()
    : undefined;
  const remoteSource = isNonEmptyHttpUrl(item.sourceRemoteUrl)
    ? item.sourceRemoteUrl.trim()
    : undefined;
  const remoteActive = isNonEmptyHttpUrl(item.remoteUrl) ? item.remoteUrl.trim() : undefined;

  const sourceUri = isBlobUri(item.sourceUri)
    ? (remoteSource ?? remoteActive ?? '')
    : item.sourceUri;
  const extractedUri =
    item.extractedUri && isBlobUri(item.extractedUri)
      ? (remoteExtracted ?? undefined)
      : item.extractedUri;
  const activeUri = isBlobUri(item.uri)
    ? (item.viewMode === 'extracted'
        ? (extractedUri ?? remoteExtracted ?? remoteActive ?? sourceUri)
        : (sourceUri || remoteSource || remoteActive || ''))
    : item.uri;

  if (!activeUri && !sourceUri && !extractedUri) {
    return null;
  }

  const resolvedSourceUri = sourceUri || activeUri || extractedUri || '';
  const resolvedActiveUri = activeUri || (item.viewMode === 'extracted' && extractedUri ? extractedUri : resolvedSourceUri);
  if (!resolvedActiveUri || isBlobUri(resolvedActiveUri) || isBlobUri(resolvedSourceUri)) {
    return null;
  }

  const hasExtracted = Boolean(extractedUri || remoteExtracted);
  return {
    ...item,
    uri: resolvedActiveUri,
    sourceUri: resolvedSourceUri,
    ...(extractedUri ? { extractedUri } : { extractedUri: undefined }),
    viewMode: hasExtracted ? item.viewMode : 'original',
  };
}

export function serializeStyleReferenceHistoryPayload(
  history: StyleReferenceHistoryByDim,
  opts?: { stripBlobUris?: boolean },
): string {
  const items: StyleReferenceHistoryItem[] = [];
  for (const dim of STYLE_EXTRACT_DIMENSIONS) {
    for (const rawItem of history[dim] ?? []) {
      const item = opts?.stripBlobUris ? normalizeItemForWebPersistence(rawItem) : rawItem;
      if (!item) continue;
      items.push({
        id: item.id,
        dim: item.dim,
        label: item.label,
        sourceKind: item.sourceKind,
        uri: item.uri,
        ...(item.remoteUrl ? { remoteUrl: item.remoteUrl } : {}),
        ...(item.remoteUrl && item.remoteFileId ? { remoteFileId: item.remoteFileId } : {}),
        ...(item.remoteUrl && item.remoteUrlExpiresAt !== undefined
          ? { remoteUrlExpiresAt: item.remoteUrlExpiresAt }
          : {}),
        ...(item.mimeType ? { mimeType: item.mimeType } : {}),
        ...(item.bytes !== undefined ? { bytes: item.bytes } : {}),
        sourceUri: item.sourceUri,
        ...(item.sourceRemoteUrl ? { sourceRemoteUrl: item.sourceRemoteUrl } : {}),
        ...(item.sourceRemoteUrl && item.sourceRemoteFileId
          ? { sourceRemoteFileId: item.sourceRemoteFileId }
          : {}),
        ...(item.sourceRemoteUrl && item.sourceRemoteUrlExpiresAt !== undefined
          ? { sourceRemoteUrlExpiresAt: item.sourceRemoteUrlExpiresAt }
          : {}),
        ...(item.sourceMimeType ? { sourceMimeType: item.sourceMimeType } : {}),
        ...(item.sourceBytes !== undefined ? { sourceBytes: item.sourceBytes } : {}),
        ...(item.sourceTimeSec !== undefined ? { sourceTimeSec: item.sourceTimeSec } : {}),
        ...(item.sourceDurationSec !== undefined ? { sourceDurationSec: item.sourceDurationSec } : {}),
        ...(item.sourceAspectRatio ? { sourceAspectRatio: item.sourceAspectRatio } : {}),
        ...(item.extractedUri ? { extractedUri: item.extractedUri } : {}),
        ...(item.extractedRemoteUrl ? { extractedRemoteUrl: item.extractedRemoteUrl } : {}),
        ...(item.extractedRemoteUrl && item.extractedRemoteFileId
          ? { extractedRemoteFileId: item.extractedRemoteFileId }
          : {}),
        ...(item.extractedRemoteUrl && item.extractedRemoteUrlExpiresAt !== undefined
          ? { extractedRemoteUrlExpiresAt: item.extractedRemoteUrlExpiresAt }
          : {}),
        ...(item.extractTaskId ? { extractTaskId: item.extractTaskId } : {}),
        viewMode: item.viewMode,
        createdAt: item.createdAt,
        lastUsedAt: item.lastUsedAt,
      });
    }
  }
  return JSON.stringify({ version: 1, items });
}

export function parseStyleReferenceHistoryPayloadRaw(
  raw: string,
  opts?: {
    reanchorUri?: (uri: string) => string;
    fileExists?: (uri: string) => boolean;
    allowBlobUris?: boolean;
    maxPerDim?: number;
  },
): StyleReferenceHistoryByDim {
  const out = createEmptyStyleReferenceHistory();
  if (!raw || typeof raw !== 'string') {
    return out;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }

  const rawItems = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { items?: unknown }).items)
      ? (parsed as { items: unknown[] }).items
      : [];

  const allowBlob = opts?.allowBlobUris ?? true;
  const maxPerDim = Math.max(1, Math.floor(opts?.maxPerDim ?? MAX_STYLE_REF_HISTORY_PER_DIM));

  const normalizeUri = (candidate: unknown): string | undefined => {
    const cleaned = cleanOptionalString(candidate);
    if (!cleaned) return undefined;
    if (!allowBlob && isBlobUri(cleaned)) return undefined;
    const reanchored = opts?.reanchorUri ? opts.reanchorUri(cleaned) : cleaned;
    if (opts?.fileExists && extractPersistedStyleRefFileName(reanchored) && !opts.fileExists(reanchored)) {
      return undefined;
    }
    return reanchored;
  };

  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Partial<StyleReferenceHistoryItem>;
    const id = cleanOptionalString(obj.id);
    if (!id || !isStyleExtractDimension(obj.dim)) continue;
    if (out[obj.dim].length >= maxPerDim) continue;

    const sourceRemoteUrl = isNonEmptyHttpUrl(obj.sourceRemoteUrl)
      ? obj.sourceRemoteUrl.trim()
      : undefined;
    const sourceRemoteFileId = sourceRemoteUrl
      ? cleanOptionalString(obj.sourceRemoteFileId)
      : undefined;
    const sourceRemoteUrlExpiresAt = sourceRemoteUrl
      ? cleanOptionalPositiveNumber(obj.sourceRemoteUrlExpiresAt)
      : undefined;
    const extractedRemoteUrl = isNonEmptyHttpUrl(obj.extractedRemoteUrl)
      ? obj.extractedRemoteUrl.trim()
      : undefined;
    const extractedRemoteFileId = extractedRemoteUrl
      ? cleanOptionalString(obj.extractedRemoteFileId)
      : undefined;
    const extractedRemoteUrlExpiresAt = extractedRemoteUrl
      ? cleanOptionalPositiveNumber(obj.extractedRemoteUrlExpiresAt)
      : undefined;
    const remoteUrl = isNonEmptyHttpUrl(obj.remoteUrl) ? obj.remoteUrl.trim() : undefined;
    const remoteFileId = remoteUrl ? cleanOptionalString(obj.remoteFileId) : undefined;
    const remoteUrlExpiresAt = remoteUrl
      ? cleanOptionalPositiveNumber(obj.remoteUrlExpiresAt)
      : undefined;

    const localSourceUri = normalizeUri(obj.sourceUri);
    const localExtractedUri = normalizeUri(obj.extractedUri);
    const localActiveUri = normalizeUri(obj.uri);

    const hasExtracted = Boolean(localExtractedUri || extractedRemoteUrl);
    const requestedViewMode: 'extracted' | 'original' =
      obj.viewMode === 'extracted' && hasExtracted ? 'extracted' : 'original';

    const resolvedSourceUri = localSourceUri ?? sourceRemoteUrl ?? localActiveUri ?? remoteUrl ?? localExtractedUri ?? extractedRemoteUrl;
    if (!resolvedSourceUri) continue;

    const resolvedExtractedUri = localExtractedUri ?? extractedRemoteUrl;
    const resolvedActiveUri =
      requestedViewMode === 'extracted'
        ? (resolvedExtractedUri ?? localActiveUri ?? remoteUrl ?? resolvedSourceUri)
        : (localSourceUri ?? sourceRemoteUrl ?? localActiveUri ?? remoteUrl ?? resolvedSourceUri);

    if (!resolvedActiveUri) continue;

    const createdAt = cleanOptionalPositiveNumber(obj.createdAt) ?? Date.now();
    const lastUsedAt = cleanOptionalPositiveNumber(obj.lastUsedAt) ?? createdAt;
    const label =
      cleanOptionalString(obj.label) ??
      getStyleRefHistoryDefaultLabel(obj.dim, { hasExtracted, viewMode: requestedViewMode });

    const mimeType = cleanOptionalString(obj.mimeType);
    const sourceMimeType = cleanOptionalString(obj.sourceMimeType);
    const bytes = cleanOptionalPositiveNumber(obj.bytes);
    const sourceBytes = cleanOptionalPositiveNumber(obj.sourceBytes);
    const sourceTimeSec = cleanOptionalNonNegativeNumber(obj.sourceTimeSec);
    const sourceDurationSec = cleanOptionalPositiveNumber(obj.sourceDurationSec);
    const sourceAspectRatio = cleanOptionalString(obj.sourceAspectRatio);
    const extractTaskId = cleanOptionalString(obj.extractTaskId);

    const resolvedRemoteUrl =
      requestedViewMode === 'extracted'
        ? (extractedRemoteUrl ?? remoteUrl)
        : (sourceRemoteUrl ?? (hasExtracted ? undefined : remoteUrl));
    const resolvedRemoteFileId =
      requestedViewMode === 'extracted'
        ? (extractedRemoteFileId ?? remoteFileId)
        : (sourceRemoteFileId ?? (hasExtracted ? undefined : remoteFileId));
    const resolvedRemoteUrlExpiresAt =
      requestedViewMode === 'extracted'
        ? (extractedRemoteUrl ? extractedRemoteUrlExpiresAt : remoteUrlExpiresAt)
        : (sourceRemoteUrl ? sourceRemoteUrlExpiresAt : (hasExtracted ? undefined : remoteUrlExpiresAt));

    out[obj.dim].push({
      id,
      dim: obj.dim,
      label,
      sourceKind: normalizeSourceKind(obj.sourceKind),
      uri: resolvedActiveUri,
      ...(resolvedRemoteUrl ? { remoteUrl: resolvedRemoteUrl } : {}),
      ...(resolvedRemoteUrl && resolvedRemoteFileId ? { remoteFileId: resolvedRemoteFileId } : {}),
      ...(resolvedRemoteUrl && resolvedRemoteUrlExpiresAt !== undefined
        ? { remoteUrlExpiresAt: resolvedRemoteUrlExpiresAt }
        : {}),
      ...(mimeType ? { mimeType } : {}),
      ...(bytes !== undefined ? { bytes: Math.round(bytes) } : {}),
      sourceUri: resolvedSourceUri,
      ...(sourceRemoteUrl ? { sourceRemoteUrl } : {}),
      ...(sourceRemoteUrl && sourceRemoteFileId ? { sourceRemoteFileId } : {}),
      ...(sourceRemoteUrl && sourceRemoteUrlExpiresAt !== undefined
        ? { sourceRemoteUrlExpiresAt }
        : {}),
      ...(sourceMimeType ? { sourceMimeType } : {}),
      ...(sourceBytes !== undefined ? { sourceBytes: Math.round(sourceBytes) } : {}),
      ...(sourceTimeSec !== undefined ? { sourceTimeSec } : {}),
      ...(sourceDurationSec !== undefined ? { sourceDurationSec } : {}),
      ...(sourceAspectRatio ? { sourceAspectRatio } : {}),
      ...(resolvedExtractedUri ? { extractedUri: resolvedExtractedUri } : {}),
      ...(extractedRemoteUrl ? { extractedRemoteUrl } : {}),
      ...(extractedRemoteUrl && extractedRemoteFileId ? { extractedRemoteFileId } : {}),
      ...(extractedRemoteUrl && extractedRemoteUrlExpiresAt !== undefined
        ? { extractedRemoteUrlExpiresAt }
        : {}),
      ...(extractTaskId ? { extractTaskId } : {}),
      viewMode: requestedViewMode,
      createdAt,
      lastUsedAt,
    });
  }

  return out;
}
