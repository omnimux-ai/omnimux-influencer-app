import { Platform } from 'react-native';
import {
  resolveNetworkPrefetchMode,
  type NetworkPrefetchMode,
} from '@/domain/influencer/image-prefetch-policy';
import { StarmiroVideoNormalizer } from '../../../modules/starmiro-video-normalizer';

/**
 * Returns whether automatic background heavy media downloads (such as full
 * generated videos) are allowed on the current connection.
 * Uses Apple Network.framework (`NWPathMonitor`) on iOS via the existing local
 * native module without adding external dependencies.
 */
export function canAutoDownloadHeavyWorkVideo(): boolean {
  if (Platform.OS === 'web') {
    return false;
  }
  const status = StarmiroVideoNormalizer.getNetworkCostStatus();
  if (!status) {
    // Safe fallback on runtimes without the native module (e.g., Android/Expo Go).
    return true;
  }
  if (!status.isSatisfied) {
    return false;
  }
  return !status.isExpensive && !status.isConstrained;
}

/**
 * Returns the network tier for remote image prefetching across native and Web runtimes.
 */
export function getPrefetchNetworkMode(): NetworkPrefetchMode {
  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return 'offline';
    }
    return 'unrestricted';
  }
  return resolveNetworkPrefetchMode(StarmiroVideoNormalizer.getNetworkCostStatus());
}
