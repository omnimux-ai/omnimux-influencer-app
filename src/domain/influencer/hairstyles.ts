import { resolveLocale, type AppLocale } from '@/domain/i18n';
import type { StylingTaxonomyOption } from './types';

export type FemaleHairstyleCategoryId = 'all' | 'long' | 'medium' | 'curly' | 'short' | 'updo';

export interface FemaleHairstyleCategorySpec {
  id: FemaleHairstyleCategoryId;
  labelZh: string;
  labelEn: string;
}

export interface FemaleHairstyleSpec {
  id: string;
  assetId: string;
  titleZh: string;
  titleEn: string;
  category: Exclude<FemaleHairstyleCategoryId, 'all'>;
  isExistingStylingId: boolean;
  xhsTrending: boolean;
  xhsTier: 'S' | 'A' | 'B';
  keywords: readonly string[];
  stylingFragment: string;
  promptZh: string;
  legacyImageUrl?: string;
}

export const FEMALE_HAIRSTYLE_CATEGORIES: readonly FemaleHairstyleCategorySpec[] = [
  { id: 'all', labelZh: '全部', labelEn: 'All' },
  { id: 'long', labelZh: '长直层次', labelEn: 'Long' },
  { id: 'medium', labelZh: '锁骨中长', labelEn: 'Medium' },
  { id: 'curly', labelZh: '波浪烫卷', labelEn: 'Wavy' },
  { id: 'short', labelZh: '短发波波', labelEn: 'Short' },
  { id: 'updo', labelZh: '扎发盘编', labelEn: 'Updo' },
];

export function getFemaleHairstyleCategoryLabel(
  spec: Pick<FemaleHairstyleCategorySpec, 'labelZh' | 'labelEn'>,
  locale?: AppLocale,
): string {
  return resolveLocale(locale) === 'en' ? spec.labelEn : spec.labelZh;
}

export const FEMALE_HAIRSTYLES: readonly FemaleHairstyleSpec[] = [
  {
    id: 'butterfly_layers',
    assetId: 'hair-butterfly-layers',
    titleZh: '蝴蝶高层次剪',
    titleEn: 'Butterfly High-Layered Cut',
    category: 'long',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['蝴蝶剪', '高层次剪', '头包脸', '颧骨修饰'],
    stylingFragment:
      'long butterfly layered haircut, lifted voluminous roots, sweeping outward-feathered curtain layers framing the cheekbones and jaw like butterfly wings, cascading soft layered length',
    promptZh:
      '高层次蝴蝶剪长发，头顶发根蓬松托高颅顶，面颊与下颌两侧裁出向外轻盈拂开的羽毛状八字层次，发尾逐层柔和衔接垂落，呈现头包脸与修饰颧骨的灵动轮廓',
  },
  {
    id: 'hime_cut',
    assetId: 'hair-hime-cut',
    titleZh: '改良公主切',
    titleEn: 'Modern Thinned Hime Cut',
    category: 'long',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['脸颊切', '轻薄公主切', '漫改感', '瘦脸修容'],
    stylingFragment:
      'modern thinned hime cut on long straight hair, crisp cheek-length blunt side locks lightly feathered at the tips to contour the cheekbones, sleek long back hair',
    promptZh:
      '轻薄改良版长直发公主切，双颊两侧保留颧骨至脸颊长度的利落短发束并在发尾轻度打薄羽化以自然修容，后方长直发顺滑垂坠，兼具漫改立体感与日常轻盈度',
  },
  {
    id: 'clavicle_layered',
    assetId: 'hair-clavicle-layered',
    titleZh: '层次锁骨发',
    titleEn: 'Clavicle Graduated Layered Cut',
    category: 'medium',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['辛芷蕾锁骨发', '高层次中长发', '不挑脸型', '锁骨'],
    stylingFragment:
      'collarbone-length graduated layered cut, airy wispy bangs, soft inward-hugging face-framing layers wrapping along the jawline, lightweight feathered ends resting on the collarbones',
    promptZh:
      '及锁骨高层次剪中长发，搭配轻薄透气碎刘海，双侧渐进修容层次贴合下颌柔和内包，轻盈羽毛感发尾自然停驻于锁骨位置，轮廓蓬松不挑脸型',
  },
  {
    id: 'french_lazy_perm',
    assetId: 'hair-french-lazy-perm',
    titleZh: '法式慵懒烫',
    titleEn: 'French Lazy Perm',
    category: 'curly',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['法式烫', '细软塌救星', '睡醒卷', '八字刘海'],
    stylingFragment:
      'long effortless French lazy perm, airy tousled medium-large waves starting from eye level, fluffy lifted roots and delicate S-curved face-framing fringe',
    promptZh:
      '法式慵懒感长卷发，发根蓬松饱满提升颅顶高度，自眼周高度向下延伸出空气感中大波纹自然散卷，配合细腻S形八字修容刘海，呈现自然随性的松弛氛围',
  },
  {
    id: 'vintage_wool_curls',
    assetId: 'hair-vintage-wool-curls',
    titleZh: '复古港风羊毛卷',
    titleEn: 'Vintage Hong Kong Wool Curls',
    category: 'curly',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['羊毛卷', '港风复古', '发量王者', '胎毛卷'],
    stylingFragment:
      'voluminous vintage Hong Kong style wool curls, springy tight-to-medium spiral curls starting right from the roots for full fluffy volume, curly wispy bangs',
    promptZh:
      '复古港风丰盈羊毛卷，自发根起始的紧致弹性中小螺旋卷营造出蓬松饱满的丰沛发量感，搭配带自然卷弧的轻薄胎毛碎刘海，整体热烈复古又显灵动',
  },
  {
    id: 'water_ripple_waves',
    assetId: 'hair-water-ripple-waves',
    titleZh: '韩系水波纹',
    titleEn: 'Korean Water-Ripple Waves',
    category: 'curly',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['蛋蛋卷', '水波纹', '韩系甜妹', '减龄空气感'],
    stylingFragment:
      'long structured Korean water-ripple waves, uniform rhythmic gentle S-ripples from temples to ends, soft airy texture with sheer bangs',
    promptZh:
      '韩系长款规整水波纹卷发，自太阳穴高度向下排列出均匀富有节奏感的柔和S形蛋卷波纹，发丝空气感蓬松轻盈并搭配清透空气刘海，整体甜美减龄',
  },
  {
    id: 'blunt_tassel_bob',
    assetId: 'hair-blunt-tassel-bob',
    titleZh: '一刀切流苏短发',
    titleEn: 'Sleek Blunt Tassel Bob',
    category: 'short',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['一刀切', '流苏剪', '挂耳短发', '高智酷飒'],
    stylingFragment:
      'sleek chin-length blunt tassel bob, razor-straight horizontal cut ends with subtle inner thinning, tucked cleanly behind one ear, glossy straight finish',
    promptZh:
      '齐下巴利落一刀切流苏短发，发尾呈笔直齐平切线并暗藏轻度内层打薄保持轻盈垂感，一侧发丝干净利落挂于耳后，直发丝光泽柔顺呈现高智酷飒气质',
  },
  {
    id: 'spiky_messy_bun',
    assetId: 'hair-spiky-messy-bun',
    titleZh: '鸡毛丸子头',
    titleEn: 'Korean Spiky Messy Bun',
    category: 'updo',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['鸡毛丸子头', '高颅顶扎发', '韩系松弛', '丸子头'],
    stylingFragment:
      'high-placed Korean spiky messy bun with playful fanned-out loose hair tips, fluffy lifted crown volume and fine baby-hair wisps along the forehead and temples',
    promptZh:
      '高颅顶韩系鸡毛丸子头，发顶拉松制造饱满空气感高度，高盘发髻外沿刻意留出俏皮放射状微翘碎发尾，额前与太阳穴处保留细软胎毛碎发，松弛时髦又显灵气',
  },
  {
    id: 'twin_braids_sweet',
    assetId: 'hair-twin-braids-sweet',
    titleZh: '甜酷双麻花辫',
    titleEn: 'Playful Twin Loose Braids',
    category: 'updo',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['双麻花辫', '蓬松编发', '甜妹出游', '麻花辫'],
    stylingFragment:
      'playful twin loose three-strand braids resting over both shoulders, gently pulled-out fluffy braid links, high-crown volume and soft airy face-framing bangs',
    promptZh:
      '甜酷松弛双麻花辫，两股蓬松三股辫自然垂落双肩前侧，辫结经轻柔拉松呈现立体蓬松感，头顶保持高颅顶蓬松弧度并搭配轻透空气修容刘海，活泼灵动',
  },
  {
    id: 'sleek_straight',
    assetId: 'hair-sleek-straight',
    titleZh: '黑长直垂顺',
    titleEn: 'Sleek straight',
    category: 'long',
    isExistingStylingId: true,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['黑长直', '清冷黑长直', '及腰直发', '高颅顶中分', '清冷御姐'],
    stylingFragment:
      'waist-length sleek straight hair with a clean natural center part, subtly lifted crown roots, silky smooth strands draping smoothly past both cheeks down to the waist, neat weightless ends with subtle wispy face-framing strands',
    promptZh:
      '及腰垂顺长直发呈自然中分，头顶发根微微托起保持轻盈蓬松感，顺滑柔亮的发丝贴合双颊两侧自然垂坠至腰间，发尾齐整利落并带少量轻盈碎发，整体呈现清冷简约的成熟御姐气质',
    legacyImageUrl: 'https://files.omnimux.ai/influencer/options/a3e745dbb859375e.webp',
  },
  {
    id: 'wolf_cut',
    assetId: 'hair-wolf-cut',
    titleZh: '层次羽毛剪',
    titleEn: 'Layered cut',
    category: 'long',
    isExistingStylingId: true,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['羽毛剪', '高层次长发', '日系清冷', '修饰下颌'],
    stylingFragment:
      'long airy feather-layered hair, voluminous high crown, wispy graduated face-framing layers tapering softly along cheekbones and jawline, light tapered ends with natural movement',
    promptZh:
      '高层次轻盈羽毛剪长发，头顶颅顶自然蓬松，面颊至下颌两侧裁出渐进轻薄碎层次贴合修容，中下段发丝逐层打薄带自然空气律动，整体清冷随性',
    legacyImageUrl: 'https://files.omnimux.ai/influencer/options/e2e710ef193bfb39.webp',
  },
  {
    id: 'comic_bangs_straight',
    assetId: 'hair-comic-bangs-straight',
    titleZh: '漫画齐刘海长直',
    titleEn: 'Manga Bangs Long Straight',
    category: 'long',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'A',
    keywords: ['漫画刘海', '齐刘海直发', '显眼大', '甜酷感'],
    stylingFragment:
      'long glossy straight hair paired with brow-skimming manga blunt bangs with subtle airy separation, delicate temple side locks softly framing the face',
    promptZh:
      '柔亮垂顺长直发搭配齐眉微空气分束漫画齐刘海，刘海边缘整齐又透出轻盈缝隙感，太阳穴两侧保留细长鬓角碎发柔和修饰脸型，甜酷且具高辨识度',
  },
  {
    id: 'soft_tea_straight',
    assetId: 'hair-soft-tea-straight',
    titleZh: '八字刘海长直发',
    titleEn: 'Curtain Bangs Long Straight',
    category: 'long',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'A',
    keywords: ['八字刘海', '修饰太阳穴', '温柔直发'],
    stylingFragment:
      'long naturally straight silky hair with soft parted French curtain bangs curving smoothly past the cheekbones, gently lifted crown volume',
    promptZh:
      '自然垂坠丝滑长直发搭配柔和中分法式八字刘海，刘海弧度顺太阳穴与颧骨轻盈向外拂过修饰面中轮廓，头顶发根微微蓬松，整体温婉柔和',
  },
  {
    id: 'classic_hime_cut',
    assetId: 'hair-classic-hime-cut',
    titleZh: '齐刘海公主切',
    titleEn: 'Classic Blunt-Bangs Hime Cut',
    category: 'long',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['公主切', '经典公主切', '齐眉厚刘海', '阶梯发束', '清冷优雅'],
    stylingFragment:
      'classic waist-length sleek straight hime cut with dense opaque full brow-skimming blunt straight bangs covering the forehead cleanly rather than wispy air bangs, sharp flat-cut stepped jaw-length side locks framing both cheeks, smooth straight back hair draping neatly down',
    promptZh:
      '及腰顺滑直发搭配密度饱满、不露额头的厚实平切齐眉刘海（发帘齐整密实而非轻薄空气刘海），双颊两侧裁出利落分明、切口平直的阶梯式公主切发束垂至下颌附近修饰脸部轮廓，后方长直发细腻服帖笔直垂落，呈现清冷优雅的立体线条感',
  },
  {
    id: 'air_cushion_lob',
    assetId: 'hair-air-cushion-lob',
    titleZh: '气垫烫锁骨发',
    titleEn: 'Air-Cushion Perm Lob',
    category: 'medium',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['气垫烫', '发根蓬松', '韩系内扣', '显发量'],
    stylingFragment:
      'collarbone-length Korean air-cushion perm lob, bouncy lifted roots for a high-crown silhouette, soft voluminous C-curl inward-curved ends, smooth healthy luster',
    promptZh:
      '韩系气垫烫锁骨中长发，发根经蓬松支撑塑造饱满高颅顶头包脸轮廓，发尾呈弹性饱满的C形自然内扣包裹颈肩，发丝顺滑富有健康光泽',
  },
  {
    id: 'fishtail_flip_lob',
    assetId: 'hair-fishtail-flip-lob',
    titleZh: '鱼尾外翘锁骨发',
    titleEn: 'Fishtail Flip Lob',
    category: 'medium',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'A',
    keywords: ['鱼尾烫', '翘翘头', '发尾外翘', '灵动中长发'],
    stylingFragment:
      'collarbone-length fishtail flip haircut, voluminous upper silhouette with playful outward-flipped S-curve ends at the shoulders, airy curtain bangs',
    promptZh:
      '及锁骨鱼尾外翘中长发，上半段饱满蓬松修饰头型，发尾停驻肩颈处呈灵动S形轻盈外翻微翘，搭配透气八字刘海，整体俏皮舒展又显气质',
  },
  {
    id: 'first_love_medium',
    assetId: 'hair-first-love-medium',
    titleZh: '初恋感中长发',
    titleEn: 'First-Love Medium Cut',
    category: 'medium',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'A',
    keywords: ['初恋发', '空气刘海', '清纯及肩发'],
    stylingFragment:
      'shoulder-grazing soft natural medium-length hair, sheer wispy Korean air bangs, gentle inward-bent ends and delicate side wisps framing the cheeks',
    promptZh:
      '及肩自然柔和中长发，搭配清透轻薄韩系空气刘海与贴颊细软碎发，发尾自然向内微弯收拢，发丝轻盈不厚重，呈现干净清纯的氧气氛围',
  },
  {
    id: 'collarbone_soft_wave',
    assetId: 'hair-collarbone-soft-wave',
    titleZh: '慵懒锁骨微卷',
    titleEn: 'Collarbone Soft Wave',
    category: 'medium',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'A',
    keywords: ['及肩微卷', '法式松弛感', '自然S卷'],
    stylingFragment:
      'shoulder-length effortless loose waves, relaxed airy S-bends starting below the cheekbones, high-crown volume and soft feathered ends',
    promptZh:
      '及肩锁骨松弛微卷发，头顶保持高颅顶蓬松感，自颧骨下方起呈现自然大弧度S形微卷，发尾微羽化轻盈散落肩头，散发随性法式松弛感',
  },
  {
    id: 'soft_waves',
    assetId: 'hair-soft-waves',
    titleZh: '法式大波浪',
    titleEn: 'Soft waves',
    category: 'curly',
    isExistingStylingId: true,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['大波浪', '财阀千金波浪', '大S卷', '偏分蓬松', '慵懒长卷发'],
    stylingFragment:
      'voluminous long glamorous big waves, natural side part with airy lifted crown roots, continuous full large S-shaped waves cascading from ear level in lush layered curves over shoulders and back, refined soft hairline wisps',
    promptZh:
      '丰盈长卷发呈自然偏分，发根蓬松带清晰空气感与高颅顶弧度，自耳侧起形成饱满连贯的大S形波浪卷度，层次舒展丰富并顺肩背自然披散垂落，发际线留有柔和碎发，整体妩媚慵懒且具氛围感',
    legacyImageUrl: 'https://files.omnimux.ai/influencer/options/a353499f086d853a.webp',
  },
  {
    id: 'cloud_big_curls',
    assetId: 'hair-cloud-big-curls',
    titleZh: '云朵蓬松大卷',
    titleEn: 'Korean Cloud Big Curls',
    category: 'curly',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['云朵烫', '仿电棒大卷', '空气弹性卷'],
    stylingFragment:
      'long bouncy Korean cloud curls, airy oversized curling-iron style waves with elastic volume, lifted crown and softly sweeping side bangs',
    promptZh:
      '韩系云朵蓬松大卷长发，发顶蓬松轻盈，整体呈现仿电卷棒般弹性饱满的空气感大弧度浪卷，搭配柔和侧拂修容刘海，蓬松显发量且温柔大方',
  },
  {
    id: 'carousel_curls',
    assetId: 'hair-carousel-curls',
    titleZh: '纯欲木马卷',
    titleEn: 'Carousel Spiral Curls',
    category: 'curly',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'A',
    keywords: ['木马卷', '竖向螺旋卷', '纯欲氛围'],
    stylingFragment:
      'long dimensional carousel spiral curls, defined vertical ribbon-like curls with airy separation and lifted roots, framing the face softly',
    promptZh:
      '立体层次感长款木马卷，发根自然蓬松托高颅顶，发束呈现清晰竖向丝带状螺旋卷曲并带轻盈分束空气感，卷发柔和环绕面颊，营造浪漫纯欲氛围',
  },
  {
    id: 'wet_beach_waves',
    assetId: 'hair-wet-beach-waves',
    titleZh: '微湿感海浪卷',
    titleEn: 'Wet-Look Beach Waves',
    category: 'curly',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'A',
    keywords: ['湿发造型', '海风卷', '杂志高级感'],
    stylingFragment:
      'long tousled beach waves with subtle glossy wet-look strand separation, effortless wind-kissed texture, natural volume around the face',
    promptZh:
      '微湿光泽感海风长卷发，发丝呈自然随性的错落海浪波纹并带克制湿润分束纹理，面颊周缘保持松散自然蓬松度，呈现慵懒松弛的画报高级感',
  },
  {
    id: 'side_part_water_waves',
    assetId: 'hair-side-part-water-waves',
    titleZh: '偏分中长水波纹',
    titleEn: 'Side-Part Medium Water Waves',
    category: 'curly',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['水波纹', '偏分水波纹', '中长水波纹', '发尾外翻', '温柔妩媚'],
    stylingFragment:
      'medium-long hair with a natural side part and no bangs, continuous uniform parallel horizontal S-shaped crimped water-ripple waves starting high near the roots above the temples rather than loose big curls, airy layered volume and clearly outward-flipped ends',
    promptZh:
      '中长发采用自然偏分无刘海，自发根与太阳穴上方即起始的横向波峰清晰、平行等距的连续细密S形水波纹蛋卷烫纹理，发束成片起伏饱满蓬松而非松散大卷，中下段层次丰盈，发尾随波纹明显自然外翻，呈现温柔妩媚的成熟女性韵味',
  },
  {
    id: 'french_bob',
    assetId: 'hair-french-bob',
    titleZh: '法式短波波',
    titleEn: 'French bob',
    category: 'short',
    isExistingStylingId: true,
    xhsTrending: true,
    xhsTier: 'A',
    keywords: ['法式短发', '微卷波波头', '复古浪漫'],
    stylingFragment:
      'chin-length French bob with soft airy inward-tousled texture, wispy French bangs brushing the eyebrows, lifted crown volume',
    promptZh:
      '齐下巴复古法式短波波头，发顶蓬松饱满，发丝呈轻盈空气感自然微卷内收纹理，搭配轻拂眉梢的法式慵懒碎刘海，浪漫复古又具辨识度',
    legacyImageUrl: 'https://files.omnimux.ai/influencer/options/90035c5aeb6c6996.webp',
  },
  {
    id: 'short_crop',
    assetId: 'hair-short-crop',
    titleZh: '利落短发',
    titleEn: 'Short hair',
    category: 'short',
    isExistingStylingId: true,
    xhsTrending: false,
    xhsTier: 'B',
    keywords: ['日系极简短发', '干练露耳'],
    stylingFragment:
      'neat cropped short hair tapering cleanly around the ears and nape, textured airy crown volume, refined side-swept fringe',
    promptZh:
      '日系极简露耳利落短发，耳周与后颈轮廓干净贴合收窄，头顶保持轻盈层次与空气感蓬松度，搭配柔和侧分斜刘海，干练清爽又具精致感',
    legacyImageUrl: 'https://files.omnimux.ai/influencer/options/d2068b388c72a384.webp',
  },
  {
    id: 'ear_length_first_love',
    assetId: 'hair-ear-length-first-love',
    titleZh: '耳下初恋短发',
    titleEn: 'Ear-Length First-Love Bob',
    category: 'short',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['耳下短发', '氧气初恋短发', '圆脸头包脸'],
    stylingFragment:
      'ear-to-jaw length soft Japanese first-love short bob, rounded airy silhouette hugging the cheeks for a head-framing effect, translucent wispy air bangs',
    promptZh:
      '耳下至下颌长度的日系氧气初恋短波波，整体呈轻盈圆润弧度贴合双颊营造头包脸显小效果，搭配清透轻薄空气刘海，清爽纯真减龄',
  },
  {
    id: 'pixie_gamine',
    assetId: 'hair-pixie-gamine',
    titleZh: '少年感精灵短发',
    titleEn: 'Gamine Pixie Cut',
    category: 'short',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'A',
    keywords: ['精灵短发', '少年感超短发', '高眉眼辨识度'],
    stylingFragment:
      'delicate gamine pixie cut, airy feathered layers over the crown and rounded nape, soft wispy forehead strands and ear-revealing sideburns',
    promptZh:
      '精致轻盈的少年感精灵超短发，头顶与圆润后脑勺裁出空气感羽毛碎层次，额前轻拂柔和碎刘海并露耳留出精致小鬓角，凸显立体眉眼与灵动气质',
  },
  {
    id: 'flipped_layer_short',
    assetId: 'hair-flipped-layer-short',
    titleZh: '碎尾外翘短发',
    titleEn: 'Flipped Layered Short Cut',
    category: 'short',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['碎尾短发', '高层次翘翘头', '尴尬期短发'],
    stylingFragment:
      'high-layered short shag cut with feathery thinned nape tails flipping playfully outward, fluffy lifted crown and face-framing side wisps',
    promptZh:
      '高层次轻盈碎尾短发，头顶蓬松饱满托出立体轮廓，后颈打薄后的羽毛状轻盈发尾自然向外俏皮微翘，双颊旁保留修容碎发，时髦灵动',
  },
  {
    id: 'chin_inward_short_bob',
    assetId: 'hair-chin-inward-short-bob',
    titleZh: '中分内扣短波波',
    titleEn: 'Center-Part Chin Inward Bob',
    category: 'short',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['超短发', '齐下巴短发', '中分波波头', '内扣短发', '都市利落'],
    stylingFragment:
      'chin-length short bob cut between below the ears and jawline, natural center part without bangs, airy lifted crown volume, sleek side strands curving smoothly inward to hug the cheeks and jaw with a crisp clean silhouette',
    promptZh:
      '长度落于耳下至下颌间的齐下巴短波波头，采用自然中分并托高头顶发根蓬松度，两侧发丝柔顺向内轻柔包裹脸颊与下颌轮廓，发尾自然内扣收口干净利落，呈现清爽高级的都市女性气质',
  },
  {
    id: 'high_ponytail',
    assetId: 'hair-high-ponytail',
    titleZh: '高颅顶马尾',
    titleEn: 'High ponytail',
    category: 'updo',
    isExistingStylingId: true,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['高马尾', '及腰高马尾', '头包脸颅顶', '女团元气', '利落柔美'],
    stylingFragment:
      'voluminous high-crown ponytail gathered high at the upper-back crown, lifted full roots, wispy forehead strands and natural sideburns framing the face, sleek waist-length tail with a subtle soft end curve',
    promptZh:
      '长发在头顶偏后高处收拢束成及腰高马尾，发根与颅顶蓬松饱满呈现头包脸轮廓，额前与鬓角留有轻薄碎发自然修饰脸缘，垂落马尾顺滑柔亮并在发尾带轻微弧度，整体利落又不失柔美气质',
    legacyImageUrl: 'https://files.omnimux.ai/influencer/options/676c6bbb8cc9861e.webp',
  },
  {
    id: 'low_bun',
    assetId: 'hair-low-bun',
    titleZh: '新中式低髻',
    titleEn: 'Low bun',
    category: 'updo',
    isExistingStylingId: true,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['新中式盘发', '清冷低髻', '龙须碎发'],
    stylingFragment:
      'elegant modern Chinese low chignon bun resting gracefully at the nape, softly puffed crown volume, loose wispy tendrils framing the cheekbones and neck',
    promptZh:
      '典雅新中式低盘发髻，发髻温润收拢于后颈低位，头顶颅顶适度垫高保持柔和蓬松弧度，颧骨与颈侧自然垂落几缕轻柔龙须碎发，清冷端庄极具东方韵味',
    legacyImageUrl: 'https://files.omnimux.ai/influencer/options/d0e6d59542604a26.webp',
  },
  {
    id: 'braided_updo',
    assetId: 'hair-braided-updo',
    titleZh: '编发盘髻',
    titleEn: 'Braided updo',
    category: 'updo',
    isExistingStylingId: true,
    xhsTrending: false,
    xhsTier: 'B',
    keywords: ['编织盘发', '晚宴名媛', '古典发髻'],
    stylingFragment:
      'intricate woven braided updo coiled neatly at the lower crown, soft pulled-out texture for airy fullness, refined wispy hairs along the hairline',
    promptZh:
      '精致编织盘髻造型，细腻编发纹理于后脑勺中低位规整盘绕成饱满发髻，发辫经轻柔扯松透出空气层次感，发际线保留细腻碎发，高雅端庄适合礼服与晚宴',
    legacyImageUrl: 'https://files.omnimux.ai/influencer/options/567bf644b19fc741.webp',
  },
  {
    id: 'claw_clip_updo',
    assetId: 'hair-claw-clip-updo',
    titleZh: '慵懒抓夹盘发',
    titleEn: 'Claw Clip Twist Updo',
    category: 'updo',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['鲨鱼夹盘发', '法式抓夹', '居家松弛感', '鲨鱼夹'],
    stylingFragment:
      'effortless messy French twist updo secured casually at the back with a minimalist hair claw clip, loose wispy ends cascading gently over the clip and S-curved side strands framing the cheeks',
    promptZh:
      '随性法式抓夹盘发，长发松散扭转向上挽起并以极简抓夹轻夹于后脑勺，发尾轻盈自然散落于抓夹上方，面颊两侧垂下S形修容碎发，慵懒松弛又显气质',
  },
  {
    id: 'half_up_princess',
    assetId: 'hair-half-up-princess',
    titleZh: '半扎千金公主头',
    titleEn: 'Half-Up Princess Waves',
    category: 'updo',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['半扎公主发', '千金大小姐', '高颅顶半扎'],
    stylingFragment:
      'voluminous half-up half-down princess hairstyle, lifted high-crown top section gathered neatly at the back while long soft wavy hair cascades over the shoulders, delicate side bangs',
    promptZh:
      '饱满高颅顶半扎公主卷发，头顶区蓬松托高并向后整齐半束，其余丰盈长卷发呈柔亮大波浪垂坠肩背两侧，额侧留有精致八字碎发，尽显优雅名媛气场',
  },
  {
    id: 'classic_half_up',
    assetId: 'hair-classic-half-up',
    titleZh: '温婉半扎发',
    titleEn: 'Classic Sleek Half-Up',
    category: 'updo',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['半扎发', '经典半扎', '披肩半扎发', '温婉长发', '后脑勺蓬松'],
    stylingFragment:
      'classic sleek long half-up half-down hairstyle, upper crown and side sections pulled back tidily and secured neatly with soft natural occiput volume, remaining long smooth straight hair draping sleekly over both shoulders and back rather than wavy curls, minimal soft wisps around forehead and ears, clean polished hair silhouette',
    promptZh:
      '长发采用经典半扎结构，将头顶与双耳上方发束向后收拢固定得整洁服帖并在后脑勺形成自然饱满的蓬松弧度，其余长发呈顺滑垂坠的直发质感自然披散于肩背两侧而非卷发波浪，额角与耳旁仅保留少量轻柔碎发，整体发型轮廓干净利落且柔顺自然',
  },
  {
    id: 'side_loose_braid',
    assetId: 'hair-side-loose-braid',
    titleZh: '侧边麻花辫',
    titleEn: 'Loose Side Three-Strand Braid',
    category: 'updo',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['麻花辫', '单边麻花辫', '侧编发', '温婉编发', '国风麻花辫'],
    stylingFragment:
      'long hair woven into a single loose natural side three-strand braid pulled forward from one side of the occiput over the shoulder to the chest, clear relaxed braid weave, airy lifted roots and light wispy forehead strands',
    promptZh:
      '长发松散编织为一条自然蓬松的单侧三股麻花辫，自后脑勺一侧顺肩前垂落至胸前，编织纹路清晰立体不紧绷，头顶发根保持自然蓬松，额前保留轻薄碎发修饰脸型，呈现温柔优雅的精致气质',
  },
  {
    id: 'classic_high_bun',
    assetId: 'hair-classic-high-bun',
    titleZh: '蓬松高丸子头',
    titleEn: 'Voluminous Coiled High Bun',
    category: 'updo',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'S',
    keywords: ['丸子头', '高丸子头', '蓬松盘发', '俏丽丸子头', '减龄盘发'],
    stylingFragment:
      'long hair gathered fully upward and coiled into a full voluminous rounded high bun at the upper-back crown, natural twisted wrap texture, slightly effortless airy looseness on top with a few fine wispy tendrils around ears and forehead',
    promptZh:
      '长发全部向上收拢并在头顶偏后位置盘成饱满圆润的蓬松高丸子头，发髻呈现自然盘绕纹理且发顶略带轻盈松弛空气感，额前与耳侧散落几缕细腻碎发修饰轮廓，整体清爽俏丽又不失优雅',
  },
  {
    id: 'boxer_braids',
    assetId: 'hair-boxer-braids',
    titleZh: '女团拳击辫',
    titleEn: 'Double Dutch Boxer Braids',
    category: 'updo',
    isExistingStylingId: false,
    xhsTrending: true,
    xhsTier: 'A',
    keywords: ['拳击辫', '女团热舞', '双蝎子辫', '辣妹酷飒'],
    stylingFragment:
      'sleek double Dutch boxer braids braided tightly along the scalp into two crisp braids falling past the shoulders, clean center part, subtle styled baby hairs along the hairline',
    promptZh:
      '利落女团双拳击辫，清晰中分后沿头皮紧致编织出两条立体反股蝎子辫并垂落肩前，辫身纹理清晰紧实，发际线点缀自然细碎胎毛，酷飒干练充满舞台张力',
  },
];

const HAIRSTYLE_BY_ID = new Map<string, FemaleHairstyleSpec>(
  FEMALE_HAIRSTYLES.map((item) => [item.id, item]),
);

const CATEGORY_LABEL_BY_ID = new Map<FemaleHairstyleCategoryId, string>(
  FEMALE_HAIRSTYLE_CATEGORIES.map((cat) => [cat.id, cat.labelZh]),
);

export const FEMALE_HAIRSTYLE_LABELS_ZH: Record<string, string> = Object.fromEntries(
  FEMALE_HAIRSTYLES.map((item) => [item.id, item.titleZh]),
);

export const FEMALE_HAIRSTYLE_PROMPT_FRAGMENTS: Readonly<Record<string, string>> =
  Object.fromEntries(FEMALE_HAIRSTYLES.map((item) => [item.id, item.promptZh]));

export const FEMALE_HAIRSTYLE_TAXONOMY_OPTIONS: readonly StylingTaxonomyOption[] =
  FEMALE_HAIRSTYLES.map((item) => ({
    id: item.id,
    label_en: item.titleEn,
    fragment: item.stylingFragment,
    ...(item.legacyImageUrl ? { imageUrl: item.legacyImageUrl } : {}),
  }));

const CORE_HAIRSTYLE_IDS = new Set(
  FEMALE_HAIRSTYLES.filter((item) => item.isExistingStylingId).map((item) => item.id),
);

export const FEMALE_HAIRSTYLE_CORE_TAXONOMY_OPTIONS: readonly StylingTaxonomyOption[] =
  FEMALE_HAIRSTYLE_TAXONOMY_OPTIONS.filter((opt) => CORE_HAIRSTYLE_IDS.has(opt.id));

/** Looks up a built-in female hairstyle specification by its stable option ID. */
export function getFemaleHairstyleById(id: string | undefined): FemaleHairstyleSpec | undefined {
  if (!id) return undefined;
  return HAIRSTYLE_BY_ID.get(id.trim());
}

/** Looks up a built-in female hairstyle specification by its cloud asset ID (`hair-*`). */
export function getFemaleHairstyleByAssetId(
  assetId: string | undefined,
): FemaleHairstyleSpec | undefined {
  if (!assetId) return undefined;
  const target = assetId.trim();
  return FEMALE_HAIRSTYLES.find((spec) => spec.assetId === target);
}

/** Merges built-in female hairstyles with Gateway hair options while deduplicating by ID. */
export function mergeFemaleHairstyleOptions(
  gatewayOptions: readonly StylingTaxonomyOption[] | undefined,
): StylingTaxonomyOption[] {
  const gatewayById = new Map<string, StylingTaxonomyOption>();
  for (const opt of gatewayOptions ?? []) {
    if (opt?.id) {
      gatewayById.set(opt.id, opt);
    }
  }

  const seen = new Set<string>();
  const merged: StylingTaxonomyOption[] = [];

  for (const base of FEMALE_HAIRSTYLE_TAXONOMY_OPTIONS) {
    const gw = gatewayById.get(base.id);
    seen.add(base.id);
    merged.push({
      id: base.id,
      label_en: gw?.label_en?.trim() || base.label_en,
      fragment: gw?.fragment?.trim() || base.fragment,
      ...(gw?.imageUrl ? { imageUrl: gw.imageUrl } : base.imageUrl ? { imageUrl: base.imageUrl } : {}),
      ...(gw?.swatch ? { swatch: gw.swatch } : {}),
    });
  }

  for (const opt of gatewayOptions ?? []) {
    if (!opt?.id || seen.has(opt.id)) continue;
    seen.add(opt.id);
    merged.push(opt);
  }

  return merged;
}

/** Matches a search keyword against a hairstyle's Chinese title, English title, category, or Xiaohongshu tags. */
export function matchesFemaleHairstyleQuery(
  spec: FemaleHairstyleSpec | undefined,
  labelZh: string,
  labelEn: string,
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  if (labelZh.toLowerCase().includes(needle) || labelEn.toLowerCase().includes(needle)) {
    return true;
  }
  if (!spec) return false;
  const catLabel = CATEGORY_LABEL_BY_ID.get(spec.category) ?? '';
  if (catLabel.toLowerCase().includes(needle)) return true;
  return spec.keywords.some((kw) => kw.toLowerCase().includes(needle));
}

/** Compiles anti-identity-leakage hair reference and female hairstyle/color prompt directives. */
export function buildHairstyleTransferPromptFragment(params: {
  hasHairReference: boolean;
  hairRefTitle?: string;
  selectedHairId?: string;
  selectedHairColourLabel?: string;
  selectedHairColourFragment?: string;
  fallbackHairLabel?: string;
  fallbackHairFragment?: string;
  isSelectedHairInGatewayTaxonomy?: boolean;
}): string | undefined {
  const colorLabel = params.selectedHairColourLabel?.trim();
  const colorClause = colorLabel
    ? `；发色采用${colorLabel}并保留自然发根层次与真实高光`
    : '';

  if (params.hasHairReference) {
    const titleHint = params.hairRefTitle?.trim() ? `（${params.hairRefTitle.trim()}）` : '';
    const refColorOverride = colorLabel ? `${colorClause}，覆盖参考图原有发色` : '';
    return (
      `发型严格参考所选发型参考图${titleHint}，仅迁移参考图的发型轮廓、长度、层次、刘海、颅顶蓬松度与卷度纹理，` +
      `忽略参考图中的五官、肤色、妆容、服饰与背景，严格保持本人面部骨相与五官一致，` +
      `完整替换原发型避免颈肩残留发丝${refColorOverride}`
    );
  }

  if (params.selectedHairId) {
    const hairlineRealism =
      '完整替换原发型并自然贴合本人头型与发际线，保留发际线细碎胎毛与自然发丝层次，避免假发硬边与塑料光泽';
    const spec = getFemaleHairstyleById(params.selectedHairId);
    if (spec) {
      const detail = spec.promptZh.trim() || spec.stylingFragment.trim();
      return `发型采用${spec.titleZh}（${detail}），${hairlineRealism}${colorClause}`;
    }
    const fallbackFragment = params.fallbackHairFragment?.replace(/·/g, ' ').trim();
    const fallbackLabel = params.fallbackHairLabel?.replace(/·/g, ' ').trim();
    if (fallbackFragment) {
      return `发型采用${fallbackLabel || params.selectedHairId}（${fallbackFragment}），${hairlineRealism}${colorClause}`;
    }
    if (fallbackLabel) {
      return `发型采用${fallbackLabel}，${hairlineRealism}${colorClause}`;
    }
    return undefined;
  }

  const colourDetail =
    params.selectedHairColourFragment?.replace(/·/g, ' ').trim() ||
    (colorLabel ? `${colorLabel}发色，保留自然发根层次与真实光泽` : '');
  if (colourDetail) {
    return `保持原有发型轮廓与长度，发色自然调整为${colourDetail}`;
  }

  return undefined;
}
