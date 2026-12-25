import { File } from 'expo-file-system';
import { Platform } from 'react-native';

/**
 * Checks whether a local media reference still exists on device so cloud-archived
 * assets can silently self-heal when a local copy survives.
 */
export function checkLocalUriExists(uri?: string | number | null): boolean {
  if (typeof uri === 'number') {
    return true;
  }
  if (typeof uri !== 'string') {
    return false;
  }
  const trimmed = uri.trim();
  if (!trimmed || trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('mock://')) {
    return false;
  }
  if (Platform.OS === 'web') {
    return trimmed.startsWith('blob:') || trimmed.startsWith('data:');
  }
  if (!trimmed.startsWith('file://')) {
    return false;
  }
  try {
    return new File(trimmed).exists;
  } catch {
    return false;
  }
}
