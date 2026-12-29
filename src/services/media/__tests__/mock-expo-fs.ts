export const MOCK_CACHE_DIR_URI = 'file:///tmp/starmiro-test-cache';

export const mockFsStore = new Map<string, Uint8Array>();
export const mockFsMtime = new Map<string, number>();

let defaultInfoOverride: { exists: boolean; size: number } | null = null;

export function setMockFsDefaultInfo(override: { exists: boolean; size: number } | null): void {
  defaultInfoOverride = override;
}

export function resetMockExpoFs(): void {
  mockFsStore.clear();
  mockFsMtime.clear();
  defaultInfoOverride = null;
}

export class MockDirectory {
  uri: string;

  constructor(...parts: (string | { uri: string })[]) {
    const segs = parts.map((p) => (typeof p === 'string' ? p : p.uri));
    this.uri = segs.join('/').replace(/\/+/g, '/').replace('file:/', 'file:///');
  }

  get exists(): boolean {
    const prefix = `${this.uri.replace(/\/$/, '')}/`;
    for (const k of mockFsStore.keys()) {
      if (k.startsWith(prefix)) return true;
    }
    return false;
  }

  create(): void {
    // no-op virtual directory
  }

  list(): MockFile[] {
    const prefix = `${this.uri.replace(/\/$/, '')}/`;
    const out: MockFile[] = [];
    for (const k of mockFsStore.keys()) {
      if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
        out.push(new MockFile(k));
      }
    }
    return out;
  }
}

export class MockFile {
  uri: string;
  name: string;

  constructor(first: string | { uri: string }, ...segments: string[]) {
    if (typeof first === 'string') {
      const normalized = first.startsWith('file://') ? first : `file://${first}`;
      this.uri =
        segments.length > 0
          ? `${normalized.replace(/\/$/, '')}/${segments.join('/')}`
          : normalized;
    } else {
      const base = first.uri.replace(/\/$/, '');
      this.uri = `${base}/${segments.join('/')}`;
    }
    const parts = this.uri.split('/');
    this.name = parts[parts.length - 1] ?? '';
  }

  get exists(): boolean {
    return mockFsStore.has(this.uri);
  }

  get size(): number {
    return mockFsStore.get(this.uri)?.byteLength ?? 0;
  }

  info() {
    const data = mockFsStore.get(this.uri);
    if (!data && defaultInfoOverride) {
      return {
        exists: defaultInfoOverride.exists,
        size: defaultInfoOverride.size,
        modificationTime: 0,
      };
    }
    return {
      exists: Boolean(data),
      size: data?.byteLength ?? 0,
      modificationTime: mockFsMtime.get(this.uri) ?? 0,
    };
  }

  create(): void {
    // no-op
  }

  async bytes(): Promise<Uint8Array> {
    return mockFsStore.get(this.uri) ?? new Uint8Array(0);
  }

  async write(data: Uint8Array): Promise<void> {
    mockFsStore.set(this.uri, new Uint8Array(data));
    mockFsMtime.set(this.uri, Date.now());
  }

  async move(destination: MockFile, options?: { overwrite?: boolean }): Promise<void> {
    const data = mockFsStore.get(this.uri);
    if (!data) {
      throw new Error(`File does not exist: ${this.uri}`);
    }
    if (!options?.overwrite && mockFsStore.has(destination.uri)) {
      throw new Error(`Destination already exists: ${destination.uri}`);
    }
    const mtime = mockFsMtime.get(this.uri) ?? Date.now();
    mockFsStore.set(destination.uri, data);
    mockFsMtime.set(destination.uri, mtime);
    mockFsStore.delete(this.uri);
    mockFsMtime.delete(this.uri);
    this.uri = destination.uri;
    this.name = destination.name;
  }

  delete(): void {
    mockFsStore.delete(this.uri);
    mockFsMtime.delete(this.uri);
  }
}

export function createMockExpoFsModule() {
  return {
    Directory: MockDirectory,
    File: MockFile,
    Paths: { cache: { uri: MOCK_CACHE_DIR_URI } },
  };
}
