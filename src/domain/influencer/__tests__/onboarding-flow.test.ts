import { describe, expect, it } from 'bun:test';

const readRepoFile = (relPath: string) =>
  (globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

describe('M2 creator onboarding flow contracts', () => {
  it('wires 3-step women-only onboarding sheet cleanly without middle dots or redundant success toasts', async () => {
    const [sheetSrc, guideSrc, layoutSrc] = await Promise.all([
      readRepoFile('src/components/onboarding/CreatorOnboardingSheet.tsx'),
      readRepoFile('src/components/onboarding/FreeMultiviewGuideSheet.tsx'),
      readRepoFile('app/_layout.tsx'),
    ]);

    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');
    expect(sheetSrc).toContain('shouldPromptCreatorOnboarding');
    expect(sheetSrc).toContain('CREATOR_ROLE_OPTIONS');
    expect(sheetSrc).toContain('ONBOARDING_STYLE_CARDS');
    expect(sheetSrc).toContain('FEMALE_BODY_PRESETS');
    expect(sheetSrc).toContain('/multiview-modeling?onboardingFree=1&bodyPreset=');
    expect(sheetSrc).toContain('/identity-studio?styleHint=');
    expect(sheetSrc).not.toContain('useToastStore');

    expect(guideSrc).toContain('CreatorOnboardingSheet');
    expect(layoutSrc).toContain('feedEventQueue.flush()');
  });

  it('validates bodyPreset in multiview-modeling and forwards styleHint in identity-studio without altering default unselected state', async () => {
    const [modelingSrc, studioSrc, workbenchSrc] = await Promise.all([
      readRepoFile('app/multiview-modeling.tsx'),
      readRepoFile('app/identity-studio.tsx'),
      readRepoFile('src/components/identity/StylingWorkbench.tsx'),
    ]);

    expect(modelingSrc).toContain('isFemaleBodyPresetId(bodyPreset)');
    expect(studioSrc).toContain('onboardingStyleHint={styleHint}');
    expect(workbenchSrc).toContain('resolveOnboardingStylePresetHint');
    expect(workbenchSrc).toContain('useState<Selection>({})');
    expect(workbenchSrc).not.toContain('·');
    expect(workbenchSrc).not.toContain('✦');
  });
});
