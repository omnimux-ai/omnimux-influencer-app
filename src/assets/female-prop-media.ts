import type { ImageSourcePropType } from 'react-native';
import type { FemalePropId } from '@/domain/influencer/female-props';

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

export const FEMALE_PROP_MEDIA_ASSETS = {
  prop_iced_latte: unwrapBundledAsset(require('../../assets/starmiro/props/prop_iced_latte.webp')),
  prop_iced_americano: unwrapBundledAsset(require('../../assets/starmiro/props/prop_iced_americano.webp')),
  prop_ceramic_coffee_cup: unwrapBundledAsset(require('../../assets/starmiro/props/prop_ceramic_coffee_cup.webp')),
  prop_champagne_flute: unwrapBundledAsset(require('../../assets/starmiro/props/prop_champagne_flute.webp')),
  prop_red_wine_glass: unwrapBundledAsset(require('../../assets/starmiro/props/prop_red_wine_glass.webp')),
  prop_strawberry_mini_cake: unwrapBundledAsset(require('../../assets/starmiro/props/prop_strawberry_mini_cake.webp')),
  prop_croissant_paper_bag: unwrapBundledAsset(require('../../assets/starmiro/props/prop_croissant_paper_bag.webp')),
  prop_matcha_latte_glass: unwrapBundledAsset(require('../../assets/starmiro/props/prop_matcha_latte_glass.webp')),
  prop_macaron_box: unwrapBundledAsset(require('../../assets/starmiro/props/prop_macaron_box.webp')),
  prop_tulip_bouquet: unwrapBundledAsset(require('../../assets/starmiro/props/prop_tulip_bouquet.webp')),
  prop_white_rose_bouquet: unwrapBundledAsset(require('../../assets/starmiro/props/prop_white_rose_bouquet.webp')),
  prop_pink_rose_bouquet: unwrapBundledAsset(require('../../assets/starmiro/props/prop_pink_rose_bouquet.webp')),
  prop_sunflower_bouquet: unwrapBundledAsset(require('../../assets/starmiro/props/prop_sunflower_bouquet.webp')),
  prop_babysbreath_bouquet: unwrapBundledAsset(require('../../assets/starmiro/props/prop_babysbreath_bouquet.webp')),
  prop_glass_vase_flowers: unwrapBundledAsset(require('../../assets/starmiro/props/prop_glass_vase_flowers.webp')),
  prop_picnic_basket: unwrapBundledAsset(require('../../assets/starmiro/props/prop_picnic_basket.webp')),
  prop_calla_lily_stem: unwrapBundledAsset(require('../../assets/starmiro/props/prop_calla_lily_stem.webp')),
  prop_dried_flower_ceramic_vase: unwrapBundledAsset(require('../../assets/starmiro/props/prop_dried_flower_ceramic_vase.webp')),
  prop_vintage_film_camera: unwrapBundledAsset(require('../../assets/starmiro/props/prop_vintage_film_camera.webp')),
  prop_silver_ccd_camera: unwrapBundledAsset(require('../../assets/starmiro/props/prop_silver_ccd_camera.webp')),
  prop_cream_instant_camera: unwrapBundledAsset(require('../../assets/starmiro/props/prop_cream_instant_camera.webp')),
  prop_retro_headphones: unwrapBundledAsset(require('../../assets/starmiro/props/prop_retro_headphones.webp')),
  prop_fashion_magazine: unwrapBundledAsset(require('../../assets/starmiro/props/prop_fashion_magazine.webp')),
  prop_hardcover_art_book: unwrapBundledAsset(require('../../assets/starmiro/props/prop_hardcover_art_book.webp')),
  prop_vintage_leather_case: unwrapBundledAsset(require('../../assets/starmiro/props/prop_vintage_leather_case.webp')),
  prop_pearl_evening_clutch: unwrapBundledAsset(require('../../assets/starmiro/props/prop_pearl_evening_clutch.webp')),
  prop_vinyl_record_player: unwrapBundledAsset(require('../../assets/starmiro/props/prop_vinyl_record_player.webp')),
  prop_desktop_condenser_mic: unwrapBundledAsset(require('../../assets/starmiro/props/prop_desktop_condenser_mic.webp')),
  prop_plush_bunny: unwrapBundledAsset(require('../../assets/starmiro/props/prop_plush_bunny.webp')),
  prop_knit_throw_pillow: unwrapBundledAsset(require('../../assets/starmiro/props/prop_knit_throw_pillow.webp')),
  prop_scented_candle: unwrapBundledAsset(require('../../assets/starmiro/props/prop_scented_candle.webp')),
  prop_glass_perfume_bottle: unwrapBundledAsset(require('../../assets/starmiro/props/prop_glass_perfume_bottle.webp')),
  prop_vanity_table_mirror: unwrapBundledAsset(require('../../assets/starmiro/props/prop_vanity_table_mirror.webp')),
  prop_pleated_table_lamp: unwrapBundledAsset(require('../../assets/starmiro/props/prop_pleated_table_lamp.webp')),
  prop_sunset_lamp: unwrapBundledAsset(require('../../assets/starmiro/props/prop_sunset_lamp.webp')),
  prop_vintage_hand_mirror: unwrapBundledAsset(require('../../assets/starmiro/props/prop_vintage_hand_mirror.webp')),
  prop_cream_boucle_armchair: unwrapBundledAsset(require('../../assets/starmiro/props/prop_cream_boucle_armchair.webp')),
  prop_rattan_cane_chair: unwrapBundledAsset(require('../../assets/starmiro/props/prop_rattan_cane_chair.webp')),
  prop_clear_acrylic_chair: unwrapBundledAsset(require('../../assets/starmiro/props/prop_clear_acrylic_chair.webp')),
  prop_marble_bistro_table: unwrapBundledAsset(require('../../assets/starmiro/props/prop_marble_bistro_table.webp')),
  prop_velvet_accent_chair: unwrapBundledAsset(require('../../assets/starmiro/props/prop_velvet_accent_chair.webp')),
  prop_champagne_chaise_lounge: unwrapBundledAsset(require('../../assets/starmiro/props/prop_champagne_chaise_lounge.webp')),
  prop_high_bar_stool: unwrapBundledAsset(require('../../assets/starmiro/props/prop_high_bar_stool.webp')),
  prop_cantilever_steel_chair: unwrapBundledAsset(require('../../assets/starmiro/props/prop_cantilever_steel_chair.webp')),
  prop_wavy_floor_mirror: unwrapBundledAsset(require('../../assets/starmiro/props/prop_wavy_floor_mirror.webp')),
  prop_arched_wood_mirror: unwrapBundledAsset(require('../../assets/starmiro/props/prop_arched_wood_mirror.webp')),
  prop_minimal_garment_rack: unwrapBundledAsset(require('../../assets/starmiro/props/prop_minimal_garment_rack.webp')),
  prop_roman_plaster_column: unwrapBundledAsset(require('../../assets/starmiro/props/prop_roman_plaster_column.webp')),
  prop_white_studio_cube: unwrapBundledAsset(require('../../assets/starmiro/props/prop_white_studio_cube.webp')),
  prop_cream_louver_shutter: unwrapBundledAsset(require('../../assets/starmiro/props/prop_cream_louver_shutter.webp')),
  prop_clear_umbrella: unwrapBundledAsset(require('../../assets/starmiro/props/prop_clear_umbrella.webp')),
  prop_lace_parasol: unwrapBundledAsset(require('../../assets/starmiro/props/prop_lace_parasol.webp')),
  prop_vintage_stand_mic: unwrapBundledAsset(require('../../assets/starmiro/props/prop_vintage_stand_mic.webp')),
  prop_acoustic_guitar: unwrapBundledAsset(require('../../assets/starmiro/props/prop_acoustic_guitar.webp')),
  prop_classical_violin: unwrapBundledAsset(require('../../assets/starmiro/props/prop_classical_violin.webp')),
  prop_classical_pipa: unwrapBundledAsset(require('../../assets/starmiro/props/prop_classical_pipa.webp')),
  prop_silk_round_fan: unwrapBundledAsset(require('../../assets/starmiro/props/prop_silk_round_fan.webp')),
  prop_oil_paper_umbrella: unwrapBundledAsset(require('../../assets/starmiro/props/prop_oil_paper_umbrella.webp')),
  prop_wooden_palace_lantern: unwrapBundledAsset(require('../../assets/starmiro/props/prop_wooden_palace_lantern.webp')),
  prop_celadon_plum_vase: unwrapBundledAsset(require('../../assets/starmiro/props/prop_celadon_plum_vase.webp')),
} as const satisfies Readonly<Record<FemalePropId, ImageSourcePropType>>;

/** Resolves the bundled static preview asset for a female styling prop option ID. */
export function getFemalePropMediaAsset(optionId: string): ImageSourcePropType | undefined {
  if (!Object.prototype.hasOwnProperty.call(FEMALE_PROP_MEDIA_ASSETS, optionId)) {
    return undefined;
  }
  return FEMALE_PROP_MEDIA_ASSETS[optionId as FemalePropId];
}
