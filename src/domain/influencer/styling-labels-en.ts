import type { AppLocale } from './app-edition';

/**
 * Pure UI display-label dictionary for English (`en`) styling, retouch, and mock
 * catalog surfaces. AI generation prompts sent to upstream models remain untouched.
 */
export const STYLING_CATEGORY_LABELS_EN: Readonly<Record<string, string>> = {
  retouch: 'AI Retouch',
  preset: 'Looks',
  body_type: 'Body Type',
  makeup: 'Makeup',
  hair: 'Hair',
  hair_colour: 'Hair Color',
  accessory: 'Accessory',
  costume: 'Outfit',
  pose: 'Pose',
  scene: 'Scene',
  lighting: 'Lighting',
  style: 'Style',
  furniture: 'Props',
  animal: 'Companion',
};

export const STYLING_PRESET_CATEGORY_LABELS_EN: Readonly<Record<string, string>> = {
  all: 'All',
  live_warmup: 'Pre-Live',
  post_cover: 'Post Cover',
  editorial_mood: 'Editorial',
  ootd_fashion: 'OOTD',
  studio_portrait: 'Portrait',
};

export const STYLING_PRESET_LABELS_EN: Readonly<Record<string, string>> = {
  'styling-new-chinese-chic': 'Modern Heritage',
  'styling-sweet-home-knit': 'Cozy Glow Knit',
  'styling-kpop-stage': 'K-Pop Stage',
  'styling-night-flash': 'Night Flash',
  'styling-bare-clean': 'Clean Bare Skin',
  'styling-cafe-film': 'Cafe Film',
  'styling-jp-window': 'Soft Window Light',
  'styling-polaroid-diary': 'Polaroid Diary',
  'styling-evening-editorial': 'Gala Evening',
  'styling-sunset-coast': 'Sunset Coast',
  'styling-hk-retro': '90s Retro Film',
  'styling-winter-snow': 'First Snow Mood',
  'styling-urban-minimal': 'Urban Minimal',
  'styling-quiet-luxury': 'Quiet Luxury Knit',
  'styling-y2k-street': 'Y2K Street Chic',
  'styling-asphalt-05x': '0.5x Street Snap',
  'styling-kr-portrait': 'Soft Studio Portrait',
};

export const RETOUCH_SUGGESTION_LABELS_EN: Readonly<Record<string, string>> = {
  'retouch-window-light': 'Soft window light & light makeup',
  'retouch-retro-film': 'Vintage film portrait tone',
  'retouch-cafe-scene': 'Afternoon cafe background',
};

export const CLOUD_SUBCATEGORY_LABELS_EN: Readonly<Record<string, string>> = {
  all: 'All',
  // makeup
  bare_daily: 'Natural',
  live_camera: 'On-Cam',
  mood_editorial: 'Editorial',
  stage_glam: 'Stage Glam',
  chinese_heritage: 'Heritage',
  // costume
  modern: 'Modern',
  formal: 'Formal',
  chinese: 'Heritage',
  sport: 'Athleisure',
  lounge: 'Loungewear',
  // accessory
  earring: 'Earrings',
  necklace: 'Necklace',
  choker: 'Choker',
  chinese_jewelry: 'Heritage',
  // scene
  city: 'City',
  indoor: 'Indoor',
  nature: 'Nature',
  leisure: 'Leisure',
  travel: 'Travel',
  workplace: 'Office',
  // pose
  standing: 'Standing',
  sitting: 'Sitting',
  gesture: 'Gesture',
  leaning: 'Leaning',
  kneeling: 'Kneeling',
  lying: 'Reclining',
  squatting: 'Crouching',
  // style / lighting
  portrait_light: 'Portrait',
  window_light: 'Window',
  time_of_day: 'Golden Hr',
  ambient_light: 'Ambient',
  cinematic: 'Cinematic',
  // furniture / props
  cafe_floral: 'Cafe & Floral',
  retro_lifestyle: 'Retro Life',
  streamer_bedroom: 'Vanity & Desk',
  studio_seating_ootd: 'Seating & OOTD',
  talent_new_chinese: 'Stage & Silk',
  chinese_furn: 'Classical',
  // animal companions
  cat: 'Cat',
  dog: 'Dog',
  small_pet: 'Small Pet',
  horse: 'Horse',
  wildlife: 'Woodland',
};

export const ART_STYLE_SUBCATEGORY_LABELS_EN: Readonly<Record<string, string>> = {
  all: 'All',
  film_retro: 'Retro Film',
  editorial_photo: 'Editorial',
  anime_illustration: 'Anime Art',
  traditional_art: 'Fine Painting',
  stylized_3d: 'Stylized 3D',
};

export const MAKEUP_INTENSITY_LABELS_EN: Readonly<Record<string, string>> = {
  light: 'Soft',
  standard: 'Balanced',
  bold: 'Bold',
};

export const BODY_PRESET_LABELS_EN: Readonly<Record<string, string>> = {
  female_158_petite: '5\'2" Petite',
  female_164_standard: '5\'5" Balanced',
  female_164_curvy: '5\'5" Curvy',
  female_168_balanced: '5\'6" Slender',
  female_175_tall: '5\'9" Tall',
};

export const STYLING_OPTION_LABELS_EN: Readonly<Record<string, string>> = {
  // body type
  slim: 'Slim',
  athletic: 'Toned',
  muscular: 'Sculpted',
  curvy: 'Curvy',
  tall_slender: 'Tall Model',
  petite: 'Petite',
  // makeup
  no_makeup: 'Bare Skin',
  fresh_daily: 'Clean Daily',
  korean_glass: 'Glass Skin',
  oxygen_commute: 'Fresh Office',
  jp_apricot: 'Soft Apricot',
  pure_peach: 'Sweet Peach',
  camera_idol: 'On-Cam Glow',
  chaebol_glam: 'Gala Glam',
  sweet_vitality: 'Fresh Berry',
  soft_glam: 'Soft Flush',
  cold_crystal: 'Frost Shimmer',
  maillard_warm: 'Warm Cocoa',
  retro_red_lip: 'Retro Red Lip',
  french_red: 'French Red Lip',
  sunset_freckle: 'Sun-Kissed',
  high_intellect: 'Soft Matte',
  kpop_stage: 'Stage Idol',
  cool_smoky: 'Soft Smoky',
  editorial_bold: 'Soft Glam Bold',
  y2k_spicy: 'Y2K Edge',
  velvet_gala: 'Velvet Evening',
  new_chinese_jade: 'Jade Porcelain',
  jiangnan_mist: 'Misty Ink',
  festive_crimson: 'Festive Red',
  // hairstyles
  butterfly_layers: 'Butterfly Layers',
  hime_cut: 'Modern Hime Cut',
  clavicle_layered: 'Clavicle Layers',
  french_lazy_perm: 'French Waves',
  vintage_wool_curls: 'Retro Wool Curls',
  water_ripple_waves: 'Ripple Waves',
  blunt_tassel_bob: 'Blunt Tassel Bob',
  spiky_messy_bun: 'Spiky Updo Bun',
  twin_braids_sweet: 'Twin Braids',
  sleek_straight: 'Sleek Straight',
  wolf_cut: 'Soft Wolf Cut',
  comic_bangs_straight: 'Full Bangs Straight',
  soft_tea_straight: 'Curtain Bangs Straight',
  classic_hime_cut: 'Classic Hime Cut',
  air_cushion_lob: 'Airy Lob',
  fishtail_flip_lob: 'Flipped Lob',
  first_love_medium: 'Soft Midi Cut',
  collarbone_soft_wave: 'Collarbone Wave',
  soft_waves: 'French Loose Waves',
  cloud_big_curls: 'Cloud Big Curls',
  carousel_curls: 'Carousel Curls',
  wet_beach_waves: 'Wet Beach Waves',
  side_part_water_waves: 'Side-Part Waves',
  french_bob: 'French Bob',
  short_crop: 'Chic Crop',
  ear_length_first_love: 'Chin-Length Bob',
  pixie_gamine: 'Pixie Cut',
  flipped_layer_short: 'Flipped Short',
  chin_inward_short_bob: 'Inward Short Bob',
  high_ponytail: 'High Ponytail',
  low_bun: 'Low Chignon',
  braided_updo: 'Braided Updo',
  claw_clip_updo: 'Claw Clip Twist',
  half_up_princess: 'Half-Up Crown',
  classic_half_up: 'Soft Half-Up',
  side_loose_braid: 'Side Loose Braid',
  classic_high_bun: 'Fluffy High Bun',
  boxer_braids: 'Stage Boxer Braids',
  // hair colors
  hc_black: 'Obsidian Black',
  hc_darkbrown: 'Dark Espresso',
  hc_chestnut: 'Warm Chestnut',
  hc_caramel: 'Caramel Brown',
  hc_blonde: 'Honey Blonde',
  hc_platinum: 'Platinum',
  hc_rosegold: 'Rose Gold',
  hc_burgundy: 'Burgundy',
  hc_red: 'Maple Red',
  hc_silver: 'Silver Ash',
  hc_lilac: 'Smoky Lilac',
  hc_midnightblue: 'Midnight Blue',
  // accessories
  sunglasses: 'Metal Shades',
  minimal_earrings: 'Minimal Earrings',
  beret_hat: 'Wool Beret',
  leather_bag: 'Crossbody Bag',
  silk_scarf: 'Silk Scarf',
  hair_clip: 'Heritage Hairpin',
  vintage_camera: 'Film Camera',
  layered_necklace: 'Layered Necklace',
  // outfits
  smart_casual: 'Soft Knitwear',
  minimal_office: 'Tailored Blazer',
  french_chic: 'Sand Trench',
  streetwear: 'Tech Streetwear',
  new_chinese: 'Modern Silk Top',
  chinese_classic: 'Embroidered Hanfu',
  evening_gown: 'Velvet Gown',
  sporty_athleisure: 'Athleisure Set',
  vintage_denim: 'Vintage Denim',
  // poses
  relaxed_stand: 'Relaxed Stand',
  editorial_lean: 'Editorial Lean',
  walking_candid: 'Candid Walk',
  seated_poise: 'Seated Poise',
  over_shoulder: 'Over Shoulder',
  hand_on_chin: 'Chin Rest Close-Up',
  // scenes
  clean_studio: 'Daylight Studio',
  sunlit_cafe: 'Warm Cafe Window',
  city_street: 'Dusk City Street',
  garden_courtyard: 'Bamboo Courtyard',
  art_gallery: 'Minimal Gallery',
  golden_beach: 'Sunset Shoreline',
  // lighting
  natural_light: 'Natural Daylight',
  window_soft: 'Soft North Window',
  golden_backlight: 'Golden Backlight',
  warm_ambient: 'Warm Ambient',
  teal_amber_cinema: 'Teal & Amber',
  neon_party: 'Neon Party',
  // style
  natural_photo: 'Candid Real',
  magazine_editorial: 'Magazine Studio',
  film_35mm: '35mm Film',
  korean_soft: 'Soft Airy Tone',
  cinematic_moody: 'Rembrandt Film',
  high_key_fashion: 'High-Key Fashion',
  // legacy furniture / props
  ming_armchair: 'Ming Armchair',
  accent_armchair: 'Fabric Armchair',
  rattan_chair: 'Rattan Chair',
  marble_table: 'Marble Bistro Table',
  oak_dining_chair: 'Oak Chair',
  step_ladder: 'Wood Studio Ladder',
  // female props
  prop_iced_latte: 'Iced Latte',
  prop_iced_americano: 'Iced Americano',
  prop_ceramic_coffee_cup: 'Ceramic Coffee Cup',
  prop_champagne_flute: 'Champagne Flute',
  prop_red_wine_glass: 'Red Wine Glass',
  prop_strawberry_mini_cake: 'Strawberry Cake',
  prop_croissant_paper_bag: 'Croissant Bag',
  prop_matcha_latte_glass: 'Iced Matcha',
  prop_macaron_box: 'Macaron Box',
  prop_tulip_bouquet: 'Tulip Bouquet',
  prop_white_rose_bouquet: 'White Roses',
  prop_pink_rose_bouquet: 'Pink Roses',
  prop_sunflower_bouquet: 'Sunflowers',
  prop_babysbreath_bouquet: 'Baby\'s Breath',
  prop_glass_vase_flowers: 'Glass Flower Vase',
  prop_picnic_basket: 'Woven Picnic Basket',
  prop_calla_lily_stem: 'Calla Lily',
  prop_dried_flower_ceramic_vase: 'Dried Flower Vase',
  prop_vintage_film_camera: 'Film Camera',
  prop_silver_ccd_camera: 'Silver CCD Camera',
  prop_cream_instant_camera: 'Instant Camera',
  prop_retro_headphones: 'Retro Headphones',
  prop_fashion_magazine: 'Fashion Magazine',
  prop_hardcover_art_book: 'Art Book',
  prop_vintage_leather_case: 'Mini Trunk Case',
  prop_pearl_evening_clutch: 'Pearl Clutch',
  prop_vinyl_record_player: 'Vinyl Player',
  prop_desktop_condenser_mic: 'Desk Condenser Mic',
  prop_plush_bunny: 'Plush Bunny',
  prop_knit_throw_pillow: 'Knit Pillow',
  prop_scented_candle: 'Scented Candle',
  prop_glass_perfume_bottle: 'Perfume Bottle',
  prop_vanity_table_mirror: 'Vanity Mirror',
  prop_pleated_table_lamp: 'Pleated Lamp',
  prop_sunset_lamp: 'Sunset Lamp',
  prop_vintage_hand_mirror: 'Hand Mirror',
  prop_cream_boucle_armchair: 'Boucle Chair',
  prop_rattan_cane_chair: 'Cane Armchair',
  prop_clear_acrylic_chair: 'Acrylic Chair',
  prop_marble_bistro_table: 'Marble Table',
  prop_velvet_accent_chair: 'Velvet Chair',
  prop_champagne_chaise_lounge: 'Chaise Lounge',
  prop_high_bar_stool: 'High Bar Stool',
  prop_cantilever_steel_chair: 'Cantilever Chair',
  prop_wavy_floor_mirror: 'Wavy Floor Mirror',
  prop_arched_wood_mirror: 'Arched Mirror',
  prop_minimal_garment_rack: 'Gold Clothing Rack',
  prop_roman_plaster_column: 'Plaster Column',
  prop_white_studio_cube: 'Studio Cube',
  prop_cream_louver_shutter: 'Louver Shutter',
  prop_clear_umbrella: 'Clear Umbrella',
  prop_lace_parasol: 'Lace Parasol',
  prop_vintage_stand_mic: 'Stand Condenser Mic',
  prop_acoustic_guitar: 'Acoustic Guitar',
  prop_classical_violin: 'Classical Violin',
  prop_classical_pipa: 'Classical Pipa',
  prop_silk_round_fan: 'Silk Round Fan',
  prop_oil_paper_umbrella: 'Plum Paper Umbrella',
  prop_wooden_palace_lantern: 'Wood Lantern',
  prop_celadon_plum_vase: 'Celadon Vase',
  // companion animals
  sitting_cat: 'Sitting Cat',
  companion_dog: 'Companion Dog',
  standing_rabbit: 'Fluffy Rabbit',
  standing_horse: 'Graceful Horse',
  deer_standing: 'Spotted Deer',
  sitting_fox: 'Red Fox',
};

export const MOCK_STYLE_PRESET_LABELS_EN: Readonly<Record<string, string>> = {
  knit: 'Off-Shoulder Knit',
  velvet: 'Velvet Gown',
  kpop: 'Stage Set',
  silk: 'Silk Slip',
  hanfu: 'Silk Hanfu',
  suit: 'Tailored Blazer',
  wave: 'French Waves',
  straight: 'Sleek Straight',
  bun: 'High Bun',
  updo: 'Classic Updo',
  curl: 'Soft Curls',
  gala_pearl: 'Gala Pearls',
  metal_hoop: 'Silver Hoops',
  stage_choker: 'Stage Choker',
  jade_pin: 'Jade Hairpin',
  sun_shades: 'Resort Shades',
  warm_home: 'Warm Home',
  gala_hall: 'Gala Hall',
  stage: 'Music Stage',
  beach: 'Sunset Beach',
  garden: 'Silk Garden',
  street: 'City Street',
  raw: 'Original Makeup',
  gala: 'Gala Glam',
  cn: 'Modern Silk',
};

export const MOCK_RETOUCH_ASSET_LABELS_EN: Readonly<Record<string, string>> = {
  'mock-makeup-bare': 'Clean Bare Skin',
  'mock-makeup-peach': 'Sweet Peach',
  'mock-makeup-hk': 'Retro Red Lip',
  'mock-makeup-kpop': 'Stage Idol',
  'mock-makeup-chinese': 'Jade Porcelain',
  'mock-makeup-gala': 'Velvet Evening',
  'mock-costume-chinese': 'Modern Silk Top',
  'mock-costume-knit': 'Off-Shoulder Knit',
  'mock-costume-velvet': 'Velvet Gown',
  'mock-costume-street': 'Tailored Blazer',
  'mock-costume-kpop': 'Stage Set',
  'mock-costume-quiet': 'Quiet Luxury Knit',
  'mock-scene-cafe': 'Warm Cafe Window',
  'mock-scene-beach': 'Sunset Shoreline',
  'mock-scene-window': 'Soft Window Room',
  'mock-scene-snow': 'Winter Snow Street',
  'mock-hair-wave': 'French Loose Waves',
  'mock-hair-bun': 'Low Chignon',
  'mock-hair-straight': 'Sleek Straight',
  'mock-hair-curl': 'Soft Curls',
  'mock-style-film': 'Film Grain',
  'mock-style-hk': 'Retro Warm',
  'mock-style-y2k': 'Y2K Flash',
  'mock-style-kr': 'Airy Natural',
  'mock-pose-stand': 'Relaxed Stand',
  'mock-pose-sit': 'Seated Close-Up',
  'mock-pose-look': 'Over Shoulder',
  'mock-animal-cat': 'Sitting Cat',
};

export const STYLING_VIEW_MODE_LABELS_EN: Readonly<Record<string, string>> = {
  single: 'Single View',
  three_view: '3-View Sheet',
  six_view: '6-View Sheet',
};

export const STYLING_ASPECT_RATIO_LABELS_EN: Readonly<Record<string, string>> = {
  auto: 'Auto',
};

export const GALLERY_VARIANT_LABELS_EN: Readonly<Record<string, string>> = {
  closeup: 'Close-Up',
  half: 'Half-Body',
  full: 'Full-Body',
  front: 'Front',
  back: 'Back',
  side: 'Side',
  default: 'Standard',
};

export function getStylingCategoryLabelLocalized(
  categoryId: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return STYLING_CATEGORY_LABELS_EN[categoryId] ?? fallbackLabel;
}

export function getStylingOptionLabelLocalized(
  optionId: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return STYLING_OPTION_LABELS_EN[optionId] ?? fallbackLabel;
}

export function getStylingPresetCategoryLabelLocalized(
  categoryId: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return STYLING_PRESET_CATEGORY_LABELS_EN[categoryId] ?? fallbackLabel;
}

export function getStylingPresetLabelLocalized(
  presetId: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return STYLING_PRESET_LABELS_EN[presetId] ?? fallbackLabel;
}

export function getRetouchSuggestionLabelLocalized(
  suggestionId: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return RETOUCH_SUGGESTION_LABELS_EN[suggestionId] ?? fallbackLabel;
}

export function getCloudSubcategoryLabelLocalized(
  subcatId: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return CLOUD_SUBCATEGORY_LABELS_EN[subcatId] ?? fallbackLabel;
}

export function getArtStyleSubcategoryLabelLocalized(
  subcatId: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return ART_STYLE_SUBCATEGORY_LABELS_EN[subcatId] ?? fallbackLabel;
}

export function getMakeupIntensityLabelLocalized(
  intensityId: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return MAKEUP_INTENSITY_LABELS_EN[intensityId] ?? fallbackLabel;
}

export function getBodyPresetLabelLocalized(
  presetId: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return BODY_PRESET_LABELS_EN[presetId] ?? fallbackLabel;
}

export function getMockStylePresetLabelLocalized(
  presetId: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return MOCK_STYLE_PRESET_LABELS_EN[presetId] ?? fallbackLabel;
}

export function getMockRetouchAssetLabelLocalized(
  assetId: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return MOCK_RETOUCH_ASSET_LABELS_EN[assetId] ?? fallbackLabel;
}

export function getStylingOutputViewModeLabelLocalized(
  mode: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return STYLING_VIEW_MODE_LABELS_EN[mode] ?? fallbackLabel;
}

export function getStylingAspectRatioLabelLocalized(
  ratio: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return STYLING_ASPECT_RATIO_LABELS_EN[ratio] ?? (ratio === 'auto' ? 'Auto' : ratio);
}

export function getGalleryVariantLabelLocalized(
  variant: string,
  fallbackLabel: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackLabel;
  return GALLERY_VARIANT_LABELS_EN[variant.trim().toLowerCase()] ?? fallbackLabel;
}
