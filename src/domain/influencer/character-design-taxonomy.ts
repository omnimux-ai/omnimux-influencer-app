import type { AppLocale } from './app-edition';
import { DEFAULT_MEDIA_BASE_URL, rewriteLegacyMediaUrl } from './media-url';
import type { CharacterTier, Selection } from './types';

export const DEFAULT_CHARACTER_API_BASE_URL = 'https://omnimux.ai';
export const CHARACTER_OVERVIEW_PREVIEW_PATH = '/images/influencer/character-design-preview.webp';

export interface CharacterDesignUrlOptions {
  mediaBaseUrl?: string;
  apiBaseUrl?: string;
}

export interface CharacterDesignTierOption {
  id: CharacterTier;
  labelZh: string;
  labelEn: string;
  imageUrl: string;
}

export interface CharacterDesignOption {
  id: string;
  labelZh: string;
  labelEn: string;
  visibleIn: CharacterTier[];
  swatch?: string;
  imageUrl?: string;
}

export interface CharacterDesignCategory {
  id: string;
  labelZh: string;
  labelEn: string;
  shortLabelZh: string;
  shortLabelEn: string;
  kind: 'media' | 'color' | 'text';
  max: number;
  options: CharacterDesignOption[];
}

export interface CharacterDesignTaxonomy {
  version: number;
  tiers: CharacterDesignTierOption[];
  categoryPriority: string[];
  categories: CharacterDesignCategory[];
}

export type CharacterDesignPresetPreviewKey =
  | 'starmiroModelBase'
  | 'starmiroCafeFilm'
  | 'starmiroChineseStyle'
  | 'starmiroKpopStage'
  | 'starmiroPetCat'
  | 'starmiroStreetOotd';

export interface CharacterDesignPreset {
  id: string;
  nameZh: string;
  nameEn: string;
  tier: CharacterTier;
  previewAssetKey: CharacterDesignPresetPreviewKey;
  selection: Selection;
}

const VALID_CHARACTER_TIERS = new Set<CharacterTier>(['normal', 'freak', 'total', 'cats', 'dogs']);
const FACE_PRIORITY_PREFIX = [
  'face_shape', 'freak_head', 'eye_shape', 'eye_color', 'face_details', 'freak_face',
] as const;
const ANIMAL_PRIORITY_PREFIX = ['animal_breed', 'coat_color', 'coat_pattern'] as const;

export const FALLBACK_CHARACTER_DESIGN_TAXONOMY: CharacterDesignTaxonomy = {
  "version": 1,
  "tiers": [
    {
      "id": "normal",
      "labelZh": "普通",
      "labelEn": "Average",
      "imageUrl": "https://files.omnimux.ai/influencer/options/368ca9b731c93417.webp"
    },
    {
      "id": "freak",
      "labelZh": "大胆",
      "labelEn": "Bold",
      "imageUrl": "https://files.omnimux.ai/influencer/options/9e701df0ff29e7d7.webp"
    },
    {
      "id": "total",
      "labelZh": "极致",
      "labelEn": "Extreme",
      "imageUrl": "https://files.omnimux.ai/influencer/options/0f5ebec9c7fd7172.webp"
    },
    {
      "id": "cats",
      "labelZh": "猫",
      "labelEn": "Cats",
      "imageUrl": "https://omnimux.ai/influencer-character-types/cat.webp"
    },
    {
      "id": "dogs",
      "labelZh": "狗",
      "labelEn": "Dogs",
      "imageUrl": "https://omnimux.ai/influencer-character-types/dog.webp"
    }
  ],
  "categoryPriority": [
    "gender",
    "body_type",
    "hair",
    "hair_colour",
    "aesthetic"
  ],
  "categories": [
    {
      "id": "gender",
      "labelZh": "性别",
      "labelEn": "Gender",
      "shortLabelZh": "性别",
      "shortLabelEn": "Gender",
      "kind": "media",
      "max": 1,
      "options": [
        {
          "id": "female",
          "labelZh": "女性",
          "labelEn": "Female",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/74881c1f97176cd2.webp"
        },
        {
          "id": "male",
          "labelZh": "男性",
          "labelEn": "Male",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/38b2d353dd262cc1.webp"
        },
        {
          "id": "trans_man",
          "labelZh": "跨性别男性",
          "labelEn": "Trans man",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/4ce8a8ba42c48fe7.webp"
        },
        {
          "id": "trans_woman",
          "labelZh": "跨性别女性",
          "labelEn": "Trans woman",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/4ce8a8ba42c48fe7.webp"
        },
        {
          "id": "non_binary",
          "labelZh": "非二元性别",
          "labelEn": "Non-binary",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/fa89bbfaf1fe3afd.webp"
        }
      ]
    },
    {
      "id": "ethnicity_origin_base",
      "labelZh": "族裔",
      "labelEn": "Ethnicity",
      "shortLabelZh": "族裔",
      "shortLabelEn": "Origin",
      "kind": "media",
      "max": 1,
      "options": [
        {
          "id": "african",
          "labelZh": "非洲裔",
          "labelEn": "African",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/fd0539fc43b3402a.webp"
        },
        {
          "id": "east_asian",
          "labelZh": "亚洲裔",
          "labelEn": "Asian",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/020377765f65fe27.webp"
        },
        {
          "id": "european",
          "labelZh": "欧洲裔",
          "labelEn": "European",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/5d4876d789861d1f.webp"
        },
        {
          "id": "indian",
          "labelZh": "印度裔",
          "labelEn": "Indian",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/591d84d8e396028c.webp"
        },
        {
          "id": "middle_eastern",
          "labelZh": "中东裔",
          "labelEn": "Middle Eastern",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/6c74d9f9ea707ecd.webp"
        },
        {
          "id": "latin_american",
          "labelZh": "混血",
          "labelEn": "Mixed",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/d82484bad55fa07c.webp"
        }
      ]
    },
    {
      "id": "age",
      "labelZh": "年龄",
      "labelEn": "Age",
      "shortLabelZh": "年龄",
      "shortLabelEn": "Age",
      "kind": "text",
      "max": 1,
      "options": [
        {
          "id": "adult",
          "labelZh": "成年",
          "labelEn": "Adult",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ]
        },
        {
          "id": "mature",
          "labelZh": "成熟",
          "labelEn": "Mature",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ]
        },
        {
          "id": "senior",
          "labelZh": "年长",
          "labelEn": "Senior",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ]
        }
      ]
    },
    {
      "id": "skin_tone",
      "labelZh": "肤色",
      "labelEn": "Skin color",
      "shortLabelZh": "肤色",
      "shortLabelEn": "Skin",
      "kind": "color",
      "max": 1,
      "options": [
        {
          "id": "st_porcelain",
          "labelZh": "瓷白",
          "labelEn": "Porcelain",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#f1e2d5"
        },
        {
          "id": "st_fair",
          "labelZh": "白皙肤色",
          "labelEn": "Fair",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#e8c9b5"
        },
        {
          "id": "st_light",
          "labelZh": "浅肤色",
          "labelEn": "Light",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#dab49a"
        },
        {
          "id": "st_olive",
          "labelZh": "橄榄色",
          "labelEn": "Olive",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#b6976e"
        },
        {
          "id": "st_tan",
          "labelZh": "小麦色",
          "labelEn": "Tan",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#bc8e67"
        },
        {
          "id": "st_brown",
          "labelZh": "棕色",
          "labelEn": "Brown",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#805135"
        },
        {
          "id": "st_deep",
          "labelZh": "深棕色",
          "labelEn": "Deep brown",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#543621"
        },
        {
          "id": "st_ebony",
          "labelZh": "乌木色",
          "labelEn": "Ebony",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#2d211b"
        },
        {
          "id": "st_carbon",
          "labelZh": "碳黑色",
          "labelEn": "Carbon black",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#181412"
        }
      ]
    },
    {
      "id": "height",
      "labelZh": "身高",
      "labelEn": "Height",
      "shortLabelZh": "身高",
      "shortLabelEn": "Height",
      "kind": "media",
      "max": 1,
      "options": [
        {
          "id": "h_average",
          "labelZh": "普通",
          "labelEn": "Average",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/7acbd352164ca06d.webp"
        },
        {
          "id": "h_tall",
          "labelZh": "高挑",
          "labelEn": "Tall",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/3c3253e73a3dd369.webp"
        },
        {
          "id": "h_very_tall",
          "labelZh": "很高",
          "labelEn": "Very tall",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/4e91fda08dc7e133.webp"
        }
      ]
    },
    {
      "id": "body_type",
      "labelZh": "体型",
      "labelEn": "Build",
      "shortLabelZh": "体型",
      "shortLabelEn": "Build",
      "kind": "media",
      "max": 1,
      "options": [
        {
          "id": "body_slim",
          "labelZh": "纤瘦",
          "labelEn": "Slim",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/14004bb552d183e1.webp"
        },
        {
          "id": "body_athletic",
          "labelZh": "健美",
          "labelEn": "Athletic",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/4d7f145aa265af04.webp"
        },
        {
          "id": "body_muscular",
          "labelZh": "肌肉型",
          "labelEn": "Muscular",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/29da01a9f2dec63e.webp"
        },
        {
          "id": "body_curvy",
          "labelZh": "丰腴",
          "labelEn": "Curvy",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/194a1e76a6e515fc.webp"
        },
        {
          "id": "body_heavy",
          "labelZh": "壮实",
          "labelEn": "Heavy",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/d554ee6402eb9c40.webp"
        },
        {
          "id": "body_ultra",
          "labelZh": "超强肌肉",
          "labelEn": "Ultra Muscular",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/9b5dcc6cd9bc3179.webp"
        }
      ]
    },
    {
      "id": "proportions",
      "labelZh": "身材比例",
      "labelEn": "Proportions",
      "shortLabelZh": "比例",
      "shortLabelEn": "Ratio",
      "kind": "media",
      "max": 2,
      "options": [
        {
          "id": "pr_longlimbs",
          "labelZh": "四肢修长",
          "labelEn": "Long limbs",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/b85a6634d821878b.webp"
        },
        {
          "id": "pr_shortlegs",
          "labelZh": "短腿",
          "labelEn": "Short legs",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/f1d29e8d57ec21bc.webp"
        },
        {
          "id": "pr_shoulders",
          "labelZh": "宽肩",
          "labelEn": "Broad shoulders",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/c6b5a248e988f951.webp"
        },
        {
          "id": "pr_waist",
          "labelZh": "细腰",
          "labelEn": "Tiny waist",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/b9420e9fd490c09f.webp"
        },
        {
          "id": "pr_egg",
          "labelZh": "蛋形身材",
          "labelEn": "Egg body",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/948b32407e044c55.webp"
        },
        {
          "id": "pr_potbelly",
          "labelZh": "大肚腩",
          "labelEn": "Pot belly",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/f6459b4f9302a472.webp"
        }
      ]
    },
    {
      "id": "freak_head",
      "labelZh": "头型",
      "labelEn": "Head shape",
      "shortLabelZh": "头型",
      "shortLabelEn": "Head",
      "kind": "media",
      "max": 1,
      "options": [
        {
          "id": "head_oval",
          "labelZh": "标准",
          "labelEn": "Standard",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/505546460ac43905.webp"
        },
        {
          "id": "head_long",
          "labelZh": "长形",
          "labelEn": "Long",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/34fb72f292b91a38.webp"
        },
        {
          "id": "head_tiny",
          "labelZh": "小巧",
          "labelEn": "Tiny",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/907bb801cf98f819.webp"
        },
        {
          "id": "head_forehead",
          "labelZh": "高额头",
          "labelEn": "High forehead",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/71ac9208db5e4e9a.webp"
        },
        {
          "id": "head_ancient",
          "labelZh": "原始人",
          "labelEn": "Caveman",
          "visibleIn": [
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/d69d2f8a8ec2666c.webp"
        },
        {
          "id": "head_herojaw",
          "labelZh": "硬汉脸",
          "labelEn": "Gigachad",
          "visibleIn": [
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/f57a824cbaa8f3ac.webp"
        },
        {
          "id": "head_megachin",
          "labelZh": "超大下颌",
          "labelEn": "Mega jaw",
          "visibleIn": [
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/9bc7896956fcf18c.webp"
        },
        {
          "id": "head_round",
          "labelZh": "圆形",
          "labelEn": "Round",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/4655d5adebde7cb8.webp"
        },
        {
          "id": "head_square",
          "labelZh": "方形",
          "labelEn": "Square",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/35e36b9bec812bbc.webp"
        },
        {
          "id": "head_heart",
          "labelZh": "心形",
          "labelEn": "Heart",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/f693f92015560da9.webp"
        }
      ]
    },
    {
      "id": "freak_neck",
      "labelZh": "脖子",
      "labelEn": "Neck",
      "shortLabelZh": "脖子",
      "shortLabelEn": "Neck",
      "kind": "media",
      "max": 1,
      "options": [
        {
          "id": "neck_normal",
          "labelZh": "标准",
          "labelEn": "Standard",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/b31d9f7aa3df89ff.webp"
        },
        {
          "id": "neck_column",
          "labelZh": "柱形",
          "labelEn": "Column",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/21ea0bbfd1c4d81c.webp"
        },
        {
          "id": "neck_long",
          "labelZh": "长形",
          "labelEn": "Long",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/6860215b0918cd6d.webp"
        },
        {
          "id": "neck_short",
          "labelZh": "短形",
          "labelEn": "Short",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/cbe7a110206604a2.webp"
        }
      ]
    },
    {
      "id": "eye_shape",
      "labelZh": "眼形",
      "labelEn": "Eye shape",
      "shortLabelZh": "眼形",
      "shortLabelEn": "Eyes",
      "kind": "media",
      "max": 1,
      "options": [
        {
          "id": "es_almond",
          "labelZh": "杏仁眼",
          "labelEn": "Almond",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/8336c94e97d380e8.webp"
        },
        {
          "id": "es_round",
          "labelZh": "圆形",
          "labelEn": "Round",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/f6bb62cc7a3221f0.webp"
        },
        {
          "id": "es_monolid",
          "labelZh": "单眼皮",
          "labelEn": "Monolid",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/940b96ea8caa72ea.webp"
        },
        {
          "id": "es_close",
          "labelZh": "眼距近",
          "labelEn": "Close-set",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/f3721c44db092123.webp"
        },
        {
          "id": "es_wide",
          "labelZh": "眼距宽",
          "labelEn": "Wide-set",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/57fbd22db5fb6a94.webp"
        },
        {
          "id": "es_uneven",
          "labelZh": "不对称",
          "labelEn": "Uneven",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/996daf3e9ae612bd.webp"
        },
        {
          "id": "es_large",
          "labelZh": "大眼",
          "labelEn": "Large",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/5a7ca01892e7637b.webp"
        },
        {
          "id": "es_huge",
          "labelZh": "超大眼",
          "labelEn": "Huge",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/774d8f9296c400c3.webp"
        },
        {
          "id": "es_hooded",
          "labelZh": "覆叠眼睑",
          "labelEn": "Hooded",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/c5bc007cca6f7591.webp"
        },
        {
          "id": "es_upturned",
          "labelZh": "上挑眼",
          "labelEn": "Upturned",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/ab4ce07581eb22b8.webp"
        },
        {
          "id": "es_downturned",
          "labelZh": "下垂眼",
          "labelEn": "Downturned",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/936fb8a9f44cd6b1.webp"
        }
      ]
    },
    {
      "id": "eye_color",
      "labelZh": "瞳色",
      "labelEn": "Eye color",
      "shortLabelZh": "瞳色",
      "shortLabelEn": "Iris",
      "kind": "color",
      "max": 1,
      "options": [
        {
          "id": "eye_black",
          "labelZh": "黑色",
          "labelEn": "Black",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#191615"
        },
        {
          "id": "eye_brown",
          "labelZh": "棕色",
          "labelEn": "Brown",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#67432c"
        },
        {
          "id": "eye_hazel",
          "labelZh": "榛色",
          "labelEn": "Hazel",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#887546"
        },
        {
          "id": "eye_green",
          "labelZh": "绿色",
          "labelEn": "Green",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#648254"
        },
        {
          "id": "eye_blue",
          "labelZh": "蓝色",
          "labelEn": "Blue",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#5182a1"
        },
        {
          "id": "eye_ice_blue",
          "labelZh": "冰蓝色",
          "labelEn": "Ice blue",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#a5cbd6"
        },
        {
          "id": "eye_amber",
          "labelZh": "琥珀色",
          "labelEn": "Amber",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#bd8c45"
        },
        {
          "id": "eye_grey",
          "labelZh": "灰色",
          "labelEn": "Grey",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "swatch": "#939b9d"
        }
      ]
    },
    {
      "id": "freak_face",
      "labelZh": "五官细节",
      "labelEn": "Features",
      "shortLabelZh": "五官",
      "shortLabelEn": "Face",
      "kind": "media",
      "max": 4,
      "options": [
        {
          "id": "fn_freckles",
          "labelZh": "雀斑",
          "labelEn": "Freckles",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/da5eb627b950d543.webp"
        },
        {
          "id": "fn_dimples",
          "labelZh": "酒窝",
          "labelEn": "Dimples",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/7ab77c56f377533c.webp"
        },
        {
          "id": "fn_eyebags",
          "labelZh": "明显眼袋",
          "labelEn": "Heavy eye bags",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/08d9a3afa41dabc0.webp"
        },
        {
          "id": "ff_marks_12",
          "labelZh": "红润脸颊",
          "labelEn": "Blush",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/8c249650ab39ad02.webp"
        },
        {
          "id": "fn_cheekbones",
          "labelZh": "高颧骨",
          "labelEn": "High cheekbones",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/09e0090c2ecb469c.webp"
        },
        {
          "id": "fn_fulllips",
          "labelZh": "丰满嘴唇",
          "labelEn": "Full lips",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/b9083b5e575a6daf.webp"
        },
        {
          "id": "fn_thickbrows",
          "labelZh": "浓眉",
          "labelEn": "Thick brows",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/3a6be101a2a5d576.webp"
        },
        {
          "id": "fn_mole",
          "labelZh": "美人痣",
          "labelEn": "Beauty mark",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/dce8f132eba06684.webp"
        },
        {
          "id": "ff_nose_0",
          "labelZh": "蒜头鼻",
          "labelEn": "Potato nose",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/f1827ea71e208e49.webp"
        },
        {
          "id": "ff_nose_1",
          "labelZh": "小圆鼻",
          "labelEn": "Button nose",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/fe4825ae6c9ce4af.webp"
        },
        {
          "id": "ff_nose_2",
          "labelZh": "尖长鼻",
          "labelEn": "Long pointy nose",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/20307a49cf0ace61.webp"
        },
        {
          "id": "fn_tinynose",
          "labelZh": "小鼻子",
          "labelEn": "Tiny nose",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/7895356e2a75ce3b.webp"
        },
        {
          "id": "ff_lips_3",
          "labelZh": "嘟嘟唇",
          "labelEn": "Pouty lips",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/14a7789b25c3c39c.webp"
        },
        {
          "id": "ff_lips_4",
          "labelZh": "小巧抿嘴",
          "labelEn": "Tiny pursed mouth",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/b64e7c0512cef429.webp"
        },
        {
          "id": "fn_widemouth",
          "labelZh": "宽嘴",
          "labelEn": "Wide mouth",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/eab5771e4ed0ca18.webp"
        },
        {
          "id": "ff_brows_5",
          "labelZh": "连心眉",
          "labelEn": "Unibrow",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/eaa21fcc939b833b.webp"
        },
        {
          "id": "ff_brows_6",
          "labelZh": "细挑眉",
          "labelEn": "Thin high brows",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/019b5792a36c8a37.webp"
        },
        {
          "id": "ff_brows_7",
          "labelZh": "刷状浓眉",
          "labelEn": "Brush brows",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/8dba476c0cfcaa66.webp"
        },
        {
          "id": "ff_ears_8",
          "labelZh": "招风耳",
          "labelEn": "Jug ears",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/a05bddf2f588752a.webp"
        },
        {
          "id": "ff_ears_9",
          "labelZh": "不对称耳朵",
          "labelEn": "Uneven ears",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/e34eb5c34755f89d.webp"
        },
        {
          "id": "ff_teeth_10",
          "labelZh": "牙缝",
          "labelEn": "Gap teeth",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/24571dbbce2cf3b7.webp"
        },
        {
          "id": "ff_teeth_11",
          "labelZh": "龅牙",
          "labelEn": "Buck teeth",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/8e3912195107d275.webp"
        },
        {
          "id": "fn_pointychin",
          "labelZh": "尖下巴",
          "labelEn": "Pointy chin",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/cda5c2e8ee3dc90e.webp"
        },
        {
          "id": "ff_chin_13",
          "labelZh": "后缩下巴",
          "labelEn": "Weak chin",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/58969ffa2569c142.webp"
        },
        {
          "id": "ff_forehead_14",
          "labelZh": "大额头",
          "labelEn": "Big forehead",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/5026bbfdfd2ab4e3.webp"
        }
      ]
    },
    {
      "id": "facial_hair",
      "labelZh": "胡须",
      "labelEn": "Facial hair",
      "shortLabelZh": "胡须",
      "shortLabelEn": "Beard",
      "kind": "media",
      "max": 1,
      "options": [
        {
          "id": "fh_none",
          "labelZh": "无胡须",
          "labelEn": "Clean-shaven",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/a4a8df937684e941.webp"
        },
        {
          "id": "fh_stubble",
          "labelZh": "胡茬",
          "labelEn": "Stubble",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/54a17bebcfa6a0ab.webp"
        },
        {
          "id": "fh_beard",
          "labelZh": "络腮胡",
          "labelEn": "Full beard",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/a6d4e47ceee81a21.webp"
        },
        {
          "id": "fh_goatee",
          "labelZh": "山羊胡",
          "labelEn": "Goatee",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/4bf58de407bed659.webp"
        },
        {
          "id": "fh_moustache",
          "labelZh": "八字胡",
          "labelEn": "Moustache",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/7286bd78e33a831a.webp"
        },
        {
          "id": "fh_pencil",
          "labelZh": "细线胡",
          "labelEn": "Pencil moustache",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/5233812fabfd844b.webp"
        },
        {
          "id": "fh_pushbroom",
          "labelZh": "刷状胡须",
          "labelEn": "Push-broom moustache",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/bc5e7ef721dbd52a.webp"
        },
        {
          "id": "fh_braid",
          "labelZh": "编辫胡须",
          "labelEn": "Braided beard",
          "visibleIn": [
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/db440ab2dd204e79.webp"
        }
      ]
    },
    {
      "id": "hair",
      "labelZh": "发型",
      "labelEn": "Hairstyle",
      "shortLabelZh": "发型",
      "shortLabelEn": "Hair",
      "kind": "media",
      "max": 1,
      "options": [
        {
          "id": "hs_lampshade",
          "labelZh": "灯罩波波头",
          "labelEn": "Lampshade bob",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/90035c5aeb6c6996.webp"
        },
        {
          "id": "hair_bald",
          "labelZh": "光头",
          "labelEn": "Bald",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/079f5872ee00e1a0.webp"
        },
        {
          "id": "hair_buzz",
          "labelZh": "寸头",
          "labelEn": "Buzz cut",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/37065f545c90d8a5.webp"
        },
        {
          "id": "hair_bowl",
          "labelZh": "锅盖头",
          "labelEn": "Bowl cut",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/34e7da8192535738.webp"
        },
        {
          "id": "hair_mullet",
          "labelZh": "鲻鱼头",
          "labelEn": "Mullet",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/e2e710ef193bfb39.webp"
        },
        {
          "id": "hair_braids",
          "labelZh": "辫子",
          "labelEn": "Braids",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/567bf644b19fc741.webp"
        },
        {
          "id": "hair_pigtails",
          "labelZh": "双马尾",
          "labelEn": "Pigtails",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/676c6bbb8cc9861e.webp"
        },
        {
          "id": "hair_afro",
          "labelZh": "爆炸头",
          "labelEn": "Afro",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/7516e50f3513a108.webp"
        },
        {
          "id": "hair_punk",
          "labelZh": "莫霍克头",
          "labelEn": "Mohawk",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/51218e3118f56f91.webp"
        },
        {
          "id": "hs_pompadour",
          "labelZh": "蓬松波浪",
          "labelEn": "Volume waves",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/a353499f086d853a.webp"
        },
        {
          "id": "hs_beehive",
          "labelZh": "蜂窝盘发",
          "labelEn": "Beehive",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/dde0c0bd39887108.webp"
        },
        {
          "id": "hs_dome",
          "labelZh": "烫卷",
          "labelEn": "Perm",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/ed27b103dec024d7.webp"
        },
        {
          "id": "hair_long",
          "labelZh": "长发",
          "labelEn": "Long hair",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/a3e745dbb859375e.webp"
        },
        {
          "id": "hair_short",
          "labelZh": "短发",
          "labelEn": "Short hair",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/d2068b388c72a384.webp"
        },
        {
          "id": "hs_horns",
          "labelZh": "角状发髻",
          "labelEn": "Hair horns",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/09545c9c638a12cf.webp"
        },
        {
          "id": "hs_softserve",
          "labelZh": "冰淇淋卷发",
          "labelEn": "Soft-serve swirl",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/2808e8c18a128324.webp"
        },
        {
          "id": "hs_sphere",
          "labelZh": "球形卷发",
          "labelEn": "Curl sphere",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/734c73f074d54751.webp"
        },
        {
          "id": "hs_mouse",
          "labelZh": "鼠耳发团",
          "labelEn": "Mouse-ear puffs",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/2fcb29c7f1665bef.webp"
        },
        {
          "id": "hs_wings",
          "labelZh": "翅膀发型",
          "labelEn": "Hair wings",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/b21faed2e8e0823e.webp"
        },
        {
          "id": "hs_hedgehog",
          "labelZh": "刺猬尖发",
          "labelEn": "Hedgehog spikes",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/4d1d09dba0b96c5e.webp"
        },
        {
          "id": "hs_tufts",
          "labelZh": "秃顶侧发",
          "labelEn": "Bald + side tufts",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/b5680931f5f6c8a2.webp"
        },
        {
          "id": "hs_stairs",
          "labelZh": "阶梯发型",
          "labelEn": "Stair steps",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/6d3281e957d46246.webp"
        },
        {
          "id": "hs_shelf",
          "labelZh": "平层波波头",
          "labelEn": "Shelf bob",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/d0e6d59542604a26.webp"
        },
        {
          "id": "hs_corkscrews",
          "labelZh": "双螺旋卷",
          "labelEn": "Twin corkscrews",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/eed31730895ed160.webp"
        },
        {
          "id": "hs_sidecoil",
          "labelZh": "侧边盘卷",
          "labelEn": "Side coil",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/e4ba9b1527a2266f.webp"
        },
        {
          "id": "hs_mushroom",
          "labelZh": "蘑菇头",
          "labelEn": "Mushroom bowl",
          "visibleIn": [
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/7f05f36956e5d22d.webp"
        }
      ]
    },
    {
      "id": "hair_colour",
      "labelZh": "发色",
      "labelEn": "Hair Color",
      "shortLabelZh": "发色",
      "shortLabelEn": "Color",
      "kind": "color",
      "max": 1,
      "options": [
        {
          "id": "hc_black",
          "labelZh": "乌黑",
          "labelEn": "Jet black",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#151515"
        },
        {
          "id": "hc_darkbrown",
          "labelZh": "深棕色",
          "labelEn": "Dark brown",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#39281f"
        },
        {
          "id": "hc_chestnut",
          "labelZh": "栗色",
          "labelEn": "Chestnut",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#794a33"
        },
        {
          "id": "hc_ginger",
          "labelZh": "姜红色",
          "labelEn": "Ginger",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#b56131"
        },
        {
          "id": "hc_red",
          "labelZh": "红色",
          "labelEn": "Red",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#b43636"
        },
        {
          "id": "hc_blonde",
          "labelZh": "金发",
          "labelEn": "Blonde",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#d9b774"
        },
        {
          "id": "hc_platinum",
          "labelZh": "铂金色",
          "labelEn": "Platinum",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#e4d9bc"
        },
        {
          "id": "hc_grey",
          "labelZh": "灰色",
          "labelEn": "Grey",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#8c8c8c"
        },
        {
          "id": "hc_white",
          "labelZh": "白色",
          "labelEn": "White",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#eee9dd"
        },
        {
          "id": "hc_pink",
          "labelZh": "浅粉色",
          "labelEn": "Pastel pink",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#dd9ab7"
        },
        {
          "id": "hc_lilac",
          "labelZh": "丁香紫",
          "labelEn": "Lilac",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#b0a0ce"
        },
        {
          "id": "hc_blue",
          "labelZh": "蓝色",
          "labelEn": "Blue",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#4080bb"
        },
        {
          "id": "hc_green",
          "labelZh": "绿色",
          "labelEn": "Green",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#548060"
        },
        {
          "id": "hc_chocolate",
          "labelZh": "巧克力棕",
          "labelEn": "Chocolate brown",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#684A3B"
        },
        {
          "id": "hc_lightbrown",
          "labelZh": "浅棕色",
          "labelEn": "Light brown",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#96745C"
        },
        {
          "id": "hc_caramel",
          "labelZh": "焦糖棕",
          "labelEn": "Caramel brown",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#A66C3D"
        },
        {
          "id": "hc_ashbrown",
          "labelZh": "亚麻棕",
          "labelEn": "Ash brown",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#85776B"
        },
        {
          "id": "hc_beigeblonde",
          "labelZh": "米金色",
          "labelEn": "Beige blonde",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#C8B18A"
        },
        {
          "id": "hc_rosegold",
          "labelZh": "玫瑰金",
          "labelEn": "Rose gold",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#C28D84"
        },
        {
          "id": "hc_copper",
          "labelZh": "铜色",
          "labelEn": "Copper",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#B87348"
        },
        {
          "id": "hc_burgundy",
          "labelZh": "酒红色",
          "labelEn": "Burgundy",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#713747"
        },
        {
          "id": "hc_silver",
          "labelZh": "银色",
          "labelEn": "Silver",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#BCC1C8"
        },
        {
          "id": "hc_smokegrey",
          "labelZh": "烟灰色",
          "labelEn": "Smoky grey",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#5B626B"
        },
        {
          "id": "hc_rosepink",
          "labelZh": "玫粉色",
          "labelEn": "Rose pink",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#C65788"
        },
        {
          "id": "hc_deeppurple",
          "labelZh": "深紫色",
          "labelEn": "Deep purple",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#68468A"
        },
        {
          "id": "hc_midnightblue",
          "labelZh": "午夜蓝",
          "labelEn": "Midnight blue",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#263C60"
        },
        {
          "id": "hc_teal",
          "labelZh": "青绿色",
          "labelEn": "Teal",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#3F8485"
        },
        {
          "id": "hc_mintgreen",
          "labelZh": "薄荷绿",
          "labelEn": "Mint green",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "swatch": "#9BBCAF"
        }
      ]
    },
    {
      "id": "distinctive",
      "labelZh": "标志特征",
      "labelEn": "Distinctive features",
      "shortLabelZh": "标志",
      "shortLabelEn": "Marks",
      "kind": "media",
      "max": 2,
      "options": [
        {
          "id": "df_hetero",
          "labelZh": "异色瞳",
          "labelEn": "Odd eyes",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/6d3f76f9c2ffb850.webp"
        },
        {
          "id": "df_facetattoo",
          "labelZh": "面部纹身",
          "labelEn": "Face tattoo",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/d39876b1a812c662.webp"
        },
        {
          "id": "df_septum",
          "labelZh": "穿孔饰品",
          "labelEn": "Piercing",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/4e828f50c57da413.webp"
        },
        {
          "id": "df_ears",
          "labelZh": "多重耳饰",
          "labelEn": "Stacked ear piercings",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/7bef8a0ec4ec7ebc.webp"
        },
        {
          "id": "df_slits",
          "labelZh": "断眉",
          "labelEn": "Brow slits",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/c32be07ca079c0c7.webp"
        },
        {
          "id": "df_bleached",
          "labelZh": "漂白眉",
          "labelEn": "Bleached",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/c07f73ada386e886.webp"
        },
        {
          "id": "df_nobrows",
          "labelZh": "无眉",
          "labelEn": "No brows",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/95a51b649630f21f.webp"
        },
        {
          "id": "df_grill",
          "labelZh": "金牙饰",
          "labelEn": "Gold grill",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/289f7c382dc463a7.webp"
        },
        {
          "id": "df_braces",
          "labelZh": "牙套",
          "labelEn": "Braces",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/398ba1127a1b47ae.webp"
        },
        {
          "id": "df_scar",
          "labelZh": "眉部疤痕",
          "labelEn": "Brow scar",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/3ea43c3c1b440d11.webp"
        },
        {
          "id": "df_gems",
          "labelZh": "面部珠饰",
          "labelEn": "Face gems",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/bfdcb8b87228362b.webp"
        },
        {
          "id": "df_elf",
          "labelZh": "精灵耳",
          "labelEn": "Elf ears",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/b20440445fb4e8fd.webp"
        },
        {
          "id": "df_lashes",
          "labelZh": "浓密睫毛",
          "labelEn": "Big lashes",
          "visibleIn": [
            "normal",
            "freak",
            "total"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/2215f296cfb7c101.webp"
        },
        {
          "id": "df_bandage",
          "labelZh": "鼻贴",
          "labelEn": "Nose tape",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/d3a9ceac708380f9.webp"
        }
      ]
    },
    {
      "id": "aesthetic",
      "labelZh": "穿搭风格",
      "labelEn": "Style",
      "shortLabelZh": "穿搭",
      "shortLabelEn": "Style",
      "kind": "media",
      "max": 1,
      "options": [
        {
          "id": "retro",
          "labelZh": "复古",
          "labelEn": "Retro",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/1273e9a85904a2e7.webp"
        },
        {
          "id": "sporty",
          "labelZh": "运动风",
          "labelEn": "Sporty",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/043be8534cd61421.webp"
        },
        {
          "id": "y2k",
          "labelZh": "千禧风",
          "labelEn": "Y2K",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/4d6c0469b3fb1631.webp"
        },
        {
          "id": "theatrical",
          "labelZh": "戏剧风",
          "labelEn": "Theatre",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/38a917f0cda65fe4.webp"
        },
        {
          "id": "goth",
          "labelZh": "哥特风",
          "labelEn": "Goth",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/761dff95aca20c86.webp"
        },
        {
          "id": "suits",
          "labelZh": "西装",
          "labelEn": "Suits",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/a6c619d9f839efb4.webp"
        },
        {
          "id": "streetstyle",
          "labelZh": "街头风",
          "labelEn": "Streetstyle",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/9f6b2216bf006632.webp"
        },
        {
          "id": "casual",
          "labelZh": "休闲",
          "labelEn": "Casual",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/40c29901b067e286.webp"
        }
      ]
    },
    {
      "id": "accessory",
      "labelZh": "配饰",
      "labelEn": "Accessories",
      "shortLabelZh": "配饰",
      "shortLabelEn": "Extras",
      "kind": "media",
      "max": 3,
      "options": [
        {
          "id": "acc_none",
          "labelZh": "无",
          "labelEn": "None",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/1ce0dbd500101243.webp"
        },
        {
          "id": "acc_glasses",
          "labelZh": "眼镜",
          "labelEn": "Glasses",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/544390f109b8405d.webp"
        },
        {
          "id": "acc_headphones",
          "labelZh": "耳机",
          "labelEn": "Headphones",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/9cec8e40c9fe7f8d.webp"
        },
        {
          "id": "acc_jewelry",
          "labelZh": "首饰",
          "labelEn": "Jewelry",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/9112b7820d23f83c.webp"
        },
        {
          "id": "acc_hat",
          "labelZh": "帽子",
          "labelEn": "Hat",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/00b6c8cae7345a67.webp"
        },
        {
          "id": "acc_bag",
          "labelZh": "包袋",
          "labelEn": "Bag",
          "visibleIn": [
            "normal",
            "freak",
            "total",
            "cats",
            "dogs"
          ],
          "imageUrl": "https://files.omnimux.ai/influencer/options/b3b5b88313910287.webp"
        }
      ]
    },
    {
      "id": "animal_breed",
      "labelZh": "品种",
      "labelEn": "Breed",
      "shortLabelZh": "品种",
      "shortLabelEn": "Breed",
      "kind": "text",
      "max": 1,
      "options": [
        {
          "id": "cat_generic",
          "labelZh": "通用猫",
          "labelEn": "Generic cat",
          "visibleIn": [
            "cats"
          ]
        },
        {
          "id": "cat_british_shorthair",
          "labelZh": "英国短毛猫",
          "labelEn": "British shorthair",
          "visibleIn": [
            "cats"
          ]
        },
        {
          "id": "cat_maine_coon",
          "labelZh": "缅因猫",
          "labelEn": "Maine coon",
          "visibleIn": [
            "cats"
          ]
        },
        {
          "id": "cat_siamese",
          "labelZh": "暹罗猫",
          "labelEn": "Siamese",
          "visibleIn": [
            "cats"
          ]
        },
        {
          "id": "cat_persian",
          "labelZh": "波斯猫",
          "labelEn": "Persian",
          "visibleIn": [
            "cats"
          ]
        },
        {
          "id": "dog_generic",
          "labelZh": "通用狗",
          "labelEn": "Generic dog",
          "visibleIn": [
            "dogs"
          ]
        },
        {
          "id": "dog_corgi",
          "labelZh": "柯基",
          "labelEn": "Corgi",
          "visibleIn": [
            "dogs"
          ]
        },
        {
          "id": "dog_pug",
          "labelZh": "巴哥",
          "labelEn": "Pug",
          "visibleIn": [
            "dogs"
          ]
        },
        {
          "id": "dog_poodle",
          "labelZh": "贵宾犬",
          "labelEn": "Poodle",
          "visibleIn": [
            "dogs"
          ]
        },
        {
          "id": "dog_dachshund",
          "labelZh": "腊肠犬",
          "labelEn": "Dachshund",
          "visibleIn": [
            "dogs"
          ]
        },
        {
          "id": "dog_shepherd",
          "labelZh": "牧羊犬",
          "labelEn": "Shepherd",
          "visibleIn": [
            "dogs"
          ]
        }
      ]
    },
    {
      "id": "coat_color",
      "labelZh": "毛色",
      "labelEn": "Coat color",
      "shortLabelZh": "毛色",
      "shortLabelEn": "Coat",
      "kind": "color",
      "max": 1,
      "options": [
        {
          "id": "coat_natural",
          "labelZh": "自然",
          "labelEn": "Natural",
          "visibleIn": [
            "cats",
            "dogs"
          ]
        },
        {
          "id": "coat_black",
          "labelZh": "黑色",
          "labelEn": "Black",
          "visibleIn": [
            "cats",
            "dogs"
          ],
          "swatch": "#252525"
        },
        {
          "id": "coat_white",
          "labelZh": "白色",
          "labelEn": "White",
          "visibleIn": [
            "cats",
            "dogs"
          ],
          "swatch": "#F4F1EA"
        },
        {
          "id": "coat_grey",
          "labelZh": "灰色",
          "labelEn": "Grey",
          "visibleIn": [
            "cats",
            "dogs"
          ],
          "swatch": "#929292"
        },
        {
          "id": "coat_brown",
          "labelZh": "棕色",
          "labelEn": "Brown",
          "visibleIn": [
            "cats",
            "dogs"
          ],
          "swatch": "#805438"
        },
        {
          "id": "coat_orange",
          "labelZh": "橘色",
          "labelEn": "Orange",
          "visibleIn": [
            "cats",
            "dogs"
          ],
          "swatch": "#C78643"
        },
        {
          "id": "coat_cream",
          "labelZh": "奶油色",
          "labelEn": "Cream",
          "visibleIn": [
            "cats",
            "dogs"
          ],
          "swatch": "#E8D6AE"
        }
      ]
    },
    {
      "id": "coat_pattern",
      "labelZh": "毛发花纹",
      "labelEn": "Coat pattern",
      "shortLabelZh": "花纹",
      "shortLabelEn": "Pattern",
      "kind": "text",
      "max": 1,
      "options": [
        {
          "id": "pattern_natural",
          "labelZh": "自然",
          "labelEn": "Natural",
          "visibleIn": [
            "cats",
            "dogs"
          ]
        },
        {
          "id": "pattern_solid",
          "labelZh": "纯色",
          "labelEn": "Solid",
          "visibleIn": [
            "cats",
            "dogs"
          ]
        },
        {
          "id": "pattern_bicolor",
          "labelZh": "双色",
          "labelEn": "Bicolor",
          "visibleIn": [
            "cats",
            "dogs"
          ]
        },
        {
          "id": "pattern_tabby",
          "labelZh": "虎斑",
          "labelEn": "Tabby",
          "visibleIn": [
            "cats"
          ]
        }
      ]
    }
  ]
};

const FALLBACK_TIER_BY_ID = new Map(
  FALLBACK_CHARACTER_DESIGN_TAXONOMY.tiers.map((tier) => [tier.id, tier]),
);
const FALLBACK_CATEGORY_BY_ID = new Map(
  FALLBACK_CHARACTER_DESIGN_TAXONOMY.categories.map((cat) => [cat.id, cat]),
);
const FALLBACK_OPTION_BY_KEY = new Map(
  FALLBACK_CHARACTER_DESIGN_TAXONOMY.categories.flatMap((cat) =>
    cat.options.map((opt) => [`${cat.id}:${opt.id}`, opt] as const),
  ),
);

function normalizeApiOrigin(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_CHARACTER_API_BASE_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin.replace(/\/+$/, '');
    }
  } catch {
    // Fall back to default API origin.
  }
  return DEFAULT_CHARACTER_API_BASE_URL;
}

/**
 * Resolves character-design option thumbnails across regional media CDNs and relative API paths.
 */
export function normalizeCharacterMediaUrl(
  rawUrl: string,
  opts: CharacterDesignUrlOptions = {},
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    return `${normalizeApiOrigin(opts.apiBaseUrl)}${trimmed}`;
  }
  return rewriteLegacyMediaUrl(trimmed, opts.mediaBaseUrl ?? DEFAULT_MEDIA_BASE_URL);
}

/** Returns the default studio overview sheet URL resolved against the active API origin. */
export function getCharacterDesignOverviewPreviewUrl(apiBaseUrl?: string): string {
  return `${normalizeApiOrigin(apiBaseUrl)}${CHARACTER_OVERVIEW_PREVIEW_PATH}`;
}

const CHARACTER_OPTION_ASSET_RE = /\/influencer\/options\/([a-f0-9]+)\.webp$/i;
const CHARACTER_CAT_TIER_RE = /\/influencer-character-types\/cat\.webp$/i;
const CHARACTER_DOG_TIER_RE = /\/influencer-character-types\/dog\.webp$/i;
const CHARACTER_OVERVIEW_RE = /\/images\/influencer\/character-design-preview\.webp$/i;

/**
 * Extracts the bundled local asset key for a known character-design image URL or relative path.
 * Returns null for unrecognized URLs so future server-added options fall back cleanly to remote loading.
 */
export function extractCharacterDesignBundledKey(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  let pathname = trimmed;
  try {
    pathname = new URL(trimmed, DEFAULT_CHARACTER_API_BASE_URL).pathname;
  } catch {
    pathname = trimmed.split(/[?#]/, 1)[0] ?? trimmed;
  }
  const optMatch = CHARACTER_OPTION_ASSET_RE.exec(pathname);
  if (optMatch) return optMatch[1].toLowerCase();
  if (CHARACTER_CAT_TIER_RE.test(pathname)) return 'tier_cat';
  if (CHARACTER_DOG_TIER_RE.test(pathname)) return 'tier_dog';
  if (CHARACTER_OVERVIEW_RE.test(pathname)) return 'overview_preview';
  return null;
}

/** Returns a copy of a taxonomy with every tier and option thumbnail URL normalized. */
export function normalizeCharacterTaxonomyUrls(
  taxonomy: CharacterDesignTaxonomy,
  opts: CharacterDesignUrlOptions = {},
): CharacterDesignTaxonomy {
  return {
    ...taxonomy,
    tiers: taxonomy.tiers.map((tier) => ({
      ...tier,
      imageUrl: normalizeCharacterMediaUrl(tier.imageUrl, opts),
    })),
    categories: taxonomy.categories.map((cat) => ({
      ...cat,
      options: cat.options.map((opt) =>
        opt.imageUrl
          ? { ...opt, imageUrl: normalizeCharacterMediaUrl(opt.imageUrl, opts) }
          : opt,
      ),
    })),
  };
}

function isCharacterTier(val: unknown): val is CharacterTier {
  return typeof val === 'string' && VALID_CHARACTER_TIERS.has(val as CharacterTier);
}

/**
 * Parses GET /api/influencer/taxonomy payloads while preserving localized labels and normalizing URLs.
 * Falls back cleanly to FALLBACK_CHARACTER_DESIGN_TAXONOMY when payloads are missing or malformed.
 */
export function parseGatewayCharacterTaxonomy(
  rawPayload: unknown,
  opts: CharacterDesignUrlOptions = {},
): CharacterDesignTaxonomy {
  const envelope =
    rawPayload && typeof rawPayload === 'object'
      ? ((rawPayload as Record<string, unknown>).data ?? rawPayload)
      : null;

  if (!envelope || typeof envelope !== 'object') {
    return normalizeCharacterTaxonomyUrls(FALLBACK_CHARACTER_DESIGN_TAXONOMY, opts);
  }

  const record = envelope as Record<string, unknown>;
  const rawCategories = Array.isArray(record.categories) ? record.categories : [];
  if (rawCategories.length === 0) {
    return normalizeCharacterTaxonomyUrls(FALLBACK_CHARACTER_DESIGN_TAXONOMY, opts);
  }

  const tierGroup =
    record.tier_group && typeof record.tier_group === 'object'
      ? (record.tier_group as Record<string, unknown>)
      : null;
  const rawTiers = tierGroup && Array.isArray(tierGroup.options) ? tierGroup.options : [];
  const parsedTiers: CharacterDesignTierOption[] = [];
  for (const item of rawTiers) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Record<string, unknown>;
    if (!isCharacterTier(t.id)) continue;
    const fb = FALLBACK_TIER_BY_ID.get(t.id);
    const rawImg =
      typeof t.imageUrl === 'string'
        ? t.imageUrl
        : typeof t.image_url === 'string'
          ? t.image_url
          : fb?.imageUrl ?? '';
    parsedTiers.push({
      id: t.id,
      labelZh: fb?.labelZh ?? (typeof t.label_en === 'string' ? t.label_en : t.id),
      labelEn: typeof t.label_en === 'string' && t.label_en.trim() ? t.label_en.trim() : fb?.labelEn ?? t.id,
      imageUrl: normalizeCharacterMediaUrl(rawImg, opts),
    });
  }

  const parsedCategories: CharacterDesignCategory[] = [];
  for (const item of rawCategories) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const catId = typeof c.id === 'string' ? c.id.trim() : '';
    if (!catId) continue;
    const fbCat = FALLBACK_CATEGORY_BY_ID.get(catId);
    const rawOpts = Array.isArray(c.options) ? c.options : [];
    const options: CharacterDesignOption[] = [];

    for (const rawOpt of rawOpts) {
      if (!rawOpt || typeof rawOpt !== 'object') continue;
      const o = rawOpt as Record<string, unknown>;
      const optId = typeof o.id === 'string' ? o.id.trim() : '';
      if (!optId) continue;
      const fbOpt = FALLBACK_OPTION_BY_KEY.get(`${catId}:${optId}`);
      const visibleRaw = Array.isArray(o.visibleIn)
        ? o.visibleIn
        : Array.isArray(o.visible_in)
          ? o.visible_in
          : fbOpt?.visibleIn ?? [];
      const visibleIn = visibleRaw.filter(isCharacterTier);
      if (visibleIn.length === 0) continue;

      const labelEn =
        typeof o.label_en === 'string' && o.label_en.trim()
          ? o.label_en.trim()
          : typeof o.label === 'string' && o.label.trim()
            ? o.label.trim()
            : fbOpt?.labelEn ?? optId;
      const swatch =
        typeof o.swatch === 'string' && o.swatch.trim()
          ? o.swatch.trim()
          : fbOpt?.swatch;
      const rawImg =
        typeof o.imageUrl === 'string'
          ? o.imageUrl
          : typeof o.image_url === 'string'
            ? o.image_url
            : fbOpt?.imageUrl;

      options.push({
        id: optId,
        labelZh: fbOpt?.labelZh ?? labelEn,
        labelEn,
        visibleIn,
        ...(swatch ? { swatch } : {}),
        ...(rawImg ? { imageUrl: normalizeCharacterMediaUrl(rawImg, opts) } : {}),
      });
    }

    if (options.length === 0) continue;
    const rawKind = typeof c.kind === 'string' ? c.kind : fbCat?.kind ?? 'text';
    const kind: 'media' | 'color' | 'text' =
      rawKind === 'media' || rawKind === 'color' || rawKind === 'text' ? rawKind : 'text';
    const rawMax = typeof c.max === 'number' && Number.isFinite(c.max) && c.max >= 1 ? Math.floor(c.max) : fbCat?.max ?? 1;
    const labelEn =
      typeof c.label_en === 'string' && c.label_en.trim() ? c.label_en.trim() : fbCat?.labelEn ?? catId;

    parsedCategories.push({
      id: catId,
      labelZh: fbCat?.labelZh ?? labelEn,
      labelEn,
      shortLabelZh: fbCat?.shortLabelZh ?? fbCat?.labelZh ?? labelEn,
      shortLabelEn: fbCat?.shortLabelEn ?? labelEn,
      kind,
      max: rawMax,
      options,
    });
  }

  if (parsedCategories.length === 0) {
    return normalizeCharacterTaxonomyUrls(FALLBACK_CHARACTER_DESIGN_TAXONOMY, opts);
  }

  const rawPriority = Array.isArray(record.category_priority)
    ? record.category_priority.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    : FALLBACK_CHARACTER_DESIGN_TAXONOMY.categoryPriority;

  return {
    version: typeof record.version === 'number' && Number.isFinite(record.version) ? record.version : 1,
    tiers: parsedTiers.length > 0
      ? parsedTiers
      : normalizeCharacterTaxonomyUrls(FALLBACK_CHARACTER_DESIGN_TAXONOMY, opts).tiers,
    categoryPriority: rawPriority.length > 0 ? rawPriority : FALLBACK_CHARACTER_DESIGN_TAXONOMY.categoryPriority,
    categories: parsedCategories,
  };
}

export function isCharacterAnimalTier(tier: CharacterTier): boolean {
  return tier === 'cats' || tier === 'dogs';
}

/**
 * Pin the visible facial or animal traits, then preserve catalog priority for the remaining controls.
 */
export function getOrderedCategoriesForCharacterTier(
  tier: CharacterTier,
  taxonomy: CharacterDesignTaxonomy = FALLBACK_CHARACTER_DESIGN_TAXONOMY,
): CharacterDesignCategory[] {
  const byId = new Map(taxonomy.categories.map((cat) => [cat.id, cat]));
  const orderedIds: string[] = [];
  const seen = new Set<string>();

  const pushId = (id: string) => {
    if (seen.has(id) || !byId.has(id)) return;
    seen.add(id);
    orderedIds.push(id);
  };

  const prefix = isCharacterAnimalTier(tier) ? ANIMAL_PRIORITY_PREFIX : FACE_PRIORITY_PREFIX;
  for (const id of prefix) pushId(id);
  for (const id of taxonomy.categoryPriority) pushId(id);
  for (const cat of taxonomy.categories) pushId(cat.id);

  const result: CharacterDesignCategory[] = [];
  for (const id of orderedIds) {
    const cat = byId.get(id);
    if (!cat) continue;
    const options = cat.options.filter((opt) => opt.visibleIn.includes(tier));
    if (options.length > 0) {
      result.push({ ...cat, options });
    }
  }
  return result;
}

export function getCharacterTierLabel(tier: CharacterDesignTierOption, locale: AppLocale): string {
  return locale === 'en' ? tier.labelEn : tier.labelZh;
}

export function getCharacterCategoryLabel(
  cat: Pick<CharacterDesignCategory, 'labelZh' | 'labelEn'>,
  locale: AppLocale,
): string {
  return locale === 'en' ? cat.labelEn : cat.labelZh;
}

export function getCharacterCategoryShortLabel(
  cat: Pick<CharacterDesignCategory, 'shortLabelZh' | 'shortLabelEn'>,
  locale: AppLocale,
): string {
  return locale === 'en' ? cat.shortLabelEn : cat.shortLabelZh;
}

export function getCharacterOptionLabel(
  opt: Pick<CharacterDesignOption, 'labelZh' | 'labelEn'>,
  locale: AppLocale,
): string {
  return locale === 'en' ? opt.labelEn : opt.labelZh;
}

export function getCharacterPresetName(
  preset: Pick<CharacterDesignPreset, 'nameZh' | 'nameEn'>,
  locale: AppLocale,
): string {
  return locale === 'en' ? preset.nameEn : preset.nameZh;
}

export const CHARACTER_DESIGN_PRESETS: readonly CharacterDesignPreset[] = [
  {
    id: 'preset-east-asian-lead',
    nameZh: '清冷东亚女主',
    nameEn: 'East Asian Lead',
    tier: 'normal',
    previewAssetKey: 'starmiroModelBase',
    selection: {
      gender: ['female'],
      ethnicity_origin_base: ['east_asian'],
      age: ['adult'],
      skin_tone: ['st_porcelain'],
      body_type: ['body_slim'],
      hair: ['hair_long'],
      hair_colour: ['hc_black'],
      eye_shape: ['es_almond'],
      eye_color: ['eye_brown'],
      aesthetic: ['casual'],
      accessory: ['acc_jewelry'],
    },
  },
  {
    id: 'preset-french-retro',
    nameZh: '法式复古博主',
    nameEn: 'French Retro',
    tier: 'normal',
    previewAssetKey: 'starmiroCafeFilm',
    selection: {
      gender: ['female'],
      ethnicity_origin_base: ['european'],
      age: ['adult'],
      skin_tone: ['st_fair'],
      body_type: ['body_slim'],
      hair: ['hair_long'],
      hair_colour: ['hc_chestnut'],
      aesthetic: ['retro'],
      accessory: ['acc_glasses'],
    },
  },
  {
    id: 'preset-stage-bold',
    nameZh: '银发舞台潮人',
    nameEn: 'Silver Stage',
    tier: 'freak',
    previewAssetKey: 'starmiroKpopStage',
    selection: {
      gender: ['female'],
      ethnicity_origin_base: ['east_asian'],
      age: ['adult'],
      height: ['h_tall'],
      hair: ['hair_pigtails'],
      hair_colour: ['hc_silver'],
      aesthetic: ['y2k'],
      distinctive: ['df_hetero'],
      accessory: ['acc_headphones'],
    },
  },
  {
    id: 'preset-cat-butler',
    nameZh: '英短蓝猫管家',
    nameEn: 'British Blue Cat',
    tier: 'cats',
    previewAssetKey: 'starmiroPetCat',
    selection: {
      animal_breed: ['cat_british_shorthair'],
      coat_color: ['coat_grey'],
      coat_pattern: ['pattern_solid'],
      aesthetic: ['suits'],
      accessory: ['acc_glasses'],
    },
  },
  {
    id: 'preset-dog-corgi',
    nameZh: '街头滑板柯基',
    nameEn: 'Street Corgi',
    tier: 'dogs',
    previewAssetKey: 'starmiroStreetOotd',
    selection: {
      animal_breed: ['dog_corgi'],
      coat_color: ['coat_orange'],
      coat_pattern: ['pattern_bicolor'],
      aesthetic: ['streetstyle'],
      accessory: ['acc_headphones'],
    },
  },
];
