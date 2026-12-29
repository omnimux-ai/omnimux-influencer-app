const sessionSeeds = new Map<string, string>();

export function createPublicStyleBrowseSeed(): string {
  return Math.random().toString(36).slice(2).padStart(12, '0');
}

/**
 * Returns a stable per-session browse seed per catalog slot so Home idle warmup
 * and initial screen mounts share the exact same TanStack Query key.
 */
export function getInitialPublicStyleBrowseSeed(slotKey: string): string {
  const existing = sessionSeeds.get(slotKey);
  if (existing) return existing;
  const created = createPublicStyleBrowseSeed();
  sessionSeeds.set(slotKey, created);
  return created;
}

export function resetInitialPublicStyleBrowseSeeds(): void {
  sessionSeeds.clear();
}
