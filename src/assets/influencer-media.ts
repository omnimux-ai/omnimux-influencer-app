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

export const MEDIA_ASSETS = {
  brandIcon: unwrapBundledAsset(require('../../assets/icon.png')),
  preset01: unwrapBundledAsset(require('../../assets/influencer/f57991a7dd53b8c5.webp')),
  preset01Sheet: unwrapBundledAsset(require('../../assets/influencer/30ecbb7cf75fecb8.webp')),
  preset38: unwrapBundledAsset(require('../../assets/influencer/a2008147bba69969.webp')),
  preset38Sheet: unwrapBundledAsset(require('../../assets/influencer/d5748d5006556e06.webp')),
  preset36: unwrapBundledAsset(require('../../assets/influencer/ce60ac93e58164ad.webp')),
  preset36Sheet: unwrapBundledAsset(require('../../assets/influencer/0ce2c57ee847cbcd.webp')),
  preset15: unwrapBundledAsset(require('../../assets/influencer/6624ee60038d09d3.webp')),
  preset15Sheet: unwrapBundledAsset(require('../../assets/influencer/ed7646f850b9bb2b.webp')),
  motionCountryside: unwrapBundledAsset(require('../../assets/influencer/ca33413469f4b566.webp')),
  motionOrangeJacket: unwrapBundledAsset(require('../../assets/influencer/23547425f8ad3d8b.webp')),
  motionUmbrella: unwrapBundledAsset(require('../../assets/influencer/aeeaea6171a3f513.webp')),
  motionSelfie: unwrapBundledAsset(require('../../assets/influencer/929ec359b5b83766.webp')),
  trendSeaside: unwrapBundledAsset(require('../../assets/influencer/8b22b4de253e0ffa.webp')),
  trendJersey: unwrapBundledAsset(require('../../assets/influencer/e963a04f3601524f.webp')),
  trendUrban: unwrapBundledAsset(require('../../assets/influencer/8478c38ebbc90e1c.webp')),
  trendArcade: unwrapBundledAsset(require('../../assets/influencer/021719bd1d377eaf.webp')),
  styleCel: unwrapBundledAsset(require('../../assets/influencer/3dfb922fa586ea147aaaf3f07720b4e0437266877f658d56d65c65768cf1455b.webp')),
  styleYarn: unwrapBundledAsset(require('../../assets/influencer/0575005a6e0d97fd002958c24d232bbbb08f260c7d491ac5b0dd9fc1800682e0.webp')),
  styleFelt: unwrapBundledAsset(require('../../assets/influencer/4578b9bb40c79f80e10f0e7b1e9db8112ccfec58465059ca63acb9df9f74ae4a.webp')),
  styleAnime3d: unwrapBundledAsset(require('../../assets/influencer/596f2ce4c84660a458ea4fd41e50f96b39f425d415a5723e8ce272a2fddf96c1.webp')),
  bannerMotion: unwrapBundledAsset(require('../../assets/influencer/motion-transfer-preview.webp')),
  bannerReplace: unwrapBundledAsset(require('../../assets/influencer/object-swap-preview.webp')),
  bannerRecreate: unwrapBundledAsset(require('../../assets/influencer/recreate-preview.webp')),

  starmiroModelBase: unwrapBundledAsset(require('../../assets/starmiro/model_base.webp')),
  starmiroGalaVelvet: unwrapBundledAsset(require('../../assets/starmiro/look_gala_velvet.webp')),
  starmiroHomeKnit: unwrapBundledAsset(require('../../assets/starmiro/look_home_knit.webp')),
  starmiroKpopStage: unwrapBundledAsset(require('../../assets/starmiro/look_kpop_stage.webp')),
  starmiroSunsetBeach: unwrapBundledAsset(require('../../assets/starmiro/look_sunset_beach.webp')),
  starmiroChineseStyle: unwrapBundledAsset(require('../../assets/starmiro/look_chinese_style.webp')),
  starmiroStreetOotd: unwrapBundledAsset(require('../../assets/starmiro/look_street_ootd.webp')),
  starmiroMultiview360: unwrapBundledAsset(require('../../assets/starmiro/look_multiview_360.webp')),
  starmiroVirtualCool: unwrapBundledAsset(require('../../assets/starmiro/avatar_virtual_cool.webp')),
  starmiroPetCat: unwrapBundledAsset(require('../../assets/starmiro/avatar_pet_cat.webp')),
  starmiroNightFlash: unwrapBundledAsset(require('../../assets/starmiro/look_night_flash.webp')),
  starmiroBareClean: unwrapBundledAsset(require('../../assets/starmiro/look_bare_clean.webp')),
  starmiroCafeFilm: unwrapBundledAsset(require('../../assets/starmiro/look_cafe_film.webp')),
  starmiroJpWindow: unwrapBundledAsset(require('../../assets/starmiro/look_jp_window.webp')),
  starmiroPolaroidDiary: unwrapBundledAsset(require('../../assets/starmiro/look_polaroid_diary.webp')),
  starmiroHkRetro: unwrapBundledAsset(require('../../assets/starmiro/look_hk_retro.webp')),
  starmiroWinterSnow: unwrapBundledAsset(require('../../assets/starmiro/look_winter_snow.webp')),
  starmiroQuietLuxury: unwrapBundledAsset(require('../../assets/starmiro/look_quiet_luxury.webp')),
  starmiroY2kStreet: unwrapBundledAsset(require('../../assets/starmiro/look_y2k_street.webp')),
  starmiroAsphaltStreet: unwrapBundledAsset(require('../../assets/starmiro/look_asphalt_05x.webp')),
  starmiroKrPortrait: unwrapBundledAsset(require('../../assets/starmiro/look_kr_portrait.webp')),
  bodyTypeSlim: unwrapBundledAsset(require('../../assets/starmiro/body_type_slim.webp')),
  bodyTypeAthletic: unwrapBundledAsset(require('../../assets/starmiro/body_type_athletic.webp')),
  bodyTypeMuscular: unwrapBundledAsset(require('../../assets/starmiro/body_type_muscular.webp')),
  bodyTypeCurvy: unwrapBundledAsset(require('../../assets/starmiro/body_type_curvy.webp')),
  bodyTypeTallSlender: unwrapBundledAsset(require('../../assets/starmiro/body_type_tall_slender.webp')),
  bodyTypePetite: unwrapBundledAsset(require('../../assets/starmiro/body_type_petite.webp')),
  moduleBody158Petite: unwrapBundledAsset(require('../../assets/starmiro/modules/body_158_petite.webp')),
  modulePose158Petite: unwrapBundledAsset(require('../../assets/starmiro/modules/pose_158_petite.webp')),
  moduleBody164Standard: unwrapBundledAsset(require('../../assets/starmiro/modules/body_164_standard.webp')),
  modulePose164Standard: unwrapBundledAsset(require('../../assets/starmiro/modules/pose_164_standard.webp')),
  moduleBody164Curvy: unwrapBundledAsset(require('../../assets/starmiro/modules/body_164_curvy.webp')),
  modulePose164Curvy: unwrapBundledAsset(require('../../assets/starmiro/modules/pose_164_curvy.webp')),
  moduleBody168Balanced: unwrapBundledAsset(require('../../assets/starmiro/modules/body_168_balanced.webp')),
  modulePose168Balanced: unwrapBundledAsset(require('../../assets/starmiro/modules/pose_168_balanced.webp')),
  moduleBody175Tall: unwrapBundledAsset(require('../../assets/starmiro/modules/body_175_tall.webp')),
  modulePose175Tall: unwrapBundledAsset(require('../../assets/starmiro/modules/pose_175_tall.webp')),
} as const;
