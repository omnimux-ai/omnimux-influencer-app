import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { getApiBaseUrl } from '@/config/env';
import type {
  ExploreCatalogTemplate,
  ExploreCategoryOption,
  ExploreFeedMode,
} from '@/domain/influencer/explore-adapter';
import {
  EXPLORE_FEED_CACHE_HARD_TTL_MS,
  EXPLORE_FEED_CACHE_MAX_ITEMS,
  EXPLORE_FEED_CACHE_SOFT_STALE_MS,
  EXPLORE_FEED_CACHE_TTL_MS,
  parseExploreFeedCachePayload,
  sanitizeCachedExploreTemplate,
  type ExploreFeedCacheSnapshot,
} from '@/domain/influencer/explore-feed-cache';
import {
  getExploreFeedCacheFileName,
  normalizeAccountOrigin,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import { readWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { writeAtomicJsonFile } from './atomic-json-file';

export {
  EXPLORE_FEED_CACHE_HARD_TTL_MS,
  EXPLORE_FEED_CACHE_MAX_ITEMS,
  EXPLORE_FEED_CACHE_SOFT_STALE_MS,
  EXPLORE_FEED_CACHE_TTL_MS,
  parseExploreFeedCachePayload,
  type ExploreFeedCacheSnapshot,
};

export async function loadExploreFeedCache(
  scope: IdentityStorageScope | null,
): Promise<ExploreFeedCacheSnapshot | null> {
  if (!scope || scope === 'mock') {
    return null;
  }
  try {
    const fileName = getExploreFeedCacheFileName(scope);
    const expectedApiOrigin = normalizeAccountOrigin(getApiBaseUrl()) ?? undefined;
    if (Platform.OS === 'web') {
      return parseExploreFeedCachePayload(readWebStorage(fileName), Date.now(), expectedApiOrigin, {
        maxAgeMs: EXPLORE_FEED_CACHE_HARD_TTL_MS,
      });
    }
    const file = new File(Paths.cache, fileName);
    if (!file.exists) return null;
    const raw = await file.text();
    return parseExploreFeedCachePayload(raw, Date.now(), expectedApiOrigin, {
      maxAgeMs: EXPLORE_FEED_CACHE_HARD_TTL_MS,
    });
  } catch {
    return null;
  }
}

export async function saveExploreFeedCache(
  scope: IdentityStorageScope | null,
  input: {
    feedMode: ExploreFeedMode;
    categories: readonly ExploreCategoryOption[];
    templates: readonly ExploreCatalogTemplate[];
  },
): Promise<void> {
  if (!scope || scope === 'mock' || input.templates.length === 0) {
    return;
  }
  const templates: ExploreCatalogTemplate[] = [];
  for (const item of input.templates) {
    const clean = sanitizeCachedExploreTemplate(item);
    if (clean) templates.push(clean);
    if (templates.length >= EXPLORE_FEED_CACHE_MAX_ITEMS) break;
  }
  if (templates.length === 0) return;

  const apiOrigin = normalizeAccountOrigin(getApiBaseUrl()) ?? undefined;
  const payload = JSON.stringify({
    version: 1,
    savedAt: Date.now(),
    ...(apiOrigin ? { apiOrigin } : {}),
    category: 'recommended',
    feedMode: input.feedMode,
    categories: input.categories.slice(0, 24),
    templates,
  } satisfies ExploreFeedCacheSnapshot);

  try {
    const fileName = getExploreFeedCacheFileName(scope);
    if (Platform.OS === 'web') {
      writeWebStorage(fileName, payload);
      return;
    }
    const file = new File(Paths.cache, fileName);
    await writeAtomicJsonFile(file, payload);
  } catch {
    // Cache writes are best-effort so feed rendering never fails.
  }
}
