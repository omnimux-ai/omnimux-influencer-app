/**
 * Upstream OmniMux Gateway `/api/influencer/v1/*` general character taxonomy schema mirror,
 * retained strictly for Gateway protocol compatibility and domain unit tests (`look-ownership.ts`).
 *
 * IMPORTANT: Starmiro (星镜拍) is a strictly women-only product (human character payloads lock to
 * `female`, e.g. `buildStreamerCharacterSelection`). Do NOT expose male options, menswear,
 * gender-selector UI, or animal stand-in characters (`cats`/`dogs`) based on this schema. See `AGENTS.md` and `DESIGN.md`.
 */
import type { CharacterTier, TaxonomyCategory, TierMeta } from './types';

export const TIER_LIST: TierMeta[] = [
  { id: 'normal', label: '常态' },
  { id: 'freak', label: '夸张' },
  { id: 'total', label: '极致' },
  { id: 'cats', label: '猫咪' },
  { id: 'dogs', label: '狗狗' },
];

export const TAXONOMY_CATEGORIES: TaxonomyCategory[] = [
  {
    id: 'gender',
    label: '性别',
    kind: 'media',
    max: 1,
    options: [
      { id: 'female', label: '女性', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'male', label: '男性', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'trans_man', label: '跨性别男', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'trans_woman', label: '跨性别女', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'non_binary', label: '非二元', visibleIn: ['normal', 'freak', 'total'] },
    ],
  },
  {
    id: 'ethnicity_origin_base',
    label: '族裔',
    kind: 'media',
    max: 1,
    options: [
      { id: 'east_asian', label: '东亚', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'european', label: '欧洲', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'african', label: '非洲', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'middle_eastern', label: '中东', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'indian', label: '南亚', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'latin_american', label: '拉美混血', visibleIn: ['normal', 'freak', 'total'] },
    ],
  },
  {
    id: 'age',
    label: '年龄',
    kind: 'text',
    max: 1,
    options: [
      { id: 'adult', label: '青年', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'mature', label: '中年', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'senior', label: '长者', visibleIn: ['normal', 'freak', 'total'] },
    ],
  },
  {
    id: 'skin_tone',
    label: '肤色',
    kind: 'color',
    max: 1,
    options: [
      { id: 'st_porcelain', label: '瓷白', swatch: '#F1E2D5', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'st_fair', label: '浅肤', swatch: '#E8C9B5', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'st_olive', label: '橄榄', swatch: '#B6976E', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'st_tan', label: '小麦', swatch: '#BC8E67', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'st_brown', label: '棕褐', swatch: '#805135', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'st_deep', label: '深棕', swatch: '#4A3022', visibleIn: ['normal', 'freak', 'total'] },
    ],
  },
  {
    id: 'hair',
    label: '发型',
    kind: 'media',
    max: 1,
    options: [
      { id: 'hair_bowl', label: '齐耳短发', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'hair_long', label: '自然长发', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'hair_pigtails', label: '双马尾', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'hair_braids', label: '编发', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'hs_tufts', label: '蓬松簇发', visibleIn: ['freak', 'total'] },
      { id: 'hair_buzz', label: '寸头', visibleIn: ['normal', 'freak', 'total'] },
    ],
  },
  {
    id: 'hair_colour',
    label: '发色',
    kind: 'color',
    max: 1,
    options: [
      { id: 'hc_black', label: '乌黑', swatch: '#151515', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'hc_chestnut', label: '栗棕', swatch: '#794A33', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'hc_blonde', label: '金发', swatch: '#D9B774', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'hc_platinum', label: '铂金', swatch: '#E5E7EB', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'hc_white', label: '银白', swatch: '#F3F4F6', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'hc_grey', label: '烟灰', swatch: '#6B7280', visibleIn: ['normal', 'freak', 'total'] },
    ],
  },
  {
    id: 'aesthetic',
    label: '风格',
    kind: 'media',
    max: 1,
    options: [
      { id: 'casual', label: '日常休闲', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'goth', label: '暗黑哥特', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'retro', label: '复古潮流', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'theatrical', label: '戏剧舞台', visibleIn: ['freak', 'total'] },
    ],
  },
  {
    id: 'accessory',
    label: '配饰',
    kind: 'media',
    max: 3,
    options: [
      { id: 'acc_none', label: '无配饰', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'acc_glasses', label: '眼镜', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'acc_hat', label: '帽子', visibleIn: ['normal', 'freak', 'total'] },
      { id: 'acc_jewelry', label: '耳饰项链', visibleIn: ['normal', 'freak', 'total'] },
    ],
  },
  {
    id: 'animal_breed',
    label: '品种',
    kind: 'text',
    max: 1,
    options: [
      { id: 'cat_british_shorthair', label: '英国短毛猫', visibleIn: ['cats'] },
      { id: 'cat_maine_coon', label: '缅因猫', visibleIn: ['cats'] },
      { id: 'cat_siamese', label: '暹罗猫', visibleIn: ['cats'] },
      { id: 'cat_persian', label: '波斯猫', visibleIn: ['cats'] },
      { id: 'dog_shiba', label: '柴犬', visibleIn: ['dogs'] },
      { id: 'dog_corgi', label: '柯基', visibleIn: ['dogs'] },
      { id: 'dog_golden', label: '金毛', visibleIn: ['dogs'] },
      { id: 'dog_poodle', label: '贵宾犬', visibleIn: ['dogs'] },
    ],
  },
  {
    id: 'coat_color',
    label: '毛色',
    kind: 'color',
    max: 1,
    options: [
      { id: 'coat_white', label: '纯白', swatch: '#F4F1EA', visibleIn: ['cats', 'dogs'] },
      { id: 'coat_orange', label: '橘色', swatch: '#C78643', visibleIn: ['cats', 'dogs'] },
      { id: 'coat_grey', label: '蓝灰', swatch: '#929292', visibleIn: ['cats', 'dogs'] },
      { id: 'coat_brown', label: '深棕', swatch: '#805438', visibleIn: ['cats', 'dogs'] },
      { id: 'coat_black', label: '纯黑', swatch: '#252525', visibleIn: ['cats', 'dogs'] },
    ],
  },
  {
    id: 'coat_pattern',
    label: '花纹',
    kind: 'text',
    max: 1,
    options: [
      { id: 'pattern_natural', label: '自然花纹', visibleIn: ['cats', 'dogs'] },
      { id: 'pattern_solid', label: '纯色', visibleIn: ['cats', 'dogs'] },
      { id: 'pattern_bicolor', label: '双色', visibleIn: ['cats', 'dogs'] },
      { id: 'pattern_tabby', label: '虎斑', visibleIn: ['cats'] },
    ],
  },
];

export function isAnimalTier(tier: CharacterTier): boolean {
  return tier === 'cats' || tier === 'dogs';
}

export function visibleCategoriesForTier(
  tier: CharacterTier,
  categories: TaxonomyCategory[] = TAXONOMY_CATEGORIES,
): TaxonomyCategory[] {
  return categories
    .map((cat) => ({
      ...cat,
      options: cat.options.filter((opt) => opt.visibleIn.includes(tier)),
    }))
    .filter((cat) => cat.options.length > 0);
}
