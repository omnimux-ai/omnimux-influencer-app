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

describe('Batch 3 account truthfulness, error recovery, and shared 44pt contracts', () => {
  it('removes fake notifications, folds DataMode into developer toggle, and recovers bootstrapError in app/me.tsx', async () => {
    const src = await readRepoFile('app/me.tsx');

    expect(src).not.toContain('成片推送通知');
    expect(src).not.toContain('pushEnabled');
    expect(src).not.toContain('<Switch');
    expect(src).toContain('devPanelOpen');
    expect(src).toContain("t('me.devDebug')");
    expect(ZH_CN_MESSAGES['me.devDebug']).toBe('开发者调试');
    expect(EN_MESSAGES['me.devDebug']).toBeTruthy();
    expect(EN_MESSAGES['me.devDebug']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(src).toContain("t('me.dataMode')");
    expect(ZH_CN_MESSAGES['me.dataMode']).toBe('数据源模式');
    expect(EN_MESSAGES['me.dataMode']).toBeTruthy();
    expect(EN_MESSAGES['me.dataMode']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(src).toContain('bootstrapError');
    expect(src).toContain('refreshProfile');
    expect(src).toContain('TOUCH_TARGET_MIN');
    expect(src).not.toContain('·');
    expect(src).not.toContain('✦');
  });

  it('wires StoreKit 2 subscription and add-on pack billing cleanly in app/recharge.tsx', async () => {
    const src = await readRepoFile('app/recharge.tsx');

    expect(src).toContain("dataMode === 'live'");
    expect(src).toContain('SubscriptionPaywallSheet');
    expect(src).toContain('purchaseProduct');
    expect(src).toContain('restorePurchases');
    expect(src).toContain('refreshProfile');
    expect(src).toContain('TOUCH_TARGET_MIN');
    expect(src).not.toContain('openWebWallet');
    expect(src).not.toContain('前往网页钱包充值');
    expect(src).not.toContain('·');
    expect(src).not.toContain('✦');
  });

  it('enforces TOUCH_TARGET_MIN across OverlayHeader creditPill and ReferenceTemplateCarousel controls', async () => {
    const [headerSrc, carouselSrc] = await Promise.all([
      readRepoFile('src/components/ui/OverlayHeader.tsx'),
      readRepoFile('src/components/ui/ReferenceTemplateCarousel.tsx'),
    ]);

    expect(headerSrc).toMatch(/creditPill:\s*\{[\s\S]*?minHeight:\s*TOUCH_TARGET_MIN/);
    expect(carouselSrc).toMatch(/muteBtn:\s*\{[\s\S]*?width:\s*TOUCH_TARGET_MIN,\s*height:\s*TOUCH_TARGET_MIN/);
    expect(carouselSrc).toMatch(/remakeBtn:\s*\{[\s\S]*?minHeight:\s*TOUCH_TARGET_MIN/);
  });
});
