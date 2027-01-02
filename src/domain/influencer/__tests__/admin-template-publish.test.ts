import { describe, expect, it } from 'bun:test';
import {
  ADMIN_PUBLISH_EXTRACT_ELEMENTS,
  buildMockExtractedElements,
  buildMockPublishedTemplate,
  classifyAdminPublishError,
  countActiveAdminPublishJobs,
  formatAdminPublishJobSourceLabel,
  formatAdminTagLabels,
  formatAdminTemplateMetaLine,
  getAdminPublishExtractElementLabel,
  getAdminPublishExtractElementStatusLabel,
  getAdminPublishJobStatusLabel,
  hasAdminTemplatePublishEntryAccess,
  hasAdminTemplatePublishPermission,
  hasIngestedAdminPublishElements,
  isAdminPublishJobActive,
  isAdminUserRole,
  mergeAdminPublishJobs,
  normalizeAdminPublishExtractElements,
  parseAdminPublishJobDto,
  shouldShowAdminPublishEntry,
  toggleAdminPublishExtractElement,
  validateAdminPublishLinkInput,
  type AdminPublishJobDto,
  type AdminSelfUserShape,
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

  it('controls entry access using role and admin_permissions fail-closed', () => {
    expect(hasAdminTemplatePublishEntryAccess(null)).toBe(false);
    expect(hasAdminTemplatePublishEntryAccess(undefined)).toBe(false);
    expect(hasAdminTemplatePublishEntryAccess({ role: 1 })).toBe(false);
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 1,
        permissions: { admin_permissions: { influencer_preset: { publish: true } } },
      }),
    ).toBe(false);
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 10,
        permissions: {
          influencer_admin_write: false,
          admin_permissions: {
            admin_console: { full_access: false },
            influencer_preset: { publish: true },
          },
        },
      }),
    ).toBe(true);
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 10,
        permissions: {
          influencer_admin_write: false,
          admin_permissions: {
            admin_console: { full_access: true },
            influencer_preset: { publish: false },
          },
        },
      }),
    ).toBe(false);
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 10,
        permissions: {
          admin_permissions: {},
        },
      }),
    ).toBe(false);
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 10,
        permissions: {
          admin_permissions: null as unknown as Record<string, unknown>,
        },
      }),
    ).toBe(false);
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 10,
        permissions: {
          influencer_admin_write: true,
        },
      }),
    ).toBe(true);
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 10,
      }),
    ).toBe(true);
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 10,
        permissions: null as unknown as AdminSelfUserShape['permissions'],
      }),
    ).toBe(false);
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 10,
        permissions: {
          influencer_admin_write: false,
          admin_permissions: {
            admin_console: { full_access: false },
          },
        },
      }),
    ).toBe(false);
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 10,
        permissions: {
          influencer_admin_write: true,
          admin_permissions: {
            admin_console: { full_access: true },
            influencer_preset: { publish: false },
          },
        },
      }),
    ).toBe(false);
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 100,
        permissions: {
          admin_permissions: {
            admin_console: { full_access: true },
            influencer_preset: { publish: true },
          },
        },
      }),
    ).toBe(true);
    // Legacy gateway omitting admin_permissions still falls back to role >= 10
    expect(
      hasAdminTemplatePublishEntryAccess({
        role: 10,
        permissions: { influencer_admin_write: false },
      }),
    ).toBe(true);
  });

  it('controls entry visibility for live admin vs mock debug mode', () => {
    expect(
      shouldShowAdminPublishEntry({ dataMode: 'live', isGuest: false, isAdmin: true }),
    ).toBe(true);
    expect(
      shouldShowAdminPublishEntry({
        dataMode: 'live',
        isGuest: false,
        isAdmin: true,
        canAccessAdminPublish: true,
      }),
    ).toBe(true);
    expect(
      shouldShowAdminPublishEntry({
        dataMode: 'live',
        isGuest: false,
        isAdmin: true,
        canAccessAdminPublish: false,
      }),
    ).toBe(false);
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

  it('wires admin publish capability and resets privilege flags across auth transitions', async () => {
    const bunRuntime = (
      globalThis as unknown as {
        Bun: { file: (u: URL) => { text: () => Promise<string> } };
      }
    ).Bun;
    const repoRootUrl = new URL('../../../../', import.meta.url);
    const readRepoFile = (rel: string) => bunRuntime.file(new URL(rel, repoRootUrl)).text();

    const meSrc = await readRepoFile('app/me.tsx');
    expect(meSrc).toContain('canAccessAdminPublish');
    expect(meSrc).toContain('isAdmin && canAccessAdminPublish && canPublishTemplates');
    expect(meSrc).toContain('visible={showAdminPublishEntry && publishSheetOpen}');
    expect(meSrc).toContain('if (!showAdminPublishEntry && publishSheetOpen)');

    const sheetSrc = await readRepoFile('src/components/me/AdminPublishTemplateSheet.tsx');
    expect(sheetSrc).toContain('canAccessAdminPublish');
    expect(sheetSrc).toMatch(/isAdmin\s*&&\s*canAccessAdminPublish\s*&&/);

    const storeSrc = await readRepoFile('src/stores/admin-publish-store.ts');
    expect(storeSrc).toContain('!auth.canAccessAdminPublish');

    const authSrc = await readRepoFile('src/stores/auth-store.ts');
    const isAdminFalseMatches = Array.from(authSrc.matchAll(/\bisAdmin:\s*false\b/g));
    expect(isAdminFalseMatches.length).toBeGreaterThanOrEqual(10);
    for (const match of isAdminFalseMatches) {
      const start = Math.max(0, (match.index ?? 0) - 200);
      const end = (match.index ?? 0) + 220;
      const window = authSrc.slice(start, end);
      expect(window).toContain('userRole: 0');
      expect(window).toContain('canAccessAdminPublish: false');
      expect(window).toContain('canPublishTemplates: false');
    }

    const isAdminRoleMatches = Array.from(authSrc.matchAll(/\bisAdmin:\s*isAdminUserRole\(/g));
    expect(isAdminRoleMatches.length).toBeGreaterThanOrEqual(5);
    for (const match of isAdminRoleMatches) {
      const start = match.index ?? 0;
      const window = authSrc.slice(start, start + 220);
      expect(window).toMatch(
        /canAccessAdminPublish:\s*(?:hasAdminTemplatePublishEntryAccess\(me\)|true)(?=[,\s])/,
      );
    }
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

  it('normalizes, toggles, parses, and formats element extraction states without middle dots', () => {
    expect(ADMIN_PUBLISH_EXTRACT_ELEMENTS.map((item) => item.label)).toEqual([
      '发型',
      '饰品',
      '妆容',
      '服饰',
      '场景',
      '道具',
    ]);
    expect(normalizeAdminPublishExtractElements(['prop', 'outfit', 'hair', 'invalid', 'hair'])).toEqual([
      'hair',
      'costume',
      'furniture',
    ]);
    expect(toggleAdminPublishExtractElement([], 'makeup')).toEqual(['makeup']);
    expect(toggleAdminPublishExtractElement(['makeup', 'hair'], 'makeup')).toEqual(['hair']);

    expect(getAdminPublishJobStatusLabel('running', 'extracting_elements')).toBe('提取素材中');
    expect(getAdminPublishJobStatusLabel('running', 'publishing_template')).toBe('解析识别中');
    for (const st of ['queued', 'running', 'ingested', 'skipped', 'failed'] as const) {
      expect(getAdminPublishExtractElementStatusLabel(st)).not.toContain('·');
    }
    for (const el of ADMIN_PUBLISH_EXTRACT_ELEMENTS) {
      expect(getAdminPublishExtractElementLabel(el.id)).toBe(el.label);
    }

    const parsed = parseAdminPublishJobDto({
      id: 'pub_ext_1',
      source_url: 'https://weixin.qq.com/sph/EXT1',
      platform: 'wechat_channels',
      status: 'running',
      stage: 'extracting_elements',
      extract_elements: ['furniture', 'makeup', 'hair', 'bad'],
      extracted_elements: [
        { element: 'hair', status: 'ingested', asset_id: 'dyn-hair-1', title: '微卷·长发' },
        { element: 'makeup', status: 'skipped', reason: '遮挡·跳过' },
        { element: 'unknown', status: 'ingested' },
      ],
      created_at: '2026-12-28T00:00:00Z',
      updated_at: '2026-12-28T00:00:01Z',
    });
    expect(parsed?.stage).toBe('extracting_elements');
    expect(parsed?.extract_elements).toEqual(['hair', 'makeup', 'furniture']);
    expect(parsed?.extracted_elements).toHaveLength(2);
    expect(parsed?.extracted_elements?.[0].title).toBe('微卷 长发');
    expect(parsed?.extracted_elements?.[1].reason).toBe('遮挡 跳过');
    expect(hasIngestedAdminPublishElements(parsed!)).toBe(true);

    const mockElems = buildMockExtractedElements(['hair', 'makeup', 'furniture'], 'mock_pub_123456');
    expect(mockElems.map((e) => `${e.element}:${e.status}`)).toEqual([
      'hair:ingested',
      'makeup:ingested',
      'furniture:skipped',
    ]);
    for (const e of mockElems) {
      expect(e.title ?? '').not.toContain('·');
      expect(e.reason ?? '').not.toContain('·');
    }
  });
});
