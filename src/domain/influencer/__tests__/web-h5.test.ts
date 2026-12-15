import { afterEach, describe, expect, it } from 'bun:test';
import { getApiBaseUrl, getExploreSurface, getWebOrigin, normalizeOriginUrl } from '../../../config/env';
import { readWebStorage, removeWebStorage, writeWebStorage } from '../../../services/web/web-storage';
import { formatMediaSaveSuccessMessage } from '../media-save';
import { resolveMediaSlotSource } from '../remake-recipe';
import { resolveStylingPreviewSource } from '../styling';
import { resolveWorkCardMedia } from '../work-preview';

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

  it('returns app surface when running outside browser DOM', () => {
    expect(getExploreSurface()).toBe('app');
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
});
