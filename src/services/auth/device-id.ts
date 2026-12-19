import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const DEVICE_ID_KEY = 'starmiro_install_device_id_v1';
let memoryFallbackId: string | null = null;

/**
 * Returns a persistent anonymous random UUID generated per app install for
 * free onboarding benefit anti-abuse checks. Never reads IDFA or hardware IDs.
 */
export async function getOrCreateInstallDeviceId(): Promise<string> {
  if (memoryFallbackId) {
    return memoryFallbackId;
  }
  if (Platform.OS !== 'web') {
    try {
      const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY);
      if (existing && existing.length >= 16) {
        memoryFallbackId = existing;
        return existing;
      }
      const created = Crypto.randomUUID();
      await SecureStore.setItemAsync(DEVICE_ID_KEY, created);
      memoryFallbackId = created;
      return created;
    } catch {
      // Fall through to in-memory UUID below if SecureStore is unavailable.
    }
  } else if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const existing = window.localStorage.getItem(DEVICE_ID_KEY);
      if (existing && existing.length >= 16) {
        memoryFallbackId = existing;
        return existing;
      }
      const created = Crypto.randomUUID();
      window.localStorage.setItem(DEVICE_ID_KEY, created);
      memoryFallbackId = created;
      return created;
    } catch {
      // Ignore storage errors in restricted web contexts.
    }
  }
  memoryFallbackId = Crypto.randomUUID();
  return memoryFallbackId;
}
