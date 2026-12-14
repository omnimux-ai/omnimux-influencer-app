import { MAX_REFERENCE_IMAGES } from './media-validation';
import type {
  IdentityShots,
  MotionMode,
  RefImageItem,
  ShotSlotId,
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

const STYLE_ROLE_LABELS: Record<StyleDimensionId, string> = {
  outfit: '服装参考',
  hair: '发型参考',
  scene: '场景参考',
  style: '风格参考',
};

export const FORBIDDEN_MOTION_EDIT_WORDS = [
  '替换',
  '换成',
  '改成',
  '修改',
  '删除',
  '去掉',
  '编辑',
  '原来的',
] as const;

const EDIT_WORD_SAFE_MAP: Record<(typeof FORBIDDEN_MOTION_EDIT_WORDS)[number], string> = {
  替换: '采用',
  换成: '采用',
  改成: '采用',
  修改: '调整',
  删除: '忽略',
  去掉: '忽略',
  编辑: '参考',
  原来的: '原有的',
};

export function sanitizeMotionPrompt(raw: string): string {
  let out = raw.replace(/·/g, ' ');
  for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
    if (out.includes(word)) {
      out = out.split(word).join(EDIT_WORD_SAFE_MAP[word]);
    }
  }
  out = out.replace(/\s+/g, ' ').trim();
  if (out.length > 3800) {
    out = out.slice(0, 3800).trim();
  }
  return out;
}

/**
 * Converges remake intent onto gateway `motion` (depth-video + multi-image reference).
 */
export function resolveRemakeMotionMode(_overrides: StyleOverrides): MotionMode {
  return 'motion';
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

export interface MotionImageRefPlanItem {
  imageIndex: number;
  kind: 'identity' | 'style' | 'custom';
  roleLabel: string;
  detail?: string;
  slot?: ShotSlotId;
  dim?: StyleDimensionId;
  localUri?: string;
  remoteUrl?: string;
  assetModule?: number;
  bytes?: number;
  mimeType?: string;
  fileName: string;
}

export interface MotionStyleRefInput {
  dim: StyleDimensionId;
  label: string;
  asset: number;
}

export function buildMotionReferencePlan(params: {
  identity: Pick<StreamerIdentity, 'id' | 'shots' | 'remoteShots' | 'shotMeta' | 'previewAsset'>;
  styleRefs?: MotionStyleRefInput[];
  customRefs?: Pick<RefImageItem, 'id' | 'label' | 'uri' | 'remoteUrl' | 'bytes' | 'mimeType'>[];
  maxImages?: number;
}): MotionImageRefPlanItem[] {
  const maxImages = params.maxImages ?? MAX_REFERENCE_IMAGES;
  const plan: MotionImageRefPlanItem[] = [];
  const seenRemoteUrls = new Set<string>();
  const seenLocalUris = new Set<string>();
  const seenAssetModules = new Set<number>();

  const pushIfRoom = (item: Omit<MotionImageRefPlanItem, 'imageIndex'>) => {
    if (plan.length >= maxImages) return;
    if (item.remoteUrl) {
      if (seenRemoteUrls.has(item.remoteUrl)) return;
      seenRemoteUrls.add(item.remoteUrl);
    } else if (item.localUri) {
      if (seenLocalUris.has(item.localUri)) return;
      seenLocalUris.add(item.localUri);
    } else if (item.assetModule !== undefined) {
      if (seenAssetModules.has(item.assetModule)) return;
      seenAssetModules.add(item.assetModule);
    } else {
      return;
    }
    plan.push({
      ...item,
      imageIndex: plan.length + 1,
    });
  };

  for (const slot of ['front', 'half', 'full'] as ShotSlotId[]) {
    const cachedRemote = params.identity.remoteShots?.[slot];
    const rawShot = params.identity.shots[slot];
    const remoteUrl =
      cachedRemote && cachedRemote.startsWith('http')
        ? cachedRemote
        : typeof rawShot === 'string' && rawShot.startsWith('http')
          ? rawShot
          : undefined;
    const localUri =
      !remoteUrl && typeof rawShot === 'string' && !rawShot.startsWith('mock://')
        ? rawShot
        : undefined;
    if (!remoteUrl && !localUri) continue;

    const isPrimary = plan.length === 0;
    pushIfRoom({
      kind: 'identity',
      roleLabel: isPrimary ? '主出镜形象' : '人物多视角参考',
      slot,
      remoteUrl,
      localUri,
      bytes: params.identity.shotMeta?.[slot]?.bytes,
      mimeType: params.identity.shotMeta?.[slot]?.mimeType,
      fileName: `${params.identity.id}-${slot}`,
    });
  }

  if (plan.length === 0 && typeof params.identity.previewAsset === 'string') {
    const preview = params.identity.previewAsset;
    if (preview.startsWith('http')) {
      pushIfRoom({
        kind: 'identity',
        roleLabel: '主出镜形象',
        slot: 'front',
        remoteUrl: preview,
        fileName: `${params.identity.id}-front`,
      });
    } else if (!preview.startsWith('mock://')) {
      pushIfRoom({
        kind: 'identity',
        roleLabel: '主出镜形象',
        slot: 'front',
        localUri: preview,
        fileName: `${params.identity.id}-front`,
      });
    }
  }

  for (const styleRef of params.styleRefs ?? []) {
    pushIfRoom({
      kind: 'style',
      roleLabel: STYLE_ROLE_LABELS[styleRef.dim],
      detail: styleRef.label,
      dim: styleRef.dim,
      assetModule: styleRef.asset,
      fileName: `style-${styleRef.dim}`,
    });
  }

  for (const custom of params.customRefs ?? []) {
    const remoteUrl =
      custom.remoteUrl && custom.remoteUrl.startsWith('http')
        ? custom.remoteUrl
        : custom.uri.startsWith('http')
          ? custom.uri
          : undefined;
    const localUri =
      !remoteUrl && !custom.uri.startsWith('mock://') ? custom.uri : undefined;
    if (!remoteUrl && !localUri) continue;
    pushIfRoom({
      kind: 'custom',
      roleLabel: '自定义参考图',
      detail: custom.label,
      remoteUrl,
      localUri,
      bytes: custom.bytes,
      mimeType: custom.mimeType,
      fileName: `custom-${custom.id}`,
    });
  }

  return plan;
}

export function compileRemakePrompt(
  identity: Pick<StreamerIdentity, 'name' | 'polishLabel' | 'makeupLabel' | 'has360'>,
  overrides: StyleOverrides,
  presetLabels: Partial<Record<StyleDimensionId, string>>,
  imageRefs?: Pick<MotionImageRefPlanItem, 'imageIndex' | 'kind' | 'roleLabel' | 'detail'>[],
): string {
  const safeName = sanitizeMotionPrompt(identity.name) || '主播形象';
  const parts: string[] = [
    `主出镜形象严格参考 @图片1（${safeName}）`,
    `精修质感保持 ${identity.polishLabel}`,
    `妆容风格采用 ${identity.makeupLabel}`,
  ];
  if (identity.has360) {
    parts.push('人物面部与骨相保持 360° 一致性');
  }

  for (const ref of imageRefs ?? []) {
    if (ref.imageIndex <= 1) continue;
    const role = ref.roleLabel.includes('参考') ? ref.roleLabel : `${ref.roleLabel}参考`;
    if (ref.kind === 'identity') {
      parts.push(`${role} @图片${ref.imageIndex}`);
      continue;
    }
    const detail = ref.detail ? `（${ref.detail}）` : '';
    parts.push(`${role} @图片${ref.imageIndex}${detail}`);
  }

  (Object.keys(DIM_LABELS) as StyleDimensionId[]).forEach((dim) => {
    const val = overrides[dim];
    if (val && val !== 'follow') {
      const label = presetLabels[dim] || val;
      parts.push(`${DIM_LABELS[dim]}采用 ${label}`);
    }
  });

  return sanitizeMotionPrompt(parts.join('，'));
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
