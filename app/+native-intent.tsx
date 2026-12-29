import { getWeChatAppId, getWeChatUniversalLink } from '@/config/env';
import { isWeChatAuthCallbackUrl } from '@/domain/influencer/auth-gate';

export function redirectSystemPath({
  path,
  initial,
}: {
  path: string | null;
  initial: boolean;
}): string | null {
  if (
    isWeChatAuthCallbackUrl(path, {
      appId: getWeChatAppId(),
      universalLink: getWeChatUniversalLink(),
    })
  ) {
    return initial ? '/' : null;
  }
  return path;
}
