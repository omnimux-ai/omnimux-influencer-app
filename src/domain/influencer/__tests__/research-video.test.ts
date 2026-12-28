import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import {
  applySelectedExtractedVariant,
  buildSafeVideoUploadFileName,
  classifyExtractUrl,
  extractUrlFromShareText,
  formatResearchGatewayError,
  formatVariantLabel,
  isRemakeCompatibleVideoCodec,
  isResearchMediaExpired,
  normalizeGatewayResearchVideo,
  normalizeResearchVideoCodec,
  resolveGatewayMediaUrl,
  validateExtractedVideoForRemake,
} from '../research-video';
import type { ExtractedVideoInfo } from '../types';

describe('research video extraction domain', () => {
  it('extracts clean HTTP(S) URLs from Chinese share copy and rejects embedded credentials', () => {
    expect(
      extractUrlFromShareText(
        '8.92 复制打开抖音，看看【某某的作品】https://v.douyin.com/iRNBxyz/复制此链接，打开Dou音搜索',
      ),
    ).toBe('https://v.douyin.com/iRNBxyz/');

    expect(
      extractUrlFromShareText('微信视频号分享：(https://weixin.qq.com/sph/APtsHSVBEW)。'),
    ).toBe('https://weixin.qq.com/sph/APtsHSVBEW');

    expect(extractUrlFromShareText('https://en.wikipedia.org/wiki/Foo_(bar)')).toBe(
      'https://en.wikipedia.org/wiki/Foo_(bar)',
    );

    expect(extractUrlFromShareText('https://user:pass@v.douyin.com/abc123/')).toBeNull();
    expect(extractUrlFromShareText(`https://v.douyin.com/${'a'.repeat(2050)}`)).toBeNull();
  });

  it('classifies all 8 supported research platforms and direct MP4/MOV links accurately', () => {
    expect(classifyExtractUrl('https://v.douyin.com/e3x2fjE/')).toMatchObject({
      ok: true,
      kind: 'platform',
      platform: 'douyin',
      label: '抖音',
      url: 'https://v.douyin.com/e3x2fjE/',
    });
    expect(
      classifyExtractUrl('https://www.iesdouyin.com/share/video/6894784055775071503/'),
    ).toMatchObject({
      ok: true,
      platform: 'douyin',
      url: 'https://www.douyin.com/video/6894784055775071503',
    });
    expect(
      classifyExtractUrl('https://www.douyin.com/discover?modal_id=7717150431624957210'),
    ).toMatchObject({
      ok: true,
      platform: 'douyin',
      url: 'https://www.douyin.com/video/7717150431624957210',
    });

    expect(classifyExtractUrl('https://weixin.qq.com/sph/APtsHSVBEW')).toMatchObject({
      ok: true,
      platform: 'wechat_channels',
      label: '视频号',
      url: 'https://weixin.qq.com/sph/APtsHSVBEW',
    });
    expect(classifyExtractUrl('https://weixin.qq.com/sph/A3nyeayCoX')).toMatchObject({
      ok: true,
      platform: 'wechat_channels',
      label: '视频号',
      url: 'https://weixin.qq.com/sph/A3nyeayCoX',
    });
    expect(classifyExtractUrl('https://channels.weixin.qq.com/home')).toMatchObject({
      ok: false,
      code: 'invalid_url',
    });

    expect(
      classifyExtractUrl(
        'https://www.xiaohongshu.com/explore/69d8d0550000000022026c11?xsec_token=AB12_cd-34=&foo=bar',
      ),
    ).toMatchObject({
      ok: true,
      platform: 'xiaohongshu',
      label: '小红书',
      url: 'https://www.xiaohongshu.com/explore/69d8d0550000000022026c11?xsec_token=AB12_cd-34%3D',
    });
    expect(classifyExtractUrl('http://xhslink.cn/abc123')).toMatchObject({
      ok: true,
      platform: 'xiaohongshu',
      url: 'https://xhslink.cn/abc123',
    });

    expect(classifyExtractUrl('https://www.kuaishou.com/short-video/3xhpk3xcf6e4iac')).toMatchObject({
      ok: true,
      platform: 'kuaishou',
      label: '快手',
      url: 'https://www.kuaishou.com/short-video/3xhpk3xcf6e4iac',
    });
    expect(classifyExtractUrl('https://v.kuaishou.com/demo123')).toMatchObject({
      ok: true,
      platform: 'kuaishou',
    });

    expect(
      classifyExtractUrl('https://www.tiktok.com/@tiktok/video/7350810998023949599'),
    ).toMatchObject({
      ok: true,
      platform: 'tiktok',
      label: 'TikTok',
      url: 'https://www.tiktok.com/@tiktok/video/7350810998023949599',
    });
    expect(classifyExtractUrl('https://vm.tiktok.com/ZM6abc123/')).toMatchObject({
      ok: true,
      platform: 'tiktok',
    });
    expect(
      classifyExtractUrl('https://www.tiktok.com/@creator/photo/7350810998023949599'),
    ).toMatchObject({
      ok: false,
      code: 'photo_post',
    });

    expect(classifyExtractUrl('https://www.bilibili.com/video/BV1M1421t7hT?p=2&spm=1')).toMatchObject(
      {
        ok: true,
        platform: 'bilibili',
        label: 'B站',
        url: 'https://www.bilibili.com/video/BV1M1421t7hT?p=2',
      },
    );
    expect(classifyExtractUrl('https://b23.tv/abc123')).toMatchObject({
      ok: true,
      platform: 'bilibili',
    });
    expect(classifyExtractUrl('https://www.bilibili.com/video/BV1M1421t7hT?p=0')).toMatchObject({
      ok: false,
      code: 'invalid_url',
    });

    expect(classifyExtractUrl('https://www.instagram.com/reel/DgvENhohMuK/')).toMatchObject({
      ok: true,
      platform: 'instagram',
      label: 'Instagram',
      url: 'https://www.instagram.com/reel/DgvENhohMuK/',
    });
    expect(classifyExtractUrl('https://instagr.am/p/DgvENhohMuK/')).toMatchObject({
      ok: true,
      platform: 'instagram',
    });

    expect(classifyExtractUrl('https://x.com/i/status/2132239928612499827')).toMatchObject({
      ok: true,
      platform: 'x',
      label: 'X',
      url: 'https://x.com/i/status/2132239928612499827',
    });
    expect(classifyExtractUrl('https://twitter.com/user/status/2132239928612499827')).toMatchObject({
      ok: true,
      platform: 'x',
    });

    expect(classifyExtractUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toMatchObject({
      ok: false,
      code: 'unsupported_platform',
    });
    expect(classifyExtractUrl('https://cdn.example.com/clip.MOV?token=1')).toMatchObject({
      ok: true,
      kind: 'direct',
      platform: 'direct',
      label: '直链',
      container: 'mov',
    });
  });

  it('validates same-origin /api/research/v1/media paths strictly', () => {
    expect(
      resolveGatewayMediaUrl('/api/research/v1/media?p=douyin&t=video&s=sig', 'https://omnimux.ai'),
    ).toBe('https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=sig');

    expect(
      resolveGatewayMediaUrl('https://evil.example.com/api/research/v1/media?s=sig', 'https://omnimux.ai'),
    ).toBeNull();
    expect(resolveGatewayMediaUrl('/api/v1/files/123', 'https://omnimux.ai')).toBeNull();
    expect(
      resolveGatewayMediaUrl('https://user:pass@omnimux.ai/api/research/v1/media', 'https://omnimux.ai'),
    ).toBeNull();
  });

  it('normalizes multi-variant and minimal gateway payloads safely', () => {
    const normalized = normalizeGatewayResearchVideo(
      {
        platform: 'wechat_channels',
        id: 'feed-1',
        url: 'https://weixin.qq.com/sph/APtsHSVBEW',
        title: '视频号穿搭分享',
        duration_sec: 13,
        cover_url: '/api/research/v1/media?p=wechat_channels&t=image&s=c',
        selected_quality: 'xwt1080',
        stream_url: '/api/research/v1/media?p=wechat_channels&t=video&s=1080',
        download_url: '/api/research/v1/media?p=wechat_channels&t=video&s=1080&dl=1',
        expires_at: '2026-12-14T11:00:00Z',
        variants: [
          {
            spec: 'xwt1080',
            width: 1080,
            height: 1920,
            codec: 'h264',
            stream_url: '/api/research/v1/media?p=wechat_channels&t=video&s=1080',
            download_url: '/api/research/v1/media?p=wechat_channels&t=video&s=1080&dl=1',
          },
          {
            spec: 'default',
            width: 720,
            height: 1280,
            stream_url: '/api/research/v1/media?p=wechat_channels&t=video&s=def',
            download_url: '/api/research/v1/media?p=wechat_channels&t=video&s=def&dl=1',
          },
        ],
        warnings: [],
        cost_usd: 0.014286,
        import_id: 'rvi_0123456789abcdef0123456789abcdef',
      },
      'https://omnimux.ai',
      'https://weixin.qq.com/sph/APtsHSVBEW',
      42,
    );

    expect(normalized.platform).toBe('视频号');
    expect(normalized.platformKey).toBe('wechat_channels');
    expect(normalized.variants).toHaveLength(2);
    expect(normalized.streamUrl).toBe('https://omnimux.ai/api/research/v1/media?p=wechat_channels&t=video&s=1080');
    expect(normalized.coverUrl).toBe('https://omnimux.ai/api/research/v1/media?p=wechat_channels&t=image&s=c');
    expect(normalized.importId).toBe('rvi_0123456789abcdef0123456789abcdef');

    const minimal = normalizeGatewayResearchVideo(
      {
        platform: 'douyin',
        id: 'dy-1',
        url: 'https://www.douyin.com/video/6894784055775071503',
        cover_url: null,
        duration_sec: null,
        stream_url: '/api/research/v1/media?p=douyin&t=video&s=dy',
        download_url: '/api/research/v1/media?p=douyin&t=video&s=dy&dl=1',
      },
      'https://omnimux.ai',
      'https://v.douyin.com/e3x2fjE/',
      99,
    );
    expect(minimal.durationSec).toBeNull();
    expect(minimal.coverUrl).toBeUndefined();
    expect(minimal.variants).toHaveLength(1);
    expect(minimal.selectedQuality).toBe('default');
    expect(minimal.importId).toBeUndefined();

    expect(() =>
      normalizeGatewayResearchVideo(
        {
          platform: 'douyin',
          id: 'bad',
          url: 'https://www.douyin.com/video/1',
          stream_url: 'https://evil.example.com/video.mp4',
        },
        'https://omnimux.ai',
        'https://v.douyin.com/e3x2fjE/',
        99,
      ),
    ).toThrow();
  });

  it('checks expiry margins, upload filenames, variant labels, remake limits, and gateway errors', () => {
    const baseMs = Date.parse('2026-12-14T10:00:00Z');
    expect(isResearchMediaExpired('2026-12-14T10:00:10Z', baseMs, 15_000)).toBe(true);
    expect(isResearchMediaExpired('2026-12-14T10:05:00Z', baseMs, 15_000)).toBe(false);
    expect(isResearchMediaExpired(undefined, baseMs)).toBe(false);

    expect(formatVariantLabel({ spec: 'default' })).toBe('默认');
    expect(formatVariantLabel({ spec: 'xwt', width: 1080, height: 1920 })).toBe('1080p');
    expect(formatVariantLabel({ spec: 'xwt', width: 720, height: 1280 })).toBe('720p');

    const safeName = buildSafeVideoUploadFileName('中文 标题!@# 2026', 'mp4', 'wechat_channels');
    expect(safeName.endsWith('.mp4')).toBe(true);
    expect(/^[a-z0-9._-]+$/.test(safeName)).toBe(true);

    const makeVideo = (over: Partial<ExtractedVideoInfo>): ExtractedVideoInfo => ({
      id: 'v1',
      url: 'https://v.douyin.com/abc/',
      canonicalUrl: 'https://www.douyin.com/video/123',
      platformKey: 'douyin',
      platform: '抖音',
      title: '测试视频',
      durationSec: 12,
      width: 720,
      height: 1280,
      coverAsset: 1,
      streamUrl: 'https://omnimux.ai/api/research/v1/media?s=1',
      downloadUrl: 'https://omnimux.ai/api/research/v1/media?s=1&dl=1',
      expiresAt: '2026-12-14T10:10:00Z',
      selectedQuality: '720p',
      variants: [],
      warnings: [],
      savedToAlbum: false,
      isMock: false,
      ...over,
    });

    expect(validateExtractedVideoForRemake(makeVideo({ durationSec: 3 }), 'live', baseMs).ok).toBe(false);
    expect(validateExtractedVideoForRemake(makeVideo({ durationSec: 45 }), 'live', baseMs).ok).toBe(false);
    expect(validateExtractedVideoForRemake(makeVideo({ durationSec: 45 }), 'mock', baseMs)).toMatchObject({
      ok: true,
      effectiveDurationSec: 30,
      needsTrimNotice: true,
    });
    expect(
      validateExtractedVideoForRemake(
        makeVideo({ expiresAt: '2026-12-14T09:59:00Z' }),
        'live',
        baseMs,
      ).ok,
    ).toBe(false);
    expect(
      validateExtractedVideoForRemake(
        makeVideo({
          expiresAt: '2026-12-14T09:59:00Z',
          cachedLocalUris: { '720p': 'file:///tmp/cached.mp4' },
        }),
        'live',
        baseMs,
      ).ok,
    ).toBe(true);
    expect(
      validateExtractedVideoForRemake(makeVideo({ width: 360, height: 640 }), 'live', baseMs).ok,
    ).toBe(false);

    expect(
      formatResearchGatewayError({
        status: 400,
        code: 'invalid_request',
        message: 'only Instagram video or Reel posts are supported; image posts cannot be extracted as MP4',
      }),
    ).toContain('仅支持视频内容');
    const dashError = formatResearchGatewayError({
      status: 502,
      code: 'upstream_unavailable',
      message: 'Bilibili returned DASH-only separated streams without a progressive MP4 stream',
    });
    expect(dashError).toContain('MP4');
    expect(dashError).not.toMatch(/B站|抖音|小红书|TikTok/);
    expect(formatResearchGatewayError({ status: 402, code: 'insufficient_balance' })).toContain('余额不足');
    expect(formatResearchGatewayError({ status: 429, code: 'rate_limited', retryAfterSec: 12 })).toContain('12 秒');
    expect(formatResearchGatewayError({ status: 403 })).toContain('重新登录');
  });

  it('keeps slide-up routes out of native fullScreenModal and renders global auth/paywall sheets as overlays above them', async () => {
    const bunFile = (globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }).Bun.file;
    const readRepoFile = (relPath: string) =>
      bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
    const [layoutSrc, paywallSrc, authLoginSrc, sheetSrc, toastSrc] = await Promise.all([
      readRepoFile('app/_layout.tsx'),
      readRepoFile('src/components/ui/PaywallModal.tsx'),
      readRepoFile('src/components/ui/AuthLoginSheet.tsx'),
      readRepoFile('src/components/ui/BottomSheetModal.tsx'),
      readRepoFile('src/components/ui/ToastHost.tsx'),
    ]);

    expect(layoutSrc).not.toContain('fullScreenModal');
    expect(layoutSrc).not.toContain('name="extract"');
    expect(layoutSrc).toContain('name="remake"');
    expect(layoutSrc).toContain('name="identity-studio"');
    expect(layoutSrc).not.toContain('name="multiview-modeling"');
    expect(layoutSrc).toContain("animation: 'slide_from_bottom'");

    const stackIdx = layoutSrc.indexOf('</Stack>');
    const authIdx = layoutSrc.indexOf('<GlobalAuthAndPaywallModals />');
    const toastIdx = layoutSrc.indexOf('<ToastHost />');
    expect(stackIdx).toBeGreaterThan(-1);
    expect(authIdx).toBeGreaterThan(stackIdx);
    expect(toastIdx).toBeGreaterThan(authIdx);

    expect(paywallSrc).toContain('<AuthLoginSheet />');
    expect(paywallSrc.match(/presentation="overlay"/g) ?? []).toHaveLength(1);
    expect(authLoginSrc.match(/presentation="overlay"/g) ?? []).toHaveLength(1);
    expect(sheetSrc).toContain("presentation?: 'modal' | 'overlay'");
    expect(sheetSrc).toContain('Keyboard.dismiss()');
    expect(toastSrc).toContain('zIndex: 999');
  });

  it('enforces neutral in-place link import with authorization consent and no standalone downloader', async () => {
    const bunFile = (globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }).Bun.file;
    const readRepoFile = (relPath: string) =>
      bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
    const [homeSrc, layoutSrc, remakeSrc, pickerSrc] = await Promise.all([
      readRepoFile('app/index.tsx'),
      readRepoFile('app/_layout.tsx'),
      readRepoFile('app/remake.tsx'),
      readRepoFile('src/components/remake/RecentProjectPickerSheet.tsx'),
    ]);

    expect(homeSrc).not.toContain('视频提取');
    expect(homeSrc).not.toContain('/extract');
    expect(layoutSrc).not.toContain('extract_link');
    expect(pickerSrc).toContain("t('workImport.linkPlaceholder')");
    expect(ZH_CN_MESSAGES['workImport.linkPlaceholder']).toBe('支持链接导入');
    expect(EN_MESSAGES['workImport.linkPlaceholder']).toBeTruthy();
    expect(EN_MESSAGES['workImport.linkPlaceholder']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(pickerSrc).toContain("t('workImport.rightsLabel')");
    expect(ZH_CN_MESSAGES['workImport.rightsLabel']).toBe(
      '我已获得使用该链接内容的必要授权，且依法有权对其进行使用。',
    );
    expect(EN_MESSAGES['workImport.rightsLabel']).toBeTruthy();
    expect(EN_MESSAGES['workImport.rightsLabel']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(pickerSrc).toContain('accessibilityRole="checkbox"');
    expect(remakeSrc).not.toContain('linkImportOpen');
    expect(remakeSrc).toContain('onImportLink={importReferenceLinkToRemake}');
    expect(remakeSrc).not.toContain('/extract');
    for (const src of [homeSrc, layoutSrc, remakeSrc, pickerSrc]) {
      expect(src).not.toMatch(/无水印|视频提取|链接提取|抖音|小红书|视频号|TikTok|B站|快手/);
    }
  });

  it('normalizes codecs, prefers compatible H.264/H.265 variants, and rejects incompatible-only streams early', () => {
    expect(normalizeResearchVideoCodec('avc1')).toBe('h264');
    expect(normalizeResearchVideoCodec('bytevc1')).toBe('h265');
    expect(normalizeResearchVideoCodec('HEVC')).toBe('h265');
    expect(normalizeResearchVideoCodec('bytevc2')).toBe('bytevc2');
    expect(normalizeResearchVideoCodec('bvc2')).toBe('bytevc2');
    expect(normalizeResearchVideoCodec('h266')).toBe('vvc');
    expect(normalizeResearchVideoCodec('av01')).toBe('av1');

    expect(isRemakeCompatibleVideoCodec('h264')).toBe(true);
    expect(isRemakeCompatibleVideoCodec('avc1')).toBe(true);
    expect(isRemakeCompatibleVideoCodec('h265')).toBe(true);
    expect(isRemakeCompatibleVideoCodec('hevc')).toBe(true);
    expect(isRemakeCompatibleVideoCodec('bytevc1')).toBe(true);
    expect(isRemakeCompatibleVideoCodec(undefined)).toBe(true);

    expect(isRemakeCompatibleVideoCodec('bytevc2')).toBe(false);
    expect(isRemakeCompatibleVideoCodec('bvc2')).toBe(false);
    expect(isRemakeCompatibleVideoCodec('vvc')).toBe(false);
    expect(isRemakeCompatibleVideoCodec('h266')).toBe(false);
    expect(isRemakeCompatibleVideoCodec('av1')).toBe(false);
    expect(isRemakeCompatibleVideoCodec('av01')).toBe(false);
    expect(isRemakeCompatibleVideoCodec('vp9')).toBe(false);

    // Switches from 1080p bytevc2 to 1080p h265 over 720p h264
    const switchedToH265 = normalizeGatewayResearchVideo(
      {
        platform: 'douyin',
        id: 'dy-bvc2',
        url: 'https://www.douyin.com/video/7716485026397830130',
        selected_quality: 'adapt_1080_bvc2',
        codec: 'bytevc2',
        width: 1080,
        height: 1920,
        variants: [
          {
            spec: 'adapt_1080_bvc2',
            width: 1080,
            height: 1920,
            codec: 'bytevc2',
            bitrate_kbps: 2000,
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=bvc2',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=bvc2&dl=1',
          },
          {
            spec: 'normal_720_0',
            width: 720,
            height: 1280,
            codec: 'h264',
            bitrate_kbps: 1200,
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=720',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=720&dl=1',
          },
          {
            spec: 'normal_1080_1',
            width: 1080,
            height: 1920,
            codec: 'h265',
            bitrate_kbps: 1600,
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=1080h265',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=1080h265&dl=1',
          },
        ],
      },
      'https://omnimux.ai',
      'https://www.douyin.com/video/7716485026397830130',
      1,
    );
    expect(switchedToH265.selectedQuality).toBe('normal_1080_1');
    expect(switchedToH265.codec).toBe('h265');
    expect(switchedToH265.width).toBe(1080);
    expect(switchedToH265.height).toBe(1920);
    expect(switchedToH265.streamUrl).toBe('https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=1080h265');
    expect(switchedToH265.downloadUrl).toBe('https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=1080h265&dl=1');

    // Switches to default (codec undefined) without leaking top-level incompatible codec
    const switchedToDefault = normalizeGatewayResearchVideo(
      {
        platform: 'douyin',
        id: 'dy-av1-top',
        url: 'https://www.douyin.com/video/7716485026397830131',
        selected_quality: '1080p_av1',
        codec: 'av1',
        width: 1080,
        height: 1920,
        variants: [
          {
            spec: '1080p_av1',
            width: 1080,
            height: 1920,
            codec: 'av1',
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=av1',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=av1&dl=1',
          },
          {
            spec: 'default',
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=def',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=def&dl=1',
          },
        ],
      },
      'https://omnimux.ai',
      'https://www.douyin.com/video/7716485026397830131',
      1,
    );
    expect(switchedToDefault.selectedQuality).toBe('default');
    expect(switchedToDefault.codec).toBeUndefined();
    expect(switchedToDefault.width).toBeUndefined();
    expect(switchedToDefault.height).toBeUndefined();
    expect(switchedToDefault.streamUrl).toBe('https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=def');

    // Excludes initialVariant when its own codec is omitted but top-level dto.codec is incompatible
    const omittedVariantCodec = normalizeGatewayResearchVideo(
      {
        platform: 'douyin',
        id: 'dy-omitted-var-codec',
        url: 'https://www.douyin.com/video/7716485026397830133',
        selected_quality: 'adapt_1080',
        codec: 'bytevc2',
        width: 1080,
        height: 1920,
        variants: [
          {
            spec: 'adapt_1080',
            width: 1080,
            height: 1920,
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=1080bvc2',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=1080bvc2&dl=1',
          },
          {
            spec: 'normal_720',
            width: 720,
            height: 1280,
            codec: 'h264',
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=720h264',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=720h264&dl=1',
          },
        ],
      },
      'https://omnimux.ai',
      'https://www.douyin.com/video/7716485026397830133',
      1,
    );
    expect(omittedVariantCodec.selectedQuality).toBe('normal_720');
    expect(omittedVariantCodec.codec).toBe('h264');
    expect(omittedVariantCodec.width).toBe(720);
    expect(omittedVariantCodec.height).toBe(1280);

    // Equal-resolution tie-breaker prefers h264 over h265 when switching away from bytevc2
    const tieBreakH264 = normalizeGatewayResearchVideo(
      {
        platform: 'douyin',
        id: 'dy-tiebreak',
        url: 'https://www.douyin.com/video/7716485026397830134',
        selected_quality: '1080p_bvc2',
        codec: 'bytevc2',
        variants: [
          {
            spec: '1080p_bvc2',
            width: 1080,
            height: 1920,
            codec: 'bytevc2',
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=bvc2',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=bvc2&dl=1',
          },
          {
            spec: '1080p_h265',
            width: 1080,
            height: 1920,
            codec: 'h265',
            bitrate_kbps: 2400,
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=h265',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=h265&dl=1',
          },
          {
            spec: '1080p_h264',
            width: 1080,
            height: 1920,
            codec: 'h264',
            bitrate_kbps: 1800,
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=h264',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=h264&dl=1',
          },
        ],
      },
      'https://omnimux.ai',
      'https://www.douyin.com/video/7716485026397830134',
      1,
    );
    expect(tieBreakH264.selectedQuality).toBe('1080p_h264');
    expect(tieBreakH264.codec).toBe('h264');

    // Retains incompatible codec when no compatible variant exists, and validateExtractedVideoForRemake rejects early
    const incompatibleOnly = normalizeGatewayResearchVideo(
      {
        platform: 'douyin',
        id: 'dy-only-bvc2',
        url: 'https://www.douyin.com/video/7716485026397830132',
        selected_quality: '1080p_bvc2',
        codec: 'bytevc2',
        width: 1080,
        height: 1920,
        stream_url: '/api/research/v1/media?p=douyin&t=video&s=bvc2only',
        download_url: '/api/research/v1/media?p=douyin&t=video&s=bvc2only&dl=1',
      },
      'https://omnimux.ai',
      'https://www.douyin.com/video/7716485026397830132',
      1,
    );
    expect(incompatibleOnly.codec).toBe('bytevc2');

    for (const badCodec of ['bytevc2', 'vvc', 'av1'] as const) {
      const outcome = validateExtractedVideoForRemake(
        {
          ...incompatibleOnly,
          codec: badCodec,
          durationSec: 10,
          expiresAt: undefined,
        },
        'live',
      );
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.reason).toContain('H.264');
        expect(outcome.reason).toContain('H.265');
        expect(outcome.reason).not.toContain('·');
        expect(outcome.reason).not.toMatch(/抖音|小红书|视频号|TikTok|B站|快手/);
      }
    }

    for (const okCodec of ['h264', 'hevc', 'h265', undefined] as const) {
      const outcome = validateExtractedVideoForRemake(
        {
          ...switchedToH265,
          codec: okCodec,
          durationSec: 10,
          expiresAt: undefined,
        },
        'live',
      );
      expect(outcome.ok).toBe(true);
    }
  });

  it('treats unknown/und/n/a codec sentinels as unspecified and clears optional metadata in applySelectedExtractedVariant', () => {
    for (const sentinel of ['unknown', 'UNKNOWN', 'und', 'UND', 'n/a', 'N/A']) {
      expect(normalizeResearchVideoCodec(sentinel)).toBeUndefined();
      expect(isRemakeCompatibleVideoCodec(sentinel)).toBe(true);
    }
    expect(normalizeResearchVideoCodec('none')).toBe('none');
    expect(isRemakeCompatibleVideoCodec('none')).toBe(false);

    const sentinelPayload = normalizeGatewayResearchVideo(
      {
        platform: 'douyin',
        id: 'dy-unknown-sentinel',
        url: 'https://www.douyin.com/video/7716485026397830150',
        selected_quality: '1080p_raw',
        codec: 'unknown',
        width: 1080,
        height: 1920,
        variants: [
          {
            spec: '1080p_raw',
            width: 1080,
            height: 1920,
            codec: 'unknown',
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=1080unk',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=1080unk&dl=1',
          },
          {
            spec: '720p_h264',
            width: 720,
            height: 1280,
            codec: 'h264',
            stream_url: '/api/research/v1/media?p=douyin&t=video&s=720',
            download_url: '/api/research/v1/media?p=douyin&t=video&s=720&dl=1',
          },
        ],
      },
      'https://omnimux.ai',
      'https://www.douyin.com/video/7716485026397830150',
      1,
    );
    expect(sentinelPayload.selectedQuality).toBe('1080p_raw');
    expect(sentinelPayload.codec).toBeUndefined();

    for (const sentinel of ['unknown', 'und', 'n/a']) {
      expect(
        validateExtractedVideoForRemake(
          {
            ...sentinelPayload,
            codec: sentinel,
            durationSec: 10,
            expiresAt: undefined,
          },
          'live',
        ).ok,
      ).toBe(true);
    }
    expect(
      validateExtractedVideoForRemake(
        {
          ...sentinelPayload,
          codec: 'none',
          durationSec: 10,
          expiresAt: undefined,
        },
        'live',
      ).ok,
    ).toBe(false);

    // applySelectedExtractedVariant clears optional metadata and resets savedToAlbum
    const baseInfo: ExtractedVideoInfo = {
      id: 'dy-switch',
      url: 'https://www.douyin.com/video/7716485026397830151',
      canonicalUrl: 'https://www.douyin.com/video/7716485026397830151',
      platformKey: 'douyin',
      platform: '抖音',
      title: '切换测试',
      durationSec: 10,
      width: 1080,
      height: 1920,
      codec: 'bytevc2',
      bitrateKbps: 2000,
      fileSizeBytes: 5000,
      coverAsset: 1,
      streamUrl: 'https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=bvc2',
      downloadUrl: 'https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=bvc2&dl=1',
      selectedQuality: 'adapt_1080_bvc2',
      variants: [
        {
          spec: 'adapt_1080_bvc2',
          width: 1080,
          height: 1920,
          codec: 'bytevc2',
          bitrateKbps: 2000,
          fileSizeBytes: 5000,
          streamUrl: 'https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=bvc2',
          downloadUrl: 'https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=bvc2&dl=1',
        },
        {
          spec: 'default',
          streamUrl: 'https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=def',
          downloadUrl: 'https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=def&dl=1',
        },
      ],
      warnings: [],
      savedToAlbum: true,
      isMock: false,
    };

    const switched = applySelectedExtractedVariant(baseInfo, 'default');
    expect(switched.selectedQuality).toBe('default');
    expect(switched.width).toBeUndefined();
    expect(switched.height).toBeUndefined();
    expect(switched.codec).toBeUndefined();
    expect(switched.bitrateKbps).toBeUndefined();
    expect(switched.fileSizeBytes).toBeUndefined();
    expect(switched.streamUrl).toBe('https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=def');
    expect(switched.downloadUrl).toBe('https://omnimux.ai/api/research/v1/media?p=douyin&t=video&s=def&dl=1');
    expect(switched.savedToAlbum).toBe(false);

    expect(applySelectedExtractedVariant(baseInfo, 'adapt_1080_bvc2')).toBe(baseInfo);
    expect(applySelectedExtractedVariant(baseInfo, 'nonexistent')).toBe(baseInfo);
  });
});
