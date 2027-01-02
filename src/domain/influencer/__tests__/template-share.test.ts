import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '@/i18n/en';
import { ZH_CN_MESSAGES } from '@/i18n/zh-CN';
import {
  GLOBAL_SHARE_APP_DEEP_LINK_SCHEME,
  GLOBAL_SHARE_APP_TARGETS,
  NATIVE_SHARE_APP_TARGETS,
  buildTemplateAppDeepLink,
  buildTemplateShareCopy,
  buildTemplateSharePayload,
  buildTemplateShareUrl,
  formatShareAppUnavailableMessage,
  isValidShareTemplateId,
  normalizeShareWebOrigin,
  parseTemplateShareLink,
  resolveVisibleShareChannels,
} from '../template-share';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

describe('template share domain rules and UI contracts', () => {
  it('validates share template IDs strictly and rejects traversal/script/whitespace inputs', () => {
    expect(isValidShareTemplateId('vt_gala')).toBe(true);
    expect(isValidShareTemplateId('tpl-123.v2:app')).toBe(true);
    expect(isValidShareTemplateId('  vt_knit  ')).toBe(true);

    expect(isValidShareTemplateId('')).toBe(false);
    expect(isValidShareTemplateId('   ')).toBe(false);
    expect(isValidShareTemplateId('../secret')).toBe(false);
    expect(isValidShareTemplateId('tpl..1')).toBe(false);
    expect(isValidShareTemplateId('<script>')).toBe(false);
    expect(isValidShareTemplateId('id with space')).toBe(false);
    expect(isValidShareTemplateId('a'.repeat(129))).toBe(false);
    expect(isValidShareTemplateId(null)).toBe(false);
  });

  it('normalizes HTTPS web origin and builds safe share URLs, deep links, and copy without middle dots', () => {
    expect(normalizeShareWebOrigin('https://app.omnimux.ai///')).toBe('https://app.omnimux.ai');
    expect(normalizeShareWebOrigin('http://app.omnimux.ai')).toBeNull();
    expect(normalizeShareWebOrigin('https://user:pass@app.omnimux.ai')).toBeNull();
    expect(normalizeShareWebOrigin('not-a-url')).toBeNull();

    const url = buildTemplateShareUrl('vt_gala', 'https://app.omnimux.ai/');
    expect(url).toBe('https://app.omnimux.ai/?template=vt_gala');
    expect(buildTemplateAppDeepLink('vt_gala')).toBe('xingjingpai://template?id=vt_gala');
    expect(buildTemplateShareUrl('bad/id', 'https://app.omnimux.ai')).toBeNull();

    const copy = buildTemplateShareCopy('财阀千金 · 晚宴回眸\n✦', url!);
    expect(copy).toBe('创造她爆款模板「财阀千金 晚宴回眸」 https://app.omnimux.ai/?template=vt_gala');
    expect(copy).not.toContain('·');
    expect(copy).not.toContain('✦');

    const payload = buildTemplateSharePayload({
      id: 'vt_knit',
      title: '纯欲针织手势舞',
      webOrigin: 'https://app.omnimux.ai',
    });
    expect(payload).toEqual({
      templateId: 'vt_knit',
      title: '纯欲针织手势舞',
      shareUrl: 'https://app.omnimux.ai/?template=vt_knit',
      appDeepLink: 'xingjingpai://template?id=vt_knit',
      clipboardText: '创造她爆款模板「纯欲针织手势舞」 https://app.omnimux.ai/?template=vt_knit',
      systemShareTitle: '创造她 纯欲针织手势舞',
      systemShareMessage: '创造她爆款模板「纯欲针织手势舞」 https://app.omnimux.ai/?template=vt_knit',
    });
  });

  it('parses app deep links and trusted HTTPS template links while rejecting untrusted origins and media share links', () => {
    expect(parseTemplateShareLink('xingjingpai://template?id=vt_gala')).toEqual({
      templateId: 'vt_gala',
    });
    expect(parseTemplateShareLink('xingjingpai://template?template=vt_knit')).toEqual({
      templateId: 'vt_knit',
    });
    expect(parseTemplateShareLink('xingjingpai://?template=vt_kpop')).toEqual({
      templateId: 'vt_kpop',
    });
    expect(
      parseTemplateShareLink('https://app.omnimux.ai/?template=vt_cn', 'https://app.omnimux.ai'),
    ).toEqual({
      templateId: 'vt_cn',
    });
    expect(
      parseTemplateShareLink('https://evil.example.com/?template=vt_cn', 'https://app.omnimux.ai'),
    ).toBeNull();
    expect(
      parseTemplateShareLink('http://app.omnimux.ai/?template=vt_cn', 'https://app.omnimux.ai'),
    ).toBeNull();
    expect(
      parseTemplateShareLink(
        'xingjingpai://share?uri=file%3A%2F%2F%2Fvar%2Fmobile%2Fclip.mp4&kind=video',
      ),
    ).toBeNull();
    expect(parseTemplateShareLink('xingjingpai://template?id=../bad')).toBeNull();
  });

  it('resolves visible share channels per platform and formats actionable fallback copy', () => {
    expect(NATIVE_SHARE_APP_TARGETS.map((item) => item.label)).toEqual([
      '微信',
      '小红书',
      '抖音',
      'QQ',
      '飞书',
    ]);

    const iosChannels = resolveVisibleShareChannels({ platform: 'ios', canUseWebShare: false });
    expect(iosChannels.appTargets).toHaveLength(5);
    expect(iosChannels.showSystemShare).toBe(true);

    const webNoShare = resolveVisibleShareChannels({ platform: 'web', canUseWebShare: false });
    expect(webNoShare.appTargets).toHaveLength(0);
    expect(webNoShare.showSystemShare).toBe(false);

    const webWithShare = resolveVisibleShareChannels({ platform: 'web', canUseWebShare: true });
    expect(webWithShare.appTargets).toHaveLength(0);
    expect(webWithShare.showSystemShare).toBe(true);

    const msg = formatShareAppUnavailableMessage('微信');
    expect(msg).toBe('未检测到微信，链接已复制，可直接粘贴或使用更多应用');
    expect(msg).not.toContain('·');
  });

  it('wires TemplateVideoPreviewModal, TemplateShareSheet, deep links, and Info.plist schemes cleanly', async () => {
    const [modalSrc, sheetSrc, layoutSrc, homeSrc, appConfigSrc, tokensSrc] = await Promise.all([
      readRepoText('src/components/ui/TemplateVideoPreviewModal.tsx'),
      readRepoText('src/components/ui/TemplateShareSheet.tsx'),
      readRepoText('app/_layout.tsx'),
      readRepoText('app/index.tsx'),
      readRepoText('app.config.ts'),
      readRepoText('src/theme/tokens.ts'),
    ]);

    expect(modalSrc).toContain('registerModalToastHost');
    expect(modalSrc).toContain('<ToastHost inModal');
    expect(modalSrc).toContain('TemplateShareSheet');
    expect(modalSrc).toContain('Share2');
    expect(modalSrc).toContain("t('common.share')");
    expect(ZH_CN_MESSAGES['common.share']).toBe('分享');
    expect(EN_MESSAGES['common.share']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(modalSrc).toContain("t('viewer.dislikeTemplate')");
    expect(ZH_CN_MESSAGES['viewer.dislikeTemplate']).toBe('减少此类推荐');
    expect(EN_MESSAGES['viewer.dislikeTemplate']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(modalSrc).not.toContain('·');
    expect(modalSrc).not.toContain('✦');

    expect(sheetSrc).toContain('presentation="overlay"');
    expect(sheetSrc).toContain('ModalActionNotice');
    expect(sheetSrc).toContain("t('share.autoCopied')");
    expect(ZH_CN_MESSAGES['share.autoCopied']).toContain('已自动复制链接');
    expect(EN_MESSAGES['share.autoCopied']).toBeTruthy();
    expect(EN_MESSAGES['share.autoCopied']).not.toMatch(/[\u4e00-\u9fff]/);
    expect(sheetSrc).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/);
    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');

    expect(layoutSrc).toContain('parseTemplateShareLink');
    expect(homeSrc).toContain('resolveSharedTemplateById');
    expect(homeSrc).toContain('useLocalSearchParams');
    expect(homeSrc).toContain("t('home.shareUnavailable')");
    expect(ZH_CN_MESSAGES['home.shareUnavailable']).toBe('该模板已下架或暂不可查看');
    expect(EN_MESSAGES['home.shareUnavailable']).not.toMatch(/[\u4e00-\u9fff·✦]/);

    for (const scheme of ['itms-beta', 'weixin', 'xhsdiscover', 'snssdk1128', 'mqq', 'lark']) {
      expect(appConfigSrc).toContain(`'${scheme}'`);
    }

    expect(tokensSrc).toContain('SHARE_APP_TONES');
  });

  it('supports global share targets, starmiro deep links, and English share copy', () => {
    const globalChannels = resolveVisibleShareChannels({
      platform: 'ios',
      canUseWebShare: false,
      edition: 'global',
    });
    expect(globalChannels.appTargets).toBe(GLOBAL_SHARE_APP_TARGETS);
    expect(globalChannels.appTargets.map((t) => t.id)).toEqual([
      'tiktok',
      'instagram',
      'whatsapp',
      'x',
    ]);
    expect(globalChannels.showSystemShare).toBe(true);

    const payload = buildTemplateSharePayload({
      id: 'vt_gala',
      title: 'Velvet Evening Lookback',
      webOrigin: 'https://starmiro.omnimux.ai',
      deepLinkScheme: GLOBAL_SHARE_APP_DEEP_LINK_SCHEME,
      locale: 'en',
    });
    expect(payload).toEqual({
      templateId: 'vt_gala',
      title: 'Velvet Evening Lookback',
      shareUrl: 'https://starmiro.omnimux.ai/?template=vt_gala',
      appDeepLink: 'starmiro://template?id=vt_gala',
      clipboardText:
        'Check out "Velvet Evening Lookback" on Starmiro https://starmiro.omnimux.ai/?template=vt_gala',
      systemShareTitle: 'Starmiro Velvet Evening Lookback',
      systemShareMessage:
        'Check out "Velvet Evening Lookback" on Starmiro https://starmiro.omnimux.ai/?template=vt_gala',
    });
    expect(parseTemplateShareLink('starmiro://template?id=vt_gala')).toEqual({
      templateId: 'vt_gala',
    });
    expect(formatShareAppUnavailableMessage('TikTok', 'en')).toContain('TikTok is not installed');

    const globalZhPayload = buildTemplateSharePayload({
      id: 'vt_gala',
      title: '晚宴回眸',
      webOrigin: 'https://starmiro.omnimux.ai',
      deepLinkScheme: GLOBAL_SHARE_APP_DEEP_LINK_SCHEME,
      locale: 'zh-CN',
      edition: 'global',
    });
    expect(globalZhPayload?.clipboardText).toBe(
      'Starmiro 爆款模板「晚宴回眸」 https://starmiro.omnimux.ai/?template=vt_gala',
    );
    expect(globalZhPayload?.clipboardText).not.toContain('星镜拍');
    expect(globalZhPayload?.clipboardText).not.toContain('创造她');
    expect(globalZhPayload?.systemShareTitle).toBe('Starmiro 晚宴回眸');
  });
});
