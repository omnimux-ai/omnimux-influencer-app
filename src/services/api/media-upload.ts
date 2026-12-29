import { File, FileMode, UploadType } from 'expo-file-system';
import { Platform } from 'react-native';
import { getAllowedUploadHosts, getApiBaseUrl } from '@/config/env';
import {
  hasValidIsoBmffHeader,
  normalizeUploadMimeType,
  readValidatedUploadBlob,
  validatePresignUploadTarget,
} from '@/domain/influencer/media-validation';
import {
  DEFAULT_UPLOAD_TIMEOUT_MS,
  fetchWithTimeout,
  isRequestTimeoutError,
} from '@/domain/influencer/network-resilience';
import { MAX_EXTRACTED_VIDEO_BYTES } from '@/domain/influencer/research-video';
import { parseGatewayUploadExpiresAt } from '@/domain/influencer/remote-media-expiry';
import { GatewayError } from './gateway-client';

const UPLOAD_CONTROL_TIMEOUT_MS = 15_000;

async function fetchUploadStep(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  try {
    return await fetchWithTimeout(input, init, timeoutMs);
  } catch (error) {
    if (isRequestTimeoutError(error)) {
      throw new GatewayError('媒体上传超时，请稍后重试', 'request_timeout', 408, {
        retryable: true,
      });
    }
    throw error;
  }
}

interface UploadGatewayEnvelope {
  success?: boolean;
  msg?: string;
  message?: string;
  error?: { message?: string };
}

function readUploadError(body: UploadGatewayEnvelope | null | undefined, fallback: string): string {
  return body?.msg || body?.message || body?.error?.message || fallback;
}

interface PresignEnvelope extends UploadGatewayEnvelope {
  data?: {
    file_id: string;
    upload_url: string;
    upload_method: string;
    upload_headers: Record<string, string>;
  };
}

interface ConfirmEnvelope extends UploadGatewayEnvelope {
  data?: {
    file_id?: string;
    file_url?: string;
    expires_at?: string;
    retention_class?: string;
  };
}

export type GatewayUploadPurpose = 'influencer_reusable_image' | 'influencer_app_reference_video';

export interface UploadedGatewayMediaResult {
  fileUrl: string;
  fileId?: string;
  expiresAt?: number;
  retentionClass?: string;
}

export async function uploadLocalMediaToGateway(params: {
  token: string;
  localUri: string;
  fileName: string;
  mimeType: string;
  fileSize?: number;
  purpose?: GatewayUploadPurpose;
}): Promise<UploadedGatewayMediaResult> {
  const baseUrl = getApiBaseUrl();
  const isNativeFile =
    Platform.OS !== 'web' && params.localUri.trim().toLowerCase().startsWith('file://');

  let nativeFile: File | null = null;
  let blob: Blob | null = null;
  let actualSize = 0;
  let normalizedMime = '';

  if (isNativeFile) {
    nativeFile = new File(params.localUri);
    const info = nativeFile.info();
    if (!info.exists) {
      throw new Error('参考媒体链接已过期，请重新导入或选取');
    }
    const diskSize = typeof info.size === 'number' && info.size > 0 ? Math.round(info.size) : 0;
    actualSize = diskSize > 0 ? diskSize : (params.fileSize ?? 0);
    if (!Number.isFinite(actualSize) || actualSize <= 0) {
      throw new Error('无法读取本地媒体文件大小，请重新选择');
    }
    if (actualSize > MAX_EXTRACTED_VIDEO_BYTES) {
      throw new Error('文件大小超过 200 MB 上限');
    }
    normalizedMime = normalizeUploadMimeType(params.mimeType, params.fileName);
    if (normalizedMime === 'video/mp4' || normalizedMime === 'video/quicktime') {
      const handle = nativeFile.open(FileMode.ReadOnly);
      try {
        const header = await handle.readBytes(12);
        if (!hasValidIsoBmffHeader(header)) {
          throw new Error('视频文件内容损坏或格式不受支持，请重新选取或导入');
        }
      } finally {
        handle.close();
      }
    }
  } else {
    const loaded = await readValidatedUploadBlob({
      localUri: params.localUri,
      fileName: params.fileName,
      mimeType: params.mimeType,
      fileSize: params.fileSize,
      maxBytes: MAX_EXTRACTED_VIDEO_BYTES,
    });
    blob = loaded.blob;
    actualSize = loaded.actualSize;
    normalizedMime = loaded.normalizedMime;
  }

  const presignRes = await fetchUploadStep(
    `${baseUrl}/api/v1/files/upload/presign`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        file_name: params.fileName,
        mime_type: normalizedMime,
        file_size: actualSize,
        ...(params.purpose ? { purpose: params.purpose } : {}),
      }),
    },
    UPLOAD_CONTROL_TIMEOUT_MS,
  );

  if (presignRes.status === 501) {
    const form = new FormData();
    if (Platform.OS === 'web') {
      form.append('file', blob!, params.fileName);
    } else {
      form.append('file', {
        uri: params.localUri,
        name: params.fileName,
        type: normalizedMime,
      } as unknown as Blob);
    }
    form.append('file_name', params.fileName);
    if (params.purpose) {
      form.append('purpose', params.purpose);
    }

    const streamRes = await fetchUploadStep(
      `${baseUrl}/api/v1/files/upload/stream`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${params.token}` },
        body: form,
      },
      DEFAULT_UPLOAD_TIMEOUT_MS,
    );
    const streamBody = (await streamRes.json().catch(() => ({}))) as ConfirmEnvelope;
    if (!streamRes.ok || streamBody.success === false || !streamBody.data?.file_url) {
      throw new GatewayError(
        readUploadError(streamBody, `媒体上传失败 (${streamRes.status})`),
        `http_${streamRes.status}`,
        streamRes.status,
      );
    }
    return {
      fileUrl: streamBody.data.file_url,
      ...(streamBody.data.file_id ? { fileId: streamBody.data.file_id } : {}),
      expiresAt: parseGatewayUploadExpiresAt(streamBody.data.expires_at, streamBody.data.file_url),
      ...(streamBody.data.retention_class ? { retentionClass: streamBody.data.retention_class } : {}),
    };
  }

  const presignBody = (await presignRes.json().catch(() => ({}))) as PresignEnvelope;
  const ticket = presignBody.data;
  if (!presignRes.ok || presignBody.success === false || !ticket?.upload_url || ticket.upload_method !== 'PUT') {
    throw new GatewayError(
      readUploadError(presignBody, `无法获取上传凭证 (${presignRes.status})`),
      `http_${presignRes.status}`,
      presignRes.status,
    );
  }

  const check = validatePresignUploadTarget(ticket.upload_url, ticket.upload_headers, {
    extraAllowedHosts: getAllowedUploadHosts(),
  });
  if (!check.ok) {
    throw new Error(check.reason || '上传地址校验失败');
  }

  const putHeaders: Record<string, string> = { ...check.cleanHeaders };
  const hasContentType = Object.keys(putHeaders).some((k) => k.toLowerCase() === 'content-type');
  if (!hasContentType) {
    putHeaders['Content-Type'] = normalizedMime;
  }

  if (nativeFile) {
    const controller = new AbortController();
    const timeoutMs = normalizedMime.startsWith('video/')
      ? Math.max(DEFAULT_UPLOAD_TIMEOUT_MS, 120_000)
      : Math.max(DEFAULT_UPLOAD_TIMEOUT_MS, 60_000);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const task = nativeFile.createUploadTask(ticket.upload_url, {
      httpMethod: 'PUT',
      uploadType: UploadType.BINARY_CONTENT,
      headers: putHeaders,
      sessionType: 'foreground',
      signal: controller.signal,
    });
    try {
      const putRes = await task.uploadAsync();
      if (putRes.status < 200 || putRes.status >= 300) {
        throw new Error(`上传文件失败 (${putRes.status})`);
      }
    } catch (error) {
      if (timedOut || isRequestTimeoutError(error)) {
        throw new GatewayError('媒体上传超时，请稍后重试', 'request_timeout', 408, {
          retryable: true,
        });
      }
      throw error;
    } finally {
      clearTimeout(timer);
      task.release();
    }
  } else {
    const putRes = await fetchUploadStep(
      ticket.upload_url,
      {
        method: 'PUT',
        headers: putHeaders,
        body: blob!,
      },
      DEFAULT_UPLOAD_TIMEOUT_MS,
    );
    if (!putRes.ok) {
      throw new Error(`上传文件失败 (${putRes.status})`);
    }
  }

  const confirmRes = await fetchUploadStep(
    `${baseUrl}/api/v1/files/upload/confirm`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        file_id: ticket.file_id,
        file_size: actualSize,
      }),
    },
    UPLOAD_CONTROL_TIMEOUT_MS,
  );
  const confirmBody = (await confirmRes.json().catch(() => ({}))) as ConfirmEnvelope;
  if (!confirmRes.ok || confirmBody.success === false || !confirmBody.data?.file_url) {
    throw new GatewayError(
      readUploadError(confirmBody, `上传确认失败 (${confirmRes.status})`),
      `http_${confirmRes.status}`,
      confirmRes.status,
    );
  }
  return {
    fileUrl: confirmBody.data.file_url,
    ...(confirmBody.data.file_id || ticket.file_id
      ? { fileId: confirmBody.data.file_id || ticket.file_id }
      : {}),
    expiresAt: parseGatewayUploadExpiresAt(confirmBody.data.expires_at, confirmBody.data.file_url),
    ...(confirmBody.data.retention_class ? { retentionClass: confirmBody.data.retention_class } : {}),
  };
}
