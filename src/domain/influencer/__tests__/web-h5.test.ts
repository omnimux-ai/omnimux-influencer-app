import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import {
  getApiBaseUrl,
  getUpdateCheckUrl,
  getWeChatAppId,
  getWeChatUniversalLink,
  getWebOrigin,
  normalizeOriginUrl,
} from '../../../config/env';
import { gatewayApi } from '../../../services/api/gateway-client';
import {
  openWebUrl,
  readWebStorage,
  removeWebStorage,
  writeWebStorage,
} from '../../../services/web/web-storage';
import { formatMediaSaveSuccessMessage } from '../media-save';
import { resolveMediaSlotSource } from '../remake-recipe';
import { resolveStylingPreviewSource } from '../styling';
import { resolveWorkCardMedia } from '../work-preview';

function withMockWindow<T>(mockWindow: unknown, fn: () => T): T {
  const globalTarget = globalThis as { window?: unknown };
  const hadWindow = Object.prototype.hasOwnProperty.call(globalTarget, 'window');
  const previousWindow = globalTarget.window;
  if (mockWindow === undefined) {
    delete globalTarget.window;
  } else {
    globalTarget.window = mockWindow;
  }
  try {
    return fn();
  } finally {
    if (hadWindow) {
      globalTarget.window = previousWindow;
    } else {
      delete globalTarget.window;
    }
  }
}

describe('web H5 configuration and storage helpers', () => {
  const originalWebOrigin = process.env.EXPO_PUBLIC_WEB_ORIGIN;
  const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

  afterEach(() => {
    if (originalWebOrigin === undefined) {
      delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
    } else {
      process.env.EXPO_PUBLIC_WEB_ORIGIN = originalWebOrigin;
    }
    if (originalApiBaseUrl === undefined) {
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
    } else {
      process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
    }
  });

  it('defaults web origin to https://app.omnimux.ai and trims trailing slashes', () => {
    delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
    expect(getWebOrigin()).toBe('https://app.omnimux.ai');

    process.env.EXPO_PUBLIC_WEB_ORIGIN = '  https://app.omnimux.ai/// ';
    expect(getWebOrigin()).toBe('https://app.omnimux.ai');

    expect(normalizeOriginUrl('', 'https://omnimux.ai')).toBe('https://omnimux.ai');
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
    expect(getApiBaseUrl()).toBe('https://omnimux.ai');
  });

  it('validates WeChat app ID and enforces a trailing slash on universal links', () => {
    const prevAppId = process.env.EXPO_PUBLIC_WECHAT_APP_ID;
    const prevLink = process.env.EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK;
    try {
      delete process.env.EXPO_PUBLIC_WECHAT_APP_ID;
      delete process.env.EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK;
      delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
      expect(getWeChatAppId()).toBeNull();
      expect(getWeChatUniversalLink()).toBe('https://app.omnimux.ai/wechat/');

      process.env.EXPO_PUBLIC_WECHAT_APP_ID = 'invalid-id';
      expect(getWeChatAppId()).toBeNull();

      process.env.EXPO_PUBLIC_WECHAT_APP_ID = '  wx1234567890abcdef  ';
      expect(getWeChatAppId()).toBe('wx1234567890abcdef');

      process.env.EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK = 'https://shuangziyun.cn/wechat///';
      expect(getWeChatUniversalLink()).toBe('https://shuangziyun.cn/wechat/');
      process.env.EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK = 'http://insecure.example.com/wechat';
      expect(getWeChatUniversalLink()).toBe('https://app.omnimux.ai/wechat/');
      process.env.EXPO_PUBLIC_WECHAT_APP_ID = 'wx0123456789abcdef';
      expect(getWeChatAppId()).toBe('wx0123456789abcdef');
    } finally {
      if (prevAppId === undefined) delete process.env.EXPO_PUBLIC_WECHAT_APP_ID;
      else process.env.EXPO_PUBLIC_WECHAT_APP_ID = prevAppId;
      if (prevLink === undefined) delete process.env.EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK;
      else process.env.EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK = prevLink;
    }
  });

  it('uses the same app video catalog on native and H5 while checking H5 updates on its own origin', async () => {
    const requests: string[] = [];
    const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      requests.push(String(input));
      return Response.json({ success: true, data: { presets: [], community: [] } });
    });
    const target = globalThis as { document?: unknown };
    const originalDocument = Object.getOwnPropertyDescriptor(target, 'document');
    const originalUpdateUrl = process.env.EXPO_PUBLIC_UPDATE_CHECK_URL;
    try {
      delete process.env.EXPO_PUBLIC_UPDATE_CHECK_URL;
      await withMockWindow(undefined, () => gatewayApi.fetchExplore(null));
      target.document = {};
      const origin = 'https://preview.example.com';
      await withMockWindow({ location: { origin } }, () => {
        expect(getUpdateCheckUrl()).toBe(`${origin}/version.json`);
        return gatewayApi.fetchExplore(null);
      });
      const expected = `${getApiBaseUrl()}/api/influencer/explore?surface=app`;
      expect(requests).toEqual([expected, expected]);
    } finally {
      fetch.mockRestore();
      if (originalDocument) Object.defineProperty(target, 'document', originalDocument);
      else delete target.document;
      if (originalUpdateUrl !== undefined) process.env.EXPO_PUBLIC_UPDATE_CHECK_URL = originalUpdateUrl;
    }
  });

  it('persists and clears values via memory fallback when localStorage is absent', () => {
    const key = `test_key_${Date.now()}`;
    expect(readWebStorage(key)).toBeNull();
    writeWebStorage(key, 'token_123');
    expect(readWebStorage(key)).toBe('token_123');
    removeWebStorage(key);
    expect(readWebStorage(key)).toBeNull();
  });

  it('formats platform-accurate media save success messages without middle dots', () => {
    expect(
      formatMediaSaveSuccessMessage({ label: '成片视频' }, 'photo_library'),
    ).toBe('已将成片视频保存至系统相册');
    expect(
      formatMediaSaveSuccessMessage({ label: '成片视频' }, 'download'),
    ).toBe('已开始下载成片视频');
    expect(
      formatMediaSaveSuccessMessage({ label: '封面图', isFallbackCover: true }, 'opened_tab'),
    ).toBe('已在新标签页打开封面图，长按或点击下载即可保存');
  });

  it('resolves Web unwrapped /assets/ URLs cleanly across work cards, slots, and styling previews', () => {
    const assetPath = '/assets/starmiro/look_home_knit.webp';
    expect(resolveWorkCardMedia({ kind: 'video', image_uri: assetPath }).posterSource).toBe(assetPath);
    expect(resolveMediaSlotSource({ imageSource: assetPath })).toEqual({
      kind: 'image',
      source: assetPath,
      key: `img:${assetPath}`,
      isRemote: false,
    });
    expect(resolveStylingPreviewSource(assetPath, 'https://omnimux.ai')).toBe(assetPath);
    expect(resolveStylingPreviewSource('/api/reference-templates/a.webp', 'https://omnimux.ai')).toBe(
      'https://omnimux.ai/api/reference-templates/a.webp',
    );
  });

  it('opens a new tab without noopener features and detaches popup.opener cleanly', () => {
    const calls: { url: string; target?: string; features?: string }[] = [];
    const mockWin: { open?: (url: string, target?: string, features?: string) => { opener: unknown } | null } = {};
    const popupHandle: { opener: unknown } = { opener: mockWin };

    mockWin.open = (url, target, features) => {
      calls.push({ url, target, features });
      // HTML spec: window.open with `noopener` always returns null even when a tab opens.
      if (features?.includes('noopener')) {
        return null;
      }
      return popupHandle;
    };

    const opened = withMockWindow(mockWin, () => openWebUrl('https://omnimux.ai/cli/login'));
    expect(opened).toBe(true);
    expect(calls).toEqual([{ url: 'https://omnimux.ai/cli/login', target: '_blank', features: undefined }]);
    expect(popupHandle.opener).toBeNull();
  });

  it('returns false when window is missing, popup is blocked, or window.open throws', () => {
    expect(withMockWindow(undefined, () => openWebUrl('https://omnimux.ai/cli/login'))).toBe(false);
    expect(withMockWindow({ open: () => null }, () => openWebUrl('https://omnimux.ai/cli/login'))).toBe(false);
    expect(
      withMockWindow(
        {
          open: () => {
            throw new Error('blocked');
          },
        },
        () => openWebUrl('https://omnimux.ai/cli/login'),
      ),
    ).toBe(false);
  });

  it('still returns true if setting popup.opener throws after opening', () => {
    const popupHandle = Object.defineProperty({}, 'opener', {
      set() {
        throw new Error('read-only opener proxy');
      },
      configurable: true,
    });
    const opened = withMockWindow(
      { open: () => popupHandle },
      () => openWebUrl('https://omnimux.ai/wallet'),
    );
    expect(opened).toBe(true);
  });
});
