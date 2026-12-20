import { quoteIdentityGenerationCredits, type ImageModelPriceEntry } from './pricing';
import { supportsStylingRetouchMode } from './styling';
import type {
  FemaleBodyPresetId,
  IdentityAspectRatio,
  IdentityAssetKind,
  IdentityFraming,
  IdentityImageModelId,
  IdentityModelVersion,
  IdentityModuleCard,
  IdentityModuleCardSlot,
  IdentityModuleMetadata,
  IdentityResolution,
  InfluencerTask,
  ShotSlotId,
  StreamerIdentity,
  StylingCapabilityOptions,
  StylingPromptMode,
  StylingRefSlot,
} from './types';

export const DEFAULT_MODULE_MODEL_ID: IdentityImageModelId = 'gpt-image-2.6';
export const DEFAULT_MODULE_MODEL_VERSION: IdentityModelVersion = 'sunburst';
export const DEFAULT_MODULE_RESOLUTION: IdentityResolution = '2K';
export const DEFAULT_FEMALE_BODY_PRESET_ID: FemaleBodyPresetId = 'female_164_standard';

export const MODULE_PROMPT_MAX_RUNES = 2000;

export const MODULE_CARD_ORDER: readonly IdentityModuleCardSlot[] = [
  'base_fullbody',
  'face',
  'body_mannequin',
  'pose_mannequin',
];

export const MODULE_CARD_LABELS: Record<IdentityModuleCardSlot, string> = {
  base_fullbody: '素衣全身',
  face: '人脸标准',
  body_mannequin: '身材标尺',
  pose_mannequin: '姿态白模',
};

export type ModuleBodyAssetKey =
  | 'moduleBody158Petite'
  | 'moduleBody164Standard'
  | 'moduleBody164Curvy'
  | 'moduleBody168Balanced'
  | 'moduleBody175Tall';

export type ModulePoseAssetKey =
  | 'modulePose158Petite'
  | 'modulePose164Standard'
  | 'modulePose164Curvy'
  | 'modulePose168Balanced'
  | 'modulePose175Tall';

export interface FemaleBodyPresetSpec {
  id: FemaleBodyPresetId;
  label: string;
  heightCm: number;
  bodyDesc: string;
  bodyAssetKey: ModuleBodyAssetKey;
  poseAssetKey: ModulePoseAssetKey;
  bodyFileName: string;
  poseFileName: string;
}

export const FEMALE_BODY_PRESETS: readonly FemaleBodyPresetSpec[] = [
  {
    id: 'female_158_petite',
    label: '158 娇小',
    heightCm: 158,
    bodyDesc: '158cm 娇小纤巧成年女性体型',
    bodyAssetKey: 'moduleBody158Petite',
    poseAssetKey: 'modulePose158Petite',
    bodyFileName: 'body_158_petite.webp',
    poseFileName: 'pose_158_petite.webp',
  },
  {
    id: 'female_164_standard',
    label: '164 匀称',
    heightCm: 164,
    bodyDesc: '164cm 成年女性自然匀称体型',
    bodyAssetKey: 'moduleBody164Standard',
    poseAssetKey: 'modulePose164Standard',
    bodyFileName: 'body_164_standard.webp',
    poseFileName: 'pose_164_standard.webp',
  },
  {
    id: 'female_164_curvy',
    label: '164 丰润',
    heightCm: 164,
    bodyDesc: '164cm 丰润曲线成年女性体型',
    bodyAssetKey: 'moduleBody164Curvy',
    poseAssetKey: 'modulePose164Curvy',
    bodyFileName: 'body_164_curvy.webp',
    poseFileName: 'pose_164_curvy.webp',
  },
  {
    id: 'female_168_balanced',
    label: '168 舒展',
    heightCm: 168,
    bodyDesc: '168cm 舒展修长成年女性体型',
    bodyAssetKey: 'moduleBody168Balanced',
    poseAssetKey: 'modulePose168Balanced',
    bodyFileName: 'body_168_balanced.webp',
    poseFileName: 'pose_168_balanced.webp',
  },
  {
    id: 'female_175_tall',
    label: '175 高挑',
    heightCm: 175,
    bodyDesc: '175cm 高挑纤细成年女性体型',
    bodyAssetKey: 'moduleBody175Tall',
    poseAssetKey: 'modulePose175Tall',
    bodyFileName: 'body_175_tall.webp',
    poseFileName: 'pose_175_tall.webp',
  },
];

export const MODULE_ANTI_MANNEQUIN_DIRECTIVE =
  '【真实人像渲染与防白模串味（不要删）】\n图 1 仅作为姿态、身高与体型围度的结构参考，将整个白模彻底渲染为有血有肉的真实人物，呈现自然真实肤色与肌肤纹理，不残留任何灰色雕塑材质、深灰打底或黑色关节线；衣服按真实面料厚度与版型自然垂坠，不把宽松衣裤裙摆紧身勒在白模腿部轮廓上。';

export const MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE =
  '统一换穿极简干净的基础素衣定妆套装：素色纯白合身圆领短袖棉质 T 恤（下摆自然轻收或贴合高腰线）、中蓝色直筒九分牛仔裤、干净纯白低帮平底小白鞋，无多余标志与饰品，严禁保留姿态白模上的深炭灰无痕背心平角打底或赤脚状态。';

const MODULE_COSTUME_INTENT_RE =
  /穿搭|换装|西装|风衣|针织衫|毛衣|衬衫|连衣裙|长裙|短裙|半身裙|修身礼服|晚礼服|汉服|旗袍|吊带|牛仔|丹宁|卫衣|工装|夹克|马甲|女装上衣|运动短款上衣|长裤|短裤|西裤|瑜伽裤|服饰仅参考|服装款式|基础素衣/;

/** Detects whether a styling recipe prompt explicitly specifies an outfit. */
export function hasCostumeIntentInPrompt(prompt: string | undefined): boolean {
  const text = prompt?.trim() ?? '';
  if (!text) return false;
  return MODULE_COSTUME_INTENT_RE.test(text);
}

function truncateRunes(input: string, maxRunes: number): string {
  const chars = Array.from(input.trim());
  return chars.length <= maxRunes ? chars.join('') : chars.slice(0, maxRunes).join('');
}

export function getFemaleBodyPreset(id?: string | null): FemaleBodyPresetSpec {
  const found = FEMALE_BODY_PRESETS.find((preset) => preset.id === id);
  return found ?? FEMALE_BODY_PRESETS[1];
}

export function isFemaleBodyPresetId(value: unknown): value is FemaleBodyPresetId {
  return (
    typeof value === 'string' &&
    FEMALE_BODY_PRESETS.some((preset) => preset.id === value)
  );
}

export function isIdentityModule(
  identity: Pick<StreamerIdentity, 'assetKind' | 'module'> | null | undefined,
): boolean {
  return Boolean(identity && identity.assetKind === 'module' && identity.module);
}

export function getIdentityAssetKind(
  identity: Pick<StreamerIdentity, 'assetKind' | 'module'> | null | undefined,
): IdentityAssetKind {
  return isIdentityModule(identity) ? 'module' : 'single';
}

export function normalizeIdentityModuleName(raw: string): string {
  return raw
    .replace(/·/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

export function suggestModuleName(
  bodyPresetId: FemaleBodyPresetId,
  existingNames: readonly string[] = [],
): string {
  const preset = getFemaleBodyPreset(bodyPresetId);
  const base = `我的形象 ${preset.heightCm}`;
  const used = new Set(existingNames.map((n) => n.trim()).filter(Boolean));
  if (!used.has(base)) {
    return base;
  }
  for (let idx = 2; idx <= 99; idx += 1) {
    const candidate = normalizeIdentityModuleName(`${base} ${idx}`);
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return base;
}

/** Formats the module display name with missing body-preset tokens without duplicating height/label segments. */
export function formatIdentityModuleSummaryLabel(
  name: string,
  bodyPresetId: FemaleBodyPresetId,
): string {
  const preset = getFemaleBodyPreset(bodyPresetId);
  const cleanName = normalizeIdentityModuleName(name);
  if (!cleanName) {
    return preset.label;
  }
  const missingTokens = preset.label
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) => {
      if (/^\d+$/.test(token)) {
        return !new RegExp(`(?:^|\\D)${token}(?:\\D|$)`).test(cleanName);
      }
      return !cleanName.includes(token);
    });
  return missingTokens.length > 0 ? `${cleanName} ${missingTokens.join(' ')}` : cleanName;
}

export function quoteIdentityModuleCredits(params: {
  modelId?: string;
  modelVersion?: IdentityModelVersion;
  resolution?: IdentityResolution;
  groupRatio?: number;
  imageModelPricesUsd?: Record<string, ImageModelPriceEntry>;
  imageModelVersionPricesUsd?: Record<
    string,
    Partial<Record<string, Partial<Record<IdentityResolution, number>>>>
  >;
  characterUnitPriceUsd?: number;
}): number {
  const perCard = quoteIdentityGenerationCredits({
    modelId: params.modelId ?? DEFAULT_MODULE_MODEL_ID,
    modelVersion: params.modelVersion ?? DEFAULT_MODULE_MODEL_VERSION,
    resolution: params.resolution ?? DEFAULT_MODULE_RESOLUTION,
    groupRatio: params.groupRatio,
    imageModelPricesUsd: params.imageModelPricesUsd,
    imageModelVersionPricesUsd: params.imageModelVersionPricesUsd,
    characterUnitPriceUsd: params.characterUnitPriceUsd,
  });
  // Standard module generation synthesizes 2 real-person cards (`face` + `base_fullbody`);
  // preset calibrated female body & pose mannequins are bundled with zero generation cost.
  return Math.round(perCard * 2 * 100) / 100;
}

export interface ModuleStylingGatewayCaps {
  supportsRetouchMode: boolean;
  aspectRatio: IdentityAspectRatio;
}

/**
 * Resolves module styling capabilities from `/api/influencer/v1/options`.
 * Gateways that omit `styling.modes` do not accept `mode: "retouch"` and must use
 * the legacy `subject_images` + `references` styling contract and a supported portrait ratio.
 */
export function resolveModuleStylingGatewayCaps(
  caps?: StylingCapabilityOptions,
  modelId: IdentityImageModelId | string = DEFAULT_MODULE_MODEL_ID,
): ModuleStylingGatewayCaps {
  const supportsRetouchMode = supportsStylingRetouchMode(caps);
  const modelRatios = caps?.models?.find((m) => m.id === modelId)?.aspectRatios;
  const ratios =
    modelRatios && modelRatios.length > 0 ? modelRatios : (caps?.aspectRatios ?? []);
  const aspectRatio: IdentityAspectRatio = ratios.includes('2:3')
    ? '2:3'
    : ratios.includes('3:4')
      ? '3:4'
      : (ratios.find((r) => r !== 'auto') ?? '3:4');
  return { supportsRetouchMode, aspectRatio };
}

function formatAntiMannequinDirectiveForImage(poseImageIndex: number): string {
  return poseImageIndex === 1
    ? MODULE_ANTI_MANNEQUIN_DIRECTIVE
    : MODULE_ANTI_MANNEQUIN_DIRECTIVE.replace('图 1 ', `图 ${poseImageIndex} `);
}

export function buildModuleFaceCardPrompt(
  hasExtraRef = false,
  aspectRatio: IdentityAspectRatio = '2:3',
): string {
  const extraClause = hasExtraRef
    ? '\n图 2 仅作辅助面部立体感与侧面轮廓参考，忽略图 2 的服饰、发饰、背景与光线差异。'
    : '';
  return truncateRunes(
    [
      `${aspectRatio} 竖幅、纯白无影棚背景（#FFFFFF）的高清半身正脸「人脸资产标准卡」。`,
      '严格提取并 1:1 保留图 1 人物的五官长相、面部骨相、自然淡妆与基准发型，人物正面平视镜头、表情自然松弛。',
      '彻底剥离图 1 原环境背景、复杂彩光、帽子、墨镜与夸张耳饰，统一换穿素色纯白基础圆领短袖 T 恤。',
      extraClause.trim(),
      '均匀商业棚拍正面柔光，真实肌肤质感，背景纯白 #FFFFFF，无文字无水印。',
    ]
      .filter(Boolean)
      .join('\n'),
    MODULE_PROMPT_MAX_RUNES,
  );
}

export function buildModuleBaseFullbodyPrompt(
  bodyPresetId: FemaleBodyPresetId,
  aspectRatio: IdentityAspectRatio = '2:3',
): string {
  const preset = getFemaleBodyPreset(bodyPresetId);
  return truncateRunes(
    [
      `${aspectRatio} 竖幅（严格与图 1 画幅比例一致）、纯白无影棚背景（#FFFFFF）的高清商业全身定妆照。`,
      '',
      '【图 1：姿态、身高体型与头颈比例锁定】',
      `严格遵循图 1 姿态白模的全身动作姿态、头部偏转、肩胯扭转、手臂与手指形态、身高画幅占比与头顶留白、真实肩腰臀与四肢围度体态（${preset.bodyDesc}）、以及双脚踩地位置与脚尖朝向。同步保留图 1 的头部大小与自然脖子比例，不要擅自缩放头身比或拉高拉窄。`,
      '',
      MODULE_ANTI_MANNEQUIN_DIRECTIVE,
      '',
      '【基础素衣穿搭设定】',
      '统一换穿极简干净的基础素衣定妆套装：素色纯白合身圆领短袖棉质 T 恤（下摆自然轻收或贴合高腰线）、中蓝色直筒九分牛仔裤、干净纯白低帮平底小白鞋，无多余标志与饰品，便于后续换装与视频参考。',
      '',
      '【图 2：人脸与发型锁定】',
      '仅提取图 2 人物的五官长相、面部骨相、真实自然肤质与基准发型，忽略图 2 原背景，表情自然松弛平视镜头，自然匹配图 1 的头部比例与朝向。',
      '',
      '干净明亮的商业影棚柔光，背景纯白（#FFFFFF），双鞋底带柔和真实的地面接触投影，皮肤、面料与材质纹理清晰真实，无文字、无水印。',
    ].join('\n'),
    MODULE_PROMPT_MAX_RUNES,
  );
}

export function buildModuleLegacyBaseFullbodyPrompt(
  bodyPresetId: FemaleBodyPresetId,
  aspectRatio: IdentityAspectRatio = '3:4',
): string {
  const preset = getFemaleBodyPreset(bodyPresetId);
  return truncateRunes(
    [
      `${aspectRatio} 竖幅、纯白无影棚背景（#FFFFFF）的高清商业全身定妆照。`,
      '',
      '【图 1：人脸与发型锁定】',
      '严格提取并保留图 1 人物的五官长相、面部骨相、真实自然肤质与基准发型，忽略图 1 原背景与原衣服，表情自然松弛平视镜头，自然匹配图 2 的头部比例与朝向。',
      '',
      '【图 2：姿态、身高体型与头颈比例锁定】',
      `严格遵循图 2 姿态白模的全身动作姿态、头部偏转、肩胯扭转、手臂与手指形态、身高画幅占比与头顶留白、真实肩腰臀与四肢围度体态（${preset.bodyDesc}）、以及双脚踩地位置与脚尖朝向。同步保留图 2 的头部大小与自然脖子比例，不要擅自缩放头身比或拉高拉窄。`,
      '',
      formatAntiMannequinDirectiveForImage(2),
      '',
      '【基础素衣穿搭设定】',
      '统一换穿极简干净的基础素衣定妆套装：素色纯白合身圆领短袖棉质 T 恤（下摆自然轻收或贴合高腰线）、中蓝色直筒九分牛仔裤、干净纯白低帮平底小白鞋，无多余标志与饰品，便于后续换装与视频参考。',
      '',
      '干净明亮的商业影棚柔光，背景纯白（#FFFFFF），双鞋底带柔和真实的地面接触投影，皮肤、面料与材质纹理清晰真实，无文字、无水印。',
    ].join('\n'),
    MODULE_PROMPT_MAX_RUNES,
  );
}

export interface ModuleCardStylingRequestPayload {
  request_id: string;
  surface: 'app';
  mode?: StylingPromptMode;
  model: string;
  model_version: IdentityModelVersion;
  resolution: IdentityResolution;
  aspect_ratio: IdentityAspectRatio;
  framing?: IdentityFraming;
  subject_images: string[];
  references: { slot: StylingRefSlot; url: string; title?: string }[];
  selection: Record<string, string[]>;
  prompt: string;
}

export interface BuildModuleCardStylingRequestInput {
  slot: 'face' | 'base_fullbody';
  requestId: string;
  bodyPresetId: FemaleBodyPresetId;
  modelId: IdentityImageModelId | string;
  modelVersion: IdentityModelVersion;
  resolution: IdentityResolution;
  caps?: StylingCapabilityOptions;
  frontUrl?: string;
  extraUrl?: string;
  faceUrl?: string;
  poseUrl?: string;
}

export function buildModuleCardStylingRequest(
  input: BuildModuleCardStylingRequestInput,
): ModuleCardStylingRequestPayload {
  const { supportsRetouchMode, aspectRatio } = resolveModuleStylingGatewayCaps(
    input.caps,
    input.modelId,
  );

  if (input.slot === 'face') {
    const subjectImages = [input.frontUrl, input.extraUrl]
      .map((u) => u?.trim() ?? '')
      .filter(Boolean);
    return {
      request_id: input.requestId,
      surface: 'app',
      ...(supportsRetouchMode ? { mode: 'retouch' as const } : { framing: 'half_body' as const }),
      model: input.modelId,
      model_version: input.modelVersion,
      resolution: input.resolution,
      aspect_ratio: aspectRatio,
      subject_images: subjectImages,
      references: [],
      selection: {},
      prompt: buildModuleFaceCardPrompt(Boolean(input.extraUrl?.trim()), aspectRatio),
    };
  }

  const faceUrl = input.faceUrl?.trim() ?? '';
  const poseUrl = input.poseUrl?.trim() ?? '';
  if (supportsRetouchMode) {
    return {
      request_id: input.requestId,
      surface: 'app',
      mode: 'retouch',
      model: input.modelId,
      model_version: input.modelVersion,
      resolution: input.resolution,
      aspect_ratio: aspectRatio,
      subject_images: [poseUrl, faceUrl].filter(Boolean),
      references: [],
      selection: {},
      prompt: buildModuleBaseFullbodyPrompt(input.bodyPresetId, aspectRatio),
    };
  }

  return {
    request_id: input.requestId,
    surface: 'app',
    model: input.modelId,
    model_version: input.modelVersion,
    resolution: input.resolution,
    aspect_ratio: aspectRatio,
    framing: 'full_body',
    subject_images: faceUrl ? [faceUrl] : [],
    references: poseUrl ? [{ slot: 'pose', url: poseUrl, title: '身材姿态白模' }] : [],
    selection: {},
    prompt: buildModuleLegacyBaseFullbodyPrompt(input.bodyPresetId, aspectRatio),
  };
}

export function buildModulePoseFusionPrompt(bodyPresetId: FemaleBodyPresetId): string {
  const preset = getFemaleBodyPreset(bodyPresetId);
  return truncateRunes(
    [
      '2:3 竖幅、纯白无影底（#FFFFFF）的单人高反差雕塑白模姿态卡。',
      '严格复刻图 1 人物的动作姿态：头部偏转、肩胯扭转、双臂与手指位置、机位透视以及双脚踩地位置与脚尖朝向。',
      `【融合身材卡】：仅取图 1 的动作姿态与机位角度，将身高占比、头顶留白、头身比、头颈粗细与全身围度体态完全替换为图 2 身材白模的${preset.bodyDesc}，仅输出居中单人全身姿态（不保留图 2 的三视图排版）。`,
      '彻底剥离图 1 原五官、发型、服装、鞋履与环境背景，统一渲染为无五官、无头发的哑光冷灰色人体雕塑白模（躯干穿贴身哑光深炭灰色无痕背心与平角打底，手肘、膝盖、脚踝带极细黑色关节结构线，胸部平滑哑光）。',
      '纯白地面带柔和脚底接触投影，立体棚拍侧光，无文字无水印。',
    ].join('\n'),
    MODULE_PROMPT_MAX_RUNES,
  );
}

export function buildModuleOutfitCardPrompt(coreItemsHint?: string): string {
  const cleanedHint = coreItemsHint?.trim();
  const hintSegment = cleanedHint ? `核心单品：${cleanedHint}` : '自动识别全部服装、鞋履与配饰';
  return truncateRunes(
    [
      '1:1 正方形、纯雪白无影底（#FFFFFF）的商业级「服装资产标准卡」，采用隐形人台悬空立体支撑，画面仅呈现纯衣物、配饰、鞋履与纯白背景。',
      `严格提取并 1:1 还原图 1 中的全部服装、鞋履与配饰细节（${hintSegment}），按左中右三区排布：`,
      '- 左侧【正面隐形人台立体叠穿】：还原真实版型廓形、印花图案、褶皱层次与自然垂坠；',
      '- 中间【背面隐形人台立体展示】：与正面等高对齐，补全背面领口、绑带、印花延续与裙摆；',
      '- 右侧竖排【配饰与鞋履特写】：单独展示帽饰、包袋、首饰及斜 45 度摆放的鞋履。',
      '均匀商业棚拍柔光，面料纹理清晰真实，背景纯白 #FFFFFF，零人物残影、零文字标签与水印。',
    ].join('\n'),
    MODULE_PROMPT_MAX_RUNES,
  );
}

const EXTRA_SLOT_LABEL_ZH: Record<StylingRefSlot, string> = {
  hair: '发型参考',
  costume: '服装参考',
  accessory: '配饰参考',
  scene: '场景参考',
  style: '风格参考',
  pose: '姿势参考',
  furniture: '道具参考',
  animal: '动物同框参考',
};

const REAL_SCENE_INTENT_RE =
  /咖啡馆|街道|街景|街拍|人行道|柏油路|沥青|庭院|海岸|沙滩|海边|卧室|公寓|沙发|起居室|酒店|走廊|美术馆|书店|舞台|后台|骑楼|斑马线|便利店|夜市|窗外|雪景|飘雪|户外|树影|石板路|木栈道|卷帘门|玻璃橱窗/;

const EXPLICIT_WHITE_STUDIO_RE = /#FFFFFF|纯白无影棚|纯白无影底/i;

/** Detects whether a styling recipe prompt targets a real-world scene instead of a pure white studio backdrop. */
export function hasRealSceneIntentInPrompt(prompt: string | undefined): boolean {
  const text = prompt?.trim() ?? '';
  if (!text) return false;
  if (EXPLICIT_WHITE_STUDIO_RE.test(text)) return false;
  return REAL_SCENE_INTENT_RE.test(text);
}

export function buildModuleStylingCompositePrompt(params: {
  bodyPresetId: FemaleBodyPresetId;
  hasCustomCostumeImage: boolean;
  hasCostumeSelection?: boolean;
  hasSceneSelection?: boolean;
  extraSlotOrder?: readonly StylingRefSlot[];
  stylingRecipePrompt?: string;
  maxRunes?: number;
}): string {
  const maxRunes = params.maxRunes ?? MODULE_PROMPT_MAX_RUNES;
  const preset = getFemaleBodyPreset(params.bodyPresetId);
  const faceIndex = params.hasCustomCostumeImage ? 3 : 2;
  const hasCustomScene = Boolean(params.extraSlotOrder?.includes('scene'));
  const recipe = params.stylingRecipePrompt?.trim() ?? '';
  const hasSceneContext =
    hasCustomScene || Boolean(params.hasSceneSelection) || hasRealSceneIntentInPrompt(recipe);
  const hasCostumeContext =
    Boolean(params.hasCustomCostumeImage) ||
    Boolean(params.hasCostumeSelection) ||
    hasCostumeIntentInPrompt(recipe);

  const blocks: string[] = [
    hasSceneContext
      ? '高清真实全身人像实拍，构图自然完整，保留头部与鞋履，人物自然融入目标环境的光线方向、环境色温反色、真实景深与统一暗部黑位，严禁强行保留纯白棚拍底色或人物抠图白边。'
      : '高清商业全身定妆照，纯白无影棚背景（#FFFFFF），构图自然完整。',
    '【图 1：姿态、身高体型与头颈比例锁定】',
    `严格遵循图 1 姿态白模的全身动作姿态、头部偏转、肩胯扭转、手臂与手指形态、身高画幅占比与头顶留白、真实肩腰臀与四肢围度体态（${preset.bodyDesc}）、以及双脚踩地位置与脚尖朝向。同步保留图 1 的头部大小与自然脖子比例，不要擅自缩放头身比或拉高拉窄。`,
    MODULE_ANTI_MANNEQUIN_DIRECTIVE,
  ];

  if (params.hasCustomCostumeImage) {
    blocks.push(
      '【图 2：服装、鞋饰与道具 1:1 锁定】',
      '完整穿齐并精准还原图 2 服装参考中的全部单品、版型剪裁、露肤位置、印花纹理、鞋款与配饰细节；忽略图 2 的背景或多余人物残影。',
    );
  } else if (!hasCostumeContext) {
    blocks.push('【基础素衣兜底穿搭】', MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE);
  }

  blocks.push(
    `【图 ${faceIndex}：人脸与发型锁定】`,
    `仅提取图 ${faceIndex} 人物的五官长相、面部骨相、自然肤色质感与基准发型，忽略图 ${faceIndex} 原白 T 恤与背景，自然匹配图 1 的头部比例与朝向。`,
  );

  const extraSlots = params.extraSlotOrder ?? [];
  if (extraSlots.length > 0) {
    const startIdx = faceIndex + 1;
    const extraLines = extraSlots.map((slot, i) =>
      slot === 'scene'
        ? `图 ${startIdx + i} 仅作场景参考，采样其暗部黑位、对比度、噪点基底与环境光源色温并自然反色晕染到人物脸颊、发丝边缘与衣领，严禁带入无关人物五官。`
        : `图 ${startIdx + i} 仅作${EXTRA_SLOT_LABEL_ZH[slot]}，严禁带入无关人物五官。`,
    );
    blocks.push('【补充参考图约束】', extraLines.join(' '));
  }

  if (recipe) {
    const staticText = blocks.join('\n');
    const recipeHeader = '【妆造与画面要求】\n';
    const remaining = maxRunes - Array.from(staticText).length - Array.from(recipeHeader).length - 2;
    if (remaining > 20) {
      blocks.push(`${recipeHeader}${truncateRunes(recipe, remaining)}`);
    }
  }

  return truncateRunes(blocks.join('\n'), maxRunes);
}

/**
 * Builds the composite styling prompt for Gateways without `mode: "retouch"`, where
 * `subject_images` contains `[faceUrl]` (图 1) and the pose mannequin is passed via `references`.
 */
export function buildModuleLegacyStylingCompositePrompt(params: {
  bodyPresetId: FemaleBodyPresetId;
  hasPoseRef: boolean;
  poseImageIndex?: number;
  hasCostumeRef?: boolean;
  hasCostumeSelection?: boolean;
  hasSceneRef?: boolean;
  hasSceneSelection?: boolean;
  stylingRecipePrompt?: string;
  maxRunes?: number;
}): string {
  const maxRunes = params.maxRunes ?? MODULE_PROMPT_MAX_RUNES;
  const preset = getFemaleBodyPreset(params.bodyPresetId);
  const recipe = params.stylingRecipePrompt?.trim() ?? '';
  const hasSceneContext =
    Boolean(params.hasSceneRef) ||
    Boolean(params.hasSceneSelection) ||
    hasRealSceneIntentInPrompt(recipe);
  const hasCostumeContext =
    Boolean(params.hasCostumeRef) ||
    Boolean(params.hasCostumeSelection) ||
    hasCostumeIntentInPrompt(recipe);

  const blocks: string[] = [
    hasSceneContext
      ? '高清真实全身人像实拍，构图自然完整，保留头部与鞋履，人物自然融入目标环境的光线方向、环境色温反色、真实景深与统一暗部黑位，严禁强行保留纯白棚拍底色或人物抠图白边。'
      : '高清商业全身定妆照，纯白无影棚背景（#FFFFFF），构图自然完整。',
    '【图 1：人脸与发型锁定】',
    '严格提取并保留图 1 人物的五官长相、面部骨相、自然肤色质感与基准发型，忽略图 1 原白 T 恤与背景。',
  ];

  if (params.hasPoseRef) {
    const poseIdx = params.poseImageIndex ?? 2;
    blocks.push(
      `【图 ${poseIdx}：姿态、身高体型与头颈比例锁定】`,
      `严格遵循图 ${poseIdx} 姿态白模的全身动作姿态、头部偏转、肩胯扭转、手臂与手指形态、身高画幅占比与头顶留白、真实肩腰臀与四肢围度体态（${preset.bodyDesc}）、以及双脚踩地位置与脚尖朝向。同步保留图 ${poseIdx} 的头部大小与自然脖子比例，不要擅自缩放头身比或拉高拉窄。`,
      formatAntiMannequinDirectiveForImage(poseIdx),
    );
  }

  if (!hasCostumeContext) {
    blocks.push('【基础素衣兜底穿搭】', MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE);
  }

  if (recipe) {
    const staticText = blocks.join('\n');
    const recipeHeader = '【妆造与画面要求】\n';
    const remaining = maxRunes - Array.from(staticText).length - Array.from(recipeHeader).length - 2;
    if (remaining > 20) {
      blocks.push(`${recipeHeader}${truncateRunes(recipe, remaining)}`);
    }
  }

  return truncateRunes(blocks.join('\n'), maxRunes);
}

export function getModuleDisplayCards(identity: StreamerIdentity): IdentityModuleCard[] {
  const cardsMap = identity.module?.cards;
  if (!cardsMap) return [];
  const ordered: IdentityModuleCard[] = [];
  for (const slot of MODULE_CARD_ORDER) {
    const card = cardsMap[slot];
    if (card) {
      ordered.push(card);
    }
  }
  return ordered;
}

export function resolveModuleCoverAsset(
  moduleMeta: Pick<IdentityModuleMetadata, 'cards' | 'sourceFrontUri'>,
): string | number | undefined {
  const fullbody = moduleMeta.cards.base_fullbody;
  if (fullbody?.status === 'ready' && fullbody.uri) {
    return fullbody.uri;
  }
  const face = moduleMeta.cards.face;
  if (face?.status === 'ready' && face.uri) {
    return face.uri;
  }
  if (moduleMeta.sourceFrontUri) {
    return moduleMeta.sourceFrontUri;
  }
  return undefined;
}

export interface ModuleVideoHumanCard {
  slot: Extract<IdentityModuleCardSlot, 'face' | 'base_fullbody'>;
  mappedShotSlot: ShotSlotId;
  roleLabel: string;
  uri?: string | number;
  remoteUrl?: string;
}

/**
 * Whitelists real-person cards only for downstream video generation (`动作复刻`).
 * Cold-grey mannequin cards (`body_mannequin`, `pose_mannequin`) MUST NEVER enter video `image_urls`.
 */
export function resolveModuleVideoHumanCards(identity: StreamerIdentity): ModuleVideoHumanCard[] {
  if (!isIdentityModule(identity) || !identity.module) {
    return [];
  }
  const out: ModuleVideoHumanCard[] = [];
  const { cards, sourceFrontUri, sourceFrontRemoteUrl } = identity.module;

  const face = cards.face;
  if (face?.status === 'ready' && (face.remoteUrl || face.uri)) {
    out.push({
      slot: 'face',
      mappedShotSlot: 'front',
      roleLabel: '人脸标准卡',
      uri: face.uri,
      remoteUrl: face.remoteUrl,
    });
  } else if (sourceFrontRemoteUrl || sourceFrontUri) {
    out.push({
      slot: 'face',
      mappedShotSlot: 'front',
      roleLabel: '人脸参考照',
      uri: sourceFrontUri,
      remoteUrl: sourceFrontRemoteUrl,
    });
  }

  const fullbody = cards.base_fullbody;
  if (fullbody?.status === 'ready' && (fullbody.remoteUrl || fullbody.uri)) {
    out.push({
      slot: 'base_fullbody',
      mappedShotSlot: 'full',
      roleLabel: '素衣全身卡',
      uri: fullbody.uri,
      remoteUrl: fullbody.remoteUrl,
    });
  }

  return out;
}

export function collectModuleSubTaskIds(identities: readonly StreamerIdentity[]): Set<string> {
  const ids = new Set<string>();
  for (const identity of identities) {
    if (!isIdentityModule(identity) || !identity.module) continue;
    for (const slot of ['face', 'base_fullbody'] as const) {
      const taskId = identity.module.cards[slot]?.taskId;
      if (taskId) ids.add(taskId);
    }
  }
  return ids;
}

function isUsableRemoteUrl(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.trim().startsWith('http');
}

function extractTaskResultImage(task: InfluencerTask): {
  uri?: string | number;
  remoteUrl?: string;
} {
  const cached =
    typeof task.cached_image_uri === 'string' && task.cached_image_uri.trim().startsWith('file://')
      ? task.cached_image_uri.trim()
      : undefined;
  const rawUri = task.image_uri;
  const remoteUrl = isUsableRemoteUrl(rawUri)
    ? rawUri.trim()
    : task.artifacts?.find((a) => a.type === 'image' && isUsableRemoteUrl(a.content_url))?.content_url;
  const uri = cached ?? (rawUri !== undefined && rawUri !== '' ? rawUri : remoteUrl);
  return { uri, remoteUrl };
}

export interface ModuleReconcileResult {
  identities: StreamerIdentity[];
  changed: boolean;
  modulesReadyForFullbody: StreamerIdentity[];
  newlyCompletedModules: StreamerIdentity[];
}

/**
 * Reconciles App-persisted module identities against gateway task snapshots.
 * Promotes completed `face` and `base_fullbody` card URIs/URLs and surfaces modules
 * whose Step 1 (`face`) just succeeded so the store can automatically dispatch Step 2 (`base_fullbody`).
 */
export function reconcileModuleIdentitiesWithTasks(
  identities: readonly StreamerIdentity[],
  tasks: readonly InfluencerTask[],
): ModuleReconcileResult {
  if (identities.length === 0 || tasks.length === 0) {
    return {
      identities: [...identities],
      changed: false,
      modulesReadyForFullbody: [],
      newlyCompletedModules: [],
    };
  }

  const taskById = new Map<string, InfluencerTask>();
  for (const task of tasks) {
    if (task.task_id) {
      taskById.set(task.task_id, task);
    }
  }

  let changed = false;
  const modulesReadyForFullbody: StreamerIdentity[] = [];
  const newlyCompletedModules: StreamerIdentity[] = [];

  const nextIdentities = identities.map((identity) => {
    if (!isIdentityModule(identity) || !identity.module) {
      return identity;
    }

    const prevCards = identity.module.cards;
    let modChanged = false;
    const nextCards: Partial<Record<IdentityModuleCardSlot, IdentityModuleCard>> = { ...prevCards };
    const prevFullbodyStatus = prevCards.base_fullbody?.status;

    for (const slot of ['face', 'base_fullbody'] as const) {
      const card = prevCards[slot];
      if (!card?.taskId) continue;
      const task = taskById.get(card.taskId);
      if (!task) continue;

      if (task.status === 'succeeded') {
        const { uri, remoteUrl } = extractTaskResultImage(task);
        const nextUri = uri ?? card.uri;
        const nextRemote = remoteUrl ?? card.remoteUrl;
        if (
          card.status !== 'ready' ||
          card.uri !== nextUri ||
          card.remoteUrl !== nextRemote ||
          card.failReason !== undefined
        ) {
          nextCards[slot] = {
            ...card,
            status: 'ready',
            ...(nextUri !== undefined ? { uri: nextUri } : {}),
            ...(nextRemote ? { remoteUrl: nextRemote } : {}),
            failReason: undefined,
            updatedAt: Date.now(),
          };
          modChanged = true;
        }
      } else if (task.status === 'failed' || task.status === 'failed_credits') {
        const nextReason = task.fail_reason || '生成未完成';
        if (card.status !== 'failed' || card.failReason !== nextReason) {
          nextCards[slot] = {
            ...card,
            status: 'failed',
            failReason: nextReason,
            updatedAt: Date.now(),
          };
          modChanged = true;
        }
      } else if (
        card.status !== 'running' &&
        (task.status === 'waiting' ||
          task.status === 'submitting' ||
          task.status === 'reconciling' ||
          task.status === 'queued' ||
          task.status === 'analyzing' ||
          task.status === 'running')
      ) {
        nextCards[slot] = {
          ...card,
          status: 'running',
          updatedAt: Date.now(),
        };
        modChanged = true;
      }
    }

    const updatedModule: IdentityModuleMetadata = {
      ...identity.module,
      cards: nextCards,
    };
    const nextCover = resolveModuleCoverAsset(updatedModule);
    const nextFace = nextCards.face;
    const nextFullbody = nextCards.base_fullbody;

    const nextShots = { ...identity.shots };
    const nextRemoteShots = { ...(identity.remoteShots ?? {}) };
    if (nextFace?.status === 'ready' && nextFace.uri) {
      nextShots.front = nextFace.uri;
      if (nextFace.remoteUrl) nextRemoteShots.front = nextFace.remoteUrl;
    }
    if (nextFullbody?.status === 'ready' && nextFullbody.uri) {
      nextShots.full = nextFullbody.uri;
      if (nextFullbody.remoteUrl) nextRemoteShots.full = nextFullbody.remoteUrl;
    }

    const coverChanged = nextCover !== undefined && nextCover !== identity.previewAsset;
    const shotsChanged =
      nextShots.front !== identity.shots.front ||
      nextShots.full !== identity.shots.full ||
      nextRemoteShots.front !== identity.remoteShots?.front ||
      nextRemoteShots.full !== identity.remoteShots?.full;

    const updatedIdentity: StreamerIdentity =
      modChanged || coverChanged || shotsChanged
        ? {
            ...identity,
            previewAsset: nextCover ?? identity.previewAsset,
            shots: nextShots,
            ...(Object.keys(nextRemoteShots).length > 0 ? { remoteShots: nextRemoteShots } : {}),
            shotsCount: Math.max(
              1,
              (nextFace?.status === 'ready' ? 1 : 0) +
                (nextFullbody?.status === 'ready' ? 1 : 0),
            ),
            module: updatedModule,
          }
        : identity;

    if (updatedIdentity !== identity) {
      changed = true;
    }

    if (
      nextFace?.status === 'ready' &&
      (nextFace.remoteUrl || nextFace.uri) &&
      nextFullbody?.status === 'pending' &&
      !nextFullbody.taskId
    ) {
      modulesReadyForFullbody.push(updatedIdentity);
    }

    if (prevFullbodyStatus !== 'ready' && nextFullbody?.status === 'ready') {
      newlyCompletedModules.push(updatedIdentity);
    }

    return updatedIdentity;
  });

  return {
    identities: nextIdentities,
    changed,
    modulesReadyForFullbody,
    newlyCompletedModules,
  };
}
