import { mergeFemaleHairstyleOptions } from './hairstyles';
import type {
  Selection,
  StylingRefSlot,
  StylingReferenceInput,
  StylingTaxonomyData,
} from './types';
import {
  STYLING_RETOUCH_CATEGORY_ID,
  type StylingCloudArtStyle,
  type StylingPresetAssetKey,
  type StylingPresetCategoryId,
  type StylingPresetFilterId,
  type StylingPresetSpec,
} from './styling-taxonomy';
import type {
  StylingCustomUploadMap,
} from './styling-retouch';

export interface StylingPresetCategorySpec {
  id: StylingPresetFilterId;
  label: string;
}

export const STYLING_PRESET_CATEGORIES: readonly StylingPresetCategorySpec[] = [
  { id: 'all', label: '全部' },
  { id: 'live_warmup', label: '开播预热' },
  { id: 'post_cover', label: '图文封面' },
  { id: 'editorial_mood', label: '氛围大片' },
  { id: 'ootd_fashion', label: '穿搭测款' },
  { id: 'studio_portrait', label: '形象肖像' },
];


export const STYLING_PRESETS: readonly StylingPresetSpec[] = [
  {
    id: 'styling-new-chinese-chic',
    label: '清冷新中式',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '35mm 胶片中式院落实拍，未磨皮真实肤质与哑光豆沙唇纹，低挽黑发碎发配素雅玉簪，藕粉提花立领盘扣上衣配阴天青砖庭院竹影',
    previewAssetKey: 'starmiroChineseStyle',
    selection: {
      makeup: ['soft_glam'],
      hair: ['low_bun'],
      hair_colour: ['hc_black'],
      costume: ['new_chinese'],
      accessory: ['hair_clip'],
      pose: ['relaxed_stand'],
      scene: ['garden_courtyard'],
      style: ['magazine_editorial'],
    },
    references: {},
    promptSlots: {
      makeup: '东亚清冷淡妆，保留未磨皮的年轻真实肤质、鼻梁与面中可见细微毛孔、自然眼下纹路及低饱和哑光豆沙唇真实唇纹，绝无过度美颜或蜡像光泽',
      hair: '乌黑发丝自然低挽发髻，额前与鬓角散落几缕真实风吹碎发，发间斜插素雅浅绿玉簪',
      costume: '浅藕粉暗花提花真丝中式立领盘扣上衣，呈现真实丝麻织物纹理、手工盘扣结体与衣袖自然弯折褶皱',
      pose: '朋友视角微偏心抓拍，侧身倚立深色木廊柱旁视线略偏离镜头，单手轻触廊柱木面，神态松弛带自然非对称感，无僵硬摆拍',
      scene: '阴天微湿青石板与深木雕花檐廊的中式老庭院，背景呈 35mm f/2.8 适度景深，屋瓦、石阶水迹与摇曳绿竹实景轮廓清晰可辨',
      style: '35mm 柯达胶片实拍人像（f/2.8），单侧阴天柔和漫射自然光在面部形成清晰暗部过渡，画面保留细腻胶片颗粒与暗部质感，拒绝影楼补光',
    },
  },
  {
    id: 'styling-sweet-home-knit',
    label: '纯欲居家暖光',
    category: 'live_warmup',
    scenario: 'short_video',
    summaryZh: '夜间 iPhone 后置原相机卧室抓拍，真实年轻肤质与细微毛孔，微乱黑茶碎发配奶油露肩针织毛衣褶皱，亚麻床榻暖调台灯生活感',
    previewAssetKey: 'starmiroHomeKnit',
    selection: {
      makeup: ['soft_glam'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['smart_casual'],
      pose: ['hand_on_chin'],
      scene: ['clean_studio'],
      style: ['korean_soft'],
    },
    references: {},
    promptSlots: {
      makeup: '居家真实感淡妆，保留未经磨皮的面部真实肤质、鼻翼与苹果肌细微毛孔、T 区自然皮脂微光与脸颊柔和红晕，自然唇纹配淡雅裸粉唇',
      hair: '深黑茶微卷长发松散披落肩前，头顶绒毛与贴颊几缕碎发真实不刻意，自然垂落修饰下颌线',
      costume: '奶白色偏一字露肩细绒毛衣，清晰可见蓬松毛海绒纤维纹理与肘部自然堆积褶皱，质感温暖真实',
      pose: '手机 26mm 朋友视角微俯拍居家聊天抓拍，斜靠揉皱亚麻床品上微侧倾身看镜头带松弛浅笑，单手自然平放床面枕旁，绝不做比心等僵硬手势',
      scene: '日常居家公寓卧室环境，普通哑光墙面、揉皱的亚麻被枕与棉质窗帘褶皱，以及暖木床头柜上的陶瓷杯与叠放书籍在 26mm 手机大景深中柔和可辨，彻底摒弃精装样板间空旷感',
      style: 'iPhone 后置 26mm 原相机夜间直出（f/2.2），床头暖黄钨丝台灯单侧照明将暖色温自然反色晕染到近光发丝与针织衣领，远侧脸颊与墙面自然落入柔和阴影，保留全图一致的室内暗部 CMOS 噪点',
    },
  },
  {
    id: 'styling-kpop-stage',
    label: '女团打歌舞台',
    category: 'live_warmup',
    scenario: 'short_video',
    summaryZh: '35mm 后台侧台手持直拍，真实肤质微毛孔与微汗光泽，微乱碎发高马尾配白色短打歌服、耳返线与金属链，演出灯架杂物实景',
    previewAssetKey: 'starmiroKpopStage',
    selection: {
      makeup: ['cool_smoky'],
      hair: ['high_ponytail'],
      hair_colour: ['hc_darkbrown'],
      costume: ['sporty_athleisure'],
      pose: ['editorial_lean'],
      style: ['high_key_fashion'],
    },
    references: {},
    promptSlots: {
      makeup: '演出后台实拍女团眼妆，锐利眼线与清晰上眼睑褶皱下保留未磨皮真实皮肤微纹理与细微毛孔，T 区带轻微热感微光与珊瑚红自然唇纹口红',
      hair: '高扎深棕长马尾，鬓角与额前因走动留有真实碎发与微汗发丝贴颊细节',
      costume: '挺括白色修身短款舞台上衣配白色百褶短裙、黑皮带、银色腰链及腰间真实黑耳返接收器与肩侧耳返线，呈现立体布料车线与褶皱',
      pose: '舞台侧幕候场步行中途微停转身看镜头，双臂自然垂落或单手轻触腰链，肩线松弛真实无摆拍感，袖摆与发尾带极轻微抓拍动态',
      scene: '真实live演出后台侧台环境，可见金属桁架灯柱、捆扎线缆、音响音箱与黑色航空设备箱（f/2.8 中等景深）',
      style: '35mm 相机侧台高感光纪实抓拍，头顶单向演出追光灯混合后台暗环境光形成真实明暗反差，画面带轻微高ISO颗粒感与胶片锐度，绝无假面柔光',
    },
  },
  {
    id: 'styling-night-flash',
    label: '微醺夜色闪拍',
    category: 'live_warmup',
    scenario: 'short_video',
    summaryZh: '28mm 夜间便利店街头直闪抓拍，真实直闪鼻梁反光与细微毛孔，单手轻撩耳后碎发配黑色露肩针织，暗砖墙硬阴影与街灯车尾灯',
    previewAssetKey: 'starmiroNightFlash',
    selection: {
      makeup: ['soft_glam'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['evening_gown'],
      pose: ['relaxed_stand'],
      scene: ['city_street'],
      style: ['cinematic_moody'],
    },
    references: {},
    promptSlots: {
      makeup: '夜拍轻熟自然淡妆，机顶闪光下鼻尖与额中呈现真实高光反光而两颊偏哑光，保留鼻周毛孔、眼下自然肌理与浆果玫瑰口红真实唇纹',
      hair: '深棕微卷长发随夜风微散，发丝在机顶硬直闪下映出清晰高光与头顶细碎绒毛',
      costume: '简洁黑色罗纹针织斜露肩修身上衣配黑色细肩带小斜挎包与银色小圆环耳饰，显露出真实针织罗纹肌理与受力褶皱',
      pose: '夜间马路牙子漫步中途微回头抓拍，单手轻抬将散落发丝拨向耳后，另一侧手臂自然垂下画面外不额外入境，眼神放松略带不经意感',
      scene: '真实夜间城市街道便利店旁与风化水泥路沿，玻璃窗内货架暖光透出并映出微弱反射，身后深灰瓷砖墙面留有一道清晰的直闪硬投影，远处夜街结构轮廓柔和可辨且无人工虚化光球或杂乱人群',
      style: '28mm 消费级口袋机与手机机顶硬直闪实拍（f/4），人物面部直闪通亮并与暗沉夜色形成强自然衰减对比，发丝与黑色针织边缘自然吃进夜色阴影无独立白边，全图共享一致高感光颗粒与暗部黑位',
    },
  },
  {
    id: 'styling-bare-clean',
    label: '白开水伪素颜',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: 'iPhone 26mm 窗边原相机直出，素颜微毛孔、下颌细绒毛与自然唇纹，微乱黑茶碎发拨至耳后，水洗白亚麻衬衫配阴天窗景',
    previewAssetKey: 'starmiroBareClean',
    selection: {
      makeup: ['no_makeup'],
      hair: ['sleek_straight'],
      hair_colour: ['hc_darkbrown'],
      costume: ['smart_casual'],
      pose: ['relaxed_stand'],
      scene: ['clean_studio'],
      style: ['natural_photo'],
    },
    references: {},
    promptSlots: {
      makeup: '近似纯素颜的真实裸感皮肤，绝不磨皮遮瑕，鼻梁与内颊可见细微毛孔、下颌极细绒毛、T 区极轻微皮脂微光与干爽双颊，自然淡粉色唇部带真实竖向唇纹',
      hair: '深棕长微卷发自然披散，额角与耳侧保留散落碎发及头顶细碎绒毛，随手质感真切',
      costume: '微带日常折痕的水洗米白纯棉亚麻纽扣衬衫，清晰呈现棉麻粗纺肌理、自然挽起的袖口与衣领皱褶',
      pose: '好友近景 Live 图随手抓拍，身体微偏坐于窗边正用单手把一缕碎发轻轻别到耳后，视线自然轻落镜头带细微非对称放松神态',
      scene: '日常明亮室内单面素纱玻璃窗边，窗台放一只玻璃半杯水与木质椅背在 f/2.2 真实景深下清晰可辨，墙面为普通哑光灰白乳胶漆',
      style: 'iPhone 后置 26mm 主摄自然窗光原图直出（IMG 实拍质感），左侧单向阴天漫射窗光让右颊自然过渡柔和暗部，轻微暗部数码噪点与零美颜磨皮',
    },
  },
  {
    id: 'styling-cafe-film',
    label: '午后咖啡胶片',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: '咖啡馆木框窗边实拍，真实肌理与微孔，杂乱碎发配燕麦麻花毛衣，前景冰美式水珠与窗外微过曝街景，无多余食客',
    previewAssetKey: 'starmiroCafeFilm',
    selection: {
      makeup: ['no_makeup'],
      hair: ['soft_waves'],
      costume: ['smart_casual'],
      pose: ['seated_poise'],
      scene: ['sunlit_cafe'],
      style: ['film_35mm'],
    },
    references: {},
    promptSlots: {
      makeup: '午后自然光下未磨皮年轻淡妆，面中及鼻周保留真实细微毛孔、双颊微暖气色、眼下轻微自然肌理与半哑光奶茶粉唇真实唇纹',
      hair: '深棕大波浪长发略显随意，几缕碎发贴在肩颈，斜射阳光照亮发丝表面真实绒毛',
      costume: '燕麦米色圆领粗棒针罗纹羊毛衫，清晰呈现毛衣针织纱线纹理、微起球感与手臂弯曲处的真实衣袖折痕',
      pose: '白天朋友坐对面交谈中用手机随手按下的抓拍瞬间，坐姿微偏靠旧木桌旁，视线望向桌对面或窗侧露自然浅笑，绝非摆拍',
      scene: '真实木框玻璃窗旁旧咖啡馆餐桌，画面底角带入半杯透明塑料杯装冰美式（可见冰块与杯壁冷凝水珠）、磨损划痕木纹桌面、扣放手机与折起餐巾纸；窗外晴朗东亚街景与绿树因室内优先保人脸测光自然轻微过曝发白，窗框与木椅轮廓柔和可辨且无多余人群',
      style: '28mm 手机主摄与 35mm 胶片质感实拍，单侧午后自然窗光柔和照亮近窗脸颊与发丝碎毛，远侧顺滑落入暖暗室内阴影，全图共享一致的细腻数码颗粒与暗部黑位',
    },
  },
  {
    id: 'styling-jp-window',
    label: '日系氧气窗光',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: '50mm 日系富士胶片清晨窗光特写，可见细微毛孔与发际绒毛，零散刘海碎发配米杏粗针织毛衣，铝合金旧磨砂窗框与真实微冷暗部过渡',
    previewAssetKey: 'starmiroJpWindow',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['wolf_cut'],
      hair_colour: ['hc_darkbrown'],
      costume: ['smart_casual'],
      scene: ['clean_studio'],
      style: ['korean_soft'],
    },
    references: {},
    promptSlots: {
      makeup: '日系清晨低彩度素淡自然妆，不遮盖鼻尖细微毛孔与轻微眼下自然折痕，下颌边缘柔细绒毛在冷天光下隐约可见，哑光蜜桃淡唇呈现真实唇纹',
      hair: '自然轻碎空气刘海配深棕层次微卷长发，发顶微蓬松带日常碎毛与散落发丝',
      costume: '厚实软糯的米杏色圆领罗纹羊绒毛衣，领口纱线与织针肌理真切自然',
      pose: '头肩近景自然静立，眼神放松微偏离镜头望向窗框外侧，呈现毫无摆拍痕迹的片刻走神神态，双手自然留在画幅外',
      scene: '普通日系公寓清晨白纱窗帘与金属锁扣旧式磨砂铝合金木沿窗边，背后米灰粉墙与角落书架绿植在 f/2.5 真实景深下保留明确层次',
      style: '50mm f/2.5 富士胶片自然窗光直出，清冷单侧晨光勾勒半张面颊并在另一侧自然衰减成柔和阴影，细腻有机胶片颗粒与玻璃微弱高光漫射',
    },
  },
  {
    id: 'styling-polaroid-diary',
    label: '拍立得日记',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: '满画幅家用口袋机直闪抓拍（无边框水印），闪光灯直照真实毛孔与鼻尖反光，杂乱黑茶发配海蓝白条纹粗针毛衣，门框挂钩等家居实景',
    previewAssetKey: 'starmiroPolaroidDiary',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['smart_casual'],
      pose: ['hand_on_chin'],
      style: ['film_35mm'],
    },
    references: {},
    promptSlots: {
      makeup: '家用室内直闪真实生活感淡妆，苹果肌微润自然红晕配真实毛孔与T区直闪微反光，蜜桃玫瑰口红清晰可见自然唇纹，保留真睫毛与眼下自然纹路',
      hair: '深棕微卷长发随性散落肩背，几缕碎发贴在脸颊旁，整体毫无刻意造型感',
      costume: '米白与深藏青横条纹粗棒针针织毛衣，宽松日常廓形下呈现实在的毛线编织纹理与手肘衣袖折痕',
      pose: '坐家中木餐桌旁略微歪头朝好友相机露出真诚舒展的笑意，单肘轻松搭在桌沿，另一只手自然垂于画外，毫无多余摆拍手势',
      scene: '真实日常起居室与餐厅角落，普通米色墙壁后方可见白色木门框、歪挂的小框画、墙上挂大衣的挂钩以及木桌上玻璃水杯与身后闪光投射阴影（f/3.5）',
      style: '满画幅复古口袋胶片机机顶直闪实拍美学（严禁白边边框或日期水印），带生活感暖黄暗调阴影与有机胶片颗粒、暗部轻微噪点',
    },
  },
  {
    id: 'styling-evening-editorial',
    label: '财阀千金晚宴',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '35mm 酒店走廊晚宴暗光纪实抓拍，真实年轻肤质保留毛孔与自然肩颈皮肤色调，黑绒珠绣礼服配小巧水滴耳饰与手包，暖钨丝壁灯走廊',
    previewAssetKey: 'starmiroGalaVelvet',
    selection: {
      makeup: ['editorial_bold'],
      hair: ['soft_waves'],
      costume: ['evening_gown'],
      pose: ['walking_candid'],
      scene: ['art_gallery'],
      style: ['cinematic_moody'],
    },
    references: {},
    promptSlots: {
      makeup: '精致夜间晚宴轻熟骨相妆，保留未经强磨皮的真实肌肤纹理、鼻周细微毛孔与锁骨自然皮肤过渡，低饱和玫瑰深唇保留真实唇纹，绝不塑料发光',
      hair: '自然浓密深黑茶微卷长发披落双肩，头顶与肩窝散落几缕真实碎发，耳畔点缀小巧极简水滴钻饰',
      costume: '黑色哑光丝绒抹胸修身晚礼服，领缘点缀细腻克制的古铜金细珠片绣线，呈现丝绒绒面倒毛光泽与收腰自然布料折痕',
      pose: '酒店长廊行走中途微回头一瞥抓拍，双肩放松自然下垂，右手拎一只黑色金属边极简晚宴手包、左手自然垂于身侧，拒绝过度造作造型',
      scene: '偏暗调的五星酒店大理石墙面走廊实景，黄铜双头布艺壁灯与暗纹地毯构成真实 f/2.8 景深空间，绝无千篇一律 CGI 宏大宫殿',
      style: '35mm Portra 高感光夜景人像胶片纪实风格，走廊壁灯单侧暖光照射下人脸与肩背呈现真实明暗反差及细腻夜拍颗粒感',
    },
  },
  {
    id: 'styling-sunset-coast',
    label: '落日海岛吊带',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '35mm 日落海边木栈道逆光实拍，海风吹乱碎发与真实日晒暖感肤质，香槟色真丝斜裁吊带裙风吹褶皱，真实海浪沙滩护栏，禁止正面假补光',
    previewAssetKey: 'starmiroSunsetBeach',
    selection: {
      makeup: ['soft_glam'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['evening_gown'],
      pose: ['over_shoulder'],
      scene: ['golden_beach'],
      style: ['cinematic_moody'],
    },
    references: {},
    promptSlots: {
      makeup: '海边日落无精修真实暖调淡妆，面中保留细微毛孔与阳光暖颊红润感，珊瑚豆沙薄唇呈真实自然唇纹与轻微干湿层次',
      hair: '深棕微卷长发被真实海风吹散，多缕发丝在夕阳低角度逆侧光中飞扬掠过面颊与肩背',
      costume: '简洁香槟色斜裁真丝细吊带连衣裙，随海风吹动产生真实垂坠褶皱与真丝表面漫反光，摒弃僵硬建模布料感',
      pose: '海边旧木栈道栏杆旁步行中途回头一笑抓拍，一手轻扶斑驳木护栏，另一臂自然下垂微晃，姿势放松自然',
      scene: '傍晚海风与金色低角度夕照下的真实海岸木栈道与细沙滩海浪，远景天际云彩与海水纹理在 f/2.8 中等景深下清晰可见',
      style: '35mm 黄金时刻自然侧逆光胶片抓拍，温暖低色温夕阳斜照一面脸颊，背光侧则自然偏暗（绝不强行打假反光板），带自然胶片微粒与空气感',
    },
  },
  {
    id: 'styling-hk-retro',
    label: '90s 港风胶片',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '1990s 香港夜市街道 35mm 胶片实拍，未磨皮细孔肌理与雾面正红唇纹，风吹乌黑大波浪配宽松炭灰羊毛西装、潮湿绿瓷砖旧墙、港牌霓虹与红色的士',
    previewAssetKey: 'starmiroHkRetro',
    selection: {
      makeup: ['retro_red_lip'],
      hair: ['soft_waves'],
      hair_colour: ['hc_black'],
      costume: ['minimal_office'],
      pose: ['editorial_lean'],
      scene: ['city_street'],
      style: ['film_35mm'],
    },
    references: {},
    promptSlots: {
      makeup: '复古 90 年代港星原生感妆容，清晰挑眉毛流感下保留真实皮肤毛孔、眼周微纹与丝绒质感哑光正红唇真实唇纹，呈现自然健康人像肌理',
      hair: '丰厚乌黑大波浪卷发随潮湿夜风微乱，额角与耳后垂下自然发丝贴面细节',
      costume: '复古宽松剪裁深炭灰粗呢羊毛西装外套，内搭解开两粒扣的白真丝领衬衫，真实呈现呢料纤维颗感与领口衣袖自然折叠皱褶',
      pose: '微侧斜靠港风街道旧瓷砖墙角立柱，双手自然插入西装外套兜内，神态随性冷静略微偏望画面一侧，散发老港片街头片场纪实感',
      scene: '怀旧香港夜街骑楼转角，贴着残缺旧招贴纸的湿润墨绿白瓷砖立柱、冷色骑楼日光灯管、低饱和远处灯牌与湿润路面反光，纵深街道轮廓柔和可辨且无人工发光光球或杂乱人群',
      style: '35mm CineStill 夜景电影胶片实拍，商铺内暖灯与街面冷绿荧光形成双色温环境反色晕染到近光脸颊、碎发边缘与西装翻领，背光侧及深炭灰羊毛自然沉入夜色阴影，全图共享统一夜景颗粒与暗部黑位',
    },
  },
  {
    id: 'styling-winter-snow',
    label: '冬日初雪氛围',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '阴天微雪城市街拍直出，微冻红鼻尖及两颊真实毛孔、轻落真实细雪碎发、燕麦色双排扣羊毛大衣配粗绞花羊毛围巾、双手插兜湿冷砖墙人行道',
    previewAssetKey: 'starmiroWinterSnow',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['french_chic'],
      pose: ['relaxed_stand'],
      style: ['korean_soft'],
    },
    references: {},
    promptSlots: {
      makeup: '冬季户外寒冷自然状态真实肤质，微红冻感鼻尖与柔和苹果肌天然泛红，面中可见细微毛孔与轻微眼下纹理，梅果护唇膏般自然滋润且保留唇纹',
      hair: '深棕自然长卷发顺肩披下，头顶发缝及发丝上散落几粒真实融化中的细小雪花碎屑',
      costume: '挺括燕麦灰驼色厚实羊毛双排扣大衣，颈间厚密绕着奶白粗绞花麻花针织羊毛围巾，清晰呈现织物绒毛起球感与大衣折痕',
      pose: '双手自然插入大衣暖手口袋，站在飘雪街边转身看向朋友相机，肩颈因冷风略微内敛，眼神沉静自然',
      scene: '真实冬日冷阴天城市砖墙商铺人行道与落叶枯树街景，地面残存些许融雪泥泞痕迹与远景停放家用轿车在 f/2.5 景深中自然可见',
      style: '阴天户外 35mm 与手机原相机街拍直出，清冷平缓的漫射雪天昼光真切还原冬天空气湿度与肤色红润质感，带轻微高感光细腻数字颗点',
    },
  },
  {
    id: 'styling-urban-minimal',
    label: '极简通勤街拍',
    category: 'ootd_fashion',
    scenario: 'both',
    summaryZh: '35mm 阴天都市斑马线街头抓拍 OOTD，真实素淡底妆毛孔细节，深棕羊毛西装叠白罗纹打底衫、炭灰西裤与斜挎黑包一手轻提肩带一兜插手实景',
    previewAssetKey: 'starmiroStreetOotd',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['sleek_straight'],
      costume: ['minimal_office'],
      pose: ['walking_candid'],
      scene: ['city_street'],
      style: ['natural_photo'],
    },
    references: {},
    promptSlots: {
      makeup: '极简日常都市女性真实淡妆，无厚重遮瑕痕迹，保留面中细微毛孔与轻微自然眼下折痕，配合低饱和干枯玫瑰哑光唇真实唇纹',
      hair: '偏分深棕长微卷发随步行摆动，发丝蓬松自然略带微风吹起的几根碎发',
      costume: '重磅暖深棕粗呢羊毛廓形西装外套内搭纯白罗纹圆领 T 恤，高腰炭灰褶裥西裤配细黑皮带与使用过带真实皮纹的黑单肩包，走路褶皱自然',
      pose: '朋友同行街拍步行中途抓拍，身体微迈步向正前略偏心视角望来，左手轻扣单肩包带、右手自然插入西裤侧袋，比例利落松弛',
      scene: '城市现代临街石砖人行道、真实灰色斑马线、玻璃橱窗倒影与梧桐树干，街景建筑结构柔和可辨且无拥挤路人或扭曲文字招牌（28mm 实拍大景深）',
      style: '35mm 纪实街头 OOTD 摄影风格，阴天均匀散射自然天光客观呈现服装材质纹理、人体日常皮肤与地面灰调水泥实拍感',
    },
  },
  {
    id: 'styling-quiet-luxury',
    label: '静奢老钱针织',
    category: 'ootd_fashion',
    scenario: 'graphic_post',
    summaryZh: '35mm 洞石书店咖啡一角抓拍，低饱和裸哑光真实肤质，微卷发轻别耳后露极简金耳钉，燕麦羊绒高领披搭驼色针织、单手拎棕皮托特包、单侧天光阴影',
    previewAssetKey: 'starmiroQuietLuxury',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['smart_casual'],
      accessory: ['minimal_earrings'],
      pose: ['relaxed_stand'],
      scene: ['art_gallery'],
      style: ['magazine_editorial'],
    },
    references: {},
    promptSlots: {
      makeup: '极克制低饱和静奢日常妆，不抹平鼻梁与脸颊细微毛孔，保留真实骨相肌理、下颌柔细绒毛及干爽微哑光豆沙裸唇真唇纹',
      hair: '深棕柔和长微卷发一侧随手别至耳后露出极小纯金豆豆耳钉，额旁留自然微卷碎发',
      costume: '浅燕麦杂色羊绒高领毛衣，肩上随性搭系一件暖驼色细羊毛开衫，手挽棕色牛皮托特包带，清晰展现羊绒纤维微绒起球肌理与天然打结折叠感',
      pose: '静靠浅米色多孔天然洞石立柱与深木长桌旁，目光平和略望向窗侧画外，仅以靠肩侧单手自然扣在托特包带上，毫无刻意模特僵硬姿势',
      scene: '真实低调的当代设计感洞石书店咖啡室内，远景可见木质长凳与模糊书架书脊（f/2.8 真实景深），单侧侧窗天光在脸周形成温柔阴影衰减',
      style: '35mm/50mm 胶片质感生活纪实，柔和单侧漫射光还原高定羊绒温暖手感与真实人像微粒质感，告别摄影棚均光假面',
    },
  },
  {
    id: 'styling-y2k-street',
    label: '千禧辣妹 Y2K',
    category: 'ootd_fashion',
    scenario: 'short_video',
    summaryZh: '蓝色暮色街头 28mm CCD 机顶直闪抓拍，直闪微孔真实肤质与黑直碎发，黑白拼皮短夹克配白背心及水洗阔腿牛仔银腰链、单手插兜，卷帘门与亮灯便利店',
    previewAssetKey: 'starmiroY2kStreet',
    selection: {
      makeup: ['cool_smoky'],
      hair: ['sleek_straight'],
      hair_colour: ['hc_black'],
      costume: ['streetwear'],
      pose: ['walking_candid'],
      scene: ['city_street'],
      style: ['high_key_fashion'],
    },
    references: {},
    promptSlots: {
      makeup: '冷感千禧夜街淡妆，细烟熏短眼线与鼻尖直闪亮斑共存，两颊可见真实微孔肌理，干爽淡玫瑰粉润唇保留真实唇纹',
      hair: '乌黑高层次直长发随傍晚微风贴肩吹散，机顶直闪照亮发顶微碎绒毛',
      costume: '黑白撞色金属拉链短款真实皮衣机车夹克（清晰皮纹折痕）内搭白色罗纹背心与做旧水洗中腰宽松牛仔裤，裤腰斜挂细银腰链，自然随性',
      pose: '天黑蓝调时刻站在关门卷帘门前轻松随手摆停，左手随意轻插入牛仔前袋、右臂完全放松垂落，微酷冷静眼神直视闪光镜头',
      scene: '真实都市夜市边斑驳生锈铁皮卷帘门、一旁亮起白炽光的便利店招牌玻璃窗以及渐暗蓝调城市街道尽头行人路灯，门上印有一道干净硬直闪影子',
      style: '28mm 口袋 CCD 相机夜间机顶直闪实拍风，高感光暗部明显数码噪点配合强硬闪光衰减感与真皮衣高光反差',
    },
  },
  {
    id: 'styling-asphalt-05x',
    label: '0.5x 柏油街拍',
    category: 'ootd_fashion',
    scenario: 'both',
    summaryZh: '0.5x 超广角约 50 度高机位俯拍，阴天真实肤质微毛孔，黑羊毛长款大衣配皮革托特包与银圆环耳饰，深灰颗粒柏油路与磨损白线极简画布',
    previewAssetKey: 'starmiroAsphaltStreet',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['minimal_office'],
      accessory: ['minimal_earrings'],
      pose: ['relaxed_stand'],
      scene: ['city_street'],
      style: ['natural_photo'],
    },
    references: {},
    promptSlots: {
      makeup: '户外阴天极简日常淡妆，保留鼻梁与面中细微毛孔、自然眼下肌理及哑光玫瑰唇真实唇纹，拒绝平光假白磨皮',
      hair: '深棕微卷长发随微风自然略散，发顶留有真实细碎绒毛，抬头望向高机位镜头时轮廓利落',
      costume: '宽松哑光黑色羊毛长款大衣，肩背带自然皮纹折痕的黑色皮革托特包，耳畔点缀小巧极简银色圆环耳饰，清晰呈现羊毛织物纹理与日常垂坠褶皱',
      pose: '0.5x 超广角手机自头顶斜上方约 50 度俯拍抓拍，站在深灰柏油路面中央抬头自然轻看镜头，双肩放松、单手轻扣托特包肩带，另一臂自然垂落无僵硬摆拍',
      scene: '高机位俯拍视角下的颗粒感深灰城市柏油路面与干净磨损白色道路标线构成极简画布，彻底清空杂乱路人、拥挤街景与扭曲文字招牌',
      style: '阴天城市开放阴影下的均匀柔和自然昼光，真实超广角透视与路面粗糙颗粒感，保留哑光黑大衣织物层次，严禁死黑平涂或影楼打光',
    },
  },
  {
    id: 'styling-kr-portrait',
    label: '韩系轻肖像',
    category: 'studio_portrait',
    scenario: 'graphic_post',
    summaryZh: '首尔 50mm f/2.8 单侧大型窗光自然轻肖像，保留健康年轻皮肤微孔、发际碎绒毛与自然唇纹，浅驼轻西装叠白棉T恤配小珍珠耳钉，浅灰实墙柔和阴影衰减',
    previewAssetKey: 'starmiroKrPortrait',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['sleek_straight'],
      hair_colour: ['hc_darkbrown'],
      costume: ['minimal_office'],
      accessory: ['minimal_earrings'],
      pose: ['relaxed_stand'],
      scene: ['clean_studio'],
      style: ['korean_soft'],
    },
    references: {},
    promptSlots: {
      makeup: '首尔现代自然光真皮肤轻肖像妆，绝非韩式照相馆强磨皮精修效果：保留鼻周与面中清晰微毛孔、自然肤色温差与真实眼下纹，珊瑚红润唇呈自然肌理',
      hair: '自然深黑茶顺泽长发轻拂锁骨，发际线留出真实婴儿碎毛，一侧露极小颗温润珍珠耳钉',
      costume: '剪裁利落的浅燕麦米色调轻量羊毛西装外套（清晰平驳领手工明线车缝与面料天然折叠纹理），内搭极简纯白全棉圆领T恤',
      pose: '头肩近景微侧轻转双肩消除证件照僵硬对称感，面向镜头露出自然不克制亦不夸张的亲切松弛微微笑意',
      scene: '真实自然光摄影工作室一隅，画框最左侧显露出淡淡真实大白窗边光影来源，背后为带有真实肌理的哑光浅暖灰灰泥墙面',
      style: '50mm f/2.8 真实自然单侧大窗光肖像直出，光线从左颊轻柔过渡到右颈形成真实三维立体阴影层次与极克制胶片感颗粒，严禁使用对称蝴蝶灯效',
    },
  },
];

export const DEFAULT_STYLING_PRESET: StylingPresetSpec = STYLING_PRESETS[0];

/** Returns true when styling selections or preset target a real-world scene instead of a pure white studio. */

/** Filters styling presets by scenario category; `'all'` returns the full list. */
export function filterStylingPresetsByCategory(
  presets: readonly StylingPresetSpec[],
  filter: StylingPresetFilterId,
): StylingPresetSpec[] {
  if (filter === 'all') return [...presets];
  return presets.filter((preset) => preset.category === filter);
}

/** Returns scenario filter tabs that contain presets; hides the bar when fewer than 2 categories exist. */
export function getAvailablePresetCategories(
  presets: readonly StylingPresetSpec[],
): StylingPresetCategorySpec[] {
  const present = new Set(presets.map((preset) => preset.category));
  const categories = STYLING_PRESET_CATEGORIES.filter(
    (cat) => cat.id !== 'all' && present.has(cat.id as StylingPresetCategoryId),
  );
  if (categories.length < 2) return [];
  return [STYLING_PRESET_CATEGORIES[0], ...categories];
}


export interface StylingPresetPreviewDescriptor {
  catId: 'preset';
  itemId: string;
  title: string;
  previewAssetKey: StylingPresetAssetKey;
  isContain: false;
}

/** Resolves the default stage preview descriptor for a built-in styling preset ID. */
export function resolveStylingPresetPreview(
  presetId: string | undefined,
): StylingPresetPreviewDescriptor | null {
  if (!presetId) return null;
  const preset = STYLING_PRESET_BY_ID.get(presetId);
  if (!preset) return null;
  return {
    catId: 'preset',
    itemId: preset.id,
    title: preset.label,
    previewAssetKey: preset.previewAssetKey,
    isContain: false,
  };
}

export type StylingStageDisplayMode = 'result' | 'preview' | 'subject' | 'empty';

/** Determines which content renders on the styling stage with preset preview ahead of empty subject state. */
export function resolveStylingStageDisplayMode(params: {
  viewModeStage: 'edit' | 'result';
  hasResultEntry: boolean;
  hasSubject: boolean;
  hasPreviewTarget: boolean;
}): StylingStageDisplayMode {
  if (params.viewModeStage === 'result' && params.hasResultEntry) return 'result';
  if (params.hasPreviewTarget) return 'preview';
  if (params.hasSubject) return 'subject';
  return 'empty';
}

export type StylingBodyTypeAssetKey =
  | 'bodyTypeSlim'
  | 'bodyTypeAthletic'
  | 'bodyTypeMuscular'
  | 'bodyTypeCurvy'
  | 'bodyTypeTallSlender'
  | 'bodyTypePetite';

export const STYLING_BODY_TYPE_ASSET_KEYS: Readonly<Record<string, StylingBodyTypeAssetKey>> = {
  slim: 'bodyTypeSlim',
  athletic: 'bodyTypeAthletic',
  muscular: 'bodyTypeMuscular',
  curvy: 'bodyTypeCurvy',
  tall_slender: 'bodyTypeTallSlender',
  petite: 'bodyTypePetite',
};

/** Resolves the bundled female white-clay mannequin asset key for a body_type option ID. */
export function resolveStylingBodyTypeAssetKey(
  optionId: string | undefined,
): StylingBodyTypeAssetKey | undefined {
  if (!optionId) return undefined;
  return STYLING_BODY_TYPE_ASSET_KEYS[optionId.trim()];
}

/** Returns the confirmation CTA label for a previewed preset, body-type, prop, template, or imported custom image. */
export function resolveStylingPreviewActionLabel(params: {
  catId: string;
  isSelected: boolean;
  isCustomUpload?: boolean;
}): string {
  if (params.isSelected) return '已选用';
  if (params.isCustomUpload) return '选用此图';
  if (params.catId === 'preset') return '选用此套装';
  if (params.catId === 'body_type') return '选用此身形';
  if (params.catId === 'furniture') return '选用此道具';
  if (params.catId === 'makeup') return '选用此妆容';
  if (params.catId === 'hair') return '选用此发型';
  if (params.catId === 'costume') return '选用此服饰';
  if (params.catId === 'accessory') return '选用此饰品';
  if (params.catId === 'scene') return '选用此场景';
  if (params.catId === 'pose') return '选用此姿势';
  if (params.catId === 'lighting') return '选用此光影';
  if (params.catId === 'style') return '选用此风格';
  if (params.catId === 'animal') return '选用此动物';
  return '选用此模板';
}


let cachedStylingPresetById: Map<string, StylingPresetSpec> | null = null;
function getStylingPresetByIdMap(): Map<string, StylingPresetSpec> {
  if (!cachedStylingPresetById) {
    cachedStylingPresetById = new Map(STYLING_PRESETS.map((p) => [p.id, p]));
  }
  return cachedStylingPresetById;
}

export const STYLING_PRESET_BY_ID = {
  get(id: string): StylingPresetSpec | undefined {
    return getStylingPresetByIdMap().get(id);
  },
};


export function applyPresetToStylingDraft(params: {
  preset: StylingPresetSpec;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
  locks: Record<string, boolean>;
}): {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
} {
  const selection: Selection = {};
  for (const [k, v] of Object.entries(params.prevSelection)) {
    if (params.locks[k] && v) selection[k] = v;
  }
  for (const [k, v] of Object.entries(params.preset.selection)) {
    if (!params.locks[k]) selection[k] = [...v];
  }

  const references: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
  for (const s of Object.keys(params.prevReferences) as StylingRefSlot[]) {
    const lockKey = s === 'style' ? 'lighting' : s;
    if (params.locks[lockKey] && params.prevReferences[s]) {
      references[s] = params.prevReferences[s];
    }
  }
  for (const [s, ref] of Object.entries(params.preset.references)) {
    const slot = s as StylingRefSlot;
    const lockKey = slot === 'style' ? 'lighting' : slot;
    if (!params.locks[lockKey] && ref) references[slot] = ref;
  }

  const customUploads: StylingCustomUploadMap = {};
  for (const s of Object.keys(params.prevCustomUploads) as StylingRefSlot[]) {
    const lockKey = s === 'style' ? 'lighting' : s;
    if (params.locks[lockKey] && params.prevCustomUploads[s]) {
      customUploads[s] = params.prevCustomUploads[s];
    }
  }

  return { selection, references, customUploads };
}

export function randomizeUnlockedStylingDraft(params: {
  taxonomy: StylingTaxonomyData;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
  locks: Record<string, boolean>;
  pickIndex?: (len: number) => number;
  includeTemplateUrls?: boolean;
}): {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
} {
  const selection: Selection = {};
  const references: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
  const customUploads: StylingCustomUploadMap = {};
  const pickFn = params.pickIndex ?? ((len: number) => Math.floor(Math.random() * len));

  for (const s of Object.keys(params.prevCustomUploads) as StylingRefSlot[]) {
    const lockKey = s === 'style' ? 'lighting' : s;
    if (params.locks[lockKey] && params.prevCustomUploads[s]) {
      customUploads[s] = params.prevCustomUploads[s];
    }
  }
  if (params.locks.lighting && params.prevReferences.style) {
    references.style = params.prevReferences.style;
  }

  for (const cat of params.taxonomy.categories) {
    const slotForCat =
      cat.id === 'style'
        ? undefined
        : (cat.template_slot ?? (cat.id === 'hair' || cat.id === 'makeup' ? cat.id : undefined));
    const lockKey = cat.id;
    if (params.locks[lockKey]) {
      if (params.prevSelection[cat.id]) selection[cat.id] = params.prevSelection[cat.id];
      if (slotForCat && params.prevReferences[slotForCat]) {
        references[slotForCat] = params.prevReferences[slotForCat];
      }
      continue;
    }
    if (cat.id === 'furniture' || cat.id === 'animal' || cat.id === 'body_type') {
      continue;
    }
    const options = cat.id === 'hair' ? mergeFemaleHairstyleOptions(cat.options) : cat.options;
    if (!options.length) continue;
    const rawIdx = pickFn(options.length);
    const idx = Math.max(0, Math.min(options.length - 1, rawIdx));
    const pick = options[idx];
    if (!pick) continue;
    selection[cat.id] = [pick.id];
  }

  return { selection, references, customUploads };
}

export function applyStylingOptionToDraft(params: {
  catId: string;
  optionId: string;
  slot?: StylingRefSlot;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
}) {
  const references = { ...params.prevReferences };
  const customUploads = { ...params.prevCustomUploads };
  if (params.slot) {
    delete references[params.slot];
    delete customUploads[params.slot];
  }
  return {
    selection: { ...params.prevSelection, [params.catId]: [params.optionId] },
    references,
    customUploads,
  };
}

/** Applies a pinned cloud catalog reference to the styling draft while clearing conflicting slot picks. */
export function applyCloudReferenceToDraft(params: {
  catId: string;
  slot: StylingRefSlot;
  reference: StylingReferenceInput;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
}): {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
} {
  const selection = { ...params.prevSelection };
  delete selection[params.catId];
  const customUploads: StylingCustomUploadMap = { ...params.prevCustomUploads };
  delete customUploads[params.slot];
  const references: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {
    ...params.prevReferences,
    [params.slot]: params.reference,
  };
  return { selection, references, customUploads };
}

/** Applies a custom album-imported slot image to the styling draft while clearing conflicting slot picks. */
export function applyCustomUploadToDraft(params: {
  catId: string;
  slot: StylingRefSlot;
  upload: NonNullable<StylingCustomUploadMap[StylingRefSlot]>;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
}): {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
} {
  const selection = { ...params.prevSelection };
  delete selection[params.catId];
  const references = { ...params.prevReferences };
  delete references[params.slot];
  const customUploads: StylingCustomUploadMap = {
    ...params.prevCustomUploads,
    [params.slot]: params.upload,
  };
  return { selection, references, customUploads };
}

/** Returns true when any styling option, gallery reference, or custom upload is active in the draft. */
export function hasAnyStylingDraftSelection(params: {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
  cloudArtStyle?: StylingCloudArtStyle | null;
}): boolean {
  if (params.cloudArtStyle) return true;
  for (const picks of Object.values(params.selection)) {
    if (!Array.isArray(picks)) continue;
    for (const pick of picks) {
      const trimmed = pick.trim();
      if (trimmed && trimmed !== 'keep_original') {
        return true;
      }
    }
  }
  for (const ref of Object.values(params.references)) {
    if (ref) return true;
  }
  for (const upload of Object.values(params.customUploads)) {
    if (upload) return true;
  }
  return false;
}

/** Checks whether the specified styling category (or preset mode) currently holds any active selection. */
export function hasStylingCategorySelection(params: {
  catId: string;
  slot?: StylingRefSlot;
  subCategoryId?: string;
  selectedPresetId?: string;
  baseRecipeId?: string;
  applyingPresetId?: string;
  retouchHasDraft?: boolean;
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
  cloudArtStyle?: StylingCloudArtStyle | null;
}): boolean {
  if (params.catId === STYLING_RETOUCH_CATEGORY_ID) {
    return Boolean(params.retouchHasDraft);
  }
  if (params.catId === 'preset') {
    return Boolean(params.selectedPresetId || params.baseRecipeId || params.applyingPresetId);
  }
  if (params.catId === 'style' && params.cloudArtStyle) {
    return true;
  }
  const hasMainPick = (params.selection[params.catId]?.length ?? 0) > 0;
  const hasSubPick = Boolean(
    params.subCategoryId && (params.selection[params.subCategoryId]?.length ?? 0) > 0,
  );
  const hasSlotAsset = Boolean(
    params.slot && (params.references[params.slot] || params.customUploads[params.slot]),
  );
  return hasMainPick || hasSubPick || hasSlotAsset;
}

/** Clears selections, references, and custom uploads for the active styling category (or unlocked preset picks). */
export function clearStylingCategoryDraft(params: {
  catId: string;
  slot?: StylingRefSlot;
  subCategoryId?: string;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
  prevCloudArtStyle?: StylingCloudArtStyle | null;
  locks: Record<string, boolean>;
  prevSelectedPresetId?: string;
  prevBaseRecipeId?: string;
}): {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
  cloudArtStyle?: StylingCloudArtStyle | null;
  selectedPresetId?: string;
  baseRecipeId?: string;
} {
  if (params.catId === 'preset') {
    const selection: Selection = {};
    for (const [k, v] of Object.entries(params.prevSelection)) {
      if ((params.locks[k] || (k === 'hair_colour' && params.locks.hair)) && v) {
        selection[k] = v;
      }
    }
    const references: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
    for (const s of Object.keys(params.prevReferences) as StylingRefSlot[]) {
      const lockKey = s === 'style' ? 'lighting' : s;
      if (params.locks[lockKey] && params.prevReferences[s]) {
        references[s] = params.prevReferences[s];
      }
    }
    const customUploads: StylingCustomUploadMap = {};
    for (const s of Object.keys(params.prevCustomUploads) as StylingRefSlot[]) {
      const lockKey = s === 'style' ? 'lighting' : s;
      if (params.locks[lockKey] && params.prevCustomUploads[s]) {
        customUploads[s] = params.prevCustomUploads[s];
      }
    }
    const cloudArtStyle = params.locks.style ? (params.prevCloudArtStyle ?? null) : null;
    return {
      selection,
      references,
      customUploads,
      cloudArtStyle,
      selectedPresetId: undefined,
      baseRecipeId: undefined,
    };
  }

  const selection: Selection = { ...params.prevSelection };
  delete selection[params.catId];
  if (params.subCategoryId) {
    delete selection[params.subCategoryId];
  }

  const references: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {
    ...params.prevReferences,
  };
  const customUploads: StylingCustomUploadMap = {
    ...params.prevCustomUploads,
  };
  if (params.slot) {
    delete references[params.slot];
    delete customUploads[params.slot];
  }
  const cloudArtStyle =
    params.catId === 'style' ? null : (params.prevCloudArtStyle ?? null);

  const baseRecipeId = hasAnyStylingDraftSelection({
    selection,
    references,
    customUploads,
    cloudArtStyle,
  })
    ? params.prevBaseRecipeId
    : undefined;

  return {
    selection,
    references,
    customUploads,
    cloudArtStyle,
    selectedPresetId: undefined,
    baseRecipeId,
  };
}

export function isStylingPreviewSelected(params: {
  previewTarget: {
    catId: string;
    itemId: string;
    slot?: StylingRefSlot;
    isCustomUpload?: boolean;
  } | null;
  selectedPresetId?: string;
  selection: Selection;
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads?: StylingCustomUploadMap;
  cloudArtStyle?: StylingCloudArtStyle | null;
}): boolean {
  const { previewTarget } = params;
  if (!previewTarget) return false;
  if (previewTarget.catId === 'preset') {
    return params.selectedPresetId === previewTarget.itemId;
  }
  if (previewTarget.isCustomUpload && previewTarget.slot) {
    const activeUpload = params.customUploads?.[previewTarget.slot];
    return Boolean(activeUpload) && String(activeUpload?.uri) === previewTarget.itemId;
  }
  if (previewTarget.catId === 'style' && !previewTarget.slot && params.cloudArtStyle) {
    return params.cloudArtStyle.key === previewTarget.itemId;
  }
  const slotRef = previewTarget.slot ? params.references?.[previewTarget.slot] : undefined;
  if (
    slotRef &&
    slotRef.template_id &&
    slotRef.revision &&
    `${slotRef.template_id}@${slotRef.revision}/${slotRef.variant ?? ''}` === previewTarget.itemId
  ) {
    return true;
  }
  return params.selection[previewTarget.catId]?.[0] === previewTarget.itemId;
}

