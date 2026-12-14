import { describe, expect, it } from 'bun:test';
import {
  ALBUM_IMPORT_POLISH_LABEL,
  buildAlbumImportedIdentity,
  buildDefaultAlbumIdentityName,
  extractPersistedIdentityFileName,
  mapAlbumPhotosToShots,
  mergeAlbumPhotoDrafts,
  promoteAlbumPhotoToPrimary,
  reanchorPersistedIdentityUri,
  validateAlbumIdentityCandidates,
  type AlbumPhotoCandidate,
} from '../identity-import';

describe('album identity import domain rules', () => {
  it('validates formats, size caps, deduplication, and 3-photo limit', () => {
    const res = validateAlbumIdentityCandidates([
      { uri: '   ', bytes: 1000, mimeType: 'image/jpeg' },
      { uri: 'file:///a.jpg', bytes: 1024, mimeType: 'image/jpeg' },
      { uri: 'file:///a.jpg', bytes: 1024, mimeType: 'image/jpeg' },
      { uri: 'file:///bad.gif', bytes: 0, mimeType: 'image/gif' },
      { uri: 'file:///huge.png', bytes: 6 * 1024 * 1024, mimeType: 'image/png' },
      { uri: 'file:///b.png', bytes: 0, mimeType: 'image/png' },
      { uri: 'file:///c.webp', bytes: 2048, mimeType: 'image/webp' },
      { uri: 'file:///d.jpg', bytes: 2048, mimeType: 'image/jpeg' },
    ]);

    expect(res.accepted).toHaveLength(3);
    expect(res.accepted.map((x) => x.uri)).toEqual([
      'file:///a.jpg',
      'file:///b.png',
      'file:///c.webp',
    ]);
    expect(res.rejectedCount).toBe(2);
    expect(res.firstError).toBe('仅支持 JPG、PNG 或 WebP 格式图片');
  });

  it('merges drafts without duplicates up to cap', () => {
    const existing: AlbumPhotoCandidate[] = [
      { uri: 'file:///1.jpg', bytes: 100, mimeType: 'image/jpeg' },
      { uri: 'file:///2.jpg', bytes: 100, mimeType: 'image/jpeg' },
    ];
    const incoming: AlbumPhotoCandidate[] = [
      { uri: 'file:///2.jpg', bytes: 100, mimeType: 'image/jpeg' },
      { uri: 'file:///3.png', bytes: 200, mimeType: 'image/png' },
      { uri: 'file:///4.webp', bytes: 300, mimeType: 'image/webp' },
    ];
    const merged = mergeAlbumPhotoDrafts(existing, incoming);
    expect(merged.map((x) => x.uri)).toEqual([
      'file:///1.jpg',
      'file:///2.jpg',
      'file:///3.png',
    ]);
  });

  it('promotes selected photo to index 0 while preserving remaining order', () => {
    const items = ['a', 'b', 'c'];
    expect(promoteAlbumPhotoToPrimary(items, 0)).toEqual(['a', 'b', 'c']);
    expect(promoteAlbumPhotoToPrimary(items, 2)).toEqual(['c', 'a', 'b']);
    expect(promoteAlbumPhotoToPrimary(items, 1)).toEqual(['b', 'a', 'c']);
    expect(promoteAlbumPhotoToPrimary(items, 5)).toEqual(['a', 'b', 'c']);
  });

  it('maps 1, 2, or 3 photos to front, half, full slots with metadata', () => {
    const one = mapAlbumPhotosToShots([
      { uri: 'file:///front.jpg', bytes: 1000, mimeType: 'image/jpeg' },
    ]);
    expect(one).toEqual({
      shots: { front: 'file:///front.jpg' },
      shotMeta: { front: { bytes: 1000, mimeType: 'image/jpeg' } },
      shotsCount: 1,
    });

    const three = mapAlbumPhotosToShots([
      { uri: 'file:///1.jpg', bytes: 100, mimeType: 'image/jpeg' },
      { uri: 'file:///2.png', bytes: 0, mimeType: 'image/png' },
      { uri: 'file:///3.webp', bytes: 300, mimeType: 'image/webp' },
    ]);
    expect(three.shots).toEqual({
      front: 'file:///1.jpg',
      half: 'file:///2.png',
      full: 'file:///3.webp',
    });
    expect(three.shotMeta).toEqual({
      front: { bytes: 100, mimeType: 'image/jpeg' },
      half: { mimeType: 'image/png' },
      full: { bytes: 300, mimeType: 'image/webp' },
    });
    expect(three.shotsCount).toBe(3);
  });

  it('generates sequential default names and builds StreamerIdentity safely', () => {
    expect(buildDefaultAlbumIdentityName('self', ['相册形象 1', '开播日常妆'])).toBe('相册形象 2');
    expect(buildDefaultAlbumIdentityName('virtual', ['虚拟分身 1', '虚拟分身 2'])).toBe('虚拟分身 3');

    const identity = buildAlbumImportedIdentity({
      id: 'id_album_1',
      kind: 'self',
      name: '   ',
      existingNames: ['相册形象 1'],
      photos: [
        { uri: 'file:///front.jpg', bytes: 2048, mimeType: 'image/jpeg' },
        { uri: 'file:///half.png', bytes: 4096, mimeType: 'image/png' },
      ],
    });

    expect(identity.id).toBe('id_album_1');
    expect(identity.kind).toBe('self');
    expect(identity.name).toBe('相册形象 2');
    expect(identity.shotsCount).toBe(2);
    expect(identity.has360).toBe(false);
    expect(identity.polishLabel).toBe(ALBUM_IMPORT_POLISH_LABEL);
    expect(identity.previewAsset).toBe('file:///front.jpg');
    expect(identity.sourceType).toBe('photo');
    expect(identity.isDemo).toBe(false);

    const clamped = buildAlbumImportedIdentity({
      id: 'id_album_2',
      kind: 'virtual',
      name: '0123456789ABCDEFGH',
      existingNames: [],
      photos: [{ uri: 'file:///v.jpg', bytes: 512, mimeType: 'image/jpeg' }],
    });
    expect(clamped.name).toBe('0123456789ABCDEF');

    expect(() =>
      buildAlbumImportedIdentity({
        id: 'empty',
        kind: 'self',
        name: '空',
        existingNames: [],
        photos: [],
      }),
    ).toThrow();
  });

  it('re-anchors persisted file URIs across sandbox UUID changes and blocks traversal', () => {
    const oldUri =
      'file:///var/mobile/Containers/Data/Application/OLD-UUID/Documents/starmiro-identities/id_album_1-front.jpg';
    const newDir =
      'file:///var/mobile/Containers/Data/Application/NEW-UUID/Documents/starmiro-identities/';

    expect(extractPersistedIdentityFileName(oldUri)).toBe('id_album_1-front.jpg');
    expect(reanchorPersistedIdentityUri(oldUri, newDir)).toBe(
      'file:///var/mobile/Containers/Data/Application/NEW-UUID/Documents/starmiro-identities/id_album_1-front.jpg',
    );

    expect(extractPersistedIdentityFileName('https://files.omnimux.ai/starmiro-identities/a.jpg')).toBeNull();
    expect(extractPersistedIdentityFileName('file:///var/starmiro-identities/../secret.jpg')).toBeNull();
    expect(extractPersistedIdentityFileName('file:///var/starmiro-identities/%2e%2e/secret.jpg')).toBeNull();
    expect(extractPersistedIdentityFileName('file:///var/starmiro-identities/sub/a.jpg')).toBeNull();
    expect(reanchorPersistedIdentityUri('https://files.omnimux.ai/a.jpg', newDir)).toBe(
      'https://files.omnimux.ai/a.jpg',
    );
  });
});
