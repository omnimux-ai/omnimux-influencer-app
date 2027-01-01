import { isLocalImportedTask } from './local-works';
import type { ExploreTemplateSource, InfluencerTask } from './types';

export const CAPTION_CATEGORIES = [
  'gesture', 'daily', 'mood', 'guofeng', 'sweet', 'change', 'kpop', 'beauty', 'outfit', 'jazz',
] as const;

export type CaptionCategory = (typeof CAPTION_CATEGORIES)[number];

const EXPLORE_CATEGORY_ALIASES = new Map<string, CaptionCategory>([
  ['手势舞', 'gesture'],
  ['生活随拍', 'daily'],
  ['氛围感', 'mood'],
  ['国风', 'guofeng'],
  ['甜妹互动', 'sweet'],
  ['变装卡点', 'change'],
  ['vibe_transform', 'change'],
  ['氛围变装', 'change'],
  ['女团', 'kpop'],
  ['妆造美学', 'beauty'],
  ['质感穿搭', 'outfit'],
  ['穿搭街拍', 'outfit'],
  ['ootd', 'outfit'],
  ['爵士', 'jazz'],
]);

const TITLE_SIGNALS: Record<CaptionCategory, RegExp> = {
  gesture: /手势舞|手指舞|gesture dance/iu,
  daily: /生活随拍|日常随拍|生活碎片|生活日记|下班日常|宅家日常|旅行日记|旅行\s*vlog|日常\s*vlog/iu,
  mood: /氛围感|氛围短片|氛围人像|氛围随拍|夜景人像/iu,
  guofeng: /国风|新中式|汉服|古风|旗袍/iu,
  sweet: /甜妹互动|对口型|表情跟练|笑容练习|甜妹\s*wink/iu,
  change: /变装|换装转场|穿搭转场|换装卡点/iu,
  kpop: /女团|韩舞|\bk[- ]?pop\b/iu,
  beauty: /妆造|妆容|口红试色|眼妆|眼线教程|发型教程|编发教程|盘发教程/iu,
  outfit: /质感穿搭|通勤穿搭|穿搭分享|穿搭秀|穿搭日记|\bootd\b/iu,
  jazz: /爵士|\bjazz\b/iu,
};

function resolveCaptionSourceTask(
  task: InfluencerTask,
  works: readonly InfluencerTask[],
): InfluencerTask | null {
  if (task.status !== 'succeeded') return null;
  const visited = new Set<string>();
  let source = task;
  while (source.kind === 'video_upscale') {
    if (visited.has(source.task_id)) return null;
    visited.add(source.task_id);
    const sourceId = source.input?.source_task_id;
    const parent = sourceId ? works.find((work) => work.task_id === sourceId) : undefined;
    if (!parent) break;
    source = parent;
  }
  return (source.kind === 'video' || source.kind === 'video_upscale') &&
    source.status === 'succeeded' &&
    !isLocalImportedTask(source)
    ? source
    : null;
}

export function captionSourceTemplate(
  task: InfluencerTask,
  works: readonly InfluencerTask[],
): ExploreTemplateSource | null {
  return readExploreTemplate(resolveCaptionSourceTask(task, works));
}

function readExploreTemplate(source: InfluencerTask | null): ExploreTemplateSource | null {
  const template = source?.exploreTemplate;
  return template && typeof template.id === 'string' && template.id.trim() ? template : null;
}

export function captionSourceTitle(task: InfluencerTask, works: readonly InfluencerTask[]): string {
  return readSourceTitle(resolveCaptionSourceTask(task, works));
}

function readSourceTitle(source: InfluencerTask | null): string {
  const templateTitle = readExploreTemplate(source)?.title;
  const title = (typeof templateTitle === 'string' && templateTitle.trim()) || source?.title?.trim();
  return title && !/\S+:\/\//u.test(title) ? title : '';
}

export function matchCaptionCategory(
  task: InfluencerTask,
  works: readonly InfluencerTask[],
): CaptionCategory | null {
  const source = resolveCaptionSourceTask(task, works);
  const rawCategory = readExploreTemplate(source)?.category;
  if (typeof rawCategory === 'string') {
    const category = rawCategory.trim().toLowerCase();
    const match = CAPTION_CATEGORIES.find((known) => known === category) ??
      EXPLORE_CATEGORY_ALIASES.get(category);
    if (match) return match;
  }

  const title = readSourceTitle(source);
  const candidates = CAPTION_CATEGORIES.filter((category) => TITLE_SIGNALS[category].test(title));
  return candidates.length === 1 ? candidates[0] : null;
}
