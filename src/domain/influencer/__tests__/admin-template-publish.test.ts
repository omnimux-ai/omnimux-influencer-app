import { describe, expect, it } from 'bun:test';
import {
  buildMockPublishedTemplate,
  classifyAdminPublishError,
  formatAdminTagLabels,
  formatAdminTemplateMetaLine,
  hasAdminTemplatePublishPermission,
  isAdminUserRole,
  shouldShowAdminPublishEntry,
  validateAdminPublishLinkInput,
} from '../admin-template-publish';

describe('admin template publish domain rules', () => {
  it('checks admin role and server capability flag strictly', () => {
    expect(isAdminUserRole(1)).toBe(false);
    expect(isAdminUserRole(0)).toBe(false);
    expect(isAdminUserRole(undefined)).toBe(false);
    expect(isAdminUserRole(10)).toBe(true);
    expect(isAdminUserRole(100)).toBe(true);

    expect(
      hasAdminTemplatePublishPermission({
        role: 10,
        permissions: { influencer_admin_write: true },
      }),
    ).toBe(true);
    expect(
      hasAdminTemplatePublishPermission({
        role: 10,
        permissions: { influencer_admin_write: false },
      }),
    ).toBe(false);
    expect(
      hasAdminTemplatePublishPermission({
        role: 1,
        permissions: { influencer_admin_write: true },
      }),
    ).toBe(false);
  });

  it('controls entry visibility for live admin vs mock debug mode', () => {
    expect(
      shouldShowAdminPublishEntry({ dataMode: 'live', isGuest: false, isAdmin: true }),
    ).toBe(true);
    expect(
      shouldShowAdminPublishEntry({ dataMode: 'live', isGuest: true, isAdmin: true }),
    ).toBe(false);
    expect(
      shouldShowAdminPublishEntry({ dataMode: 'live', isGuest: false, isAdmin: false }),
    ).toBe(false);
    expect(
      shouldShowAdminPublishEntry({
        dataMode: 'mock',
        isGuest: false,
        isAdmin: false,
        mockAdminEnabled: false,
      }),
    ).toBe(false);
    expect(
      shouldShowAdminPublishEntry({
        dataMode: 'mock',
        isGuest: false,
        isAdmin: false,
        mockAdminEnabled: true,
      }),
    ).toBe(true);
  });

  it('validates supported links and builds deterministic dedupe keys', () => {
    const wx = validateAdminPublishLinkInput('视频号分享 https://weixin.qq.com/sph/ADkM5PlGnK');
    expect(wx.ok).toBe(true);
    if (wx.ok) {
      expect(wx.platform).toBe('wechat_channels');
      expect(wx.url).toBe('https://weixin.qq.com/sph/ADkM5PlGnK');
      expect(wx.dedupeKey).toBe('wechat_channels:adkm5plgnk');
    }

    const empty = validateAdminPublishLinkInput('   ');
    expect(empty.ok).toBe(false);

    const unsupported = validateAdminPublishLinkInput('https://example.com/page');
    expect(unsupported.ok).toBe(false);
  });

  it('classifies duplicate, scope-denied, non-female rejection, and timeout errors cleanly', () => {
    const dup = classifyAdminPublishError({
      status: 409,
      code: 'duplicate_template',
      message: '该链接对应的模板已存在，无需重复发布',
      data: {
        duplicate_reason: 'source_link',
        existing_template: {
          id: 'sup_1234',
          title: '墨底绣花旗袍',
          category: 'guofeng',
          durationSec: 12,
          thumbPath: 'https://files.example/cover.webp',
          videoUrl: 'https://files.example/video.mp4',
        },
      },
    });
    expect(dup.kind).toBe('duplicate');
    if (dup.kind === 'duplicate') {
      expect(dup.duplicate.existingTemplate.id).toBe('sup_1234');
      expect(dup.duplicate.duplicateReason).toBe('source_link');
    }

    expect(
      classifyAdminPublishError({ status: 409, code: 'duplicate_in_progress' }).kind,
    ).toBe('in_progress');
    expect(
      classifyAdminPublishError({ status: 403, code: 'ACCESS_TOKEN_SCOPE_DENIED' }).kind,
    ).toBe('scope_required');
    expect(
      classifyAdminPublishError({
        status: 422,
        code: 'non_female_subject',
        message: '仅支持单人女性创作者视频',
      }).kind,
    ).toBe('rejected');
    expect(classifyAdminPublishError({ status: 408, code: 'request_timeout' }).kind).toBe(
      'error',
    );
  });

  it('formats template metadata without middle dots', () => {
    const line = formatAdminTemplateMetaLine({ category: 'guofeng', durationSec: 12 });
    expect(line).toBe('国风 12 秒');
    expect(line).not.toContain('·');

    const wx = validateAdminPublishLinkInput('https://weixin.qq.com/sph/ADkM5PlGnK');
    expect(wx.ok).toBe(true);
    if (wx.ok) {
      const mock = buildMockPublishedTemplate(wx);
      expect(mock.template.title).not.toContain('·');
      expect(mock.template.durationSec).toBe(12);
    }
  });

  it('maps known taxonomy slugs to Chinese labels and omits unknown raw slugs', () => {
    expect(
      formatAdminTagLabels([
        'cool_guofeng',
        'slow_lookback',
        'unknown_slug_xyz',
        '国风·汉服',
        'new_chinese',
      ]),
    ).toEqual(['清冷国风', '优雅回眸', '国风 汉服', '新中式']);
  });
});
