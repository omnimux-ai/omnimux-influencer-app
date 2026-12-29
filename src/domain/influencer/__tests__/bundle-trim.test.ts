import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_APP_BILLING_CATALOG,
  GLOBAL_APP_BILLING_CATALOG,
  getDefaultAppBillingCatalog,
} from '../app-billing';
import { translate } from '../../../i18n/translate';

interface BunFileReader {
  file: (u: URL) => { text: () => Promise<string> };
}

function readRepoText(relPath: string): Promise<string> {
  return (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();
}

describe('bundle trim and lazy startup contracts', () => {
  it('serves default billing catalogs from pure domain app-billing without media imports', async () => {
    expect(getDefaultAppBillingCatalog('cn')).toBe(DEFAULT_APP_BILLING_CATALOG);
    expect(getDefaultAppBillingCatalog('global')).toBe(GLOBAL_APP_BILLING_CATALOG);
    expect(DEFAULT_APP_BILLING_CATALOG.subscriptions.length).toBeGreaterThanOrEqual(4);
    expect(GLOBAL_APP_BILLING_CATALOG.subscriptions.length).toBeGreaterThanOrEqual(4);

    const billingSrc = await readRepoText('src/domain/influencer/app-billing.ts');
    expect(billingSrc).not.toContain('influencer-media');
    expect(billingSrc).not.toContain('starmiro-catalog');

    const catalogSrc = await readRepoText('src/services/api/starmiro-catalog.ts');
    for (const removed of [
      'export const SHOT_SLOTS',
      'export const VIEW_MODE_DEMO_ASSETS',
      'export const POLISH_MODES',
      'export const RECHARGE_PACKS',
      'export const DEFAULT_APP_BILLING_CATALOG',
      'export function getDefaultAppBillingCatalog',
    ]) {
      expect(catalogSrc).not.toContain(removed);
    }
  });

  it('uses small brand icon webp and keeps root layout free of eager media/thumbnail imports', async () => {
    const mediaSrc = await readRepoText('src/assets/influencer-media.ts');
    expect(mediaSrc).toContain('brand_icon_small.webp');
    expect(mediaSrc).not.toContain('../../assets/icon.png');

    const layoutSrc = await readRepoText('app/_layout.tsx');
    expect(layoutSrc).not.toMatch(/^import .*influencer-media/m);
    expect(layoutSrc).not.toMatch(/^import .*video-thumbnail-service/m);
    expect(layoutSrc).toContain("import('@/assets/influencer-media')");
    expect(layoutSrc).toContain("import('@/services/media/video-thumbnail-service')");
  });

  it('defers inactive i18n catalog lookup inside translate() and drops eager barrel re-exports', async () => {
    const translateSrc = await readRepoText('src/i18n/translate.ts');
    expect(translateSrc).not.toContain('const CATALOGS');

    const indexSrc = await readRepoText('src/i18n/index.ts');
    expect(indexSrc).not.toContain('EN_MESSAGES');
    expect(indexSrc).not.toContain('ZH_CN_MESSAGES');

    expect(translate('zh-CN', 'common.retry')).toBe('重试');
    expect(translate('en', 'common.retry')).toBe('Retry');
  });

  it('gates Home preview modals on first open to skip frame-1 modal evaluation', async () => {
    const homeSrc = await readRepoText('app/index.tsx');
    expect(homeSrc).toContain('workPreviewOpened || previewWork !== null');
    expect(homeSrc).toContain('templatePreviewOpened || previewTemplate !== null');
  });
});
