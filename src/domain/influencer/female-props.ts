import { resolveLocale, type AppLocale } from '@/domain/i18n';
import type { StylingTaxonomyOption } from './types';

export type FemalePropCategoryId =
  | 'all'
  | 'cafe_floral'
  | 'retro_lifestyle'
  | 'streamer_bedroom'
  | 'studio_seating_ootd'
  | 'talent_new_chinese';

export interface FemalePropCategorySpec {
  id: FemalePropCategoryId;
  labelZh: string;
  labelEn: string;
}

export const FEMALE_PROP_CATEGORIES: readonly FemalePropCategorySpec[] = [
  { id: 'all', labelZh: '全部', labelEn: 'All' },
  { id: 'cafe_floral', labelZh: '饮品花艺', labelEn: 'Cafe & Floral' },
  { id: 'retro_lifestyle', labelZh: '复古生活', labelEn: 'Vintage' },
  { id: 'streamer_bedroom', labelZh: '居家美妆', labelEn: 'Vanity' },
  { id: 'studio_seating_ootd', labelZh: '坐具棚拍', labelEn: 'Seating' },
  { id: 'talent_new_chinese', labelZh: '才艺国风', labelEn: 'Classic' },
];

export function getFemalePropCategoryLabel(
  spec: Pick<FemalePropCategorySpec, 'labelZh' | 'labelEn'>,
  locale?: AppLocale,
): string {
  return resolveLocale(locale) === 'en' ? spec.labelEn : spec.labelZh;
}

export type FemalePropInteractionType = 'handheld' | 'tabletop' | 'seated' | 'floor_set';

export interface FemalePropSpec {
  id: string;
  titleZh: string;
  titleEn: string;
  category: Exclude<FemalePropCategoryId, 'all'>;
  interactionType: FemalePropInteractionType;
  promptZh: string;
}

export const FEMALE_PROPS = [
  {
    id: 'prop_iced_latte',
    titleZh: '冰拿铁',
    titleEn: 'Iced Latte Cup',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '单手自然轻握一杯无品牌标识的透明塑料杯冰拿铁，杯内呈现奶咖渐变大理石纹与冰块，杯壁附着细微冷凝水珠并插有细黑吸管，手指握持舒展不遮挡杯身且无畸变',
  },
  {
    id: 'prop_iced_americano',
    titleZh: '冰美式',
    titleEn: 'Iced Americano Cup',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '单手轻提或手拿一杯无品牌标识的冰美式透明外带杯，深琥珀色冷萃咖啡液面浮着透亮冰块，套着素色牛皮纸隔热杯套，杯壁有细小水珠且光线自然通透',
  },
  {
    id: 'prop_ceramic_coffee_cup',
    titleZh: '法式咖啡杯',
    titleEn: 'French Ceramic Cup & Saucer',
    category: 'cafe_floral',
    interactionType: 'tabletop',
    promptZh:
      '面前木质桌面放置或指尖轻扶一只奶白色法式粗陶咖啡杯与配套圆碟，杯中盛有细腻奶泡拉花热咖啡，碟边斜放一把小巧拉丝黄铜咖啡勺，呈现温柔松弛的下午茶质感',
  },
  {
    id: 'prop_champagne_flute',
    titleZh: '香槟杯',
    titleEn: 'Crystal Champagne Flute',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '手指优雅轻捏纤细水晶香槟高脚杯的杯茎，杯中盛有半杯浅金香槟并升腾细腻气泡，薄透玻璃杯壁反射周围柔和暖光，指尖纤长自然不僵硬',
  },
  {
    id: 'prop_red_wine_glass',
    titleZh: '红酒杯',
    titleEn: 'Burgundy Red Wine Glass',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '单手轻持一只大肚细脚水晶勃艮第红酒杯，杯底盛有三分之一深宝石红葡萄酒，薄水晶杯壁折射环境暗调暖光，营造微醺晚宴松弛氛围',
  },
  {
    id: 'prop_strawberry_mini_cake',
    titleZh: '草莓小蛋糕',
    titleEn: 'Strawberry Cream Cake',
    category: 'cafe_floral',
    interactionType: 'tabletop',
    promptZh:
      '身前餐桌摆放或单手端起一只复古花边米白瓷盘，盘内盛着点缀新鲜红草莓的韩系白奶油海绵小蛋糕与银色小叉子，奶油质感蓬松细腻',
  },
  {
    id: 'prop_croissant_paper_bag',
    titleZh: '牛皮纸可颂',
    titleEn: 'Croissant Kraft Paper Bag',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '单臂自然抱持或手拎一个无印花牛皮纸烘焙袋，袋口微微卷边并露出两只金黄酥脆层叠的法式牛角可颂，呈现随性法式街拍买菜生活感',
  },
  {
    id: 'prop_matcha_latte_glass',
    titleZh: '冰抹茶拿铁',
    titleEn: 'Iced Matcha Latte Glass',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '轻握或放在桌边的极简竖纹透明玻璃杯冰抹茶拿铁，杯内呈现浓绿抹茶与乳白燕麦奶的自然分层、晶莹冰块与透明弯折玻璃吸管，色彩清透高级',
  },
  {
    id: 'prop_macaron_box',
    titleZh: '马卡龙礼盒',
    titleEn: 'Pastel Macaron Gift Box',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '双手或单手轻捧一盒敞开的浅雾粉哑光法式甜品礼盒，盒内整齐排列六枚奶油、开心果与浅玫瑰粉马卡龙，盒侧系着纤细香槟色缎带，无文字商标',
  },
  {
    id: 'prop_tulip_bouquet',
    titleZh: '郁金香花束',
    titleEn: 'White & Pink Tulip Bouquet',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '臂弯自然轻抱一束新鲜奶白与淡粉渐变的郁金香手捧花，外裹浅米色哑光韩系花艺包装纸并系奶白色雪纺丝带，花瓣水润含苞，衬托人物柔和气色',
  },
  {
    id: 'prop_white_rose_bouquet',
    titleZh: '白玫瑰花束',
    titleEn: 'French White Rose Bouquet',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '双手斜抱一束饱满蓬松的象牙白法式花园玫瑰与灰绿尤加利叶花束，外包原色棉麻包装纸并系简洁黑罗纹丝带，花瓣层次舒展自然，不遮挡面部轮廓',
  },
  {
    id: 'prop_pink_rose_bouquet',
    titleZh: '粉玫瑰花束',
    titleEn: 'Blush Garden Rose Bouquet',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '怀抱一束柔美多瓣浅粉荔枝玫瑰手捧花，外衬半透明雾面珠光花纸并系烟粉色丝带，花朵呈自然高低错落，增添温柔约会氛围',
  },
  {
    id: 'prop_sunflower_bouquet',
    titleZh: '向日葵花束',
    titleEn: 'Warm Sunflower Bouquet',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '单臂轻松抱着一束五朵盛开的明黄向日葵，深褐花盘搭配绿叶并由素净牛皮纸与麻绳扎束，充满夏日户外元气抓拍感',
  },
  {
    id: 'prop_babysbreath_bouquet',
    titleZh: '满天星花束',
    titleEn: 'Cloudy Baby Breath Bouquet',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '手捧一束蓬松云朵般的纯白满天星花束，配哑光炭黑花艺纸与奶白缎带蝴蝶结形成高级黑白反差，极佳衬托冷白肤质',
  },
  {
    id: 'prop_glass_vase_flowers',
    titleZh: '玻璃瓶插花',
    titleEn: 'Minimalist Glass Vase Blooms',
    category: 'cafe_floral',
    interactionType: 'tabletop',
    promptZh:
      '身旁窗台或桌面上置有一只透明竖纹圆柱玻璃花瓶，瓶内清水插着几枝错落白洋牡丹与绿枝，光线穿透玻璃水面产生自然光斑',
  },
  {
    id: 'prop_picnic_basket',
    titleZh: '藤编野餐篮',
    titleEn: 'French Wicker Picnic Basket',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '手提或身旁草地放着一只温润蜜糖色法式编织藤条野餐篮，配有浅棕皮扣带与微微露出的米白格纹棉麻餐布，呈现慵懒南法度假感',
  },
  {
    id: 'prop_calla_lily_stem',
    titleZh: '白色马蹄莲',
    titleEn: 'Minimalist White Calla Lilies',
    category: 'cafe_floral',
    interactionType: 'handheld',
    promptZh:
      '单手斜握三枝线条修长雕塑感十足的纯白马蹄莲，无多余花纸仅在绿茎处轻系一条象牙白真丝细带，打造极简高冷时装杂志质感',
  },
  {
    id: 'prop_dried_flower_ceramic_vase',
    titleZh: '陶瓶干花',
    titleEn: 'Cream Ceramic Dried Floral Vase',
    category: 'cafe_floral',
    interactionType: 'tabletop',
    promptZh:
      '身侧木柜或桌角陈设一只哑光奶油肌理手捏陶瓶，瓶中插着蓬松米白芦苇与兔尾草干花，增添柔和安静的居家侘寂格调',
  },
  {
    id: 'prop_vintage_film_camera',
    titleZh: '复古胶片机',
    titleEn: 'Silver Black Rangefinder Camera',
    category: 'retro_lifestyle',
    interactionType: 'handheld',
    promptZh:
      '双手自然持握或斜挎挂在胸前一台无品牌铭牌的银黑复古旁轴 35mm 胶片相机，拉丝银金属顶盖搭配黑荔枝纹机身与浅棕皮质细肩带，手指轻搭快门缘不挡脸',
  },
  {
    id: 'prop_silver_ccd_camera',
    titleZh: '银色卡片机',
    titleEn: 'Compact Silver CCD Camera',
    category: 'retro_lifestyle',
    interactionType: 'handheld',
    promptZh:
      '单手举持一台无品牌标识的千禧风银色拉丝金属紧凑型卡片数码相机，伸出小巧圆柱变焦镜头并套着细白腕带，呈现少女感对镜或街拍打卡瞬间',
  },
  {
    id: 'prop_cream_instant_camera',
    titleZh: '奶白成像机',
    titleEn: 'Cream Instant Film Camera',
    category: 'retro_lifestyle',
    interactionType: 'handheld',
    promptZh:
      '双手捧持一台无品牌标识的圆润奶白色哑光即时成像相机，镜头外圈点缀淡鼠尾草绿细环与内置闪光窗，轻松俏皮不遮挡主面容',
  },
  {
    id: 'prop_retro_headphones',
    titleZh: '头戴耳机',
    titleEn: 'Retro Silver Over-Ear Headphones',
    category: 'retro_lifestyle',
    interactionType: 'handheld',
    promptZh:
      '轻戴于发顶或舒适挂在颈肩，也可单手轻扶耳机罩的极简无标奶油银复古头戴式耳机，纤细拉丝银金属滑轨配米白皮质头梁与浅灰褐耳垫，呈现高智通勤或校园氛围',
  },
  {
    id: 'prop_fashion_magazine',
    titleZh: '时尚杂志',
    titleEn: 'Minimalist Editorial Magazine',
    category: 'retro_lifestyle',
    interactionType: 'handheld',
    promptZh:
      '单手夹持或随意放在身侧桌面的一本厚实极简大地色摄影封面的时尚画报杂志，版面留白干净无杂乱可读印刷文字，营造随性法式咖啡阅读感',
  },
  {
    id: 'prop_hardcover_art_book',
    titleZh: '精装画册',
    titleEn: 'Cream Linen Hardcover Art Book',
    category: 'retro_lifestyle',
    interactionType: 'handheld',
    promptZh:
      '怀抱或轻捧一本燕麦米色棉麻精装艺术画册，封面仅带极简素雅暗压纹框而无印刷文字，展现知性知识分子文艺气息',
  },
  {
    id: 'prop_vintage_leather_case',
    titleZh: '复古小皮箱',
    titleEn: 'Caramel Vintage Vanity Trunk',
    category: 'retro_lifestyle',
    interactionType: 'handheld',
    promptZh:
      '单手优雅拎着一只无品牌标的焦糖棕硬挺复古小手提皮箱，配复古做旧黄铜锁扣与细密车线手柄，增添千金旅拍或画报质感',
  },
  {
    id: 'prop_pearl_evening_clutch',
    titleZh: '珍珠晚宴包',
    titleEn: 'Pearl Strap Evening Clutch',
    category: 'retro_lifestyle',
    interactionType: 'handheld',
    promptZh:
      '指尖轻挽或手拎一只无品牌标的黑色丝缎极简晚宴手拿包，配浅金包口金属框与垂坠温润珍珠短链，适配千金晚宴礼服氛围',
  },
  {
    id: 'prop_vinyl_record_player',
    titleZh: '黑胶唱片机',
    titleEn: 'Cream Retro Vinyl Turntable',
    category: 'retro_lifestyle',
    interactionType: 'tabletop',
    promptZh:
      '身旁低矮边几或桌面上敞开摆放一台无品牌标识的奶油胡桃木复古黑胶唱片机，黑色黑胶唱片配银色唱臂，指尖轻放唱臂旁增添怀旧音乐氛围',
  },
  {
    id: 'prop_desktop_condenser_mic',
    titleZh: '复古电容麦',
    titleEn: 'Cream Gold Desktop Condenser Mic',
    category: 'streamer_bedroom',
    interactionType: 'tabletop',
    promptZh:
      '身前桌面稳放一只无品牌标识的香槟金与哑光奶白复古桌面电容麦克风，配细腻金属网格音头与圆形底座，自然贴合才艺女主播直播或语音房互动场景',
  },
  {
    id: 'prop_plush_bunny',
    titleZh: '垂耳兔玩偶',
    titleEn: 'Cream Plush Bunny Doll',
    category: 'streamer_bedroom',
    interactionType: 'handheld',
    promptZh:
      '怀抱或单手轻靠一只软糯奶油卷毛垂耳兔毛绒玩偶，长长软耳与颈间浅米亚麻蝴蝶结细节点缀，呈现甜美纯欲居家松弛感',
  },
  {
    id: 'prop_knit_throw_pillow',
    titleZh: '针织流苏枕',
    titleEn: 'Cream Cable-Knit Throw Pillow',
    category: 'streamer_bedroom',
    interactionType: 'handheld',
    promptZh:
      '怀中自然抱靠一只饱满松软的米白粗绞花针织羊毛抱枕，四角缀有精致流苏且呈现真实织物绒毛折痕，适配卧室居家预热抓拍',
  },
  {
    id: 'prop_scented_candle',
    titleZh: '香薰蜡烛',
    titleEn: 'Amber Glass Scented Candle',
    category: 'streamer_bedroom',
    interactionType: 'tabletop',
    promptZh:
      '身旁床头柜或木桌点亮一只无字无标极简琥珀竖纹玻璃香薰蜡烛，乳白大豆蜡面跳动着微弱温暖烛火，烘托松弛微醺夜间居家氛围',
  },
  {
    id: 'prop_glass_perfume_bottle',
    titleZh: '棱面香水瓶',
    titleEn: 'Faceted Crystal Perfume Bottle',
    category: 'streamer_bedroom',
    interactionType: 'handheld',
    promptZh:
      '指尖轻举或桌面衬放一只无贴纸无文字的极简多棱面水晶香水瓶，内盛浅香槟色通透香水液与晶莹几何玻璃瓶盖，折射精致通透光影',
  },
  {
    id: 'prop_vanity_table_mirror',
    titleZh: '台式化妆镜',
    titleEn: 'Rose Gold Oval Vanity Mirror',
    category: 'streamer_bedroom',
    interactionType: 'tabletop',
    promptZh:
      '梳妆台面前置有一面纤细拉丝玫瑰金椭圆台式化妆镜，配浅白磨砂大理石圆底座，呈现真实清透的精致梳妆日常感',
  },
  {
    id: 'prop_pleated_table_lamp',
    titleZh: '百褶台灯',
    titleEn: 'Cream Pleated Table Lamp',
    category: 'streamer_bedroom',
    interactionType: 'tabletop',
    promptZh:
      '身侧床头或小圆桌摆有一盏韩系奶油风米白褶皱布艺百褶台灯，哑光圆润陶瓷灯座透出柔和暖黄漫射光，自然温暖面部轮廓',
  },
  {
    id: 'prop_sunset_lamp',
    titleZh: '落日小台灯',
    titleEn: 'Minimalist Sunset Projection Lamp',
    category: 'streamer_bedroom',
    interactionType: 'tabletop',
    promptZh:
      '室内一角放有一盏极简哑光黑金属落日投影氛围小灯，暖琥珀玻璃透镜向侧墙打出一圈自然柔和的落日余晖光晕，丰富夜拍氛围层次',
  },
  {
    id: 'prop_vintage_hand_mirror',
    titleZh: '复古手持镜',
    titleEn: 'Vintage Silver Hand Mirror',
    category: 'streamer_bedroom',
    interactionType: 'handheld',
    promptZh:
      '单手轻持一面精致的复古银色浮雕花纹椭圆手持化妆镜，纤细雕花手柄自然贴合掌心，呈现闺蜜视角的复古试妆瞬间',
  },
  {
    id: 'prop_cream_boucle_armchair',
    titleZh: '羊羔绒单椅',
    titleEn: 'Cream Boucle Cloud Armchair',
    category: 'studio_seating_ootd',
    interactionType: 'seated',
    promptZh:
      '慵懒舒展地靠坐在一张奶白色羊羔绒材质的弧形云朵单人沙发椅中，圆润厚实靠背自然包裹肩背并呈现真实绒毛纹理',
  },
  {
    id: 'prop_rattan_cane_chair',
    titleZh: '中古藤编椅',
    titleEn: 'Mid-Century Rattan Cane Chair',
    category: 'studio_seating_ootd',
    interactionType: 'seated',
    promptZh:
      '自然倚坐或手扶一张深胡桃木与天然编织藤面组合的中古风休闲椅，清晰可见透气网格藤编靠背与斜切木腿，呈现清冷法式咖啡馆格调',
  },
  {
    id: 'prop_clear_acrylic_chair',
    titleZh: '透明亚克力椅',
    titleEn: 'Clear Acrylic Ghost Chair',
    category: 'studio_seating_ootd',
    interactionType: 'seated',
    promptZh:
      '轻盈坐于一张高透极简透明亚克力流线单人椅上，晶莹透明椅身清晰折射棚拍光线且完全不遮挡腿部与服装版型',
  },
  {
    id: 'prop_marble_bistro_table',
    titleZh: '大理石圆桌',
    titleEn: 'French Marble Bistro Table',
    category: 'studio_seating_ootd',
    interactionType: 'tabletop',
    promptZh:
      '坐在一张经典白色天然大理石台面配拉丝金边与黑铁铸柱底座的法式圆桌旁，单肘轻搭光滑微凉的石材桌沿',
  },
  {
    id: 'prop_velvet_accent_chair',
    titleZh: '酒红丝绒椅',
    titleEn: 'Burgundy Velvet Accent Chair',
    category: 'studio_seating_ootd',
    interactionType: 'seated',
    promptZh:
      '优雅微侧坐在一张酒红色丝绒弧形高背法式单人椅上，丝绒面料带真实倒毛光泽与细金锥形椅脚，衬托冷白肤色与轻奢氛围',
  },
  {
    id: 'prop_champagne_chaise_lounge',
    titleZh: '香槟贵妃榻',
    titleEn: 'Champagne Velvet Chaise Lounge',
    category: 'studio_seating_ootd',
    interactionType: 'seated',
    promptZh:
      '舒展半躺或斜倚在一张香槟米色拉扣丝绒欧式现代贵妃榻上，单臂自然搭于弧形扶手，展现修长肩颈与礼服裙摆线条',
  },
  {
    id: 'prop_high_bar_stool',
    titleZh: '细黑吧台凳',
    titleEn: 'Minimalist Black High Bar Stool',
    category: 'studio_seating_ootd',
    interactionType: 'seated',
    promptZh:
      '轻盈半坐或单腿踩在脚踏环上倚靠一只极简细黑金属高脚吧台凳，利落高度自然拉长下肢比例，适合女装店播显高测款',
  },
  {
    id: 'prop_cantilever_steel_chair',
    titleZh: '中古悬臂椅',
    titleEn: 'Tubular Steel Leather Cantilever Chair',
    category: 'studio_seating_ootd',
    interactionType: 'seated',
    promptZh:
      '帅气松弛地落座在一张极简镀铬亮面钢管与黑马鞍皮绑带构成的现代主义悬臂椅中，冷感金属反光配硬朗线条凸显高智时装感',
  },
  {
    id: 'prop_wavy_floor_mirror',
    titleZh: '波浪落地镜',
    titleEn: 'Cream Wavy Full-Length Mirror',
    category: 'studio_seating_ootd',
    interactionType: 'floor_set',
    promptZh:
      '身旁斜立或对镜拍摄一面高挑的奶油白波浪异形厚框全身落地镜，蓬松雕塑感奶白波浪边框清晰完整，还原极简高质感穿搭博主对镜场景',
  },
  {
    id: 'prop_arched_wood_mirror',
    titleZh: '拱形试衣镜',
    titleEn: 'Arched Oak Dressing Mirror',
    category: 'studio_seating_ootd',
    interactionType: 'floor_set',
    promptZh:
      '立于一面极简浅橡木细框拱形全身试衣镜旁，温润原木弧形镜框衬托清爽韩系穿搭测款实拍氛围',
  },
  {
    id: 'prop_minimal_garment_rack',
    titleZh: '细金挂衣架',
    titleEn: 'Minimalist Brass Garment Rack',
    category: 'studio_seating_ootd',
    interactionType: 'floor_set',
    promptZh:
      '身旁摆有一组极简纤细香槟金落地挂衣架，整齐挂着数件浅色真丝与亚麻女装成衣及木质衣架，营造女装买手与店播试衣间真实感',
  },
  {
    id: 'prop_roman_plaster_column',
    titleZh: '罗马石膏柱',
    titleEn: 'Fluted White Plaster Pedestal',
    category: 'studio_seating_ootd',
    interactionType: 'floor_set',
    promptZh:
      '身旁立有一根腰部高度的哑光纯白罗马雕纹石膏展示柱，单手轻扶冰凉干爽的垂直凹槽石膏柱面，突出服装垂感与棚拍立体造型',
  },
  {
    id: 'prop_white_studio_cube',
    titleZh: '白色几何墩',
    titleEn: 'Matte White Studio Cube Block',
    category: 'studio_seating_ootd',
    interactionType: 'seated',
    promptZh:
      '利落微侧坐在或踩脚轻倚在一只纯白哑光极简摄影几何方块坐墩上，干净几何体块将视觉重心完全集中于人物体态与穿搭版型',
  },
  {
    id: 'prop_cream_louver_shutter',
    titleZh: '奶白百叶窗',
    titleEn: 'Vintage Cream Louver Shutter Screen',
    category: 'studio_seating_ootd',
    interactionType: 'floor_set',
    promptZh:
      '微侧倚立在一扇复古奶白木质百叶窗折屏旁，自然光穿过百叶木条在肩颊与墙壁投下柔和条纹光影，营造法式午后胶片氛围',
  },
  {
    id: 'prop_clear_umbrella',
    titleZh: '透明长柄伞',
    titleEn: 'Japanese Clear Bubble Umbrella',
    category: 'studio_seating_ootd',
    interactionType: 'handheld',
    promptZh:
      '单手撑起一柄日系透明波波球形长柄雨伞，配纤细白伞骨与半磨砂弧形手柄，清透塑料伞面完全不遮挡光影与五官神情',
  },
  {
    id: 'prop_lace_parasol',
    titleZh: '白色蕾丝伞',
    titleEn: 'French Ivory Lace Parasol',
    category: 'studio_seating_ootd',
    interactionType: 'handheld',
    promptZh:
      '肩头轻斜撑一把法式象牙白棉质钩花蕾丝阳伞，镂空蕾丝花边在阳光下于面部和肩颈投射细腻碎光影，仙气浪漫',
  },
  {
    id: 'prop_vintage_stand_mic',
    titleZh: '立式电容麦',
    titleEn: 'Vintage Silver Floor Stand Mic',
    category: 'talent_new_chinese',
    interactionType: 'floor_set',
    promptZh:
      '站在舞台或室内一盏无标复古银色镀铬立式麦架前，经典棱纹镀铬话筒微微倾靠向嘴边，单手轻扶细银麦杆呈现实力女唱将现场直拍感',
  },
  {
    id: 'prop_acoustic_guitar',
    titleZh: '原木民谣吉他',
    titleEn: 'Natural Spruce Acoustic Guitar',
    category: 'talent_new_chinese',
    interactionType: 'handheld',
    promptZh:
      '怀抱一把无品牌琴头标的自然云杉原木色哑光民谣吉他，清晰木纹与黑色水滴护板搭配柔和钢弦反光，手势按弦自然松弛不穿模',
  },
  {
    id: 'prop_classical_violin',
    titleZh: '古典小提琴',
    titleEn: 'Classical Violin & Bow',
    category: 'talent_new_chinese',
    interactionType: 'handheld',
    promptZh:
      '优雅手持一把温润栗棕漆面古典木纹小提琴与细长琴弓，黑檀木腮托与 F 音孔质感精良，指法姿态从容高雅不遮面',
  },
  {
    id: 'prop_classical_pipa',
    titleZh: '中式琵琶',
    titleEn: 'Classical Chinese Pipa Lute',
    category: 'talent_new_chinese',
    interactionType: 'handheld',
    promptZh:
      '怀抱一把红木配象牙白竹品的中式经典四弦梨形琵琶，温润木纹琴箱搭配传统弯颈琴头，指尖轻拢琴弦展现东方才艺韵味',
  },
  {
    id: 'prop_silk_round_fan',
    titleZh: '苏绣真丝扇',
    titleEn: 'Embroidered Silk Round Fan',
    category: 'talent_new_chinese',
    interactionType: 'handheld',
    promptZh:
      '纤手轻执一柄半透象牙白真丝苏绣团扇，扇面绣着素雅浅粉牡丹绿叶与细竹圈边，紫檀木细柄下垂奶白流苏，可轻遮半肩或半露眉眼留白构图',
  },
  {
    id: 'prop_oil_paper_umbrella',
    titleZh: '红梅油纸伞',
    titleEn: 'Plum Blossom Oil-Paper Umbrella',
    category: 'talent_new_chinese',
    interactionType: 'handheld',
    promptZh:
      '单手斜肩执撑一柄手工竹骨油纸伞，米黄温润伞纸绘有疏朗水墨红梅枝影，伞骨结构细密真实，适配新中式庭院竹影雨意大片',
  },
  {
    id: 'prop_wooden_palace_lantern',
    titleZh: '木雕手提灯',
    titleEn: 'Chinese Carved Palace Lantern',
    category: 'talent_new_chinese',
    interactionType: 'handheld',
    promptZh:
      '手持短木挑竿轻提一盏精致六角黑胡桃木框宣纸古风手提宫灯，灯内透出柔和暖橘烛光与底部朱红丝穗流苏，提亮夜拍古风人物神韵',
  },
  {
    id: 'prop_celadon_plum_vase',
    titleZh: '青瓷梅瓶',
    titleEn: 'Celadon Vase with White Plum',
    category: 'talent_new_chinese',
    interactionType: 'tabletop',
    promptZh:
      '身旁茶案或窗边木几陈设一只宋代天青色冰裂纹青瓷梅瓶，瓶内斜插一枝清瘦疏朗的白梅花枝，营造东方留白雅致意境',
  },
] as const satisfies readonly FemalePropSpec[];

export type FemalePropId = (typeof FEMALE_PROPS)[number]['id'];

const PROP_BY_ID = new Map<string, FemalePropSpec>(FEMALE_PROPS.map((item) => [item.id, item]));

export const FEMALE_PROP_LABELS_ZH: Record<string, string> = Object.fromEntries(
  FEMALE_PROPS.map((item) => [item.id, item.titleZh]),
);

export const FEMALE_PROP_PROMPT_FRAGMENTS: Readonly<Record<string, string>> =
  Object.fromEntries(FEMALE_PROPS.map((item) => [item.id, item.promptZh]));

export const FEMALE_PROP_TAXONOMY_OPTIONS: readonly StylingTaxonomyOption[] =
  FEMALE_PROPS.map((item) => ({
    id: item.id,
    label_en: item.titleEn,
    fragment: item.promptZh,
  }));

/** Looks up a built-in female prop specification by its stable option ID. */
export function getFemalePropById(id: string | undefined): FemalePropSpec | undefined {
  if (!id) return undefined;
  return PROP_BY_ID.get(id.trim());
}

/** Returns true when an option ID corresponds to a built-in female prop asset. */
export function isFemalePropId(id: string | undefined): id is FemalePropId {
  if (!id) return false;
  return PROP_BY_ID.has(id.trim());
}

/** Filters prop options by category tab, preserving order when `'all'` is active. */
export function filterFemalePropOptions(
  options: readonly StylingTaxonomyOption[],
  category: FemalePropCategoryId,
): StylingTaxonomyOption[] {
  if (category === 'all') return [...options];
  return options.filter((opt) => getFemalePropById(opt.id)?.category === category);
}
