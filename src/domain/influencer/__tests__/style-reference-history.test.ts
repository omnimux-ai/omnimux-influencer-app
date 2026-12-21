import { describe, expect, it } from 'bun:test';
import { getStyleReferenceHistoryStorageFileName } from '../identity-scope';
import {
  MAX_STYLE_REF_HISTORY_PER_DIM,
  PERSISTED_STYLE_REF_HISTORY_DIR_NAME,
  buildRefImageFromStyleHistory,
  buildStyleExtractRecordFromHistory,
  collectStyleRefHistoryPersistedFileNames,
  collectStyleRefHistoryUris,
  createEmptyStyleReferenceHistory,
  createStyleRefHistoryId,
  extractPersistedStyleRefFileName,
  filterStyleReferenceHistoryForScope,
  getStyleRefHistoryDefaultLabel,
  isStyleRefHistoryId,
  mergeStyleReferenceHistoryByDim,
  parseStyleReferenceHistoryPayloadRaw,
  reanchorPersistedStyleRefUri,
  removeStyleReferenceHistoryItemFromMap,
  serializeStyleReferenceHistoryPayload,
  upsertStyleReferenceHistoryItem,
} from '../style-reference-history';
import type { StyleReferenceHistoryItem } from '../types';

function makeHistoryItem(
  overrides: Partial<StyleReferenceHistoryItem> = {},
): StyleReferenceHistoryItem {
  const dim = overrides.dim ?? 'outfit';
  const id = overrides.id ?? createStyleRefHistoryId(dim, 'abc123');
  return {
    id,
    dim,
    label: '自选服装',
    sourceKind: 'album',
    uri: `file:///sandbox/old/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/${id}-src.jpg`,
    sourceUri: `file:///sandbox/old/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/${id}-src.jpg`,
    mimeType: 'image/jpeg',
    viewMode: 'original',
    createdAt: 1000,
    lastUsedAt: 1000,
    ...overrides,
  };
}

describe('style-reference-history domain rules', () => {
  it('initializes empty maps, builds scoped file names, IDs, and default labels', () => {
    expect(createEmptyStyleReferenceHistory()).toEqual({
      outfit: [],
      hair: [],
      accessory: [],
      scene: [],
    });

    const id = createStyleRefHistoryId('outfit', 'deadbeef');
    expect(id).toBe('sref_outfit_deadbeef');
    expect(isStyleRefHistoryId(id)).toBe(true);
    expect(isStyleRefHistoryId('custom-outfit-123')).toBe(false);
    expect(isStyleRefHistoryId(null)).toBe(false);

    expect(getStyleRefHistoryDefaultLabel('outfit', { hasExtracted: false })).toBe('自选服装');
    expect(
      getStyleRefHistoryDefaultLabel('outfit', { hasExtracted: true, viewMode: 'extracted' }),
    ).toBe('提取服装');
    expect(
      getStyleRefHistoryDefaultLabel('hair', { hasExtracted: true, viewMode: 'original' }),
    ).toBe('自选发型');

    expect(getStyleReferenceHistoryStorageFileName('mock')).toBe(
      'starmiro-style-ref-history-v1-mock.json',
    );
    expect(getStyleReferenceHistoryStorageFileName('guest')).toBe(
      'starmiro-style-ref-history-v1-guest.json',
    );
    expect(getStyleReferenceHistoryStorageFileName('user_42')).toBe(
      'starmiro-style-ref-history-v1-user_42.json',
    );
    expect(() =>
      getStyleReferenceHistoryStorageFileName('../bad' as unknown as 'mock'),
    ).toThrow();
  });

  it('orders newest first, isolates dimensions, deduplicates, upgrades direct->extracted in place, and caps at maxPerDim', () => {
    let history = createEmptyStyleReferenceHistory();

    const direct = makeHistoryItem({
      id: createStyleRefHistoryId('outfit', '1'),
      uri: 'file:///cache/frame-1.jpg',
      sourceUri: 'file:///cache/frame-1.jpg',
      sourceKind: 'video_frame',
      createdAt: 1000,
      lastUsedAt: 1000,
    });
    const res1 = upsertStyleReferenceHistoryItem(history, direct);
    history = res1.nextHistory;
    expect(history.outfit).toHaveLength(1);
    expect(history.hair).toHaveLength(0);

    // Upgrade same sourceUri from direct original to extracted while keeping existing ID
    const extracted = makeHistoryItem({
      id: createStyleRefHistoryId('outfit', '2'),
      label: '提取服装',
      sourceKind: 'video_frame',
      sourceUri: 'file:///cache/frame-1.jpg',
      uri: 'https://cdn.example.com/outfit-cutout.png',
      remoteUrl: 'https://cdn.example.com/outfit-cutout.png',
      extractedUri: 'https://cdn.example.com/outfit-cutout.png',
      extractedRemoteUrl: 'https://cdn.example.com/outfit-cutout.png',
      viewMode: 'extracted',
      createdAt: 2000,
      lastUsedAt: 2000,
    });
    const res2 = upsertStyleReferenceHistoryItem(history, extracted);
    history = res2.nextHistory;
    expect(history.outfit).toHaveLength(1);
    expect(history.outfit[0].id).toBe(direct.id);
    expect(history.outfit[0].label).toBe('提取服装');
    expect(history.outfit[0].viewMode).toBe('extracted');
    expect(history.outfit[0].extractedRemoteUrl).toBe('https://cdn.example.com/outfit-cutout.png');
    expect(history.outfit[0].createdAt).toBe(1000);
    expect(history.outfit[0].lastUsedAt).toBe(2000);

    // Distinct remote extracted URL from the same source keeps a separate entry and moves to front
    const extracted2 = makeHistoryItem({
      id: createStyleRefHistoryId('outfit', '3'),
      label: '提取服装',
      sourceUri: 'file:///cache/frame-1.jpg',
      uri: 'https://cdn.example.com/outfit-cutout-2.png',
      remoteUrl: 'https://cdn.example.com/outfit-cutout-2.png',
      extractedUri: 'https://cdn.example.com/outfit-cutout-2.png',
      extractedRemoteUrl: 'https://cdn.example.com/outfit-cutout-2.png',
      viewMode: 'extracted',
      createdAt: 3000,
      lastUsedAt: 3000,
    });
    const res3 = upsertStyleReferenceHistoryItem(history, extracted2);
    history = res3.nextHistory;
    expect(history.outfit.map((x) => x.extractedRemoteUrl)).toEqual([
      'https://cdn.example.com/outfit-cutout-2.png',
      'https://cdn.example.com/outfit-cutout.png',
    ]);

    // Different dim stays isolated
    const hairItem = makeHistoryItem({
      dim: 'hair',
      id: createStyleRefHistoryId('hair', 'h1'),
      label: '自选发型',
      sourceUri: 'file:///cache/hair-1.jpg',
      uri: 'file:///cache/hair-1.jpg',
    });
    history = upsertStyleReferenceHistoryItem(history, hairItem).nextHistory;
    expect(history.hair).toHaveLength(1);
    expect(history.outfit).toHaveLength(2);

    // Cap enforcement returns evicted overflow items
    let capped = createEmptyStyleReferenceHistory();
    let totalEvicted = 0;
    for (let i = 0; i < MAX_STYLE_REF_HISTORY_PER_DIM + 3; i += 1) {
      const next = upsertStyleReferenceHistoryItem(
        capped,
        makeHistoryItem({
          id: createStyleRefHistoryId('scene', `s_${i}`),
          dim: 'scene',
          label: '自选场景',
          uri: `file:///cache/scene-${i}.jpg`,
          sourceUri: `file:///cache/scene-${i}.jpg`,
          createdAt: i + 1,
          lastUsedAt: i + 1,
        }),
      );
      capped = next.nextHistory;
      totalEvicted += next.evictedItems.length;
    }
    expect(capped.scene).toHaveLength(MAX_STYLE_REF_HISTORY_PER_DIM);
    expect(totalEvicted).toBe(3);
    expect(capped.scene[0].id).toBe(createStyleRefHistoryId('scene', `s_${MAX_STYLE_REF_HISTORY_PER_DIM + 2}`));
  });

  it('removes items cleanly and collects URIs & persisted filenames', () => {
    const a = makeHistoryItem({ id: createStyleRefHistoryId('outfit', 'a') });
    const b = makeHistoryItem({
      id: createStyleRefHistoryId('outfit', 'b'),
      extractedUri: `file:///sandbox/old/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_outfit_b-ext.png`,
      viewMode: 'extracted',
      uri: `file:///sandbox/old/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_outfit_b-ext.png`,
    });
    let history = upsertStyleReferenceHistoryItem(createEmptyStyleReferenceHistory(), a).nextHistory;
    history = upsertStyleReferenceHistoryItem(history, b).nextHistory;

    expect(collectStyleRefHistoryUris(history).has(a.sourceUri)).toBe(true);
    expect(collectStyleRefHistoryPersistedFileNames(history)).toEqual(
      new Set(['sref_outfit_a-src.jpg', 'sref_outfit_b-src.jpg', 'sref_outfit_b-ext.png']),
    );

    const missing = removeStyleReferenceHistoryItemFromMap(history, 'outfit', 'nope');
    expect(missing.removedItem).toBeNull();
    expect(missing.nextHistory).toBe(history);

    const removed = removeStyleReferenceHistoryItemFromMap(history, 'outfit', b.id);
    expect(removed.removedItem?.id).toBe(b.id);
    expect(removed.nextHistory.outfit.map((x) => x.id)).toEqual([a.id]);
    expect(collectStyleRefHistoryPersistedFileNames(removed.nextHistory)).toEqual(
      new Set(['sref_outfit_a-src.jpg']),
    );
  });

  it('extracts safe persisted filenames and re-anchors URIs across sandbox rotations', () => {
    const valid = `file:///var/mobile/OLD/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_outfit_abc-src.jpg`;
    expect(extractPersistedStyleRefFileName(valid)).toBe('sref_outfit_abc-src.jpg');
    expect(
      reanchorPersistedStyleRefUri(
        valid,
        `file:///var/mobile/NEW/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/`,
      ),
    ).toBe(
      `file:///var/mobile/NEW/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_outfit_abc-src.jpg`,
    );

    expect(
      extractPersistedStyleRefFileName(
        `file:///var/mobile/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/../secret.txt`,
      ),
    ).toBeNull();
    expect(
      extractPersistedStyleRefFileName(
        `file:///var/mobile/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/%2e%2e%2fsecret.txt`,
      ),
    ).toBeNull();
    expect(
      extractPersistedStyleRefFileName(
        `file:///var/mobile/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/%E0%A4%A`,
      ),
    ).toBeNull();
    expect(extractPersistedStyleRefFileName('https://cdn.example.com/file.jpg')).toBeNull();
  });

  it('serializes, parses, re-anchors, strips web blobs, handles missing files, and ignores corrupt JSON', () => {
    const persistedItem = makeHistoryItem({
      id: createStyleRefHistoryId('outfit', 'p1'),
      uri: `file:///old/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_outfit_p1-src.jpg`,
      sourceUri: `file:///old/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_outfit_p1-src.jpg`,
    });
    const missingLocalWithRemote = makeHistoryItem({
      id: createStyleRefHistoryId('hair', 'p2'),
      dim: 'hair',
      label: '提取发型',
      sourceUri: `file:///old/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_hair_p2-src.jpg`,
      sourceRemoteUrl: 'https://cdn.example.com/hair-src.jpg',
      extractedUri: `file:///old/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_hair_p2-ext.png`,
      extractedRemoteUrl: 'https://cdn.example.com/hair-ext.png',
      uri: `file:///old/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_hair_p2-ext.png`,
      viewMode: 'extracted',
    });
    const missingLocalNoRemote = makeHistoryItem({
      id: createStyleRefHistoryId('scene', 'p3'),
      dim: 'scene',
      uri: `file:///old/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_scene_p3-src.jpg`,
      sourceUri: `file:///old/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_scene_p3-src.jpg`,
    });
    const blobOnlyItem = makeHistoryItem({
      id: createStyleRefHistoryId('accessory', 'b1'),
      dim: 'accessory',
      uri: 'blob:http://localhost/temp-1',
      sourceUri: 'blob:http://localhost/temp-1',
    });
    const blobWithRemoteItem = makeHistoryItem({
      id: createStyleRefHistoryId('accessory', 'b2'),
      dim: 'accessory',
      uri: 'blob:http://localhost/temp-2',
      sourceUri: 'blob:http://localhost/temp-2',
      remoteUrl: 'https://cdn.example.com/acc-2.jpg',
      sourceRemoteUrl: 'https://cdn.example.com/acc-2.jpg',
    });

    let history = createEmptyStyleReferenceHistory();
    for (const item of [
      persistedItem,
      missingLocalWithRemote,
      missingLocalNoRemote,
      blobOnlyItem,
      blobWithRemoteItem,
    ]) {
      history = upsertStyleReferenceHistoryItem(history, item).nextHistory;
    }

    const nativeJson = serializeStyleReferenceHistoryPayload(history);
    const rehydrated = parseStyleReferenceHistoryPayloadRaw(nativeJson, {
      reanchorUri: (uri) =>
        reanchorPersistedStyleRefUri(
          uri,
          `file:///new/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}`,
        ),
      fileExists: (uri) => uri.endsWith('sref_outfit_p1-src.jpg'),
    });
    expect(rehydrated.outfit).toHaveLength(1);
    expect(rehydrated.outfit[0].uri).toBe(
      `file:///new/Documents/${PERSISTED_STYLE_REF_HISTORY_DIR_NAME}/sref_outfit_p1-src.jpg`,
    );
    expect(rehydrated.hair).toHaveLength(1);
    expect(rehydrated.hair[0].uri).toBe('https://cdn.example.com/hair-ext.png');
    expect(rehydrated.hair[0].sourceUri).toBe('https://cdn.example.com/hair-src.jpg');
    expect(rehydrated.scene).toHaveLength(0);

    const webJson = serializeStyleReferenceHistoryPayload(history, { stripBlobUris: true });
    const webParsed = parseStyleReferenceHistoryPayloadRaw(webJson, { allowBlobUris: false });
    expect(webParsed.accessory).toHaveLength(1);
    expect(webParsed.accessory[0].id).toBe(blobWithRemoteItem.id);
    expect(webParsed.accessory[0].uri).toBe('https://cdn.example.com/acc-2.jpg');

    expect(parseStyleReferenceHistoryPayloadRaw('{not-json')).toEqual(
      createEmptyStyleReferenceHistory(),
    );
  });

  it('filters mock URIs by scope, merges lists, and builds RefImageItem & StyleExtractRecord', () => {
    const mockItem = makeHistoryItem({
      id: createStyleRefHistoryId('outfit', 'mock1'),
      uri: 'mock://frame.jpg',
      sourceUri: 'mock://frame.jpg',
    });
    const realItem = makeHistoryItem({
      id: createStyleRefHistoryId('outfit', 'real1'),
      label: '提取服装',
      uri: 'https://cdn.example.com/ext.png',
      remoteUrl: 'https://cdn.example.com/ext.png',
      sourceUri: 'file:///local/src.jpg',
      sourceRemoteUrl: 'https://cdn.example.com/src.jpg',
      extractedUri: 'https://cdn.example.com/ext.png',
      extractedRemoteUrl: 'https://cdn.example.com/ext.png',
      extractTaskId: 'task_99',
      viewMode: 'extracted',
      lastUsedAt: 5000,
    });

    const combined = mergeStyleReferenceHistoryByDim(
      upsertStyleReferenceHistoryItem(createEmptyStyleReferenceHistory(), mockItem).nextHistory,
      upsertStyleReferenceHistoryItem(createEmptyStyleReferenceHistory(), realItem).nextHistory,
    );
    expect(combined.outfit.map((x) => x.id)).toEqual([realItem.id, mockItem.id]);

    expect(filterStyleReferenceHistoryForScope(combined, 'mock').outfit).toHaveLength(2);
    expect(filterStyleReferenceHistoryForScope(combined, 'guest').outfit.map((x) => x.id)).toEqual([
      realItem.id,
    ]);
    expect(filterStyleReferenceHistoryForScope(combined, 'user_7').outfit.map((x) => x.id)).toEqual([
      realItem.id,
    ]);
    expect(filterStyleReferenceHistoryForScope(combined, null).outfit).toHaveLength(0);

    expect(buildRefImageFromStyleHistory(realItem)).toEqual({
      id: realItem.id,
      dim: 'outfit',
      label: '提取服装',
      uri: 'https://cdn.example.com/ext.png',
      remoteUrl: 'https://cdn.example.com/ext.png',
      mimeType: 'image/png',
    });
    expect(buildStyleExtractRecordFromHistory(realItem)).toMatchObject({
      dim: 'outfit',
      status: 'succeeded',
      progress: 100,
      taskId: 'task_99',
      extractedUri: 'https://cdn.example.com/ext.png',
      sourceUri: 'file:///local/src.jpg',
      viewMode: 'extracted',
    });

    const originalOnly = makeHistoryItem({
      id: createStyleRefHistoryId('scene', 'orig1'),
      dim: 'scene',
      label: '自选场景',
      uri: 'file:///local/scene.jpg',
      sourceUri: 'file:///local/scene.jpg',
      viewMode: 'original',
    });
    expect(buildStyleExtractRecordFromHistory(originalOnly)).toMatchObject({
      dim: 'scene',
      status: 'idle',
      progress: 0,
      sourceUri: 'file:///local/scene.jpg',
      viewMode: 'original',
    });
  });

  it('protects pinnedId from LRU eviction when history exceeds maxPerDim', () => {
    let history = createEmptyStyleReferenceHistory();
    const pinnedId = createStyleRefHistoryId('outfit', 'pinned_default');
    history = upsertStyleReferenceHistoryItem(
      history,
      makeHistoryItem({
        id: pinnedId,
        dim: 'outfit',
        uri: 'file:///cache/pinned.jpg',
        sourceUri: 'file:///cache/pinned.jpg',
        createdAt: 1,
        lastUsedAt: 1,
      }),
      3,
      pinnedId,
    ).nextHistory;

    const evictedAll: string[] = [];
    for (let i = 1; i <= 4; i += 1) {
      const res = upsertStyleReferenceHistoryItem(
        history,
        makeHistoryItem({
          id: createStyleRefHistoryId('outfit', `item_${i}`),
          dim: 'outfit',
          uri: `file:///cache/item-${i}.jpg`,
          sourceUri: `file:///cache/item-${i}.jpg`,
          createdAt: i + 10,
          lastUsedAt: i + 10,
        }),
        3,
        pinnedId,
      );
      history = res.nextHistory;
      evictedAll.push(...res.evictedItems.map((x) => x.id));
    }

    expect(history.outfit).toHaveLength(3);
    expect(history.outfit.some((x) => x.id === pinnedId)).toBe(true);
    expect(evictedAll).not.toContain(pinnedId);
    expect(history.outfit.map((x) => x.id)).toEqual([
      createStyleRefHistoryId('outfit', 'item_4'),
      createStyleRefHistoryId('outfit', 'item_3'),
      pinnedId,
    ]);
  });
});
