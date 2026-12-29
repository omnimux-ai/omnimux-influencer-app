import type { ImageSourcePropType } from 'react-native';

function unwrapBundledAsset(mod: unknown): ImageSourcePropType {
  if (
    typeof mod === 'object' &&
    mod !== null &&
    'uri' in mod &&
    typeof (mod as { uri?: unknown }).uri === 'string'
  ) {
    return (mod as { uri: string }).uri as unknown as ImageSourcePropType;
  }
  return mod as ImageSourcePropType;
}

const _cache: Partial<Record<string, ImageSourcePropType>> = {};

function lazy(key: string, load: () => unknown): ImageSourcePropType {
  const cached = _cache[key];
  if (cached !== undefined) return cached;
  const resolved = unwrapBundledAsset(load());
  _cache[key] = resolved;
  return resolved;
}

export const MEDIA_ASSETS = {
  get brandIcon(): ImageSourcePropType { return lazy('brandIcon', () => require('../../assets/starmiro/brand_icon_small.webp')); },
  get trendUrban(): ImageSourcePropType { return lazy('trendUrban', () => require('../../assets/influencer/8478c38ebbc90e1c.webp')); },

  get starmiroModelBase(): ImageSourcePropType { return lazy('starmiroModelBase', () => require('../../assets/starmiro/model_base.webp')); },
  get starmiroGalaVelvet(): ImageSourcePropType { return lazy('starmiroGalaVelvet', () => require('../../assets/starmiro/look_gala_velvet.webp')); },
  get starmiroHomeKnit(): ImageSourcePropType { return lazy('starmiroHomeKnit', () => require('../../assets/starmiro/look_home_knit.webp')); },
  get starmiroKpopStage(): ImageSourcePropType { return lazy('starmiroKpopStage', () => require('../../assets/starmiro/look_kpop_stage.webp')); },
  get starmiroSunsetBeach(): ImageSourcePropType { return lazy('starmiroSunsetBeach', () => require('../../assets/starmiro/look_sunset_beach.webp')); },
  get starmiroChineseStyle(): ImageSourcePropType { return lazy('starmiroChineseStyle', () => require('../../assets/starmiro/look_chinese_style.webp')); },
  get starmiroStreetOotd(): ImageSourcePropType { return lazy('starmiroStreetOotd', () => require('../../assets/starmiro/look_street_ootd.webp')); },
  get starmiroMultiview360(): ImageSourcePropType { return lazy('starmiroMultiview360', () => require('../../assets/starmiro/look_multiview_360.webp')); },
  get starmiroPetCat(): ImageSourcePropType { return lazy('starmiroPetCat', () => require('../../assets/starmiro/avatar_pet_cat.webp')); },
  get starmiroNightFlash(): ImageSourcePropType { return lazy('starmiroNightFlash', () => require('../../assets/starmiro/look_night_flash.webp')); },
  get starmiroBareClean(): ImageSourcePropType { return lazy('starmiroBareClean', () => require('../../assets/starmiro/look_bare_clean.webp')); },
  get starmiroCafeFilm(): ImageSourcePropType { return lazy('starmiroCafeFilm', () => require('../../assets/starmiro/look_cafe_film.webp')); },
  get starmiroJpWindow(): ImageSourcePropType { return lazy('starmiroJpWindow', () => require('../../assets/starmiro/look_jp_window.webp')); },
  get starmiroPolaroidDiary(): ImageSourcePropType { return lazy('starmiroPolaroidDiary', () => require('../../assets/starmiro/look_polaroid_diary.webp')); },
  get starmiroHkRetro(): ImageSourcePropType { return lazy('starmiroHkRetro', () => require('../../assets/starmiro/look_hk_retro.webp')); },
  get starmiroWinterSnow(): ImageSourcePropType { return lazy('starmiroWinterSnow', () => require('../../assets/starmiro/look_winter_snow.webp')); },
  get starmiroQuietLuxury(): ImageSourcePropType { return lazy('starmiroQuietLuxury', () => require('../../assets/starmiro/look_quiet_luxury.webp')); },
  get starmiroY2kStreet(): ImageSourcePropType { return lazy('starmiroY2kStreet', () => require('../../assets/starmiro/look_y2k_street.webp')); },
  get starmiroAsphaltStreet(): ImageSourcePropType { return lazy('starmiroAsphaltStreet', () => require('../../assets/starmiro/look_asphalt_05x.webp')); },
  get starmiroKrPortrait(): ImageSourcePropType { return lazy('starmiroKrPortrait', () => require('../../assets/starmiro/look_kr_portrait.webp')); },
  get bodyTypeSlim(): ImageSourcePropType { return lazy('bodyTypeSlim', () => require('../../assets/starmiro/body_type_slim.webp')); },
  get bodyTypeAthletic(): ImageSourcePropType { return lazy('bodyTypeAthletic', () => require('../../assets/starmiro/body_type_athletic.webp')); },
  get bodyTypeMuscular(): ImageSourcePropType { return lazy('bodyTypeMuscular', () => require('../../assets/starmiro/body_type_muscular.webp')); },
  get bodyTypeCurvy(): ImageSourcePropType { return lazy('bodyTypeCurvy', () => require('../../assets/starmiro/body_type_curvy.webp')); },
  get bodyTypeTallSlender(): ImageSourcePropType { return lazy('bodyTypeTallSlender', () => require('../../assets/starmiro/body_type_tall_slender.webp')); },
  get bodyTypePetite(): ImageSourcePropType { return lazy('bodyTypePetite', () => require('../../assets/starmiro/body_type_petite.webp')); },
  get onboardingHeroBg(): ImageSourcePropType { return lazy('onboardingHeroBg', () => require('../../assets/starmiro/onboarding_hero_bg.webp')); },
  get onboardingRoleTalent(): ImageSourcePropType { return lazy('onboardingRoleTalent', () => require('../../assets/starmiro/onboarding_role_talent.webp')); },
  get onboardingRoleCommerce(): ImageSourcePropType { return lazy('onboardingRoleCommerce', () => require('../../assets/starmiro/onboarding_role_commerce.webp')); },
  get onboardingRoleBlogger(): ImageSourcePropType { return lazy('onboardingRoleBlogger', () => require('../../assets/starmiro/onboarding_role_blogger.webp')); },
  get onboardingRoleMcn(): ImageSourcePropType { return lazy('onboardingRoleMcn', () => require('../../assets/starmiro/onboarding_role_mcn.webp')); },
} as const;
