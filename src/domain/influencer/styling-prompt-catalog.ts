import { FEMALE_PROP_PROMPT_FRAGMENTS } from './female-props';
import { FEMALE_HAIRSTYLE_PROMPT_FRAGMENTS } from './hairstyles';
import type { StylingTaxonomyOption } from './types';

export const STYLING_PROMPT_CATEGORY_ORDER = [
  'body_type',
  'makeup',
  'hair',
  'costume',
  'accessory',
  'pose',
  'furniture',
  'animal',
  'scene',
  'lighting',
  'style',
] as const;

export const STYLING_OPTION_PROMPT_FRAGMENTS: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  body_type: {
    slim: '女性身形纤细轻盈，肩颈与四肢轮廓修长自然，保持真实骨骼结构与人体比例',
    athletic: '女性身形健康紧致，肩背线条清晰利落，体态舒展匀称且富有自然力量感',
    muscular: '女性身形呈现明显锻炼痕迹与紧实肌肉线条，肩臂与腰腹比例力量感自然真实',
    curvy: '女性身形丰盈圆润，肩腰臀曲线柔和自然，保留真实皮肤紧致度与自然体态比例',
    tall_slender: '女性身形高挑修长，四肢舒展比例出众，穿衣垂坠感利落自然',
    petite: '女性身形娇小灵动，骨架小巧精致，整体比例协调真实且具亲和感',
  },
  makeup: {
    no_makeup:
      '近似纯素颜的真实裸感皮肤，保留鼻梁与面中细微毛孔、下颌极细绒毛、T区自然微皮脂光泽与自然唇纹',
    fresh_daily:
      '清透日常女性淡妆，轻薄底妆不遮盖鼻周细微毛孔与真实眼下肌理，低饱和蜜桃玫瑰哑光唇保留自然唇纹',
    soft_glam:
      '氛围微醺轻熟女妆容，面部保留未磨皮真实肤质与细微毛孔，眼尾柔和晕染配微光卧蚕与半哑光豆沙玫瑰唇真实唇纹',
    editorial_bold:
      '立体感轻欧美骨相妆容，清晰眉弓与自然野生眉毛流感下保留真实皮肤肌理与毛孔，哑光裸棕修容配深调玫瑰唇真实唇纹',
    retro_red_lip:
      '复古90年代港风原生感妆容，清晰眉眼轮廓下保留真实肌肤毛孔与眼周自然微纹，丝绒哑光正红唇呈现清晰唇纹',
    cool_smoky:
      '冷调小烟熏女团妆容，利落细眼线与微烟熏灰棕眼影下保留真实皮肤质感与细微毛孔，配合低饱和浆果裸粉唇真实唇纹',
  },
  hair: FEMALE_HAIRSTYLE_PROMPT_FRAGMENTS,
  hair_colour: {
    hc_black: '自然深邃曜石黑发色，保留真实发根层次与柔和自然光泽',
    hc_darkbrown: '低调高级深黑茶发色，光线照射下泛出极克制暖棕质感与真实发根衔接',
    hc_chestnut: '温润柔和暖栗棕发色，发丝呈现自然明暗层次与真实健康光泽',
    hc_caramel: '温暖显气色焦糖棕发色，发束在自然光下呈现细腻琥珀色渐变与真实质感',
    hc_blonde: '柔和通透蜂蜜金发色，保留深色微渐层发根与自然蓬松发丝光泽',
    hc_platinum: '冷调浅铂金发色，发根带自然浅灰阴影过渡，呈现细腻真实染发发丝纹理',
    hc_rosegold: '低饱和柔雾玫瑰金发色，细腻粉金调融入自然阴影层次，避免假发塑料光泽',
    hc_burgundy: '浓郁醇厚波尔多红发色，室内偏深沉酒红、阳光下透出真实暗红发丝层次',
    hc_red: '显白暖调枫叶红发色，保留发丝自然明暗质感与真实光影过渡',
    hc_silver: '清冷低饱和银灰发色，发丝保留真实细碎毛躁感与冷灰明暗层次',
    hc_lilac: '雾感莫兰迪烟熏紫发色，带柔和灰调渐变与自然发丝阴影质感',
    hc_midnightblue: '深邃冷感午夜蓝发色，暗处近黑、光线下透出克制深蓝发丝反光',
  },
  costume: {
    smart_casual:
      '女性日常松弛感针织穿搭，米白或燕麦色调细绒针织衫呈现真实纱线编织纹理、自然垂坠与手肘活动褶皱',
    minimal_office:
      '女性利落极简廓形西装穿搭，重磅精纺羊毛西装外套内搭简洁修身打底，领口车线、肩线挺括感与自然弯折褶皱真切',
    french_chic:
      '法式通勤沙色长风衣穿搭，挺括棉质嘎巴甸面料带自然翻领折痕、腰带随性系起与日常穿着垂坠皱褶',
    streetwear:
      '女性街头机能潮搭，短款廓形工装或拼色夹克配高腰宽松休闲裤与金属细节，布料质感硬朗、穿着褶皱自然',
    new_chinese:
      '清雅新中式女装上衣，浅色提花真丝或素麻立领配手工盘扣与微喇叭袖口，呈现真实织物肌理与自然褶皱',
    chinese_classic:
      '古典刺绣汉服女装，细腻真丝与轻纱交领襦裙配精巧传统纹样刺绣，袖摆与裙褶呈真实织物垂坠感',
    evening_gown:
      '深宵丝绒女式修身礼服，哑光深色真丝绒呈现真实绒面倒毛反光、利落收腰剪裁与裙身自然垂坠折痕',
    sporty_athleisure:
      '女性轻运动休闲穿搭，贴合身形的运动短款上衣配高腰瑜伽裤或百褶运动短裙，保留真实弹性面料纹理与车缝线',
    vintage_denim:
      '复古水洗丹宁女装穿搭，做旧磨白纯棉牛仔外套叠穿白背心或修身牛仔裤，呈现粗斜纹布纹理与真实受力折痕',
  },
  accessory: {
    sunglasses: '佩戴细框金属太阳镜或轻巧挂架于鼻梁，镜片带克制真实环境反光，不遮挡主要面部骨相',
    minimal_earrings: '耳畔点缀小巧极简金属或小珍珠耳饰，细腻反光恰到好处衬托下颌与颈部线条',
    beret_hat: '头戴质感纯羊毛贝雷帽，帽檐自然微斜贴合发丝，保留帽下真实碎发与头顶蓬松轮廓',
    leather_bag: '单肩或斜挎一只带真实荔枝皮纹与使用折痕的质感小牛皮包，背带自然轻压肩部衣物',
    silk_scarf: '颈间或发间轻系一条印纹柔和的真丝小丝巾，呈现实在的丝绸光泽与随风轻垂褶皱',
    hair_clip: '发髻或耳侧点缀素雅古典发簪或极简质感抓夹，固定部分发束同时留出几缕真实散落碎发',
    vintage_camera: '手托或颈挂一台复古银黑胶片相机，金属拨盘与皮革饰面质感真切，融入日常旅拍氛围',
    layered_necklace: '锁骨间叠戴一细一粗两层极简金属细链项链，贴合真实皮肤弧度并带克制金属微光',
  },
  pose: {
    relaxed_stand:
      '朋友随手抓拍的松弛自然站姿，双肩放松微斜、重心略偏单腿，神态轻松自然且绝无僵硬摆拍或刻意手势',
    editorial_lean:
      '微侧身倚靠墙面或栏杆的大片感自然抓拍，头肩略转向镜头方向，肢体线条舒展带不经意松弛感',
    walking_candid:
      '自然行进中途抓拍瞬间，迈步轻盈、发尾与衣角带极轻微动态感，回头或平视镜头神情生动自然',
    seated_poise:
      '自然靠坐于椅面或桌沿的松弛坐姿，身体略侧倾、单手轻搭膝上或桌面，神态从容不紧绷',
    over_shoulder:
      '微侧身回头望向镜头的回眸抓拍，脖颈与肩背过渡自然流畅，眼神放松带不经意笑意',
    hand_on_chin:
      '近景自然托腮或轻扶发丝抓拍，手指修长舒展不遮挡主要五官，肩肘放松自然无摆拍僵硬感',
  },
  scene: {
    clean_studio:
      '日常明亮单侧大窗光纯底室内实景，浅暖灰或米白哑光灰泥墙面保留细微墙面肌理与自然阴影衰减（f/2.5）',
    sunlit_cafe:
      '真实木框玻璃窗旁暖调咖啡馆一角，画面底角带入带水珠冰美式与划痕旧木桌前景，窗外晴朗街道因室内保人脸测光自然微过曝，窗框与木椅轮廓在 28mm 手机大景深中柔和可辨',
    city_street:
      '傍晚或夜色真实都市街景，现代石砖人行道、街边玻璃橱窗透出暖光并向近光侧脸颊与发丝自然反色，身后建筑与树干轮廓柔和可辨且无拥挤路人或畸形招牌',
    garden_courtyard:
      '阴天青砖灰瓦中式庭院实景，湿润石板路、深木雕花檐廊与摇曳竹影在 f/2.8 适度景深中自然可见',
    art_gallery:
      '极简当代艺术美术馆或洞石设计空间，浅米色多孔天然石柱与柔和天光漫射，远处展厅留白呈现克制纵深（f/2.8）',
    golden_beach:
      '傍晚金色低角度夕照下的真实海岸沙滩与木栈道，柔和海浪与远景天际线呈 f/2.8 真实景深，禁止假反光板正面硬补光',
  },
  lighting: {
    natural_light: '柔和自然日光从单侧照亮人物，保留立体阴影衰减与清透肤色层次',
    window_soft: '北窗柔和漫射天光勾勒面部与发丝边缘，明暗过渡细腻自然',
    golden_backlight: '黄金时刻温暖侧逆光包裹发梢与肩线，暗部保留通透空气感',
    warm_ambient: '室内暖色环境氛围光轻柔晕染近光侧脸颊与衣领，层次温馨自然',
    teal_amber_cinema: '青暗部配暖高光的电影双色温布光，轮廓立体且极具叙事张力',
    neon_party: '冷青与暖粉霓虹环境反光点缀发丝与暗部背景，适合夜间氛围舞台感',
  },
  style: {
    natural_photo:
      'iPhone 后置 26mm 原相机直出纪实风格（f/2.2），真实大景深保留背景结构轮廓而非假单反虚化，单向自然光反色晕染面部与发丝边缘，零磨皮且全图共享轻微 CMOS 暗部噪点与一致黑位',
    magazine_editorial:
      '35mm/50mm 高级人像画报纪实光影（f/2.5），单侧主光塑造立体面部轮廓与真实衣服织物肌理，拒绝平光假面精修',
    film_35mm:
      '35mm 柯达 Portra 胶片相机实拍美学（f/2.8），单侧自然光搭配温润胶片色温、细腻有机胶片颗粒与暗部质感',
    korean_soft:
      '首尔 50mm f/2.5 清冷单侧大窗光自然肖像直出，柔和大面积天光在面部自然衰减过渡，保留真实肤质微粒与呼吸感',
    cinematic_moody:
      '35mm 电影胶片暗调伦勃朗侧逆光纪实风格，强烈自然明暗对比保留高光不过曝与深邃暗部层次，带细腻夜景胶片颗粒',
    high_key_fashion:
      '28mm/35mm 高对比度时装片与直闪实拍质感，人物主体锐利通透、衣料纹理明晰，背景保留真实环境衰减与轻微颗粒感',
  },
  furniture: {
    ming_armchair:
      '搭配一张温润深胡桃木明式圈椅，女性人物自然倚坐或轻扶椅背，展现清晰木纹与真实家居尺度比例',
    accent_armchair:
      '搭配一张米白粗亚麻布艺单人休闲椅，布料织纹真实，女性人物轻松靠坐或轻倚扶手与椅子自然交互',
    rattan_chair:
      '搭配一张天然手工藤编休闲椅，清晰可见藤条编织细节，女性人物自然舒展坐于椅上营造度假松弛感',
    marble_table:
      '身旁或前方配置一张带天然灰纹的大理石圆桌，女性人物微倾轻倚桌沿或单手轻触冷润石面，比例协调真实',
    oak_dining_chair:
      '搭配一张原木色实心橡木餐椅，女性人物侧坐或反跨轻倚椅背，木质温润纹理自然融入日常家居抓拍氛围',
    step_ladder:
      '身旁置有一把带旧木纹的摄影木质小梯，女性人物自然坐于阶面或单脚轻踏其上微侧回头，构图极具片场随性感',
    ...FEMALE_PROP_PROMPT_FRAGMENTS,
  },
  animal: {
    sitting_cat:
      '画面中加入一只温顺乖巧的猫咪蹲坐或依偎在女性主角身旁同框合拍，保留真实毛发质感与互动视线，女性始终为画面唯一主角且绝不替代人物主体',
    companion_dog:
      '画面中加入一只温顺亲人的小狗坐在女性主角脚边或怀中同框合拍，毛色自然真实、与女性呈现亲切互动，绝不替代女性人物主体',
    standing_rabbit:
      '画面中加入一只蓬松可爱的长耳小兔由女性主角轻抱怀中或安坐身旁同框合拍，毛发柔细真实，女性人物始终保持核心主体地位',
    standing_horse:
      '户外镜头中加入一匹优雅温顺的骏马立于女性主角身侧并肩同框合拍，女性轻抚马颈或牵缰自然而立，马匹皮毛光泽真实且不抢夺人物主体地位',
    deer_standing:
      '自然户外光影中加入一只温顺梅花鹿静立在女性主角身旁同框合拍，鹿角与斑纹毛发真实自然，女性始终为画面绝对主角',
    sitting_fox:
      '画面中加入一只灵动温顺的赤狐安静蹲伏在女性主角身侧同框合拍，蓬松毛发质感真切，女性保持自然神态且为画面唯一核心主体',
  },
};

/** Looks up a photorealistic Chinese prompt fragment for a built-in option ID with Gateway fallback. */
export function getStylingOptionPromptFragment(
  catId: string,
  optionId: string,
  fallbackOption?: Pick<StylingTaxonomyOption, 'label_en' | 'fragment'>,
  localizedLabel?: string,
  categoryLabel?: string,
): string | undefined {
  const cleanCat = catId.trim();
  const cleanOpt = optionId.trim();
  if (!cleanCat || !cleanOpt || cleanOpt === 'keep_original') return undefined;

  const builtIn = STYLING_OPTION_PROMPT_FRAGMENTS[cleanCat]?.[cleanOpt];
  if (builtIn) return builtIn;

  const gwFragment = fallbackOption?.fragment?.replace(/·/g, ' ').trim();
  if (gwFragment) return gwFragment;

  const fallbackName = (localizedLabel || fallbackOption?.label_en || '').replace(/·/g, ' ').trim();
  if (!fallbackName) return undefined;

  const cleanCategory = (categoryLabel || cleanCat).replace(/·/g, ' ').trim();
  return `${cleanCategory}采用${fallbackName}`;
}
