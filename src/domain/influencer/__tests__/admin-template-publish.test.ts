import { describe, expect, it } from 'bun:test';
import {
  buildMockPublishedTemplate,
  classifyAdminPublishError,
  countActiveAdminPublishJobs,
  formatAdminPublishJobSourceLabel,
  formatAdminTagLabels,
  formatAdminTemplateMetaLine,
  getAdminPublishJobStatusLabel,
  hasAdminTemplatePublishPermission,
  isAdminPublishJobActive,
  isAdminUserRole,
  mergeAdminPublishJobs,
  parseAdminPublishJobDto,
  shouldShowAdminPublishEntry,
  validateAdminPublishLinkInput,
  type AdminPublishJobDto,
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

  it('tracks active background jobs and merges remote updates without resurrecting dismissed items', () => {
    const base = (overrides: Partial<AdminPublishJobDto> & Pick<AdminPublishJobDto, 'id'>): AdminPublishJobDto => ({
      source_url: 'https://weixin.qq.com/sph/ADkM5PlGnK',
      platform: 'wechat_channels',
      status: 'queued',
      created_at: '2026-12-23T00:00:00Z',
      updated_at: '2026-12-23T00:00:00Z',
      ...overrides,
    });

    const local = [
      base({ id: 'j1', status: 'running', created_at: '2026-12-23T00:00:01Z', updated_at: '2026-12-23T00:00:05Z' }),
      base({ id: 'j2', status: 'succeeded', created_at: '2026-12-23T00:00:02Z', updated_at: '2026-12-23T00:00:10Z' }),
      base({ id: 'j3', status: 'failed', created_at: '2026-12-23T00:00:03Z', updated_at: '2026-12-23T00:00:04Z' }),
    ];
    const remote = [
      base({ id: 'j1', status: 'succeeded', created_at: '2026-12-23T00:00:01Z', updated_at: '2026-12-23T00:00:12Z' }),
      // Stale active remote must not regress terminal local state.
      base({ id: 'j2', status: 'running', created_at: '2026-12-23T00:00:02Z', updated_at: '2026-12-23T00:00:06Z' }),
      base({ id: 'j3', status: 'failed', created_at: '2026-12-23T00:00:03Z', updated_at: '2026-12-23T00:00:04Z' }),
      base({ id: 'j4', status: 'queued', created_at: '2026-12-23T00:00:15Z', updated_at: '2026-12-23T00:00:15Z' }),
    ];

    expect(isAdminPublishJobActive('queued')).toBe(true);
    expect(isAdminPublishJobActive('running')).toBe(true);
    expect(isAdminPublishJobActive('succeeded')).toBe(false);
    expect(isAdminPublishJobActive('duplicate')).toBe(false);
    expect(isAdminPublishJobActive('failed')).toBe(false);
    expect(countActiveAdminPublishJobs(local)).toBe(1);

    const merged = mergeAdminPublishJobs(local, remote, new Set(['j3']));
    expect(merged.map((j) => j.id)).toEqual(['j4', 'j2', 'j1']);
    expect(merged.find((j) => j.id === 'j1')?.status).toBe('succeeded');
    expect(merged.find((j) => j.id === 'j2')?.status).toBe('succeeded');
    expect(countActiveAdminPublishJobs(merged)).toBe(1);
    expect(mergeAdminPublishJobs([], remote, undefined, 2)).toHaveLength(2);
  });

  it('formats background job source and status labels without middle dots', () => {
    const label = formatAdminPublishJobSourceLabel({
      platform: 'wechat_channels',
      source_url: 'https://weixin.qq.com/sph/ADkM5PlGnK',
    });
    expect(label).toBe('视频号 ADkM5PlGnK');
    expect(label).not.toContain('·');

    const directLabel = formatAdminPublishJobSourceLabel({
      platform: 'direct',
      source_url: 'https://cdn.example/demo/clip.mp4?id=1',
    });
    expect(directLabel).toBe('直链视频 clip.mp4');

    const rootOnly = formatAdminPublishJobSourceLabel({
      platform: 'douyin',
      source_url: 'https://www.douyin.com/',
    });
    expect(rootOnly).toBe('抖音 douyin.com');

    const longTail = formatAdminPublishJobSourceLabel({
      platform: 'unknown_platform',
      source_url: 'https://example.com/abcdefghijklmnopqrstuvwxyz',
    });
    expect(longTail).toBe('视频链接 abcdefghijklmnopqrst…');

    const badUrl = formatAdminPublishJobSourceLabel({
      platform: 'wechat_channels',
      source_url: 'not-a-valid-url',
    });
    expect(badUrl).toBe('视频号');

    for (const status of ['queued', 'running', 'succeeded', 'duplicate', 'failed'] as const) {
      const statusLabel = getAdminPublishJobStatusLabel(status);
      expect(statusLabel.length).toBeGreaterThan(0);
      expect(statusLabel).not.toContain('·');
    }
  });

  it('validates runtime async job payloads strictly and ignores malformed entries', () => {
    expect(parseAdminPublishJobDto(null)).toBeNull();
    expect(parseAdminPublishJobDto({})).toBeNull();
    expect(parseAdminPublishJobDto({ id: 'pub_1', status: 'unknown' })).toBeNull();
    expect(
      parseAdminPublishJobDto({
        id: 'pub_1',
        source_url: 'https://weixin.qq.com/sph/ADkM5PlGnK',
        platform: 'wechat_channels',
        status: 'queued',
        created_at: '2026-12-23T00:00:00Z',
        updated_at: '2026-12-23T00:00:00Z',
      })?.id,
    ).toBe('pub_1');
  });
});
