export type LoginGateReason = 'generate' | 'session_expired' | 'account';

export interface LoginGateCopy {
  title: string;
  cardDesc: string;
}

export function requiresLoginForAction(state: {
  dataMode: 'mock' | 'live';
  isGuest: boolean;
  token: string | null;
}): boolean {
  return state.isGuest || (state.dataMode === 'live' && !state.token);
}

/**
 * Matches HTTP 401 only so 403 permission-denied errors on a valid session do not trigger a sign-out loop.
 */
export function isSessionExpiredError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    (err as { status?: unknown }).status === 401
  );
}

export function classifyDeviceBrowserResult(
  result: { type?: string } | null | undefined,
  platformOS: string,
): 'opened_async' | 'closed' | 'locked' {
  if (result?.type === 'locked') {
    return 'locked';
  }
  if (
    result?.type === 'opened' ||
    (platformOS === 'android' && result?.type !== 'cancel' && result?.type !== 'dismiss')
  ) {
    return 'opened_async';
  }
  return 'closed';
}

export function resolveLoginGateCopy(reason: LoginGateReason): LoginGateCopy {
  if (reason === 'session_expired') {
    return {
      title: '重新登录',
      cardDesc: '登录状态已过期，重新登录后将返回当前页面并刷新余额，当前表单内容会保留。',
    };
  }
  if (reason === 'account') {
    return {
      title: '登录星镜拍',
      cardDesc: '登录后将返回当前页面，并刷新星钻余额、云端形象与作品。',
    };
  }
  return {
    title: '登录星镜拍',
    cardDesc: '已保留当前表单与素材，登录后将刷新星钻余额，再次点击即可确认生成。',
  };
}
