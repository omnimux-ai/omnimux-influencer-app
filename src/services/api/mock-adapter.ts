/**
 * Legacy unreferenced pre-Starmiro prototype fixtures, retained only for historical reference.
 * Active Starmiro female-focused demo catalog lives in `src/services/api/starmiro-catalog.ts`.
 *
 * IMPORTANT: Starmiro (星镜拍) is strictly women-only — do NOT infer male personas, male templates,
 * or gender-selector options from these legacy fixtures. See `AGENTS.md` and `DESIGN.md`.
 */
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { LEGACY_MOCK_MEDIA_ASSETS } from '@/assets/legacy-mock-media';
import type {
  ExplorePresetItem,
  ExploreVideoItem,
  InfluencerTask,
  MotionMode,
} from '@/domain/influencer/types';

export const MOCK_TRENDS: ExploreVideoItem[] = [
  { id: 'trend-1', title: '海滨双人换角重演', mode: 'motion', duration: 28, coverAsset: LEGACY_MOCK_MEDIA_ASSETS.trendSeaside as number },
  { id: 'trend-2', title: '球衣细节近景展示', mode: 'motion', duration: 9, coverAsset: LEGACY_MOCK_MEDIA_ASSETS.trendJersey as number },
  { id: 'trend-3', title: '街头转场穿搭秀', mode: 'motion', duration: 13, coverAsset: MEDIA_ASSETS.trendUrban as number },
  { id: 'trend-4', title: '街机厅身份替换', mode: 'motion', duration: 15, coverAsset: LEGACY_MOCK_MEDIA_ASSETS.trendArcade as number },
];

export const MOCK_MOTION_PRESETS: ExploreVideoItem[] = [
  { id: 'mp-1', title: '乡野双人主体替换', mode: 'replace', duration: 14, coverAsset: LEGACY_MOCK_MEDIA_ASSETS.motionCountryside as number },
  { id: 'mp-2', title: '橙色夹克同款替换', mode: 'replace', duration: 10, coverAsset: LEGACY_MOCK_MEDIA_ASSETS.motionOrangeJacket as number },
  { id: 'mp-3', title: '雨伞变装运镜', mode: 'motion', duration: 10, coverAsset: LEGACY_MOCK_MEDIA_ASSETS.motionUmbrella as number },
  { id: 'mp-4', title: '自拍随行跟拍', mode: 'motion', duration: 7, coverAsset: LEGACY_MOCK_MEDIA_ASSETS.motionSelfie as number },
];

export const MOCK_CHARACTER_PRESETS: ExplorePresetItem[] = [
  {
    id: 'cp-1',
    name: '自然女主播 01',
    tier: 'normal',
    tierLabel: '常态',
    previewAsset: LEGACY_MOCK_MEDIA_ASSETS.preset01 as number,
    sheetAsset: LEGACY_MOCK_MEDIA_ASSETS.preset01Sheet as number,
    selection: {
      gender: ['female'],
      ethnicity_origin_base: ['african'],
      age: ['mature'],
      skin_tone: ['st_deep'],
      hair: ['hair_pigtails'],
      hair_colour: ['hc_white'],
      aesthetic: ['retro'],
      accessory: ['acc_hat'],
    },
  },
  {
    id: 'cp-2',
    name: '街头型男 38',
    tier: 'freak',
    tierLabel: '夸张',
    previewAsset: LEGACY_MOCK_MEDIA_ASSETS.preset38 as number,
    sheetAsset: LEGACY_MOCK_MEDIA_ASSETS.preset38Sheet as number,
    selection: {
      gender: ['male'],
      ethnicity_origin_base: ['middle_eastern'],
      age: ['adult'],
      skin_tone: ['st_olive'],
      hair: ['hair_bowl'],
      hair_colour: ['hc_black'],
      aesthetic: ['goth'],
    },
  },
  {
    id: 'cp-3',
    name: '银发酷男 36',
    tier: 'freak',
    tierLabel: '夸张',
    previewAsset: LEGACY_MOCK_MEDIA_ASSETS.preset36 as number,
    sheetAsset: LEGACY_MOCK_MEDIA_ASSETS.preset36Sheet as number,
    selection: {
      gender: ['male'],
      ethnicity_origin_base: ['african'],
      age: ['adult'],
      skin_tone: ['st_deep'],
      hair: ['hair_bowl'],
      hair_colour: ['hc_platinum'],
      aesthetic: ['casual'],
    },
  },
  {
    id: 'cp-4',
    name: '戏剧造型 15',
    tier: 'total',
    tierLabel: '极致',
    previewAsset: LEGACY_MOCK_MEDIA_ASSETS.preset15 as number,
    sheetAsset: LEGACY_MOCK_MEDIA_ASSETS.preset15Sheet as number,
    selection: {
      gender: ['trans_man'],
      ethnicity_origin_base: ['european'],
      age: ['adult'],
      skin_tone: ['st_porcelain'],
      hair: ['hair_long'],
      hair_colour: ['hc_chestnut'],
      aesthetic: ['theatrical'],
      accessory: ['acc_hat'],
    },
  },
];

export const MOCK_VISUAL_STYLES: { id: string; label: string; thumb: number }[] = [
  { id: 'orig', label: '保持原画风', thumb: LEGACY_MOCK_MEDIA_ASSETS.bannerMotion as number },
  { id: 'cel', label: '手绘赛璐璐', thumb: LEGACY_MOCK_MEDIA_ASSETS.styleCel as number },
  { id: 'yarn', label: '针织毛线', thumb: LEGACY_MOCK_MEDIA_ASSETS.styleYarn as number },
  { id: 'felt', label: '毛毡定格', thumb: LEGACY_MOCK_MEDIA_ASSETS.styleFelt as number },
  { id: 'anime3d', label: '三渲二动漫', thumb: LEGACY_MOCK_MEDIA_ASSETS.styleAnime3d as number },
];

export const INITIAL_MOCK_WORKS: InfluencerTask[] = [
  {
    task_id: 'task_char_38',
    kind: 'character',
    status: 'succeeded',
    progress: 100,
    title: '街头型男 38',
    tier: 'freak',
    image_uri: LEGACY_MOCK_MEDIA_ASSETS.preset38 as number,
    multiview_uri: LEGACY_MOCK_MEDIA_ASSETS.preset38Sheet as number,
    multiview_status: 'succeeded',
    params: ['夸张', '男性', '中东', '齐耳短发', '暗黑哥特'],
  },
  {
    task_id: 'task_vid_arcade',
    kind: 'video',
    status: 'succeeded',
    progress: 100,
    title: '街机厅身份替换',
    mode: 'motion',
    duration_sec: 15,
    image_uri: LEGACY_MOCK_MEDIA_ASSETS.trendArcade as number,
    params: ['动作迁移', '1080p', '15 秒'],
  },
  {
    task_id: 'task_char_01',
    kind: 'character',
    status: 'succeeded',
    progress: 100,
    title: '自然女主播 01',
    tier: 'normal',
    image_uri: LEGACY_MOCK_MEDIA_ASSETS.preset01 as number,
    multiview_status: 'none',
    params: ['常态', '女性', '非洲', '双马尾', '复古潮流'],
  },
  {
    task_id: 'task_vid_recreate',
    kind: 'video',
    status: 'analyzing',
    progress: 42,
    title: '海滨爆款复刻',
    mode: 'recreate',
    duration_sec: 12,
    image_uri: LEGACY_MOCK_MEDIA_ASSETS.trendSeaside as number,
    params: ['爆款复刻', '1080p', '12 秒'],
  },
  {
    task_id: 'task_vid_low_credits',
    kind: 'video',
    status: 'failed_credits',
    progress: 0,
    title: '街头穿搭复刻',
    mode: 'recreate',
    duration_sec: 14,
    needed_credits: 49,
    image_uri: MEDIA_ASSETS.trendUrban as number,
    params: ['爆款复刻', '14 秒'],
  },
  {
    task_id: 'task_char_fail',
    kind: 'character',
    status: 'failed',
    progress: 0,
    title: '特征组合生成',
    tier: 'total',
    fail_reason: '上游响应超时，系统已自动退回本次消耗积分。',
    params: ['极致', '戏剧舞台'],
  },
];

export const MODE_BANNER_META: Record<
  MotionMode,
  { title: string; subtitle: string; banner: number; promptPlaceholder: string }
> = {
  motion: {
    title: '动作迁移',
    subtitle: '提取参考视频动作与镜头，重塑角色与场景',
    banner: LEGACY_MOCK_MEDIA_ASSETS.bannerMotion as number,
    promptPlaceholder: '选填，描述要调整的场景、服装或光影风格',
  },
  replace: {
    title: '主体替换',
    subtitle: '保留原视频场景与运动，只替换画面主角',
    banner: LEGACY_MOCK_MEDIA_ASSETS.bannerReplace as number,
    promptPlaceholder: '选填，描述需要保留的场景细节',
  },
  recreate: {
    title: '爆款复刻',
    subtitle: '自动拆解参考视频节奏与镜头，填入你的商品或角色',
    banner: LEGACY_MOCK_MEDIA_ASSETS.bannerRecreate as number,
    promptPlaceholder: '选填，描述如何适配你的商品卖点与结尾',
  },
};
