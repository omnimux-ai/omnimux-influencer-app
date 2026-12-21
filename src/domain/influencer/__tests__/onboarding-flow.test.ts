import { describe, expect, it } from 'bun:test';
import {
  parseStylingGuideParam,
  resolveInitialStylingActiveCategory,
  resolveOnboardingThreeViewGuideStep,
} from '../styling';

const readRepoFile = (relPath: string) =>
  (globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

describe('M2 creator onboarding flow contracts', () => {
  it('wires 3-step women-only onboarding sheet cleanly without styleHint, middle dots, or redundant toasts', async () => {
    const [sheetSrc, guideSrc, layoutSrc] = await Promise.all([
      readRepoFile('src/components/onboarding/CreatorOnboardingSheet.tsx'),
      readRepoFile('src/components/onboarding/FreeMultiviewGuideSheet.tsx'),
      readRepoFile('app/_layout.tsx'),
    ]);

    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');
    expect(sheetSrc).not.toContain('styleHint');
    expect(sheetSrc).toContain('shouldPromptCreatorOnboarding');
    expect(sheetSrc).toContain('CREATOR_ROLE_OPTIONS');
    expect(sheetSrc).toContain('ONBOARDING_STYLE_CARDS');
    expect(sheetSrc).toContain('FEMALE_BODY_PRESETS');
    expect(sheetSrc).toContain('/identity-studio?view=three_view&guide=onboarding_three_view');
    expect(sheetSrc).toContain("router.push('/identity-studio')");
    expect(sheetSrc).not.toContain('/multiview-modeling');
    expect(sheetSrc).not.toContain('useToastStore');

    expect(guideSrc).toContain('CreatorOnboardingSheet');
    expect(layoutSrc).toContain('feedEventQueue.flush()');
  });

  it('keeps identity-studio free of styleHint and wires inline two-step three-view guidance', async () => {
    const [studioSrc, workbenchSrc] = await Promise.all([
      readRepoFile('app/identity-studio.tsx'),
      readRepoFile('src/components/identity/StylingWorkbench.tsx'),
    ]);

    expect(studioSrc).toContain('initialOutputViewMode={initialOutputViewMode}');
    expect(studioSrc).toContain('guideMode={guideMode}');
    expect(studioSrc).toContain('parseStylingGuideParam');
    expect(studioSrc).toContain('onGuideStepChange={setOnboardingGuideStep}');
    expect(studioSrc).not.toContain('styleHint');
    expect(studioSrc).not.toContain('onboardingStyleHint');

    expect(workbenchSrc).toContain('resolveInitialStylingActiveCategory');
    expect(workbenchSrc).toContain('resolveOnboardingThreeViewGuideStep');
    expect(workbenchSrc).toContain('useState<Selection>({})');
    expect(workbenchSrc).not.toContain('styleHint');
    expect(workbenchSrc).not.toContain('onboardingStyleHint');
    expect(workbenchSrc).not.toContain('resolveOnboardingStylePresetHint');
    expect(workbenchSrc).not.toContain('·');
    expect(workbenchSrc).not.toContain('✦');
  });

  it('resolves studio guide params, initial category collapse, and step transitions cleanly', () => {
    expect(parseStylingGuideParam('onboarding_three_view')).toBe('onboarding_three_view');
    expect(parseStylingGuideParam('other')).toBeUndefined();
    expect(parseStylingGuideParam(null)).toBeUndefined();

    expect(resolveInitialStylingActiveCategory('onboarding_three_view')).toBeNull();
    expect(resolveInitialStylingActiveCategory(undefined)).toBe('preset');

    const base = {
      guideMode: 'onboarding_three_view' as const,
      dismissed: false,
      hasSubject: false,
      isResultMode: false,
      isRetouchMode: false,
      isGenerating: false,
      hasActiveCategoryTray: false,
    };

    expect(resolveOnboardingThreeViewGuideStep(base)).toBe('pick_photo');
    expect(resolveOnboardingThreeViewGuideStep({ ...base, hasSubject: true })).toBe(
      'ready_to_generate',
    );
    expect(resolveOnboardingThreeViewGuideStep({ ...base, guideMode: undefined })).toBeNull();
    expect(resolveOnboardingThreeViewGuideStep({ ...base, dismissed: true })).toBeNull();
    expect(
      resolveOnboardingThreeViewGuideStep({ ...base, hasSubject: true, isResultMode: true }),
    ).toBeNull();
    expect(
      resolveOnboardingThreeViewGuideStep({ ...base, hasSubject: true, isRetouchMode: true }),
    ).toBeNull();
    expect(
      resolveOnboardingThreeViewGuideStep({ ...base, hasSubject: true, isGenerating: true }),
    ).toBeNull();
    expect(
      resolveOnboardingThreeViewGuideStep({
        ...base,
        hasSubject: true,
        hasActiveCategoryTray: true,
      }),
    ).toBeNull();
  });
});
