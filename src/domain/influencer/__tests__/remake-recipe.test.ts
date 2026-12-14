import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_STYLE_OVERRIDES,
  compileRemakePrompt,
  countIdentityShots,
  hasCustomStyleOverrides,
  parseExtractLink,
  resolveRemakeMotionMode,
} from '../remake-recipe';

describe('converged remake recipe', () => {
  it('routes all-follow overrides to replace, single non-scene overrides to motion, and custom scene to recreate', () => {
    expect(resolveRemakeMotionMode(DEFAULT_STYLE_OVERRIDES)).toBe('replace');
    expect(hasCustomStyleOverrides(DEFAULT_STYLE_OVERRIDES)).toBe(false);

    const outfitOnly = { ...DEFAULT_STYLE_OVERRIDES, outfit: 'velvet' };
    expect(resolveRemakeMotionMode(outfitOnly)).toBe('motion');
    expect(hasCustomStyleOverrides(outfitOnly)).toBe(true);

    const hairAndStyle = { ...DEFAULT_STYLE_OVERRIDES, hair: 'wave', style: 'porcelain' };
    expect(resolveRemakeMotionMode(hairAndStyle)).toBe('motion');

    const sceneOverride = { ...DEFAULT_STYLE_OVERRIDES, outfit: 'silk', scene: 'beach' };
    expect(resolveRemakeMotionMode(sceneOverride)).toBe('recreate');
  });

  it('compiles identity lock and active style overrides cleanly without middle dots', () => {
    const prompt = compileRemakePrompt(
      {
        name: '晚宴本尊',
        polishLabel: '冷白通透',
        makeupLabel: '财阀千金',
        has360: true,
      },
      { ...DEFAULT_STYLE_OVERRIDES, outfit: 'velvet', scene: 'gala_hall' },
      { outfit: '丝绒礼服', scene: '晚宴大厅' },
    );

    expect(prompt).toContain('晚宴本尊');
    expect(prompt).toContain('360° 锁脸保真');
    expect(prompt).toContain('服装替换 丝绒礼服');
    expect(prompt).toContain('场景替换 晚宴大厅');
    expect(prompt).not.toContain('头发');
    expect(prompt).not.toContain('·');
  });

  it('counts captured streamer angles across front, half, and full slots', () => {
    expect(countIdentityShots({})).toBe(0);
    expect(countIdentityShots({ front: 'file://front.jpg' })).toBe(1);
    expect(countIdentityShots({ front: 'file://a.jpg', half: 12, full: 'file://b.jpg' })).toBe(3);
  });

  it('parses Douyin, Xiaohongshu, Kuaishou, generic, and empty share links', () => {
    const empty = parseExtractLink('   ');
    expect(empty.ok).toBe(false);

    const dy = parseExtractLink('https://v.douyin.com/starmiro-demo/');
    expect(dy).toMatchObject({ ok: true, platform: '抖音', presetKey: 'kpop' });

    const xhs = parseExtractLink('http://xhslink.com/abc123');
    expect(xhs).toMatchObject({ ok: true, platform: '小红书', presetKey: 'knit' });

    const ks = parseExtractLink('https://v.kuaishou.com/demo');
    expect(ks).toMatchObject({ ok: true, platform: '快手', presetKey: 'beach' });

    const generic = parseExtractLink('https://example.com/video.mp4');
    expect(generic).toMatchObject({ ok: true, platform: '无水印', presetKey: 'gala' });
  });
});
