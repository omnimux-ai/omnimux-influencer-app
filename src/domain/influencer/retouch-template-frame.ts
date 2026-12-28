import { getActiveLocale } from '@/domain/i18n';
import { getRetouchReferenceKey, type StylingCustomUploadItem } from './styling';

export type RetouchTemplateFramePhase = 'template' | 'scrubber';

export function resolveRetouchTemplateFrameTitle(phase: RetouchTemplateFramePhase): string {
  return getActiveLocale() === 'en' ? (phase === 'scrubber' ? 'Grab Frame' : 'Templates') : (phase === 'scrubber' ? '截取画面' : '爆款模板');
}

export function resolveRetouchTemplateFrameBackPhase(
  phase: RetouchTemplateFramePhase,
): RetouchTemplateFramePhase | null {
  return phase === 'scrubber' ? 'template' : null;
}

export function buildRetouchTemplateFrameReference(params: {
  id: string;
  uri: string | number;
  templateTitle?: string;
  bytes?: number;
  mimeType?: string;
}): StylingCustomUploadItem {
  const cleanedTitle = (params.templateTitle ?? '').replace(/·/g, ' ').replace(/\s+/g, ' ').trim();
  const title = cleanedTitle || (getActiveLocale() === 'en' ? 'Template Frame' : '模板画面');
  return {
    id: params.id,
    uri: params.uri,
    source: 'template_frame',
    title,
    ...(params.bytes && params.bytes > 0 ? { bytes: params.bytes } : {}),
    ...(params.mimeType ? { mimeType: params.mimeType } : {}),
  };
}

export function appendRetouchTemplateFrameReference(params: {
  current: readonly StylingCustomUploadItem[];
  candidate: StylingCustomUploadItem;
  maxReferences: number;
  supportsMultipleReferences: boolean;
  maxTotalImages: number;
}): { ok: true; next: StylingCustomUploadItem[] } | { ok: false; reason: string } {
  const targetKey = getRetouchReferenceKey(params.candidate);
  if (params.current.some((item) => getRetouchReferenceKey(item) === targetKey)) {
    return { ok: true, next: [...params.current] };
  }
  if (params.current.length >= params.maxReferences) {
    return {
      ok: false,
      reason: !params.supportsMultipleReferences
        ? (getActiveLocale() === 'en' ? 'Only 1 retouch reference is supported right now' : '当前服务端暂仅支持 1 张修图参考图')
        : (getActiveLocale() === 'en'
          ? `Max ${params.maxTotalImages} photos total including base and references`
          : `原片与参考图合计最多 ${params.maxTotalImages} 张，请先移除部分图片`),
    };
  }
  return { ok: true, next: [...params.current, params.candidate] };
}

export function resolveRetouchSourceSheetOptions(params: {
  cloudCategoryCount: number;
}): { showCloudAssets: boolean; albumVariant: 'primary' | 'secondary' } {
  if (params.cloudCategoryCount > 0) {
    return { showCloudAssets: true, albumVariant: 'secondary' };
  }
  return { showCloudAssets: false, albumVariant: 'primary' };
}
