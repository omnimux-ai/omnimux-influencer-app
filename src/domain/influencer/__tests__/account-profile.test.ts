import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import {
  formatProfileUpdateError,
  MAX_ACCOUNT_DISPLAY_NAME_LENGTH,
  normalizeAccountAvatarUrl,
  normalizeAccountDisplayNameInput,
  resolveAccountDisplayName,
  resolveAccountSubtitle,
  resolveCopyableAccountId,
  validateAccountDisplayName,
} from '../account-profile';
import { extractTemplatePlaceholders } from '../locale';

interface BunFileReader {
  file: (u: URL) => { text: () => Promise<string> };
}

const readRepoFile = (relPath: string) =>
  (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

describe('account profile rules and UI contracts', () => {
  it('normalizes and validates display names using Unicode code point length', () => {
    expect(normalizeAccountDisplayNameInput('  林小星\n\t造型  ')).toBe('林小星 造型');
    expect(validateAccountDisplayName('')).toEqual({ ok: false, code: 'empty' });
    expect(validateAccountDisplayName('   \n\t  ')).toEqual({ ok: false, code: 'empty' });
    expect(validateAccountDisplayName('138****5678')).toEqual({ ok: true, value: '138****5678' });
    expect(validateAccountDisplayName('星'.repeat(MAX_ACCOUNT_DISPLAY_NAME_LENGTH))).toEqual({
      ok: true,
      value: '星'.repeat(MAX_ACCOUNT_DISPLAY_NAME_LENGTH),
    });
    expect(validateAccountDisplayName('星'.repeat(MAX_ACCOUNT_DISPLAY_NAME_LENGTH + 1))).toEqual({
      ok: false,
      code: 'too_long',
    });
    // Surrogate-pair emoji counts as 1 Unicode code point (matching Go utf8.RuneCountInString).
    expect('🌟'.length).toBe(2);
    expect(validateAccountDisplayName('🌟'.repeat(MAX_ACCOUNT_DISPLAY_NAME_LENGTH))).toEqual({
      ok: true,
      value: '🌟'.repeat(MAX_ACCOUNT_DISPLAY_NAME_LENGTH),
    });
  });

  it('localizes generic fallback display names and preserves custom names and handles', () => {
    const labels = {
      guest: '游客模式',
      accountFallback: '星镜拍账户',
      wechatUserFallback: '微信用户',
      appleUserFallback: '苹果用户',
      googleUserFallback: 'Google 用户',
    };

    expect(
      resolveAccountDisplayName({
        isGuest: true,
        displayName: '林小星',
        accountUsername: 'wxo_1234',
        labels,
      }),
    ).toBe('游客模式');
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: 'WeChat User',
        accountUsername: 'wxo_1234',
        labels,
      }),
    ).toBe('微信用户');
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: 'Apple User',
        accountUsername: 'apl_7261ef5a',
        labels,
      }),
    ).toBe('苹果用户');
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: 'Google User',
        accountUsername: 'ggl_abcd',
        labels,
      }),
    ).toBe('Google 用户');
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: '',
        accountUsername: 'apl_7261ef5a',
        labels,
      }),
    ).toBe('apl_7261ef5a');
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: '',
        accountUsername: '',
        labels,
      }),
    ).toBe('星镜拍账户');
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: '晚风女主',
        accountUsername: 'wxo_1234',
        labels,
      }),
    ).toBe('晚风女主');
  });

  it('prefers masked email for email and Apple accounts while keeping custom names', () => {
    const labels = {
      guest: '游客模式',
      accountFallback: '星镜拍账户',
      wechatUserFallback: '微信用户',
      appleUserFallback: '苹果用户',
      googleUserFallback: 'Google 用户',
    };

    // Email login: legacy local-prefix display_name upgrades to masked email.
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: 'alice',
        accountUsername: 'eml_1234abcd',
        emailMasked: 'al***@example.com',
        rawEmail: 'alice@example.com',
        labels,
      }),
    ).toBe('al***@example.com');
    // Email login: generic "User" or truncated masked email upgrades to full masked email.
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: 'User',
        accountUsername: 'eml_1234abcd',
        emailMasked: 'al***@example.com',
        labels,
      }),
    ).toBe('al***@example.com');
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: 'so***@privaterelay.a',
        accountUsername: 'eml_1234abcd',
        emailMasked: 'so***@privaterelay.appleid.com',
        labels,
      }),
    ).toBe('so***@privaterelay.appleid.com');
    // Email login: user-edited custom name is preserved.
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: '晚风小鹿',
        accountUsername: 'eml_1234abcd',
        emailMasked: 'al***@example.com',
        rawEmail: 'alice@example.com',
        labels,
      }),
    ).toBe('晚风小鹿');
    // Apple login: verified masked email replaces "Apple User" and truncated prefix.
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: 'Apple User',
        accountUsername: 'apl_9876fedc',
        emailMasked: 'zh***@icloud.com',
        labels,
      }),
    ).toBe('zh***@icloud.com');
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: 'ab***@privaterelay.a',
        accountUsername: 'apl_9876fedc',
        emailMasked: 'ab***@privaterelay.appleid.com',
        labels,
      }),
    ).toBe('ab***@privaterelay.appleid.com');
    // Apple login without email keeps fullName or localized fallback.
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: '林音',
        accountUsername: 'apl_9876fedc',
        emailMasked: null,
        labels,
      }),
    ).toBe('林音');
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: 'Apple User',
        accountUsername: 'apl_9876fedc',
        emailMasked: null,
        labels,
      }),
    ).toBe('苹果用户');
    // Apple login with custom name preserves it even when emailMasked is available.
    expect(
      resolveAccountDisplayName({
        isGuest: false,
        displayName: '我的苹果昵称',
        accountUsername: 'apl_9876fedc',
        emailMasked: 'zh***@icloud.com',
        labels,
      }),
    ).toBe('我的苹果昵称');
  });

  it('resolves copyable account ID and subtitle without echoing masked phone numbers', () => {
    expect(resolveCopyableAccountId({ isGuest: true, accountUsername: 'apl_7261ef5a' })).toBeNull();
    expect(resolveCopyableAccountId({ isGuest: false, accountUsername: ' apl_7261ef5a ' })).toBe(
      'apl_7261ef5a',
    );
    expect(resolveCopyableAccountId({ isGuest: false, accountUsername: '   ' })).toBeNull();

    const labels = {
      accountId: (id: string) => `ID ${id}`,
      defaultIdentity: (name: string) => `默认形象 ${name}`,
      identitiesHint: '点击头像进入我的形象',
    };
    expect(
      resolveAccountSubtitle({
        isGuest: false,
        accountId: 'apl_7261ef5a',
        defaultIdentityName: '柔光棚拍',
        labels,
      }),
    ).toBe('ID apl_7261ef5a');
    expect(
      resolveAccountSubtitle({
        isGuest: true,
        accountId: null,
        defaultIdentityName: '柔光棚拍',
        labels,
      }),
    ).toBe('默认形象 柔光棚拍');
    expect(
      resolveAccountSubtitle({
        isGuest: false,
        accountId: null,
        defaultIdentityName: null,
        labels,
      }),
    ).toBe('点击头像进入我的形象');
  });

  it('sanitizes external avatar URLs and upgrades WeChat http CDN URLs to https', () => {
    expect(normalizeAccountAvatarUrl('https://thirdwx.qlogo.cn/mmopen/a/132')).toBe(
      'https://thirdwx.qlogo.cn/mmopen/a/132',
    );
    expect(normalizeAccountAvatarUrl('http://thirdwx.qlogo.cn/mmopen/a/132')).toBe(
      'https://thirdwx.qlogo.cn/mmopen/a/132',
    );
    expect(normalizeAccountAvatarUrl('http://wx.qlogo.cn/mmopen/b/132')).toBe(
      'https://wx.qlogo.cn/mmopen/b/132',
    );
    expect(normalizeAccountAvatarUrl('http://evil.example/avatar.jpg')).toBeNull();
    expect(normalizeAccountAvatarUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeAccountAvatarUrl('https://user:pass@thirdwx.qlogo.cn/a.jpg')).toBeNull();
    expect(normalizeAccountAvatarUrl(`https://thirdwx.qlogo.cn/${'a'.repeat(520)}`)).toBeNull();
    expect(normalizeAccountAvatarUrl('')).toBeNull();
    expect(normalizeAccountAvatarUrl(null)).toBeNull();
  });

  it('formats profile update errors cleanly in zh-CN and en without raw HTTP codes', () => {
    expect(formatProfileUpdateError({ status: 404 }, 'zh-CN')).toBe(
      '当前服务暂未支持端内修改名称，请稍后重试',
    );
    expect(formatProfileUpdateError({ status: 501 }, 'en')).toContain('not available');
    expect(formatProfileUpdateError({ status: 400, code: 'invalid_display_name' }, 'zh-CN')).toContain(
      '1 到 20',
    );
    expect(formatProfileUpdateError({ status: 401 }, 'zh-CN')).toContain('重新登录');
    expect(formatProfileUpdateError({ status: 429 }, 'zh-CN')).toContain('频繁');
    expect(formatProfileUpdateError({ code: 'request_timeout' }, 'zh-CN')).toContain('超时');
    expect(formatProfileUpdateError(new Error('network down'), 'zh-CN')).toContain('检查网络');
    expect(formatProfileUpdateError({ status: 404 }, 'zh-CN')).not.toMatch(/404|http/i);
  });

  it('keeps i18n keys in parity and wires DisplayNameEditSheet and app/me.tsx safely', async () => {
    const newKeys = [
      'me.appleUserFallback',
      'me.googleUserFallback',
      'me.accountIdLine',
      'me.copyAccountIdA11y',
      'me.accountIdCopied',
      'me.editDisplayNameA11y',
      'me.editDisplayNameTitle',
      'me.editDisplayNamePlaceholder',
      'me.editDisplayNameHint',
      'me.editDisplayNameEmpty',
      'me.editDisplayNameTooLong',
      'me.saveDisplayName',
    ] as const;

    for (const key of newKeys) {
      expect(ZH_CN_MESSAGES[key].trim().length).toBeGreaterThan(0);
      expect(EN_MESSAGES[key].trim().length).toBeGreaterThan(0);
      expect(extractTemplatePlaceholders(EN_MESSAGES[key])).toEqual(
        extractTemplatePlaceholders(ZH_CN_MESSAGES[key]),
      );
      expect(ZH_CN_MESSAGES[key]).not.toMatch(/[·✦]/);
      expect(EN_MESSAGES[key]).not.toMatch(/[\u4e00-\u9fff·✦]/);
    }

    const [meSrc, sheetSrc] = await Promise.all([
      readRepoFile('app/me.tsx'),
      readRepoFile('src/components/me/DisplayNameEditSheet.tsx'),
    ]);
    expect(meSrc).toContain('resolveAccountDisplayName');
    expect(meSrc).toContain('copyTextToClipboard');
    expect(meSrc).toContain('<DisplayNameEditSheet');
    expect(meSrc).toContain('setAvatarLoadFailed(true)');
    const metaBlockMatch = meSrc.match(/<View style=\{styles\.accountMetaRow\}>[\s\S]*?<\/View>\s*<\/View>\s*<InkButton/);
    expect(metaBlockMatch?.[0]).toBeDefined();
    expect(metaBlockMatch?.[0]).not.toContain("router.push('/identities')");
    expect(sheetSrc).toContain('presentation="overlay"');
    expect(sheetSrc).toMatch(/fontSize:\s*16/);
    expect(sheetSrc).not.toContain('maxLength=');
    expect(sheetSrc).not.toContain('useToastStore');
    expect(sheetSrc).not.toContain('footerRow');
    expect(sheetSrc).toMatch(/label=\{t\('me\.saveDisplayName'\)\}[\s\S]{0,120}style=\{styles\.flexOne\}/);
    expect(sheetSrc).not.toMatch(/[·✦]/);
  });
});
