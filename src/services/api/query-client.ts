import { QueryClient } from '@tanstack/react-query';
import { resetImagePrefetchState } from '@/services/media/image-prefetch-scheduler';
import { resetInitialPublicStyleBrowseSeeds } from './public-style-browse-seed';

export const appQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: 2 * 60_000,
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function clearAppQueryCache(): void {
  appQueryClient.clear();
  resetImagePrefetchState();
  resetInitialPublicStyleBrowseSeeds();
}
