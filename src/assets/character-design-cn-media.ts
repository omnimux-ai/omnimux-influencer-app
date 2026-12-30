import { getCnCharacterLocalOptionAssetKey } from '@/domain/influencer/character-design-cn';
import type { BundledCharacterAsset } from './character-design-media';

function unwrapBundledAsset(mod: unknown): BundledCharacterAsset {
  if (
    typeof mod === 'object' &&
    mod !== null &&
    'uri' in mod &&
    typeof (mod as { uri?: unknown }).uri === 'string'
  ) {
    return (mod as { uri: string }).uri;
  }
  return mod as number;
}

const _cache: Partial<Record<string, BundledCharacterAsset>> = {};

const BUNDLED_CN_LOADERS: Readonly<Record<string, () => unknown>> = {
  age_elegant_mature: () => require('../../assets/character-design-cn/age_elegant_mature.webp'),
  age_light_mature: () => require('../../assets/character-design-cn/age_light_mature.webp'),
  age_youthful: () => require('../../assets/character-design-cn/age_youthful.webp'),
  detail_aegyo_sal: () => require('../../assets/character-design-cn/detail_aegyo_sal.webp'),
  detail_dimples: () => require('../../assets/character-design-cn/detail_dimples.webp'),
  detail_full_lips: () => require('../../assets/character-design-cn/detail_full_lips.webp'),
  detail_high_nose: () => require('../../assets/character-design-cn/detail_high_nose.webp'),
  detail_light_freckles: () => require('../../assets/character-design-cn/detail_light_freckles.webp'),
  detail_smiling_lips: () => require('../../assets/character-design-cn/detail_smiling_lips.webp'),
  detail_soft_brows: () => require('../../assets/character-design-cn/detail_soft_brows.webp'),
  detail_tear_mole: () => require('../../assets/character-design-cn/detail_tear_mole.webp'),
  eye_almond: () => require('../../assets/character-design-cn/eye_almond.webp'),
  eye_amber: () => require('../../assets/character-design-cn/eye_amber.webp'),
  eye_black: () => require('../../assets/character-design-cn/eye_black.webp'),
  eye_blue_grey: () => require('../../assets/character-design-cn/eye_blue_grey.webp'),
  eye_dark_brown: () => require('../../assets/character-design-cn/eye_dark_brown.webp'),
  eye_doe_round: () => require('../../assets/character-design-cn/eye_doe_round.webp'),
  eye_hazel: () => require('../../assets/character-design-cn/eye_hazel.webp'),
  eye_light_brown: () => require('../../assets/character-design-cn/eye_light_brown.webp'),
  eye_monolid: () => require('../../assets/character-design-cn/eye_monolid.webp'),
  eye_olive_green: () => require('../../assets/character-design-cn/eye_olive_green.webp'),
  eye_peach_blossom: () => require('../../assets/character-design-cn/eye_peach_blossom.webp'),
  eye_phoenix: () => require('../../assets/character-design-cn/eye_phoenix.webp'),
  eye_soft_downturned: () => require('../../assets/character-design-cn/eye_soft_downturned.webp'),
  face_heart: () => require('../../assets/character-design-cn/face_heart.webp'),
  face_melons: () => require('../../assets/character-design-cn/face_melons.webp'),
  face_oval: () => require('../../assets/character-design-cn/face_oval.webp'),
  face_slender_long: () => require('../../assets/character-design-cn/face_slender_long.webp'),
  face_soft_round: () => require('../../assets/character-design-cn/face_soft_round.webp'),
  face_square_round: () => require('../../assets/character-design-cn/face_square_round.webp'),
  hc_black: () => require('../../assets/character-design-cn/hc_black.webp'),
  hc_blonde: () => require('../../assets/character-design-cn/hc_blonde.webp'),
  hc_burgundy: () => require('../../assets/character-design-cn/hc_burgundy.webp'),
  hc_caramel: () => require('../../assets/character-design-cn/hc_caramel.webp'),
  hc_chestnut: () => require('../../assets/character-design-cn/hc_chestnut.webp'),
  hc_darkbrown: () => require('../../assets/character-design-cn/hc_darkbrown.webp'),
  hc_lilac: () => require('../../assets/character-design-cn/hc_lilac.webp'),
  hc_midnightblue: () => require('../../assets/character-design-cn/hc_midnightblue.webp'),
  hc_platinum: () => require('../../assets/character-design-cn/hc_platinum.webp'),
  hc_red: () => require('../../assets/character-design-cn/hc_red.webp'),
  hc_rosegold: () => require('../../assets/character-design-cn/hc_rosegold.webp'),
  hc_silver: () => require('../../assets/character-design-cn/hc_silver.webp'),
  height_average: () => require('../../assets/character-design-cn/height_average.webp'),
  height_petite: () => require('../../assets/character-design-cn/height_petite.webp'),
  height_tall: () => require('../../assets/character-design-cn/height_tall.webp'),
  prop_golden_ratio: () => require('../../assets/character-design-cn/prop_golden_ratio.webp'),
  prop_long_limbs: () => require('../../assets/character-design-cn/prop_long_limbs.webp'),
  prop_right_angle_shoulders: () => require('../../assets/character-design-cn/prop_right_angle_shoulders.webp'),
  prop_tiny_waist: () => require('../../assets/character-design-cn/prop_tiny_waist.webp'),
  st_fair: () => require('../../assets/character-design-cn/st_fair.webp'),
  st_honey: () => require('../../assets/character-design-cn/st_honey.webp'),
  st_light: () => require('../../assets/character-design-cn/st_light.webp'),
  st_porcelain: () => require('../../assets/character-design-cn/st_porcelain.webp'),
  st_tan: () => require('../../assets/character-design-cn/st_tan.webp'),
  st_warm_ivory: () => require('../../assets/character-design-cn/st_warm_ivory.webp'),
};

export const BUNDLED_CN_CHARACTER_ASSET_KEYS: readonly string[] =
  Object.keys(BUNDLED_CN_LOADERS);

export function getBundledCnCharacterAsset(key: string): BundledCharacterAsset | undefined {
  const cached = _cache[key];
  if (cached !== undefined) return cached;
  const loader = BUNDLED_CN_LOADERS[key];
  if (!loader) return undefined;
  const resolved = unwrapBundledAsset(loader());
  _cache[key] = resolved;
  return resolved;
}

export function resolveCnCharacterLocalOptionAsset(
  catId: string,
  optId: string,
): BundledCharacterAsset | undefined {
  const key = getCnCharacterLocalOptionAssetKey(catId, optId);
  if (!key) return undefined;
  return getBundledCnCharacterAsset(key);
}
