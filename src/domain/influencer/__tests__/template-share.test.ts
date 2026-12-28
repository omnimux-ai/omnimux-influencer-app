import { describe, expect, it } from 'bun:test';
import { ZH_MESSAGES } from '@/domain/i18n';
import {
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
    expect(copy).toBe('星镜拍爆款模板「财阀千金 晚宴回眸」 https://app.omnimux.ai/?template=vt_gala');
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
      clipboardText: '星镜拍爆款模板「纯欲针织手势舞」 https://app.omnimux.ai/?template=vt_knit',
      systemShareTitle: '星镜拍 纯欲针织手势舞',
      systemShareMessage: '星镜拍爆款模板「纯欲针织手势舞」 https://app.omnimux.ai/?template=vt_knit',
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
    expect(modalSrc).toContain("t('templatePreview.share')");
    expect(modalSrc).toContain("t('templatePreview.lessLikeThis')");
    expect(ZH_MESSAGES['templatePreview.share']).toBe('分享');
    expect(ZH_MESSAGES['templatePreview.lessLikeThis']).toBe('减少此类推荐');
    expect(modalSrc).not.toContain('·');
    expect(modalSrc).not.toContain('✦');

    expect(sheetSrc).toContain('presentation="overlay"');
    expect(sheetSrc).toContain('ModalActionNotice');
    expect(sheetSrc).toContain("t('templateShare.autoCopied')");
    expect(ZH_MESSAGES['templateShare.autoCopied']).toBe('已自动复制链接');
    expect(sheetSrc).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/);
    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');

    expect(layoutSrc).toContain('parseTemplateShareLink');
    expect(homeSrc).toContain('resolveSharedTemplateById');
    expect(homeSrc).toContain('useLocalSearchParams');
    expect(homeSrc).toContain("t('home.templateUnavailable')");
    expect(ZH_MESSAGES['home.templateUnavailable']).toBe('该模板已下架或暂不可查看');

    for (const scheme of ['itms-beta', 'weixin', 'xhsdiscover', 'snssdk1128', 'mqq', 'lark']) {
      expect(appConfigSrc).toContain(`'${scheme}'`);
    }

    expect(tokensSrc).toContain('SHARE_APP_TONES');
  });
});
