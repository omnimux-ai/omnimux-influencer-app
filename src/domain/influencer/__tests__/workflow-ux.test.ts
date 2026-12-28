import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';

interface BunFileReader {
  file: (u: URL) => { text: () => Promise<string> };
}

const readRepoFile = (relPath: string) =>
  (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

describe('Batch 2 workflow ergonomics and recovery contracts', () => {
  it('surfaces sync errors, skeletons, filter recovery, and clean 44pt cards in app/works.tsx', async () => {
    const src = await readRepoFile('app/works.tsx');

    expect(src).toContain('refreshing={manualRefreshing}');
    expect(src).toContain('statusHeader');
    expect(src).toContain('tasksSyncError');
    expect(src).toContain('tasksLoadedOnce');
    expect(src).toContain('syncLiveTasks({ fresh: true })');
    for (const [key, expectedZh] of [
      ['works.syncFailedCached', '同步失败，当前显示缓存作品'],
      ['works.emptyGuestTitle', '登录后查看云端作品'],
      ['works.emptyFilteredTitle', '当前筛选下暂无作品'],
      ['works.viewAll', '查看全部'],
    ] as const) {
      expect(src).toContain(`t('${key}')`);
      expect(ZH_CN_MESSAGES[key]).toBe(expectedZh);
      expect(EN_MESSAGES[key]).toBeTruthy();
      expect(EN_MESSAGES[key]).not.toMatch(/[\u4e00-\u9fff·✦]/);
    }
    expect(src).toContain('cardFailTitle');
    expect(src).toContain('TOUCH_TARGET_MIN');
    expect(src).not.toContain('actionChip');
    expect(src).not.toContain('minHeight: 36');
    expect(src).not.toContain('·');
    expect(src).not.toContain('✦');
  });

  it('routes failed character/styling tasks and modal handoffs safely in WorkPreviewModal', async () => {
    const src = await readRepoFile('src/components/ui/WorkPreviewModal.tsx');

    expect(src).toContain('navigateToWorksOnSubmit');
    expect(src).toContain('saveTaskAsIdentity');
    expect(src).toContain('prepareStudio');
    expect(src).toContain("targetKind === 'character' || targetKind === 'multiview'");
    expect(src).toContain("router.push('/identity-studio?view=three_view' as '/identity-studio')");
    expect(src).toContain("targetKind === 'styling'");
    expect(src).toContain("router.push('/identity-studio')");
    expect(src).toContain('closeAndRunAfterDismiss');
    expect(src).toContain("t('workPreview.deleteConfirmLive'");
    expect(ZH_CN_MESSAGES['workPreview.deleteConfirmLive']).toContain('刷新后也不会重新出现');
    expect(EN_MESSAGES['workPreview.deleteConfirmLive']).toBeTruthy();
    expect(EN_MESSAGES['workPreview.deleteConfirmLive']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(src).not.toContain('·');
  });

  it('uses 44pt card actions, dismiss-safe navigation, and tab empty copy in app/identities.tsx', async () => {
    const src = await readRepoFile('app/identities.tsx');

    expect(src).toContain('onDismiss={flushPendingPostDismiss}');
    expect(src).toContain('closePreviewAndRun');
    expect(src).toContain("t('identities.empty')");
    expect(ZH_CN_MESSAGES['identities.empty']).toBe('暂无形象，可相册导入或新建形象');
    expect(EN_MESSAGES['identities.empty']).toBeTruthy();
    expect(EN_MESSAGES['identities.empty']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(src).not.toContain('虚拟分身');
    expect(src).not.toContain('本人形象');
    expect(src).not.toContain('SegmentedTrack');
    expect(src).toMatch(/cardBtn:\s*\{[\s\S]*?minHeight:\s*TOUCH_TARGET_MIN/);
    expect(src).not.toContain('minHeight: 36');
    expect(src).not.toContain('·');
  });

  it('hardens home recent-works sync recovery and 44pt pills on #78/#79 darkroom ground', async () => {
    const src = await readRepoFile('app/index.tsx');

    expect(src).toContain('selectHomeRecentWorks');
    expect(src).toContain('useActiveTasksPolling');
    expect(src).toContain('navigateToWorksOnSubmit');
    expect(src).toContain('tasksSyncError');
    expect(src).toContain('tasksLoadedOnce');
    expect(src).toContain('syncLiveTasks({ fresh: true })');
    expect(src).toContain("t('home.recentSyncFailed')");
    expect(ZH_CN_MESSAGES['home.recentSyncFailed']).toBe('同步失败，点此重试');
    expect(EN_MESSAGES['home.recentSyncFailed']).toBeTruthy();
    expect(EN_MESSAGES['home.recentSyncFailed']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(src).toMatch(/categoryPill:\s*\{[\s\S]*?minHeight:\s*TOUCH_TARGET_MIN/);
    expect(src).toMatch(/templateRetryBtn:\s*\{[\s\S]*?minHeight:\s*TOUCH_TARGET_MIN/);
    expect(src).toMatch(/recentRetryBtn:\s*\{[\s\S]*?minHeight:\s*TOUCH_TARGET_MIN/);
  });

  it('provides StoreKit 2 quick-pick billing and loading locks in PaywallModal while keeping summaryCard', async () => {
    const src = await readRepoFile('src/components/ui/PaywallModal.tsx');

    expect(src).toContain('summaryCard');
    expect(src).toContain('billingBusy');
    expect(src).toContain('purchaseProduct');
    expect(src).toContain('restorePurchases');
    expect(src).toContain('loading={billingBusy}');
    expect(src).not.toContain('openWebWallet');
    expect(src).not.toContain('前往网页钱包充值');
    expect(src).not.toContain('·');
  });
});
