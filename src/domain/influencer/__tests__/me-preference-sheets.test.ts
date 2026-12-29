import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import { extractTemplatePlaceholders } from '../locale';

interface BunFileReader {
  file: (u: URL) => { text: () => Promise<string> };
}

const readRepoFile = (relPath: string) =>
  (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

describe('me preference bottom sheets contract', () => {
  it('keeps theme accent and language rows collapsed in app/me.tsx and mounts bottom sheets', async () => {
    const meSrc = await readRepoFile('app/me.tsx');

    expect(meSrc).toContain('const [themePickerOpen, setThemePickerOpen] = useState(false);');
    expect(meSrc).toContain('const [languagePickerOpen, setLanguagePickerOpen] = useState(false);');
    expect(meSrc).toContain('if (!focused && (themePickerOpen || languagePickerOpen))');
    expect(meSrc).toContain('<ThemeAccentPickerSheet');
    expect(meSrc).toMatch(/\{supportsLanguageSwitch \?\s*\(\s*<LanguagePickerSheet/);
    expect(meSrc).toContain("t('me.languageA11y', { label: languageLabel })");

    // Inline accordion controls and expanded state should be completely removed.
    expect(meSrc).not.toContain('themeSwatchPanel');
    expect(meSrc).not.toContain('ChevronDown');
    expect(meSrc).not.toContain('ChevronUp');
    expect(meSrc).not.toContain('accessibilityState={{ expanded:');
  });

  it('presents ThemeAccentPickerSheet and LanguagePickerSheet via overlay BottomSheetModal with auto height', async () => {
    const sheetsSrc = await readRepoFile('src/components/me/MePreferenceSheets.tsx');

    expect(sheetsSrc.match(/<BottomSheetModal/g)?.length).toBe(2);
    expect(sheetsSrc.match(/presentation="overlay"/g)?.length).toBe(2);
    expect(sheetsSrc).not.toContain('scrollable={false}');
    expect(sheetsSrc).toContain('THEME_ACCENT_ORDER');
    expect(sheetsSrc).toContain('LOCALE_OPTION_ORDER');
    expect(sheetsSrc.match(/accessibilityRole="radiogroup"/g)?.length).toBe(2);
    expect(sheetsSrc.match(/accessibilityRole="radio"/g)?.length).toBe(2);
    expect(sheetsSrc.match(/checked:\s*selected/g)?.length).toBe(2);
    expect(sheetsSrc).toContain('TOUCH_TARGET_MIN');
    expect(sheetsSrc).toContain('onSelect(id);');
    expect(sheetsSrc).toContain('onSelect(pref);');
    expect(sheetsSrc.match(/onClose\(\);/g)?.length).toBe(2);
    expect(sheetsSrc).not.toContain('showToast');
    expect(sheetsSrc).not.toContain('useToastStore');
    expect(sheetsSrc).not.toContain('·');
    expect(sheetsSrc).not.toContain('✦');
  });

  it('defines matching zh-CN and en accessibility labels for the language sheet', () => {
    expect(ZH_CN_MESSAGES['me.languageA11y']).toBe('语言，当前{{label}}');
    expect(ZH_CN_MESSAGES['me.languageOptionsA11y']).toBe('语言选项');
    expect(EN_MESSAGES['me.languageA11y']).toBe('Language, current {{label}}');
    expect(EN_MESSAGES['me.languageOptionsA11y']).toBe('Language options');
    expect(extractTemplatePlaceholders(EN_MESSAGES['me.languageA11y'])).toEqual(
      extractTemplatePlaceholders(ZH_CN_MESSAGES['me.languageA11y']),
    );
    expect(EN_MESSAGES['me.languageA11y']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(EN_MESSAGES['me.languageOptionsA11y']).not.toMatch(/[\u4e00-\u9fff·✦]/);
  });
});
