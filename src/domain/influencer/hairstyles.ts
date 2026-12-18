import type { StylingTaxonomyOption } from './types';

export type FemaleHairstyleCategoryId = 'all' | 'long' | 'medium' | 'curly' | 'short' | 'updo';

export interface FemaleHairstyleCategorySpec {
  id: FemaleHairstyleCategoryId;
  labelZh: string;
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
  legacyImageUrl?: string;
}

export const FEMALE_HAIRSTYLE_CATEGORIES: readonly FemaleHairstyleCategorySpec[] = [
  { id: 'all', labelZh: '全部' },
  { id: 'long', labelZh: '长直层次' },
  { id: 'medium', labelZh: '锁骨中长' },
  { id: 'curly', labelZh: '波浪烫卷' },
  { id: 'short', labelZh: '短发波波' },
  { id: 'updo', labelZh: '扎发盘编' },
];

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
    keywords: ['清冷黑长直', '高颅顶中分', '淡颜天花板'],
    stylingFragment:
      'long sleek straight hair falling below the chest, silky smooth mirror-like sheen, subtle high-crown root lift, clean natural center part, crisp weightless ends',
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
    keywords: ['财阀千金波浪', '大S卷', '侧分蓬松'],
    stylingFragment:
      'long glamorous French big waves, voluminous side-swept high crown, cascading glossy loose S-shaped waves flowing past the chest, refined soft hairline wisps',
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
    keywords: ['高马尾', '头包脸颅顶', '女团元气'],
    stylingFragment:
      'voluminous high-crown ponytail secured high at the back, softly teased top roots, long gently curved tail with delicate wispy temple strands framing the face',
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
      return `发型采用${spec.titleZh}（${spec.stylingFragment}），${hairlineRealism}${colorClause}`;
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
