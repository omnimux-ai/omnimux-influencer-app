import type {
  IdentityShots,
  MotionMode,
  StreamerIdentity,
  StyleDimensionId,
  StyleOverrides,
} from './types';

export const DEFAULT_STYLE_OVERRIDES: StyleOverrides = {
  outfit: 'follow',
  hair: 'follow',
  scene: 'follow',
  style: 'follow',
};

const DIM_LABELS: Record<StyleDimensionId, string> = {
  outfit: '服装',
  hair: '发型',
  scene: '场景',
  style: '风格',
};

/**
 * Silences backend mode complexity by routing converged user intent to gateway MotionMode.
 */
export function resolveRemakeMotionMode(overrides: StyleOverrides): MotionMode {
  if (overrides.scene !== 'follow') return 'recreate';
  if (
    overrides.outfit !== 'follow' ||
    overrides.hair !== 'follow' ||
    overrides.style !== 'follow'
  ) {
    return 'motion';
  }
  return 'replace';
}

export function hasCustomStyleOverrides(overrides: StyleOverrides): boolean {
  return (
    overrides.outfit !== 'follow' ||
    overrides.hair !== 'follow' ||
    overrides.scene !== 'follow' ||
    overrides.style !== 'follow'
  );
}

export function countIdentityShots(shots: IdentityShots): number {
  let count = 0;
  if (shots.front) count += 1;
  if (shots.half) count += 1;
  if (shots.full) count += 1;
  return count;
}

export function compileRemakePrompt(
  identity: Pick<StreamerIdentity, 'name' | 'polishLabel' | 'makeupLabel' | 'has360'>,
  overrides: StyleOverrides,
  presetLabels: Partial<Record<StyleDimensionId, string>>,
): string {
  const parts: string[] = [
    `出镜形象 ${identity.name}`,
    `精修质感 ${identity.polishLabel}`,
    `妆容风格 ${identity.makeupLabel}`,
  ];
  if (identity.has360) {
    parts.push('360° 锁脸保真');
  }
  (Object.keys(DIM_LABELS) as StyleDimensionId[]).forEach((dim) => {
    const val = overrides[dim];
    if (val && val !== 'follow') {
      const label = presetLabels[dim] || val;
      parts.push(`${DIM_LABELS[dim]}替换 ${label}`);
    }
  });
  return parts.join('，');
}

export interface ParsedExtractResult {
  ok: true;
  platform: '抖音' | '小红书' | '快手' | '无水印';
  title: string;
  durationSec: number;
  presetKey: 'kpop' | 'knit' | 'beach' | 'gala';
}

export interface ParsedExtractError {
  ok: false;
  reason: string;
}

export function parseExtractLink(rawUrl: string): ParsedExtractResult | ParsedExtractError {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, reason: '请先输入或粘贴视频链接' };
  }
  const lower = trimmed.toLowerCase();
  if (lower.includes('xiaohongshu') || lower.includes('xhslink')) {
    return {
      ok: true,
      platform: '小红书',
      title: '纯欲居家穿搭同款',
      durationSec: 10,
      presetKey: 'knit',
    };
  }
  if (lower.includes('kuaishou') || lower.includes('chenzhongtech')) {
    return {
      ok: true,
      platform: '快手',
      title: '落日海岛吊带漫步',
      durationSec: 12,
      presetKey: 'beach',
    };
  }
  if (lower.includes('douyin') || lower.includes('iesdouyin')) {
    return {
      ok: true,
      platform: '抖音',
      title: '热点女团卡点参考视频',
      durationSec: 12,
      presetKey: 'kpop',
    };
  }
  return {
    ok: true,
    platform: '无水印',
    title: '财阀千金晚宴回眸',
    durationSec: 12,
    presetKey: 'gala',
  };
}
