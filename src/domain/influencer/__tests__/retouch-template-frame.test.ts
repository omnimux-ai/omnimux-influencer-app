import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import {
  appendRetouchTemplateFrameReference,
  buildRetouchTemplateFrameReference,
  resolveRetouchSourceSheetOptions,
  resolveRetouchTemplateFrameBackPhase,
  resolveRetouchTemplateFrameTitle,
} from '../retouch-template-frame';
import type { StylingCustomUploadItem } from '../styling';

const bunRuntime = (
  globalThis as unknown as {
    Bun: { file: (u: URL) => { text: () => Promise<string> } };
  }
).Bun;

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(`../../../../${relPath}`, import.meta.url)).text();
}

describe('retouch-template-frame domain rules', () => {
  it('resolves controlled titles and back-navigation phases', () => {
    expect(resolveRetouchTemplateFrameTitle('template')).toBe('爆款模板');
    expect(resolveRetouchTemplateFrameTitle('scrubber')).toBe('截取画面');
    expect(resolveRetouchTemplateFrameBackPhase('template')).toBeNull();
    expect(resolveRetouchTemplateFrameBackPhase('scrubber')).toBe('template');
  });

  it('builds sanitized template_frame references with optional metadata', () => {
    const built = buildRetouchTemplateFrameReference({
      id: 'template-frame-1',
      uri: 'file:///cache/starmiro-frame-1.jpg',
      templateTitle: '  财阀千金 · 晚宴回眸  ',
      bytes: 4096,
      mimeType: 'image/jpeg',
    });
    expect(built).toEqual({
      id: 'template-frame-1',
      uri: 'file:///cache/starmiro-frame-1.jpg',
      source: 'template_frame',
      title: '财阀千金 晚宴回眸',
      bytes: 4096,
      mimeType: 'image/jpeg',
    });

    const fallback = buildRetouchTemplateFrameReference({
      id: 'template-frame-2',
      uri: 'file:///cache/starmiro-frame-2.jpg',
      templateTitle: '   ',
      bytes: 0,
    });
    expect(fallback).toEqual({
      id: 'template-frame-2',
      uri: 'file:///cache/starmiro-frame-2.jpg',
      source: 'template_frame',
      title: '模板画面',
    });
  });

  it('appends, deduplicates, and enforces single-ref vs multi-ref and total-image caps', () => {
    const first: StylingCustomUploadItem = buildRetouchTemplateFrameReference({
      id: 'tf-1',
      uri: 'file:///cache/starmiro-frame-1.jpg',
      templateTitle: '千金穿搭',
    });
    const second: StylingCustomUploadItem = buildRetouchTemplateFrameReference({
      id: 'tf-2',
      uri: 'file:///cache/starmiro-frame-2.jpg',
      templateTitle: '清冷氛围',
    });

    expect(
      appendRetouchTemplateFrameReference({
        current: [],
        candidate: first,
        maxReferences: 9,
        supportsMultipleReferences: true,
        maxTotalImages: 10,
      }),
    ).toEqual({ ok: true, next: [first] });

    expect(
      appendRetouchTemplateFrameReference({
        current: [first],
        candidate: first,
        maxReferences: 9,
        supportsMultipleReferences: true,
        maxTotalImages: 10,
      }),
    ).toEqual({ ok: true, next: [first] });

    expect(
      appendRetouchTemplateFrameReference({
        current: [first],
        candidate: second,
        maxReferences: 9,
        supportsMultipleReferences: true,
        maxTotalImages: 10,
      }),
    ).toEqual({ ok: true, next: [first, second] });

    expect(
      appendRetouchTemplateFrameReference({
        current: [first],
        candidate: second,
        maxReferences: 1,
        supportsMultipleReferences: false,
        maxTotalImages: 10,
      }),
    ).toEqual({ ok: false, reason: '当前服务端暂仅支持 1 张修图参考图' });

    expect(
      appendRetouchTemplateFrameReference({
        current: [first, second],
        candidate: buildRetouchTemplateFrameReference({
          id: 'tf-3',
          uri: 'file:///cache/starmiro-frame-3.jpg',
          templateTitle: '法式复古',
        }),
        maxReferences: 2,
        supportsMultipleReferences: true,
        maxTotalImages: 10,
      }),
    ).toEqual({ ok: false, reason: '原片与参考图合计最多 10 张，请先移除部分图片' });
  });

  it('keeps album and viral template options available when cloud categories are empty', () => {
    expect(resolveRetouchSourceSheetOptions({ cloudCategoryCount: 3 })).toEqual({
      showCloudAssets: true,
      albumVariant: 'secondary',
    });
    expect(resolveRetouchSourceSheetOptions({ cloudCategoryCount: 0 })).toEqual({
      showCloudAssets: false,
      albumVariant: 'primary',
    });
  });

  it('wires RetouchTemplateFrameSheet cleanly into StylingWorkbench using shared primitives', async () => {
    const [workbenchSrc, sheetSrc] = await Promise.all([
      readModuleOrSplitSource('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('src/components/identity/RetouchTemplateFrameSheet.tsx'),
    ]);

    expect(workbenchSrc).toContain("label={t('styling.templateFrameBtn')}");
    expect(ZH_CN_MESSAGES['styling.templateFrameBtn']).toBe('爆款模板截取');
    expect(EN_MESSAGES['styling.templateFrameBtn']).toBeTruthy();
    expect(EN_MESSAGES['styling.templateFrameBtn']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(workbenchSrc).toContain('RetouchTemplateFrameSheet');
    expect(workbenchSrc).toContain('resolveRetouchSourceSheetOptions');
    expect(workbenchSrc).toContain('appendRetouchTemplateFrameReference');
    expect(workbenchSrc).toContain('retouchTemplateSheetOpen');

    expect(sheetSrc).toContain('ExploreTemplatePickerGrid');
    expect(sheetSrc).toContain('VideoFrameScrubber');
    expect(sheetSrc).toContain('BottomSheetModal');
    expect(sheetSrc).toContain('presentation="overlay"');
    expect(sheetSrc).toContain('avoidKeyboard={false}');
    expect(sheetSrc).toContain('buildTemplateRefVideo');
    expect(sheetSrc).toContain('saveMediaToPhotoLibrary');
    expect(sheetSrc).toContain('cleanupCapturedFrameFile');
    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');
    expect(sheetSrc).not.toContain('抽帧');
  });
});
