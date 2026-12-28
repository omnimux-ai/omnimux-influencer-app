import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES, ZH_MESSAGES } from '@/domain/i18n';
import { STYLE_DIMENSION_ORDER } from '../remake-style-dock';
import {
  STYLING_CATEGORY_LABELS_ZH,
  STYLING_MENU_CATEGORIES,
  STYLING_OPTION_LABELS_ZH,
} from '../styling';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
  fileURLToPath: (u: URL) => string;
  Glob: new (pattern: string) => {
    scanSync: (opts: { cwd: string }) => Iterable<string>;
  };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);
const REPO_ROOT_PATH = bunRuntime.fileURLToPath(REPO_ROOT_URL);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

describe('ui cleanliness contract', () => {
  it('contains no middle dot or stray decorative star symbols in app screens or components', async () => {
    const files = [
      ...Array.from(new bunRuntime.Glob('app/**/*.tsx').scanSync({ cwd: REPO_ROOT_PATH })),
      ...Array.from(new bunRuntime.Glob('src/components/**/*.tsx').scanSync({ cwd: REPO_ROOT_PATH })),
    ].sort();
    expect(files.length).toBeGreaterThan(0);

    for (const relPath of files) {
      const content = await readRepoText(relPath);
      expect(content).not.toContain('·');
      expect(content).not.toContain('✦');
    }
  });

  it('keeps non-essential badges, stat annotations, and promo subcopy removed across screens', async () => {
    const meSrc = await readRepoText('app/me.tsx');
    expect(meSrc).not.toContain('失败自动退钻');
    expect(meSrc).not.toContain('离线演示');

    const rechargeSrc = await readRepoText('app/recharge.tsx');
    expect(rechargeSrc).not.toContain('按次消耗');
    expect(rechargeSrc).not.toContain('失败自动退钻');
    expect(rechargeSrc).not.toContain('packTag');

    const studioSrc = await readRepoText('app/identity-studio.tsx');
    expect(studioSrc).not.toContain('SegmentedTrack');
    expect(studioSrc).not.toContain('多视角建模');

    const identitiesSrc = await readRepoText('app/identities.tsx');
    expect(identitiesSrc).not.toContain('previewTagsRow');
    expect(identitiesSrc).not.toContain('promptBox');
    expect(identitiesSrc).not.toContain('defaultBadge');
    expect(identitiesSrc).not.toContain('badge360');

    const remakeSrc = await readRepoText('app/remake.tsx');
    expect(remakeSrc).not.toContain('360° 锁脸');
    expect(remakeSrc).not.toContain('基础锁脸');

    const worksSrc = await readRepoText('app/works.tsx');
    expect(worksSrc).not.toContain('durPill');

    const carouselSrc = await readRepoText('src/components/ui/ReferenceTemplateCarousel.tsx');
    expect(carouselSrc).not.toContain('durationPill');
    expect(carouselSrc).not.toContain('counterPill');

    const workPreviewSrc = await readRepoText('src/components/ui/WorkPreviewModal.tsx');
    expect(workPreviewSrc).not.toContain('paramTagsRow');

    const templateModalSrc = await readRepoText('src/components/ui/TemplateVideoPreviewModal.tsx');
    expect(templateModalSrc).not.toContain('metaPill');

    const paywallSrc = await readRepoText('src/components/ui/PaywallModal.tsx');
    expect(paywallSrc).not.toContain('按次消耗');
    expect(paywallSrc).toContain('presentation="overlay"');
  });

  it('uses 爆款模板 for the home template section heading and states', async () => {
    const homeSrc = await readRepoText('app/index.tsx');
    expect(homeSrc).toContain("<Text style={styles.sectionTitle}>{t('home.trendingTemplates')}</Text>");
    expect(ZH_MESSAGES['home.trendingTemplates']).toBe('爆款模板');
    expect(EN_MESSAGES['home.trendingTemplates']).toBe('Trending');
    expect(homeSrc).not.toContain('参考视频模板');
    expect(homeSrc).not.toContain('参考模板');
  });

  it('uses 动作复刻 across Home, Remake header, and sibling toasts while preserving 爆款模板 and recreate mode label', async () => {
    const [homeSrc, remakeSrc, layoutSrc, previewSrc, adaptersSrc] = await Promise.all([
      readRepoText('app/index.tsx'),
      readRepoText('app/remake.tsx'),
      readRepoText('app/_layout.tsx'),
      readRepoText('src/components/ui/WorkPreviewModal.tsx'),
      readRepoText('src/domain/influencer/live-adapters.ts'),
    ]);

    expect(homeSrc).toContain("accessibilityLabel={t('home.motionRemake')}");
    expect(homeSrc).toContain("t('home.motionRemake')");
    expect(ZH_MESSAGES['home.motionRemake']).toBe('动作复刻');
    expect(EN_MESSAGES['home.motionRemake']).toBe('Motion Remake');
    expect(homeSrc).not.toContain('爆款复刻');
    expect(homeSrc).toContain("<Text style={styles.sectionTitle}>{t('home.trendingTemplates')}</Text>");

    expect(remakeSrc).toContain("title={t('remake.title')}");
    expect(ZH_MESSAGES['remake.title']).toBe('动作复刻');
    expect(remakeSrc).not.toContain('爆款复刻');

    expect(layoutSrc).toContain("translate('share.importedToRemake')");
    expect(ZH_MESSAGES['share.importedToRemake']).toBe('已导入参考视频并进入动作复刻');
    expect(layoutSrc).not.toContain('爆款复刻');

    expect(previewSrc).toContain("t('home.liveSelectRealVideo')");
    expect(ZH_MESSAGES['home.liveSelectRealVideo']).toBe('Live 模式请在动作复刻中选取真实参考视频');
    expect(previewSrc).not.toContain('爆款复刻');

    expect(adaptersSrc).toContain("'爆款复刻'");
  });

  it('uses 套装 instead of 套组, defaults styling options unselected, uses per-category 清除 button, and integrates bottom dock with square stage', async () => {
    const stylingDomainSrc = await readRepoText('src/domain/influencer/styling.ts');
    expect(stylingDomainSrc).not.toContain('套组');
    expect(stylingDomainSrc).toContain("label: '套装'");
    expect(stylingDomainSrc).toContain("preset: '套装'");

    const workbenchSrc = await readRepoText('src/components/identity/StylingWorkbench.tsx');
    expect(workbenchSrc).not.toContain('套组');
    expect(workbenchSrc).not.toContain('DEFAULT_STYLING_PRESET');
    expect(workbenchSrc).toContain('useState<Selection>({})');
    expect(workbenchSrc).toContain('useState<PreviewTargetState | null>(null)');
    expect(workbenchSrc).toContain('clearStylingCategoryDraft');
    expect(workbenchSrc).toContain('styles.clearCatBtn');
    expect(workbenchSrc).toContain("t('studio.clearCategory')");
    expect(ZH_MESSAGES['studio.clearCategory']).toBe('清除');
    expect(EN_MESSAGES['studio.clearCategory']).toBe('Clear');
    expect(workbenchSrc).not.toContain('panelTitle');
    expect(workbenchSrc).toContain('styles.bottomDock');
    expect(workbenchSrc).toContain('styles.templateTray');
    expect(workbenchSrc).toContain('styles.dockHairline');
    expect(workbenchSrc).toMatch(/stageBox:\s*\{[\s\S]*?borderRadius:\s*0/);
  });

  it('places AI 修图 to the left of default 套装 tab and embeds RetouchComposer with Atelier Darkroom 16px input', async () => {
    expect(STYLING_MENU_CATEGORIES[0]).toEqual({ id: 'retouch', label: 'AI 修图' });
    expect(STYLING_MENU_CATEGORIES[1]).toEqual({ id: 'preset', label: '套装' });

    const [workbenchSrc, composerSrc, storeSrc] = await Promise.all([
      readRepoText('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('src/components/identity/RetouchComposer.tsx'),
      readRepoText('src/stores/workbench-store.ts'),
    ]);

    expect(workbenchSrc).toContain('resolveInitialStylingActiveCategory(props.guideMode)');
    expect(workbenchSrc).toContain('RetouchComposer');
    expect(workbenchSrc).toContain('handleStartRetouchGenerate');
    expect(workbenchSrc).toContain('isRetouchMode && !retouchCloudPickMode && !isSubjectImageFailed');

    const totalCompileCalls = storeSrc.match(/compileStylingRecipePrompt\(\{/g) ?? [];
    const sourceForwardedCalls =
      storeSrc.match(/compileStylingRecipePrompt\(\{\s*source:\s*input\.source,/g) ?? [];
    expect(totalCompileCalls.length).toBe(2);
    expect(sourceForwardedCalls.length).toBe(totalCompileCalls.length);

    expect(composerSrc).not.toContain('·');
    expect(composerSrc).not.toContain('✦');
    expect(composerSrc).toContain('<GlassSurface variant="floating"');
    expect(composerSrc).toContain('useThemeAccent');
    expect(composerSrc).toContain('SpringPressable');
    expect(composerSrc).toContain('accent.container');
    expect(composerSrc).toContain('accent.primary');
    expect(composerSrc).toMatch(/promptInput:\s*\{[\s\S]*?fontSize:\s*16/);
    expect(composerSrc).toContain("placeholder={t('retouch.promptPlaceholder')}");
    expect(ZH_MESSAGES['retouch.promptPlaceholder']).toBe('请输入修图、改图要求，支持添加参考图');
    expect(EN_MESSAGES['retouch.promptPlaceholder'].length).toBeGreaterThan(0);
    expect(composerSrc).toContain('<ScrollView');
    expect(composerSrc).toContain('props.references.map');
    expect(workbenchSrc).toContain('pickValidatedAlbumImages');
    expect(workbenchSrc).toContain('resolveStylingImageBudget');
    expect(workbenchSrc).not.toContain('·');
    expect(workbenchSrc).not.toContain('✦');
  });

  it('removes framing options and preset ratio overrides while rendering iconized aspect ratios in StylingWorkbench', async () => {
    const [workbenchSrc, pickerSrc] = await Promise.all([
      readRepoText('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('src/components/ui/AspectRatioPicker.tsx'),
    ]);
    expect(workbenchSrc).not.toContain('构图景别');
    expect(workbenchSrc).not.toContain('STYLING_FRAMINGS');
    expect(workbenchSrc).not.toContain('setFraming');
    expect(workbenchSrc).not.toContain('setAspectRatio(preset.aspectRatio)');
    expect(workbenchSrc).toContain('DEFAULT_STYLING_ASPECT_RATIO');
    expect(workbenchSrc).toContain('AspectRatioPicker');
    expect(workbenchSrc).toContain('formatStylingAspectRatioLabel(effectiveAspectRatio, locale)');
    expect(workbenchSrc).not.toContain('>换原片<');
    expect(workbenchSrc).not.toContain('>替换<');
    expect(workbenchSrc).not.toContain('>添加<');
    expect(workbenchSrc).not.toContain('>移除<');
    expect(workbenchSrc).not.toContain('>随机<');
    expect(workbenchSrc).toContain('stageActionRail');
    expect(workbenchSrc).toContain('stageActionIconBtn');
    expect(workbenchSrc).toContain('Trash2');
    expect(workbenchSrc).not.toContain('accessibilityLabel="替换原片"');
    expect(workbenchSrc).toContain("accessibilityLabel={t('studio.addMoreOriginals')}");
    expect(ZH_MESSAGES['studio.addMoreOriginals']).toBe('添加更多原片');
    expect(workbenchSrc).toMatch(
      /accessibilityLabel=\{t\('studio\.addMoreOriginals'\)\}[\s\S]*?onPress=\{\(\) => setPhotoSheetOpen\(true\)\}/,
    );
    expect(workbenchSrc).toContain("label={t('studio.addFromPhotos')}");
    expect(ZH_MESSAGES['studio.addFromPhotos']).toBe('从相册添加');
    expect(workbenchSrc).toContain("label={t('studio.takePhoto')}");
    expect(ZH_MESSAGES['studio.takePhoto']).toBe('立即拍照');
    expect(workbenchSrc).not.toContain('sheetSubjectBlock');
    expect(workbenchSrc).not.toContain('清空原片');
    expect(workbenchSrc).toContain("accessibilityLabel={t('studio.removeCurrentOriginal')}");
    expect(ZH_MESSAGES['studio.removeCurrentOriginal']).toBe('移除当前原片');
    expect(workbenchSrc).toContain("accessibilityLabel={t('studio.shuffle')}");
    expect(ZH_MESSAGES['studio.shuffle']).toBe('随机搭配');
    expect(workbenchSrc).not.toContain('recipeOverlay');
    expect(workbenchSrc).not.toContain('subjectStripDock');
    expect(workbenchSrc).toContain('subjectStripScroll');
    expect(workbenchSrc).toContain('pagingEnabled');
    const stripFnStart = workbenchSrc.indexOf('const renderBottomSubjectStrip = () =>');
    const stripFnEnd = workbenchSrc.indexOf('const customUploadRailCard =', stripFnStart);
    expect(stripFnStart).toBeGreaterThan(-1);
    expect(stripFnEnd).toBeGreaterThan(stripFnStart);
    const stripFnBody = workbenchSrc.slice(stripFnStart, stripFnEnd);
    expect(stripFnBody).not.toContain('subjectRemoveBtn');
    expect(stripFnBody).not.toContain('GlassSurface');
    expect(stripFnBody).toContain('subjectStripThumbBorder');
    expect(pickerSrc).not.toContain('·');
    expect(pickerSrc).not.toContain('✦');
    expect(pickerSrc).toContain('accessibilityRole="radiogroup"');
    expect(pickerSrc).toContain('TOUCH_TARGET_MIN');
  });

  it('previews outfits before applying them in Live and in Mock with an original photo', async () => {
    const workbenchSrc = await readRepoText('src/components/identity/StylingWorkbench.tsx');
    expect(workbenchSrc).toMatch(
      /if \(dataMode === 'mock' && !subjectUri\) \{\s*applyPresetSelection\(preset\.id\);\s*\}\s*setPreviewTarget\(buildPresetPreviewTarget\(preset\.id\)\);/,
    );
  });

  it('wires StylingWorkbench to pinned public cloud catalog across all 8 visual slots while keeping remake catalog intact', async () => {
    const [src, remakeSrc] = await Promise.all([
      readRepoText('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('app/remake.tsx'),
    ]);
    expect(src).not.toContain('opt.imageUrl');
    expect(src).not.toContain('opt?.imageUrl');
    expect(src).toContain('usePublicStyleCatalog');
    expect(src).toContain('STYLING_CLOUD_SUBCATEGORY_FILTERS');
    expect(src).toContain('DEFAULT_STYLING_CLOUD_SUBCATEGORY');
    expect(src).toContain('applyCloudReferenceToDraft');
    expect(src).toContain('toStylingPublicReference');
    expect(src).toContain("accessibilityLabel={t('studio.shuffleBatch')}");
    expect(ZH_MESSAGES['studio.shuffleBatch']).toBe('换一批');
    expect(src).not.toContain('MOCK_OPTION_IMAGES');
    expect(src).toContain('availablePresets.map');
    expect(src).toContain('resolveStylingRailMode');
    expect(remakeSrc).toContain('usePublicStyleCatalog');
  });

  it('renders FEMALE_HAIRSTYLE_CATEGORIES, FEMALE_PROP_CATEGORIES, uniform 44pt text chips, local body_type/prop previews, and structured confirm summary in StylingWorkbench', async () => {
    const src = await readRepoText('src/components/identity/StylingWorkbench.tsx');
    expect(src).toContain('FEMALE_HAIRSTYLE_CATEGORIES');
    expect(src).toContain('FEMALE_PROP_CATEGORIES');
    expect(src).toContain('setHairCategoryFilter');
    expect(src).toContain('setPropCategoryFilter');
    expect(src).toContain('getFemalePropMediaAsset');
    expect(src).toContain('resolveStylingBodyTypeAssetKey');
    expect(src).toContain('styles.subChip');
    expect(src).toContain('styles.quickTextChip');
    expect(src).toContain('confirmMediaItems');
    expect(src).toContain('confirmPromptSummaryItems');
    expect(src).toContain('multiline');
    expect(src).toMatch(/promptField:\s*\{[\s\S]*?fontSize:\s*16/);
    expect(src).not.toContain('opt.imageUrl');
    expect(src).not.toContain('opt?.imageUrl');
    expect(src).not.toContain('写实 2K');
    expect(src).toContain("t('studio.tierFast')");
    expect(src).toContain("t('studio.tierStudio')");
    expect(ZH_MESSAGES['studio.tierFast']).toBe('快速 1K');
    expect(ZH_MESSAGES['studio.tierStudio']).toBe('精修 2K');
    expect(EN_MESSAGES['studio.tierFast']).toBe('Fast 1K');
    expect(EN_MESSAGES['studio.tierStudio']).toBe('Studio 2K');

    const stylingDomainSrc = await readRepoText('src/domain/influencer/styling.ts');
    expect(stylingDomainSrc).toContain('选用此道具');
  });

  it('frames the original photo PiP card full-bleed with GradientScrim and without opaque dark edge bars', async () => {
    const workbenchSrc = await readRepoText('src/components/identity/StylingWorkbench.tsx');
    expect(workbenchSrc).toContain('GradientScrim');
    expect(workbenchSrc).toContain('styles.pipMediaFrame');
    expect(workbenchSrc).toContain('styles.pipInsetBorder');
    expect(workbenchSrc).toContain('contentFit="cover"');
    expect(workbenchSrc).not.toContain('pipLabelBar');
    expect(workbenchSrc).not.toContain("backgroundColor: 'rgba(9, 9, 11, 0.82)'");
  });

  it('renders styling panel tool buttons icon-only without template gallery trigger', async () => {
    const workbenchSrc = await readRepoText('src/components/identity/StylingWorkbench.tsx');
    expect(workbenchSrc).not.toContain('miniToolText');
    expect(workbenchSrc).not.toContain('>锁定<');
    expect(workbenchSrc).not.toContain('>已锁<');
    expect(workbenchSrc).not.toContain('>自传图<');
    expect(workbenchSrc).not.toContain('>已传图<');
    expect(workbenchSrc).not.toContain('>全库<');
    expect(workbenchSrc).not.toContain('打开全库');
    expect(workbenchSrc).toContain("t('studio.lockItem')");
    expect(workbenchSrc).toContain("t('studio.uploadRef')");
    expect(ZH_MESSAGES['studio.lockItem']).toBe('锁定当前项');
    expect(ZH_MESSAGES['studio.uploadRef']).toBe('自传图');
  });

  it('pins album-imported custom reference card leftmost in styling rail across Mock and Live modes', async () => {
    const workbenchSrc = await readRepoText('src/components/identity/StylingWorkbench.tsx');
    expect(workbenchSrc).toContain('importedCustomUploads');
    expect(workbenchSrc).toContain('applyCustomUploadToDraft');
    expect(workbenchSrc).toContain('{customUploadRailCard}');
    expect(workbenchSrc).toContain('visibleCategoryOptions.map');
    expect(workbenchSrc).toContain("t('common.albumImport')");
    expect(ZH_MESSAGES['common.albumImport']).toBe('相册导入');
    expect(workbenchSrc).toContain('isCustomUpload');
    expect(workbenchSrc).not.toContain('自传<');
  });

  it('merges 形象建模 into 形象设计 with 单视图 / 三视图 / 六视图 mode selector and hides AspectRatioPicker in studio sheet modes', async () => {
    const [studioSrc, workbenchSrc, homeSrc, identitiesSrc, remakeSrc] = await Promise.all([
      readRepoText('app/identity-studio.tsx'),
      readRepoText('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('app/index.tsx'),
      readRepoText('app/identities.tsx'),
      readRepoText('app/remake.tsx'),
    ]);
    expect(studioSrc).not.toContain('多视角建模');
    expect(studioSrc).not.toContain('多视建档');
    expect(studioSrc).not.toContain('SegmentedTrack');

    expect(workbenchSrc).toContain("t('studio.outputView')");
    expect(workbenchSrc).toContain("label: t('studio.viewSingle')");
    expect(workbenchSrc).toContain("label: t('studio.viewThree')");
    expect(workbenchSrc).toContain("label: t('studio.viewSix')");
    expect(ZH_MESSAGES['studio.outputView']).toBe('出图视图');
    expect(ZH_MESSAGES['studio.viewSingle']).toBe('单视图');
    expect(ZH_MESSAGES['studio.viewThree']).toBe('三视图');
    expect(ZH_MESSAGES['studio.viewSix']).toBe('六视图');
    expect(EN_MESSAGES['studio.viewSingle']).toBe('Single');
    expect(EN_MESSAGES['studio.viewThree']).toBe('3-View');
    expect(EN_MESSAGES['studio.viewSix']).toBe('6-View');
    expect(workbenchSrc).toContain('SegmentedTrack<StylingOutputViewMode>');
    expect(workbenchSrc).toContain('!(opts?.showViewMode && isStudioSheet)');
    expect(workbenchSrc).not.toContain('转全景三视图');
    expect(workbenchSrc).not.toContain('形象模组');

    expect(homeSrc).toContain("t('home.hotTools')");
    expect(homeSrc).toContain("t('home.myLooks')");
    expect(homeSrc).toContain("t('home.hdVideo')");
    expect(homeSrc).toContain("t('home.hdPhoto')");
    expect(ZH_MESSAGES['home.hotTools']).toBe('热门工具');
    expect(ZH_MESSAGES['home.myLooks']).toBe('我的形象');
    expect(ZH_MESSAGES['home.hdVideo']).toBe('超清视频');
    expect(ZH_MESSAGES['home.hdPhoto']).toBe('超清图片');
    expect(homeSrc).not.toContain('形象建模');
    expect(homeSrc).not.toContain('/multiview-modeling');

    expect(identitiesSrc).toContain("label={t('home.lookStudio')}");
    expect(ZH_MESSAGES['home.lookStudio']).toBe('形象设计');
    expect(identitiesSrc).toContain("router.push('/identity-studio')");
    expect(identitiesSrc).not.toContain('/multiview-modeling');
    expect(identitiesSrc).not.toContain('形象建模');

    expect(remakeSrc).toContain("label={t('studio.title')}");
    expect(ZH_MESSAGES['studio.title']).toBe('形象设计');
    expect(remakeSrc).toContain("router.push('/identity-studio')");
    expect(remakeSrc).not.toContain('/multiview-modeling');
    expect(remakeSrc).not.toContain('形象建模');

    const albumSheetSrc = await readRepoText('src/components/identity/AlbumImportSheet.tsx');
    expect(albumSheetSrc).toContain('MediaSlotPreview');
    expect(albumSheetSrc).not.toContain('contentFit="cover"');

    const slotPreviewSrc = await readRepoText('src/components/ui/MediaSlotPreview.tsx');
    expect(slotPreviewSrc).toContain('AmbientMediaImage');
    expect(slotPreviewSrc).toContain('fit="ambient-contain"');
    expect(slotPreviewSrc).toContain("overflow: 'hidden'");
  });

  it('renders uncropped side-by-side comparison cards in BeforeAfterCompare and keeps StylingWorkbench stage clean', async () => {
    const compareSrc = await readRepoText('src/components/identity/BeforeAfterCompare.tsx');
    expect(compareSrc).toContain('MediaSlotPreview');
    expect(compareSrc).toContain('GradientScrim');
    expect(compareSrc).toContain('computeCompareSplitCardSize');
    expect(compareSrc).not.toContain('contentFit="cover"');
    expect(compareSrc).not.toContain('afterClip');
    expect(compareSrc).not.toContain('MoveHorizontal');

    const workbenchSrc = await readRepoText('src/components/identity/StylingWorkbench.tsx');
    expect(workbenchSrc).toContain('styles.stageBoxSplit');
    expect(workbenchSrc).not.toContain('variantScroll');
    expect(workbenchSrc).toContain('onSelectMode={setCompareMode}');
  });

  it('pins fullscreen preview modal actions to the bottom dock and centers preview media', async () => {
    const [sheetSrc, workPreviewSrc, identitiesSrc] = await Promise.all([
      readRepoText('src/components/ui/BottomSheetModal.tsx'),
      readRepoText('src/components/ui/WorkPreviewModal.tsx'),
      readRepoText('app/identities.tsx'),
    ]);

    expect(sheetSrc).toContain('bodyScrollFull');
    expect(sheetSrc).toContain('bodyContentFull');
    expect(sheetSrc).toContain('props.fullscreen ? styles.bodyScrollFull : styles.bodyScroll');
    expect(sheetSrc).toContain('footerTop');
    expect(sheetSrc).toContain('footerDock');
    expect(sheetSrc).toMatch(/bodyContentFull:\s*\{[\s\S]*?flexGrow:\s*1[\s\S]*?justifyContent:\s*'center'/);

    expect(workPreviewSrc).toContain('FullscreenVideoViewer');
    expect(workPreviewSrc).toContain('centerActions={videoCenterActions}');
    expect(workPreviewSrc).not.toContain('previewMediaBox');
    expect(workPreviewSrc).not.toContain('mvActionRow');

    expect(identitiesSrc).toContain('FullscreenImageViewer');
    expect(identitiesSrc).toContain('centerActions={identityCenterActions}');
    expect(identitiesSrc).not.toContain('previewActionsInline');
  });

  it('pins the default identity first across store, 我的形象, and 复刻 picker', async () => {
    const [identitiesSrc, remakeSrc, storeSrc] = await Promise.all([
      readRepoText('app/identities.tsx'),
      readRepoText('app/remake.tsx'),
      readRepoText('src/stores/workbench-store.ts'),
    ]);

    expect(identitiesSrc).toContain('pinDefaultIdentityFirst(');
    expect(identitiesSrc).toContain('scrollToOffset({ offset: 0, animated: true })');

    expect(remakeSrc).toContain('pinDefaultIdentityFirst(identities, defaultIdentityId)');

    expect(storeSrc).toContain('pinDefaultIdentityFirst(');
    expect(storeSrc).toMatch(/setDefaultIdentity\(id\)\s*\{[\s\S]*?pinDefaultIdentityFirst\(get\(\)\.identities,\s*id\)/);
  });

  it('exposes 超清视频 and 超清图片 tools on Home and guards zero-credit chip in PaywallModal', async () => {
    const [homeSrc, paywallSrc, previewSrc] = await Promise.all([
      readRepoText('app/index.tsx'),
      readRepoText('src/components/ui/PaywallModal.tsx'),
      readRepoText('src/components/ui/WorkPreviewModal.tsx'),
    ]);

    expect(homeSrc).toContain("t('home.hotTools')");
    expect(homeSrc).toContain("t('home.myLooks')");
    expect(homeSrc).toContain("t('home.hdVideo')");
    expect(homeSrc).toContain("t('home.hdPhoto')");
    expect(homeSrc).not.toContain('形象建模');
    expect(homeSrc).not.toContain('/multiview-modeling');
    expect(homeSrc).toContain("router.push('/upscale-video')");
    expect(homeSrc).toContain("router.push('/upscale-image')");

    expect(paywallSrc).toContain('pendingPaywall.requiredCredits > 0');
    expect(previewSrc).toContain("t('workPreview.enhanceQuality')");
    expect(ZH_MESSAGES['workPreview.enhanceQuality']).toBe('提升画质');
  });

  it('uses plain creator terminology without algorithm jargon on upscale surfaces', async () => {
    const [videoSrc, imageSrc, domainSrc, adapterSrc, previewSrc, storeSrc] = await Promise.all([
      readRepoText('app/upscale-video.tsx'),
      readRepoText('app/upscale-image.tsx'),
      readRepoText('src/domain/influencer/upscale.ts'),
      readRepoText('src/domain/influencer/live-adapters.ts'),
      readRepoText('src/components/ui/WorkPreviewModal.tsx'),
      readRepoText('src/stores/workbench-store.ts'),
    ]);

    for (const term of ['细节精修', '标准高清', '快速高清', '日常随拍', 'AI 视频']) {
      expect(domainSrc).toContain(term);
    }

    for (const screenSrc of [videoSrc, imageSrc]) {
      expect(screenSrc).toContain("t('upscaleImage.modeSection')");
      expect(screenSrc).toContain("t('upscaleImage.exportSection')");
      expect(screenSrc).toContain("t('workPreview.enhanceQuality')");
    }
    expect(ZH_MESSAGES['upscaleImage.modeSection']).toBe('画质模式');
    expect(ZH_MESSAGES['upscaleImage.exportSection']).toBe('导出设置');
    expect(videoSrc).toContain("t('upscaleVideo.noHdrNote')");
    expect(ZH_MESSAGES['upscaleVideo.noHdrNote']).toBe('暂不支持 HDR 视频，原片不超过 1080P');

    for (const src of [videoSrc, imageSrc, domainSrc, adapterSrc, previewSrc, storeSrc]) {
      for (const jargon of [
        '超分',
        'SDR',
        '2x 锐化',
        '细节重建',
        "'UGC'",
        "'AIGC'",
        '极速',
        '修复',
        '输出规格',
        '目标分辨率',
        '码率档位',
        '短边上限',
      ]) {
        expect(src).not.toContain(jargon);
      }
    }
  });

  it('enforces Atelier Glass & Tonal Motion v4.0 tokens, SegmentedTrack sliding indicator, and remake structural subtraction', async () => {
    const [tokensSrc, segmentedSrc, remakeSrc] = await Promise.all([
      readRepoText('src/theme/tokens.ts'),
      readRepoText('src/components/ui/SegmentedTrack.tsx'),
      readRepoText('app/remake.tsx'),
    ]);

    for (const hex of ['#09090B', '#131316', '#18181C', '#1E1E24', '#24242A', '#0B0B0D', '#F8F7F4', '#F29BB5']) {
      expect(tokensSrc).toContain(hex);
    }
    for (const requiredSymbol of ['SQUIRCLE', 'TYPOGRAPHY', 'MOTION_SPRINGS', 'MATERIALS']) {
      expect(tokensSrc).toContain(requiredSymbol);
    }
    for (const forbidden of ['#7961F2', '#9E2BFF', '#E61CB5', '#FF2478']) {
      expect(tokensSrc).not.toContain(forbidden);
    }

    expect(segmentedSrc).toContain('MOTION_SPRINGS.morph');
    expect(segmentedSrc).toContain('accent.container');
    expect(segmentedSrc).toContain('accent.onContainer');
    expect(segmentedSrc).not.toContain('backgroundColor: COLORS.surfaceInk');

    expect(remakeSrc).not.toContain('panelCard');
    expect(remakeSrc).not.toContain('overrideChipsRow');
    expect(remakeSrc).not.toContain('加入参考视频');
    expect(remakeSrc).not.toContain('fontSize: 11');
    for (const rogueHex of ['#14161B', '#1B1B22', '#1C1720']) {
      expect(remakeSrc).not.toContain(rogueHex);
    }
    expect(remakeSrc).toContain('styles.slotsSection');
    expect(remakeSrc).toContain('styles.styleSection');
    expect(remakeSrc).not.toContain('>造型参考<');
    expect(remakeSrc).not.toContain('styles.panelHead');
    expect(remakeSrc).toContain('styles.styleDockPill');
    expect(remakeSrc).toContain('styles.styleDockTrack');
    expect(remakeSrc).toContain('styles.styleDockResetRow');
    expect(remakeSrc).toContain('styles.slotHeader');
    expect(remakeSrc).toMatch(/styles\.slotTitle[\s\S]{0,80}t\('remake\.lookSlot'\)/);
    expect(remakeSrc).toMatch(/styles\.slotTitle[\s\S]{0,80}t\('remake\.videoSlot'\)/);
    expect(ZH_MESSAGES['remake.lookSlot']).toBe('出镜形象');
    expect(ZH_MESSAGES['remake.videoSlot']).toBe('参考视频');
    expect(remakeSrc).toContain('styles.slotMeta');
    expect(remakeSrc).toMatch(/slotMeta:\s*\{[\s\S]*?tabular-nums/);
    expect(remakeSrc).not.toContain('slotFootRow');
    expect(remakeSrc).not.toContain('>换形象<');
    expect(remakeSrc).toContain("t('remake.changeLook')");
    expect(ZH_MESSAGES['remake.changeLook']).toBe('更换出镜形象');
    expect(remakeSrc).toContain("accessibilityLabel={t('remake.selectRefVideo')}");
    expect(ZH_MESSAGES['remake.selectRefVideo']).toBe('选取参考视频');
    expect(remakeSrc).toContain("t('remake.chooseVideo')");
    expect(ZH_MESSAGES['remake.chooseVideo']).toBe('选择视频');
    expect(remakeSrc).not.toContain('>导入链接<');
    expect(remakeSrc).not.toContain('linkImportOpen');
    expect(remakeSrc).toContain("accessibilityLabel={t('remake.resetStyling')}");
    expect(ZH_MESSAGES['remake.resetStyling']).toBe('重置造型参考');
    expect(remakeSrc).toContain('<RotateCcw');
    expect(remakeSrc).toContain('styles.resetIconBtn');
    expect(remakeSrc).not.toContain('>重置<');
    expect(remakeSrc).toContain('fontSize: 16');
  });

  it('redirects generation submissions to /works, avoids binding RefreshControl to polling, and shows active works on Home', async () => {
    const [
      worksSrc,
      homeSrc,
      stylingSrc,
      remakeSrc,
      upscaleVideoSrc,
      upscaleImageSrc,
      workPreviewSrc,
    ] = await Promise.all([
      readRepoText('app/works.tsx'),
      readRepoText('app/index.tsx'),
      readRepoText('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('app/remake.tsx'),
      readRepoText('app/upscale-video.tsx'),
      readRepoText('app/upscale-image.tsx'),
      readRepoText('src/components/ui/WorkPreviewModal.tsx'),
    ]);

    expect(worksSrc).toContain('refreshing={manualRefreshing}');
    expect(worksSrc).not.toContain('refreshing={syncingTasks}');
    expect(worksSrc).toContain('useActiveTasksPolling');

    expect(homeSrc).toContain('selectHomeRecentWorks');
    expect(homeSrc).toContain('useActiveTasksPolling');
    expect(homeSrc).toContain('navigateToWorksOnSubmit');

    for (const submitterSrc of [stylingSrc, remakeSrc, upscaleVideoSrc, upscaleImageSrc]) {
      expect(submitterSrc).toContain("dismissTo('/works')");
      expect(submitterSrc).toContain('onRetrySubmitted');
    }

    expect(workPreviewSrc).toContain('navigateToWorksOnSubmit');
    expect(workPreviewSrc).toContain('saveTaskAsIdentity');
  });

  it('enforces >= 12pt typography floor, >= 16px TextInput floor, neutral darkroom grounds, and non-interactive pill convergence across all screens', async () => {
    const files = [
      ...Array.from(new bunRuntime.Glob('app/**/*.tsx').scanSync({ cwd: REPO_ROOT_PATH })),
      ...Array.from(new bunRuntime.Glob('src/components/**/*.tsx').scanSync({ cwd: REPO_ROOT_PATH })),
    ].sort();
    expect(files.length).toBeGreaterThan(0);

    const forbiddenColors = [
      '#120B16',
      '#1B151F',
      '#1C1720',
      '#14161B',
      '#101014',
      '#2B2B33',
      'rgba(244, 162, 184',
      'rgba(20, 14, 22',
      'rgba(16, 16, 20',
      'rgba(12, 12, 16',
    ];

    for (const relPath of files) {
      const content = await readRepoText(relPath);
      const fontMatches = content.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g);
      for (const match of fontMatches) {
        expect(Number(match[1])).toBeGreaterThanOrEqual(12);
      }
      for (const badColor of forbiddenColors) {
        expect(content).not.toContain(badColor);
      }
    }

    const [
      workbenchSrc,
      upscaleVideoSrc,
      albumSheetSrc,
      remakeSrc,
      pickerSrc,
      paywallSrc,
      worksSrc,
      compareSrc,
    ] = await Promise.all([
      readRepoText('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('app/upscale-video.tsx'),
      readRepoText('src/components/identity/AlbumImportSheet.tsx'),
      readRepoText('app/remake.tsx'),
      readRepoText('src/components/remake/RecentProjectPickerSheet.tsx'),
      readRepoText('src/components/ui/PaywallModal.tsx'),
      readRepoText('app/works.tsx'),
      readRepoText('src/components/identity/BeforeAfterCompare.tsx'),
    ]);

    expect(workbenchSrc).toMatch(/promptField:\s*\{[\s\S]*?fontSize:\s*16/);
    expect(upscaleVideoSrc).toMatch(/numInput:\s*\{[\s\S]*?fontSize:\s*16/);
    expect(albumSheetSrc).toMatch(/textInput:\s*\{[\s\S]*?fontSize:\s*16/);
    expect(remakeSrc).not.toContain('catalogSearch');
    expect(remakeSrc).not.toContain('catalogPreview');
    expect(remakeSrc).not.toContain('跟随原片');
    expect(remakeSrc).not.toContain('<TextInput');
    expect(pickerSrc).toMatch(/linkInput:\s*\{[\s\S]*?fontSize:\s*16/);

    expect(albumSheetSrc).not.toContain('primaryPill');
    expect(albumSheetSrc).not.toContain('setPrimaryBar');
    expect(albumSheetSrc).toContain('photoCaption');

    expect(paywallSrc).not.toContain('chipRow');
    expect(paywallSrc).not.toContain('warnChip');
    expect(paywallSrc).toContain('summaryCard');
    expect(paywallSrc).toContain('pendingPaywall.requiredCredits > 0');

    expect(remakeSrc).not.toContain('rosePill');
    expect(remakeSrc).toContain('defaultTagText');

    expect(worksSrc).not.toContain('statusPill');
    expect(worksSrc).toContain('statusHeader');

    expect(compareSrc).not.toContain('labelPill');

    const remakeDockSrc = await readRepoText('src/components/remake/RemakeStyleDock.tsx');
    expect(remakeDockSrc).toContain("t('dock.cancelChanges')");
    expect(remakeDockSrc).toContain("t('dock.confirmStyling')");
    expect(ZH_MESSAGES['dock.cancelChanges']).toBe('取消造型参考更改');
    expect(ZH_MESSAGES['dock.confirmStyling']).toBe('确认造型参考');
    expect(remakeDockSrc).toContain("accessibilityLabel={t('remake.resetStyling')}");
    expect(remakeDockSrc).toContain('<RotateCcw');
    expect(remakeDockSrc).not.toContain('>重置<');
    expect(remakeDockSrc).not.toContain('resetBtnText');
    expect(remakeDockSrc).not.toContain('跟随原片');
    expect(remakeDockSrc).not.toContain('catalogSearch');
    expect(remakeDockSrc).not.toContain('TextInput');
    expect(remakeDockSrc).not.toContain('FOLLOW_STYLE_OVERRIDE_LABEL');
    expect(remakeDockSrc).toContain('resolveStyleDockLeadingSlotKinds');
    expect(remakeDockSrc).toContain('onLongPress');
    expect(remakeDockSrc).toContain("t('dock.removeHistory')");
    expect(ZH_MESSAGES['dock.removeHistory']).toBe('移除历史素材');
    expect(remakeDockSrc).not.toContain('管理');
    expect(remakeDockSrc).not.toContain('·');
    expect(remakeDockSrc).not.toContain("kind: 'follow'");
    expect(remakeDockSrc).not.toContain('styles.followBox');
    expect(remakeSrc).toContain('shouldShowCustomStyleSlot');
    expect(remakeSrc).not.toContain('detailVariantRow');
    expect(remakeSrc).not.toContain('detailVariantChip');

    const storeSrc = await readRepoText('src/stores/workbench-store.ts');
    expect(storeSrc).toContain('motionCatalogRequests');
    const remakeSubmitStart = storeSrc.indexOf('async submitRemakeGeneration(');
    const remakeSubmitEnd = storeSrc.indexOf('async extractVideoFromUrl(', remakeSubmitStart);
    expect(remakeSubmitStart).toBeGreaterThan(-1);
    expect(remakeSubmitEnd).toBeGreaterThan(remakeSubmitStart);
    expect(storeSrc.slice(remakeSubmitStart, remakeSubmitEnd)).toContain(
      'resolvePublicStyleReferences',
    );
  });

  it('enforces iOS HIG touch target floors, bottom safe-area clearance, keyboard handling, and VoiceOver states', async () => {
    const [
      segmentedSrc,
      albumSheetSrc,
      worksSrc,
      meSrc,
      remakeSrc,
      upscaleVideoSrc,
      toastSrc,
    ] = await Promise.all([
      readRepoText('src/components/ui/SegmentedTrack.tsx'),
      readRepoText('src/components/identity/AlbumImportSheet.tsx'),
      readRepoText('app/works.tsx'),
      readRepoText('app/me.tsx'),
      readRepoText('app/remake.tsx'),
      readRepoText('app/upscale-video.tsx'),
      readRepoText('src/components/ui/ToastHost.tsx'),
    ]);

    expect(segmentedSrc).toContain('minHeight: TOUCH_TARGET_MIN');
    expect(albumSheetSrc).toContain('hitSlop={10}');
    expect(albumSheetSrc).not.toContain('hitSlop={8}');

    expect(worksSrc).toContain('useSafeAreaInsets');
    expect(worksSrc).toContain('insets.bottom');
    expect(meSrc).toContain('useSafeAreaInsets');
    expect(meSrc).toContain('insets.bottom');

    expect(remakeSrc).toContain('<KeyboardAvoidingView');
    expect(remakeSrc).toContain('keyboardShouldPersistTaps="handled"');

    const radioBlocks = upscaleVideoSrc.matchAll(/accessibilityRole="radio"[\s\S]{0,120}/g);
    const radioSnippets = Array.from(radioBlocks, (m) => m[0]);
    expect(radioSnippets.length).toBeGreaterThanOrEqual(3);
    for (const snippet of radioSnippets) {
      expect(snippet).toContain('checked: selected');
      expect(snippet).not.toContain('{{ selected }}');
    }

    expect(toastSrc).toContain('AccessibilityInfo.announceForAccessibility');
    expect(toastSrc).toContain('accessibilityLiveRegion');
  });

  it('wires local-only 导入 action and WorkImportSheet cleanly on Works screen', async () => {
    const [worksSrc, importSheetSrc, workPreviewSrc] = await Promise.all([
      readRepoText('app/works.tsx'),
      readRepoText('src/components/works/WorkImportSheet.tsx'),
      readRepoText('src/components/ui/WorkPreviewModal.tsx'),
    ]);

    expect(worksSrc).toContain('WorkImportSheet');
    expect(worksSrc).toContain("t('common.import')");
    expect(worksSrc).toContain("accessibilityLabel={t('works.importLabel')}");
    expect(ZH_MESSAGES['common.import']).toBe('导入');
    expect(ZH_MESSAGES['works.importLabel']).toBe('导入作品');

    expect(importSheetSrc).toContain('presentation="overlay"');
    expect(importSheetSrc).toContain("t('common.importLink')");
    expect(importSheetSrc).toContain("t('common.albumImport')");
    expect(importSheetSrc).toContain("t('common.linkAuthConsent')");
    expect(ZH_MESSAGES['common.importLink']).toBe('导入链接');
    expect(ZH_MESSAGES['common.linkAuthConsent']).toBe(
      '我已获得使用该链接内容的必要授权，且依法有权对其进行使用。',
    );
    expect(importSheetSrc).toMatch(/linkInput:\s*\{[\s\S]*?fontSize:\s*16/);
    expect(importSheetSrc).toContain('hitSlop={10}');

    expect(workPreviewSrc).toContain('isLocalImportedTask');
    expect(workPreviewSrc).toContain("t('workPreview.deleteLocalBody'");
    expect(ZH_MESSAGES['workPreview.deleteLocalBody']).toContain('删除后将从本机移除');
  });

  it('enforces pure women-only positioning without pet stand-ins and uses natural Chinese labels for co-photo animal companions', async () => {
    const [
      catalogSrc,
      workbenchSrc,
      mediaAssetsSrc,
      agentsDoc,
      designDoc,
      readmeDoc,
      contributingDoc,
    ] = await Promise.all([
      readRepoText('src/services/api/starmiro-catalog.ts'),
      readRepoText('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('src/assets/influencer-media.ts'),
      readRepoText('AGENTS.md'),
      readRepoText('DESIGN.md'),
      readRepoText('README.md'),
      readRepoText('CONTRIBUTING.md'),
    ]);

    expect(catalogSrc).not.toContain('id_v_cat');
    expect(catalogSrc).not.toContain('id_v_dog');
    expect(catalogSrc).not.toContain('萌宠');
    expect(catalogSrc).not.toContain('软萌猫咪');
    expect(catalogSrc).not.toContain('乖巧狗狗');
    const [identitiesSrc, albumSheetSrc, storeSrc] = await Promise.all([
      readRepoText('app/identities.tsx'),
      readRepoText('src/components/identity/AlbumImportSheet.tsx'),
      readRepoText('src/stores/workbench-store.ts'),
    ]);
    for (const src of [
      catalogSrc,
      mediaAssetsSrc,
      identitiesSrc,
      albumSheetSrc,
      storeSrc,
    ]) {
      expect(src).not.toContain('id_v_cool');
      expect(src).not.toContain('id_v_sweet');
      expect(src).not.toContain('虚拟分身');
      expect(src).not.toContain('IdentityKind');
      expect(src).not.toContain('identityLibTab');
      expect(src).not.toContain('starmiroVirtualCool');
    }
    expect(albumSheetSrc).not.toContain('形象分类');
    expect(albumSheetSrc).not.toContain('SegmentedTrack');

    expect(STYLING_MENU_CATEGORIES.find((c) => c.id === 'animal')?.label).toBe('动物');
    expect(STYLING_CATEGORY_LABELS_ZH.animal).toBe('动物');
    expect(STYLING_OPTION_LABELS_ZH.companion_dog).toBe('温顺小狗');

    expect(workbenchSrc).not.toContain('tierCat');
    expect(workbenchSrc).not.toContain('tierDog');
    expect(mediaAssetsSrc).not.toContain('tierCat');
    expect(mediaAssetsSrc).not.toContain('tierDog');

    for (const doc of [agentsDoc, designDoc, readmeDoc, contributingDoc]) {
      expect(doc).not.toContain('萌宠替身');
      expect(doc).not.toContain('萌宠虚拟替身');
      expect(doc).not.toContain('pet virtual stand-in');
    }
  });

  it('scopes remake styling dock to the 4 concrete dimensions while preserving 风格 in 真人妆造', async () => {
    expect(STYLE_DIMENSION_ORDER).toEqual(['outfit', 'hair', 'accessory', 'scene']);
    expect(STYLING_MENU_CATEGORIES.find((c) => c.id === 'lighting')).toEqual({
      id: 'lighting',
      label: '光影',
      slot: 'style',
    });
    expect(STYLING_MENU_CATEGORIES.find((c) => c.id === 'style')).toEqual({
      id: 'style',
      label: '风格',
    });

    const [remakeSrc, catalogSrc, customSheetSrc, dockSrc] = await Promise.all([
      readRepoText('app/remake.tsx'),
      readRepoText('src/services/api/starmiro-catalog.ts'),
      readRepoText('src/components/remake/RemakeCustomSheet.tsx'),
      readRepoText('src/components/remake/RemakeStyleDock.tsx'),
    ]);

    expect(remakeSrc).not.toContain('Palette');
    expect(remakeSrc).not.toContain("case 'style':");
    expect(remakeSrc).toContain('RemakeCustomSheet');
    expect(remakeSrc).toContain("label: t('remake.custom')");
    expect(ZH_MESSAGES['remake.custom']).toBe('自定义');

    expect(dockSrc).not.toContain('TextInput');
    expect(dockSrc).toContain('onOpenCustom');

    expect(customSheetSrc).toContain('COLORS.surfaceSoft');
    expect(customSheetSrc).toContain('SQUIRCLE');
    expect(customSheetSrc).toContain('TOUCH_TARGET_MIN');
    expect(customSheetSrc).toMatch(/promptInput:\s*\{[\s\S]*?fontSize:\s*16/);
    expect(customSheetSrc).not.toContain('·');
    expect(customSheetSrc).not.toContain('✦');

    const dimsMatch = catalogSrc.match(/export const STYLE_DIMS:[\s\S]*?\];/);
    expect(dimsMatch).not.toBeNull();
    const dimIds = Array.from(dimsMatch![0].matchAll(/id:\s*'([^']+)'/g), (m) => m[1]);
    expect(dimIds).toEqual(['outfit', 'hair', 'accessory', 'scene']);
    expect(dimIds).not.toContain('style');
  });

  it('uses opaque surfaceElevated with restrained shadow and WCAG AAA contrast on ToastHost', async () => {
    const [tokensSrc, toastSrc] = await Promise.all([
      readRepoText('src/theme/tokens.ts'),
      readRepoText('src/components/ui/ToastHost.tsx'),
    ]);

    expect(tokensSrc).toContain("surfaceElevated: '#24242A'");
    expect(toastSrc).toContain('backgroundColor: COLORS.surfaceElevated');
    expect(toastSrc).not.toContain('rgba(24, 24, 27, 0.94)');
    expect(toastSrc).toContain('shadowOpacity: 0.28');
    expect(toastSrc).toContain('shadowRadius: 8');
    expect(toastSrc).toContain('elevation: 8');
    expect(toastSrc).toContain('lineHeight: 18');
    expect(toastSrc).toContain('accessibilityRole="alert"');
    expect(toastSrc).toContain('accessibilityLiveRegion');
    expect(toastSrc).toContain('AccessibilityInfo.announceForAccessibility');

    const linearize = (channel: number): number => {
      const s = channel / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    const luminance = (hex: string): number => {
      const clean = hex.replace('#', '');
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
    };
    const contrast = (fg: string, bg: string): number => {
      const l1 = luminance(fg);
      const l2 = luminance(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    expect(contrast('#FFFFFF', '#24242A')).toBeGreaterThanOrEqual(7.0);
    expect(contrast('#FECACA', '#24242A')).toBeGreaterThanOrEqual(7.0);
    expect(contrast('#DCFCE7', '#24242A')).toBeGreaterThanOrEqual(7.0);
  });

  it('uses unified 6-perk grid, single-row multi-card rail, and atmospheric hero without slop on recharge paywall', async () => {
    const [sheetSrc, rechargeSrc, paywallSrc] = await Promise.all([
      readRepoText('src/components/billing/SubscriptionPaywallSheet.tsx'),
      readRepoText('app/recharge.tsx'),
      readRepoText('src/components/ui/PaywallModal.tsx'),
    ]);

    expect(sheetSrc).toContain('buildSubscriptionBenefitGrid');
    expect(sheetSrc).toContain('buildSubscriptionPlanCards');
    expect(sheetSrc).toContain('formatPlanCardTitle');
    expect(sheetSrc).toContain('formatPlanCardFooterLabel');
    expect(sheetSrc).toContain('formatPlanCardSubLabel');
    expect(sheetSrc).toContain('planRail');
    expect(sheetSrc).toContain('planGrid');
    expect(sheetSrc).not.toContain('starterPassCard');
    expect(sheetSrc).not.toContain('cadenceRow');
    expect(sheetSrc).not.toContain('iconCircle');
    expect(sheetSrc).not.toContain('packTag');
    expect(sheetSrc).not.toContain('textDisabled');
    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');
    expect(sheetSrc).not.toContain('总计');

    expect(rechargeSrc).toContain('heroWatermark');
    expect(rechargeSrc).toContain('heroGlowBackdrop');
    expect(rechargeSrc).toContain('rightAccessory');
    expect(rechargeSrc).toContain('billingMe={billingMe}');
    expect(rechargeSrc).not.toContain('packTag');
    expect(rechargeSrc).not.toContain('·');
    expect(rechargeSrc).not.toContain('✦');

    expect(paywallSrc).toContain('selectQuickPaywallPlans');
    expect(paywallSrc).not.toContain('·');
    expect(paywallSrc).not.toContain('✦');
  });

  it('wires AI retouch secondary source picker and toolbar cloud-asset multi-select components cleanly', async () => {
    const [workbenchSrc, pickBarSrc, catalogRailSrc, studioRouteSrc] = await Promise.all([
      readRepoText('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('src/components/identity/RetouchCloudPickBar.tsx'),
      readRepoText('src/components/identity/RetouchCloudCatalogRail.tsx'),
      readRepoText('app/identity-studio.tsx'),
    ]);

    expect(workbenchSrc).toContain("title={t('studio.addRefTitle')}");
    expect(workbenchSrc).toContain("label={t('studio.cloudAsset')}");
    expect(workbenchSrc).toContain("label={t('studio.pickFromAlbum')}");
    expect(ZH_MESSAGES['studio.addRefTitle']).toBe('添加参考图');
    expect(ZH_MESSAGES['studio.cloudAsset']).toBe('云端素材');
    expect(ZH_MESSAGES['studio.pickFromAlbum']).toBe('从相册选取');
    expect(workbenchSrc).toContain('RetouchCloudPickBar');
    expect(workbenchSrc).toContain('RetouchCloudCatalogRail');
    expect(workbenchSrc).toContain('handleBackPress');
    expect(studioRouteSrc).toContain('handleBackPress');

    expect(pickBarSrc).toContain('GlassSurface');
    expect(pickBarSrc).toContain('TOUCH_TARGET_MIN');
    expect(pickBarSrc).toContain('SQUIRCLE');
    expect(pickBarSrc).not.toContain('·');
    expect(pickBarSrc).not.toContain('✦');

    expect(catalogRailSrc).toContain('usePublicStyleCatalog');
    expect(catalogRailSrc).toContain('AmbientMediaImage');
    expect(catalogRailSrc).toContain('TOUCH_TARGET_MIN');
    expect(catalogRailSrc).toContain("props.activeSlot === 'makeup' && styles.tplThumbSquare");
    expect(catalogRailSrc).toContain('placeholderThumbSquare');
    expect(catalogRailSrc).not.toContain('·');
    expect(catalogRailSrc).not.toContain('✦');
    expect(workbenchSrc).toContain("activeSlot === 'makeup' && styles.tplThumbSquare");
    expect(workbenchSrc).toContain('cloudSkeletonThumbSquare');
  });
});
