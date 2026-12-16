import { describe, expect, it } from 'bun:test';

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
    expect(src.match(/<Switch\b/g) ?? []).toHaveLength(1);
    expect(src).toContain('链接体验改进');
    expect(src).toContain('linkTelemetryEnabled');
    expect(src).toContain('setLinkTelemetryEnabled');
    expect(src).toContain('devPanelOpen');
    expect(src).toContain('开发者调试');
    expect(src).toContain('数据源模式');
    expect(src).toContain('bootstrapError');
    expect(src).toContain('refreshProfile');
    expect(src).toContain('TOUCH_TARGET_MIN');
    expect(src).not.toContain('·');
    expect(src).not.toContain('✦');
  });

  it('keeps Live recharge honest via web wallet redirect and balance refresh in app/recharge.tsx', async () => {
    const src = await readRepoFile('app/recharge.tsx');

    expect(src).toContain("dataMode === 'live'");
    expect(src).toContain('RECHARGE_PACKS');
    expect(src).toContain('前往网页钱包充值');
    expect(src).toContain('登录后充值');
    expect(src).toContain('模拟充值');
    expect(src).toContain('网页钱包充值');
    expect(src).toContain('refreshProfile');
    expect(src).toContain('openingWallet');
    expect(src).toContain('TOUCH_TARGET_MIN');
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
