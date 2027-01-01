const memoryStorage = new Map<string, string>();

function getLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Private mode or restricted iframe access.
  }
  return null;
}

export function readWebStorage(key: string): string | null {
  const storage = getLocalStorage();
  if (storage) {
    try {
      const value = storage.getItem(key);
      if (value !== null) {
        return value;
      }
    } catch {
      // Fall back to in-memory storage.
    }
  }
  return memoryStorage.get(key) ?? null;
}

// The return value distinguishes durable storage from a session-only copy.
export function writeWebStorage(key: string, value: string): boolean {
  memoryStorage.set(key, value);
  const storage = getLocalStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeWebStorage(key: string): void {
  memoryStorage.delete(key);
  const storage = getLocalStorage();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // Ignore cleanup failures.
  }
}

export function openWebUrl(url: string): boolean {
  if (typeof window === 'undefined' || typeof window.open !== 'function') {
    return false;
  }
  try {
    const popup = window.open(url, '_blank');
    if (!popup) {
      return false;
    }
    try {
      popup.opener = null;
    } catch {
      // Cross-origin or read-only opener proxy; tab is already opened.
    }
    return true;
  } catch {
    return false;
  }
}
