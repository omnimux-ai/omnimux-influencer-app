import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import {
  buildIdentityFromCompletedTask,
  reconcileAutoDefaultIdentityTasks,
} from '../live-adapters';
import {
  ONBOARDING_LIVE_SCREENSHOT_PROMPT,
  compileStylingRecipePrompt,
  compileStylingRequestPayload,
  parseStylingGuideParam,
  resolveInitialStylingActiveCategory,
  resolveInitialStylingPrompt,
  resolveOnboardingStudioGuideStep,
} from '../styling';
import type { InfluencerTask, StreamerIdentity } from '../types';

const readRepoFile = (relPath: string) =>
  (globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

describe('M2 creator onboarding flow contracts', () => {
  it('wires fullscreen welcome screen with bundled hero backdrop and 2-step women-only onboarding sheet without middle dots or misleading free-video copy', async () => {
    const [sheetSrc, readySrc, layoutSrc] = await Promise.all([
      readRepoFile('src/components/onboarding/CreatorOnboardingSheet.tsx'),
      readRepoFile('src/components/onboarding/OnboardingPortraitReadySheet.tsx'),
      readRepoFile('app/_layout.tsx'),
    ]);

    const heroAssetFile = (
      globalThis as unknown as {
        Bun: { file: (u: URL) => { exists: () => Promise<boolean>; size: number } };
      }
    ).Bun.file(new URL('../../../../assets/starmiro/onboarding_hero_bg.webp', import.meta.url));
    expect(await heroAssetFile.exists()).toBe(true);
    expect(heroAssetFile.size).toBeGreaterThan(0);
    expect(heroAssetFile.size).toBeLessThanOrEqual(300 * 1024);

    for (const relAsset of [
      'assets/starmiro/onboarding_role_talent.webp',
      'assets/starmiro/onboarding_role_commerce.webp',
      'assets/starmiro/onboarding_role_blogger.webp',
      'assets/starmiro/onboarding_role_mcn.webp',
    ]) {
      const f = (
        globalThis as unknown as {
          Bun: { file: (u: URL) => { exists: () => Promise<boolean>; size: number } };
        }
      ).Bun.file(new URL(`../../../../${relAsset}`, import.meta.url));
      expect(await f.exists()).toBe(true);
      expect(f.size).toBeGreaterThan(0);
      expect(f.size).toBeLessThanOrEqual(300 * 1024);
    }

    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');
    expect(sheetSrc).not.toContain('styleHint');
    expect(sheetSrc).not.toContain('ONBOARDING_STYLE_CARDS');
    expect(sheetSrc).not.toContain('跳过引导');
    expect(sheetSrc).not.toContain('label="下一步"');
    expect(sheetSrc).toContain("'welcome'");
    expect(sheetSrc).toContain('MEDIA_ASSETS.onboardingHeroBg');
    expect(sheetSrc).toContain("t('onboarding.welcomeTitle')");
    expect(ZH_CN_MESSAGES['onboarding.welcomeTitle']).toContain('一张照片');
    expect(ZH_CN_MESSAGES['onboarding.welcomeTitle']).toContain('拍出百变爆款');
    expect(EN_MESSAGES['onboarding.welcomeTitle']).toBeTruthy();
    expect(EN_MESSAGES['onboarding.welcomeTitle']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain("t('onboarding.welcomeDesc')");
    expect(ZH_CN_MESSAGES['onboarding.welcomeDesc']).toContain('专为女性主播与博主打造，');
    expect(ZH_CN_MESSAGES['onboarding.welcomeDesc']).toContain('保留真实出镜形象，换妆造、拍同款短视频');
    expect(EN_MESSAGES['onboarding.welcomeDesc']).toBeTruthy();
    expect(EN_MESSAGES['onboarding.welcomeDesc']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain("label={t('common.continue')}");
    expect(ZH_CN_MESSAGES['common.continue']).toBe('继续');
    expect(EN_MESSAGES['common.continue']).toBeTruthy();
    expect(EN_MESSAGES['common.continue']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain('GradientScrim');
    expect(sheetSrc).toContain('ONBOARDING_ROLE_CARDS');
    expect(sheetSrc).toContain('useSafeAreaInsets');
    expect(sheetSrc).toContain('const totalSteps = 2;');
    expect(sheetSrc).toContain('shouldPromptCreatorOnboarding');
    expect(sheetSrc).toContain('CREATOR_ROLE_OPTIONS');
    expect(sheetSrc).toContain('isFreeOnboardingPortraitEligible');
    expect(sheetSrc).toContain("t('onboarding.importFree')");
    expect(ZH_CN_MESSAGES['onboarding.importFree']).toBe('免费导入直播截图');
    expect(EN_MESSAGES['onboarding.importFree']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain('/identity-studio?view=single&guide=onboarding_live_portrait');
    expect(sheetSrc).toContain("t('onboarding.importPaid')");
    expect(ZH_CN_MESSAGES['onboarding.importPaid']).toBe('导入直播截图');
    expect(EN_MESSAGES['onboarding.importPaid']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain('launchImageLibraryAsync');
    expect(sheetSrc).toContain('validateImageCandidate');
    expect(sheetSrc).toContain("prepareStudio('fresh', undefined, { uri: asset.uri, meta: pickedMeta })");
    expect(sheetSrc).toContain("router.push('/identity-studio')");
    expect(sheetSrc).not.toContain('生成直播形象');
    expect(sheetSrc).not.toContain('/multiview-modeling');
    expect(sheetSrc).not.toContain('onboarding_three_view');
    expect(sheetSrc).not.toContain("'success'");

    expect(readySrc).toContain('selectOnboardingAhaTemplates');
    for (const [key, expectedZh] of [
      ['onboarding.readySectionTitle', '为你的形象挑好的模板'],
      ['onboarding.readyBrowseAll', '免费逛全部模板'],
      ['onboarding.readyFooterNote', '浏览与收藏免费，生成同款视频按星钻计费'],
      ['onboarding.readyTemplateUnavailable', '该模板暂不可直接拍同款，请从首页选择其他模板'],
    ] as const) {
      expect(readySrc).toContain(`t('${key}')`);
      expect(ZH_CN_MESSAGES[key]).toBe(expectedZh);
      expect(EN_MESSAGES[key]).toBeTruthy();
      expect(EN_MESSAGES[key]).not.toMatch(/[\u4e00-\u9fff·✦]/);
    }
    expect(readySrc).toContain('useToastStore');
    expect(readySrc).toContain('formatTemplateDurationSec(template.duration)');
    expect(readySrc).not.toContain('${template.duration}s');
    expect(readySrc).not.toContain('先拍一条试试');
    expect(readySrc).not.toContain('·');

    expect(layoutSrc).toContain('<CreatorOnboardingSheet />');
    expect(layoutSrc).not.toContain('FreeMultiviewGuideSheet');
    expect(sheetSrc).toContain("t('onboarding.skip')");
    expect(layoutSrc).toContain('OnboardingPortraitReadySheet');
    expect(layoutSrc).toContain('feedEventQueue.flush()');
  });

  it('keeps identity-studio free of styleHint and wires preset prompt and auto-default identity persistence', async () => {
    const [studioSrc, workbenchSrc, storeSrc] = await Promise.all([
      readRepoFile('app/identity-studio.tsx'),
      readModuleOrSplitSource('src/components/identity/StylingWorkbench.tsx'),
      readModuleOrSplitSource('src/stores/workbench-store.ts'),
    ]);

    expect(studioSrc).toContain('initialOutputViewMode={initialOutputViewMode}');
    expect(studioSrc).toContain('guideMode={guideMode}');
    expect(studioSrc).toContain('parseStylingGuideParam');
    expect(studioSrc).toContain('onGuideStepChange={setOnboardingGuideStep}');
    expect(studioSrc).toContain("t('studio.generateLook')");
    expect(ZH_CN_MESSAGES['studio.generateLook']).toBe('生成形象');
    expect(EN_MESSAGES['studio.generateLook']).toBeTruthy();
    expect(EN_MESSAGES['studio.generateLook']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(studioSrc).not.toContain('styleHint');
    expect(studioSrc).not.toContain('onboardingStyleHint');

    expect(workbenchSrc).toContain('ONBOARDING_LIVE_SCREENSHOT_PROMPT');
    expect(workbenchSrc).toContain('resolveInitialStylingActiveCategory');
    expect(workbenchSrc).toContain('resolveInitialStylingPrompt');
    expect(workbenchSrc).toContain('resolveOnboardingStudioGuideStep');
    expect(workbenchSrc).toContain('autoSaveAsDefaultIdentity: isOnboardingLivePortrait');
    expect(workbenchSrc).toContain('studioInitialSubject');
    expect(workbenchSrc).toContain("t('styling.uploadLiveShot')");
    expect(ZH_CN_MESSAGES['styling.uploadLiveShot']).toBe('上传直播截图');
    expect(EN_MESSAGES['styling.uploadLiveShot']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(workbenchSrc).toContain('useState<Selection>(() => savedDraft?.selection ?? {})');
    expect(workbenchSrc).not.toContain('styleHint');
    expect(workbenchSrc).not.toContain('onboardingStyleHint');
    expect(workbenchSrc).not.toContain('resolveOnboardingStylePresetHint');
    expect(workbenchSrc).not.toContain('onboarding_three_view');
    expect(workbenchSrc).not.toContain('·');
    expect(workbenchSrc).not.toContain('✦');

    expect(workbenchSrc).toContain('canUseFreeOnboardingSingleView');
    expect(workbenchSrc).toContain("t('styling.freeOnce')");
    expect(ZH_CN_MESSAGES['styling.freeOnce']).toBe('限免 1 次');
    expect(EN_MESSAGES['styling.freeOnce']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(storeSrc).toContain('StudioInitialSubjectDraft');
    expect(storeSrc).toContain('studioInitialSubject: StudioInitialSubjectDraft | null');
    expect(storeSrc).toContain('autoSaveAsDefaultIdentity?: boolean');
    expect(storeSrc).toContain('pendingAutoDefaultIdentityTaskIds');
    expect(storeSrc).toContain('onboardingReadyIdentityId');
    expect(storeSrc).toContain('analyzeLiveScreenshotAsync');
    expect(storeSrc).toContain('use_free_onboarding_single_view');
    expect(storeSrc).toContain('buildIdentityFromCompletedTask');
    expect(storeSrc).toContain('reconcileAutoDefaultIdentityTasks');
  });

  it('resolves studio guide params, initial category collapse, prompt prefill, and step transitions cleanly', () => {
    expect(parseStylingGuideParam('onboarding_live_portrait')).toBe('onboarding_live_portrait');
    expect(parseStylingGuideParam('onboarding_three_view')).toBeUndefined();
    expect(parseStylingGuideParam('other')).toBeUndefined();
    expect(parseStylingGuideParam(null)).toBeUndefined();

    expect(resolveInitialStylingActiveCategory('onboarding_live_portrait')).toBeNull();
    expect(resolveInitialStylingActiveCategory(undefined)).toBe('preset');

    expect(resolveInitialStylingPrompt('onboarding_live_portrait')).toBe(
      ONBOARDING_LIVE_SCREENSHOT_PROMPT,
    );
    expect(resolveInitialStylingPrompt(undefined)).toBe('');

    const base = {
      guideMode: 'onboarding_live_portrait' as const,
      dismissed: false,
      hasSubject: false,
      isResultMode: false,
      isRetouchMode: false,
      isGenerating: false,
      hasActiveCategoryTray: false,
    };

    expect(resolveOnboardingStudioGuideStep(base)).toBe('pick_photo');
    expect(resolveOnboardingStudioGuideStep({ ...base, hasSubject: true })).toBe(
      'ready_to_generate',
    );
    expect(resolveOnboardingStudioGuideStep({ ...base, guideMode: undefined })).toBeNull();
    expect(resolveOnboardingStudioGuideStep({ ...base, dismissed: true })).toBeNull();
    expect(
      resolveOnboardingStudioGuideStep({ ...base, hasSubject: true, isResultMode: true }),
    ).toBeNull();
    expect(
      resolveOnboardingStudioGuideStep({ ...base, hasSubject: true, isRetouchMode: true }),
    ).toBeNull();
    expect(
      resolveOnboardingStudioGuideStep({ ...base, hasSubject: true, isGenerating: true }),
    ).toBeNull();
    expect(
      resolveOnboardingStudioGuideStep({
        ...base,
        hasSubject: true,
        hasActiveCategoryTray: true,
      }),
    ).toBeNull();
  });

  it('compiles the onboarding live-screenshot prompt verbatim for single-view generation with empty selection', () => {
    const compiledPrompt = compileStylingRecipePrompt({
      outputViewMode: 'single',
      selection: {},
      userPrompt: ONBOARDING_LIVE_SCREENSHOT_PROMPT,
      preserveUnselectedOriginal: true,
    });
    expect(compiledPrompt).toBe('保留人物形象一致，保持画面干净，白灰色背景');

    const payload = compileStylingRequestPayload({
      outputViewMode: 'single',
      subjectImages: ['https://example.com/live-frame.jpg'],
      selection: {},
      prompt: compiledPrompt,
      aspectRatio: 'auto',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
    });
    expect(payload.ok).toBe(true);
    if (payload.ok) {
      expect(payload.payload.prompt).toBe('保留人物形象一致，保持画面干净，白灰色背景');
      expect(payload.payload.aspect_ratio).toBe('auto');
      expect(payload.payload.selection).toEqual({});
    }
  });

  it('builds and reconciles auto-default identity tasks across succeeded, duplicate, failed, and unrelated states', () => {
    const existingIdentity: StreamerIdentity = {
      id: 'existing_1',
      name: '原有形象',
      shotsCount: 1,
      has360: false,
      polishLevel: 'studio',
      polishLabel: '原片',
      makeupId: 'raw',
      makeupLabel: '原片',
      previewAsset: 'https://example.com/old.jpg',
      shots: { front: 'https://example.com/old.jpg' },
      isDemo: false,
    };

    const succeededTask: InfluencerTask = {
      task_id: 'styl_101',
      kind: 'styling',
      status: 'succeeded',
      title: '直播形象',
      progress: 100,
      image_uri: 'https://example.com/out-101.jpg',
      created_at: 1,
      input: {
        model: 'gpt-image-2.6',
        prompt: ONBOARDING_LIVE_SCREENSHOT_PROMPT,
        aspect_ratio: 'auto',
        resolution: '1K',
      },
    };

    const built = buildIdentityFromCompletedTask(succeededTask);
    expect(built).not.toBeNull();
    expect(built?.id).toBe('gw_styl_101');
    expect(built?.name).toBe('直播形象');
    expect(built?.polishLabel).toBe('真人妆造');
    expect(built?.isDemo).toBe(false);
    expect(built?.remoteShots?.front).toBe('https://example.com/out-101.jpg');

    // Non-pending succeeded task is ignored.
    const untouched = reconcileAutoDefaultIdentityTasks({
      identities: [existingIdentity],
      tasks: [succeededTask],
      pendingTaskIds: {},
    });
    expect(untouched.promotedIdentityId).toBeNull();
    expect(untouched.pendingChanged).toBe(false);
    expect(untouched.identities).toHaveLength(1);

    // Pending succeeded task promotes and clears pending entry.
    const promoted = reconcileAutoDefaultIdentityTasks({
      identities: [existingIdentity],
      tasks: [succeededTask],
      pendingTaskIds: { styl_101: true },
    });
    expect(promoted.promotedIdentityId).toBe('gw_styl_101');
    expect(promoted.promotedTitle).toBe('直播形象');
    expect(promoted.pendingChanged).toBe(true);
    expect(promoted.pendingTaskIds).toEqual({});
    expect(promoted.identities).toHaveLength(2);
    expect(promoted.identities[0].id).toBe('gw_styl_101');

    // Duplicate task reuses existing record without duplicating.
    const deduped = reconcileAutoDefaultIdentityTasks({
      identities: promoted.identities,
      tasks: [succeededTask],
      pendingTaskIds: { styl_101: true },
    });
    expect(deduped.promotedIdentityId).toBe('gw_styl_101');
    expect(deduped.identities).toHaveLength(2);
    expect(deduped.pendingTaskIds).toEqual({});

    // Failed or failed_credits tasks clear pending entry without promoting.
    const failedTask: InfluencerTask = {
      ...succeededTask,
      task_id: 'styl_102',
      status: 'failed',
      image_uri: undefined,
    };
    const creditsFailedTask: InfluencerTask = {
      ...succeededTask,
      task_id: 'styl_103',
      status: 'failed_credits',
      image_uri: undefined,
    };
    const cleared = reconcileAutoDefaultIdentityTasks({
      identities: [existingIdentity],
      tasks: [failedTask, creditsFailedTask],
      pendingTaskIds: { styl_102: true, styl_103: true },
    });
    expect(cleared.promotedIdentityId).toBeNull();
    expect(cleared.pendingChanged).toBe(true);
    expect(cleared.pendingTaskIds).toEqual({});
    expect(cleared.identities).toHaveLength(1);
  });
});
