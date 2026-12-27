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

const _cache: Partial<Record<string, ImageSourcePropType>> = {};

function lazy(key: string, load: () => unknown): ImageSourcePropType {
  const cached = _cache[key];
  if (cached !== undefined) return cached;
  const resolved = unwrapBundledAsset(load());
  _cache[key] = resolved;
  return resolved;
}

export const FEMALE_PROP_MEDIA_ASSETS = {
  get prop_iced_latte(): ImageSourcePropType { return lazy('prop_iced_latte', () => require('../../assets/starmiro/props/prop_iced_latte.webp')); },
  get prop_iced_americano(): ImageSourcePropType { return lazy('prop_iced_americano', () => require('../../assets/starmiro/props/prop_iced_americano.webp')); },
  get prop_ceramic_coffee_cup(): ImageSourcePropType { return lazy('prop_ceramic_coffee_cup', () => require('../../assets/starmiro/props/prop_ceramic_coffee_cup.webp')); },
  get prop_champagne_flute(): ImageSourcePropType { return lazy('prop_champagne_flute', () => require('../../assets/starmiro/props/prop_champagne_flute.webp')); },
  get prop_red_wine_glass(): ImageSourcePropType { return lazy('prop_red_wine_glass', () => require('../../assets/starmiro/props/prop_red_wine_glass.webp')); },
  get prop_strawberry_mini_cake(): ImageSourcePropType { return lazy('prop_strawberry_mini_cake', () => require('../../assets/starmiro/props/prop_strawberry_mini_cake.webp')); },
  get prop_croissant_paper_bag(): ImageSourcePropType { return lazy('prop_croissant_paper_bag', () => require('../../assets/starmiro/props/prop_croissant_paper_bag.webp')); },
  get prop_matcha_latte_glass(): ImageSourcePropType { return lazy('prop_matcha_latte_glass', () => require('../../assets/starmiro/props/prop_matcha_latte_glass.webp')); },
  get prop_macaron_box(): ImageSourcePropType { return lazy('prop_macaron_box', () => require('../../assets/starmiro/props/prop_macaron_box.webp')); },
  get prop_tulip_bouquet(): ImageSourcePropType { return lazy('prop_tulip_bouquet', () => require('../../assets/starmiro/props/prop_tulip_bouquet.webp')); },
  get prop_white_rose_bouquet(): ImageSourcePropType { return lazy('prop_white_rose_bouquet', () => require('../../assets/starmiro/props/prop_white_rose_bouquet.webp')); },
  get prop_pink_rose_bouquet(): ImageSourcePropType { return lazy('prop_pink_rose_bouquet', () => require('../../assets/starmiro/props/prop_pink_rose_bouquet.webp')); },
  get prop_sunflower_bouquet(): ImageSourcePropType { return lazy('prop_sunflower_bouquet', () => require('../../assets/starmiro/props/prop_sunflower_bouquet.webp')); },
  get prop_babysbreath_bouquet(): ImageSourcePropType { return lazy('prop_babysbreath_bouquet', () => require('../../assets/starmiro/props/prop_babysbreath_bouquet.webp')); },
  get prop_glass_vase_flowers(): ImageSourcePropType { return lazy('prop_glass_vase_flowers', () => require('../../assets/starmiro/props/prop_glass_vase_flowers.webp')); },
  get prop_picnic_basket(): ImageSourcePropType { return lazy('prop_picnic_basket', () => require('../../assets/starmiro/props/prop_picnic_basket.webp')); },
  get prop_calla_lily_stem(): ImageSourcePropType { return lazy('prop_calla_lily_stem', () => require('../../assets/starmiro/props/prop_calla_lily_stem.webp')); },
  get prop_dried_flower_ceramic_vase(): ImageSourcePropType { return lazy('prop_dried_flower_ceramic_vase', () => require('../../assets/starmiro/props/prop_dried_flower_ceramic_vase.webp')); },
  get prop_vintage_film_camera(): ImageSourcePropType { return lazy('prop_vintage_film_camera', () => require('../../assets/starmiro/props/prop_vintage_film_camera.webp')); },
  get prop_silver_ccd_camera(): ImageSourcePropType { return lazy('prop_silver_ccd_camera', () => require('../../assets/starmiro/props/prop_silver_ccd_camera.webp')); },
  get prop_cream_instant_camera(): ImageSourcePropType { return lazy('prop_cream_instant_camera', () => require('../../assets/starmiro/props/prop_cream_instant_camera.webp')); },
  get prop_retro_headphones(): ImageSourcePropType { return lazy('prop_retro_headphones', () => require('../../assets/starmiro/props/prop_retro_headphones.webp')); },
  get prop_fashion_magazine(): ImageSourcePropType { return lazy('prop_fashion_magazine', () => require('../../assets/starmiro/props/prop_fashion_magazine.webp')); },
  get prop_hardcover_art_book(): ImageSourcePropType { return lazy('prop_hardcover_art_book', () => require('../../assets/starmiro/props/prop_hardcover_art_book.webp')); },
  get prop_vintage_leather_case(): ImageSourcePropType { return lazy('prop_vintage_leather_case', () => require('../../assets/starmiro/props/prop_vintage_leather_case.webp')); },
  get prop_pearl_evening_clutch(): ImageSourcePropType { return lazy('prop_pearl_evening_clutch', () => require('../../assets/starmiro/props/prop_pearl_evening_clutch.webp')); },
  get prop_vinyl_record_player(): ImageSourcePropType { return lazy('prop_vinyl_record_player', () => require('../../assets/starmiro/props/prop_vinyl_record_player.webp')); },
  get prop_desktop_condenser_mic(): ImageSourcePropType { return lazy('prop_desktop_condenser_mic', () => require('../../assets/starmiro/props/prop_desktop_condenser_mic.webp')); },
  get prop_plush_bunny(): ImageSourcePropType { return lazy('prop_plush_bunny', () => require('../../assets/starmiro/props/prop_plush_bunny.webp')); },
  get prop_knit_throw_pillow(): ImageSourcePropType { return lazy('prop_knit_throw_pillow', () => require('../../assets/starmiro/props/prop_knit_throw_pillow.webp')); },
  get prop_scented_candle(): ImageSourcePropType { return lazy('prop_scented_candle', () => require('../../assets/starmiro/props/prop_scented_candle.webp')); },
  get prop_glass_perfume_bottle(): ImageSourcePropType { return lazy('prop_glass_perfume_bottle', () => require('../../assets/starmiro/props/prop_glass_perfume_bottle.webp')); },
  get prop_vanity_table_mirror(): ImageSourcePropType { return lazy('prop_vanity_table_mirror', () => require('../../assets/starmiro/props/prop_vanity_table_mirror.webp')); },
  get prop_pleated_table_lamp(): ImageSourcePropType { return lazy('prop_pleated_table_lamp', () => require('../../assets/starmiro/props/prop_pleated_table_lamp.webp')); },
  get prop_sunset_lamp(): ImageSourcePropType { return lazy('prop_sunset_lamp', () => require('../../assets/starmiro/props/prop_sunset_lamp.webp')); },
  get prop_vintage_hand_mirror(): ImageSourcePropType { return lazy('prop_vintage_hand_mirror', () => require('../../assets/starmiro/props/prop_vintage_hand_mirror.webp')); },
  get prop_cream_boucle_armchair(): ImageSourcePropType { return lazy('prop_cream_boucle_armchair', () => require('../../assets/starmiro/props/prop_cream_boucle_armchair.webp')); },
  get prop_rattan_cane_chair(): ImageSourcePropType { return lazy('prop_rattan_cane_chair', () => require('../../assets/starmiro/props/prop_rattan_cane_chair.webp')); },
  get prop_clear_acrylic_chair(): ImageSourcePropType { return lazy('prop_clear_acrylic_chair', () => require('../../assets/starmiro/props/prop_clear_acrylic_chair.webp')); },
  get prop_marble_bistro_table(): ImageSourcePropType { return lazy('prop_marble_bistro_table', () => require('../../assets/starmiro/props/prop_marble_bistro_table.webp')); },
  get prop_velvet_accent_chair(): ImageSourcePropType { return lazy('prop_velvet_accent_chair', () => require('../../assets/starmiro/props/prop_velvet_accent_chair.webp')); },
  get prop_champagne_chaise_lounge(): ImageSourcePropType { return lazy('prop_champagne_chaise_lounge', () => require('../../assets/starmiro/props/prop_champagne_chaise_lounge.webp')); },
  get prop_high_bar_stool(): ImageSourcePropType { return lazy('prop_high_bar_stool', () => require('../../assets/starmiro/props/prop_high_bar_stool.webp')); },
  get prop_cantilever_steel_chair(): ImageSourcePropType { return lazy('prop_cantilever_steel_chair', () => require('../../assets/starmiro/props/prop_cantilever_steel_chair.webp')); },
  get prop_wavy_floor_mirror(): ImageSourcePropType { return lazy('prop_wavy_floor_mirror', () => require('../../assets/starmiro/props/prop_wavy_floor_mirror.webp')); },
  get prop_arched_wood_mirror(): ImageSourcePropType { return lazy('prop_arched_wood_mirror', () => require('../../assets/starmiro/props/prop_arched_wood_mirror.webp')); },
  get prop_minimal_garment_rack(): ImageSourcePropType { return lazy('prop_minimal_garment_rack', () => require('../../assets/starmiro/props/prop_minimal_garment_rack.webp')); },
  get prop_roman_plaster_column(): ImageSourcePropType { return lazy('prop_roman_plaster_column', () => require('../../assets/starmiro/props/prop_roman_plaster_column.webp')); },
  get prop_white_studio_cube(): ImageSourcePropType { return lazy('prop_white_studio_cube', () => require('../../assets/starmiro/props/prop_white_studio_cube.webp')); },
  get prop_cream_louver_shutter(): ImageSourcePropType { return lazy('prop_cream_louver_shutter', () => require('../../assets/starmiro/props/prop_cream_louver_shutter.webp')); },
  get prop_clear_umbrella(): ImageSourcePropType { return lazy('prop_clear_umbrella', () => require('../../assets/starmiro/props/prop_clear_umbrella.webp')); },
  get prop_lace_parasol(): ImageSourcePropType { return lazy('prop_lace_parasol', () => require('../../assets/starmiro/props/prop_lace_parasol.webp')); },
  get prop_vintage_stand_mic(): ImageSourcePropType { return lazy('prop_vintage_stand_mic', () => require('../../assets/starmiro/props/prop_vintage_stand_mic.webp')); },
  get prop_acoustic_guitar(): ImageSourcePropType { return lazy('prop_acoustic_guitar', () => require('../../assets/starmiro/props/prop_acoustic_guitar.webp')); },
  get prop_classical_violin(): ImageSourcePropType { return lazy('prop_classical_violin', () => require('../../assets/starmiro/props/prop_classical_violin.webp')); },
  get prop_classical_pipa(): ImageSourcePropType { return lazy('prop_classical_pipa', () => require('../../assets/starmiro/props/prop_classical_pipa.webp')); },
  get prop_silk_round_fan(): ImageSourcePropType { return lazy('prop_silk_round_fan', () => require('../../assets/starmiro/props/prop_silk_round_fan.webp')); },
  get prop_oil_paper_umbrella(): ImageSourcePropType { return lazy('prop_oil_paper_umbrella', () => require('../../assets/starmiro/props/prop_oil_paper_umbrella.webp')); },
  get prop_wooden_palace_lantern(): ImageSourcePropType { return lazy('prop_wooden_palace_lantern', () => require('../../assets/starmiro/props/prop_wooden_palace_lantern.webp')); },
  get prop_celadon_plum_vase(): ImageSourcePropType { return lazy('prop_celadon_plum_vase', () => require('../../assets/starmiro/props/prop_celadon_plum_vase.webp')); },
} as const satisfies Readonly<Record<FemalePropId, ImageSourcePropType>>;

/** Resolves the bundled static preview asset for a female styling prop option ID. */
export function getFemalePropMediaAsset(optionId: string): ImageSourcePropType | undefined {
  if (!Object.prototype.hasOwnProperty.call(FEMALE_PROP_MEDIA_ASSETS, optionId)) {
    return undefined;
  }
  return FEMALE_PROP_MEDIA_ASSETS[optionId as FemalePropId];
}
