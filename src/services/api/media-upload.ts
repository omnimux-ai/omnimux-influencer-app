import { getActiveLocale } from '@/domain/i18n';
import { Platform } from 'react-native';
import { getApiBaseUrl } from '@/config/env';
import {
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
      throw new GatewayError(
        getActiveLocale() === 'en' ? 'Upload timed out. Please try again.' : '媒体上传超时，请稍后重试',
        'request_timeout',
        408,
        {
          retryable: true,
        },
      );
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
  const { blob, actualSize, normalizedMime } = await readValidatedUploadBlob({
    localUri: params.localUri,
    fileName: params.fileName,
    mimeType: params.mimeType,
    fileSize: params.fileSize,
    maxBytes: MAX_EXTRACTED_VIDEO_BYTES,
  });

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
      form.append('file', blob, params.fileName);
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
        readUploadError(
          streamBody,
          getActiveLocale() === 'en'
            ? `Upload failed (${streamRes.status})`
            : `媒体上传失败 (${streamRes.status})`,
        ),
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
      readUploadError(
        presignBody,
        getActiveLocale() === 'en'
          ? `Could not get upload URL (${presignRes.status})`
          : `无法获取上传凭证 (${presignRes.status})`,
      ),
      `http_${presignRes.status}`,
      presignRes.status,
    );
  }

  const check = validatePresignUploadTarget(ticket.upload_url, ticket.upload_headers);
  if (!check.ok) {
    throw new Error(
      check.reason ||
        (getActiveLocale() === 'en' ? 'Upload destination check failed' : '上传地址校验失败'),
    );
  }

  const putHeaders: Record<string, string> = { ...check.cleanHeaders };
  const hasContentType = Object.keys(putHeaders).some((k) => k.toLowerCase() === 'content-type');
  if (!hasContentType) {
    putHeaders['Content-Type'] = normalizedMime;
  }

  const putRes = await fetchUploadStep(
    ticket.upload_url,
    {
      method: 'PUT',
      headers: putHeaders,
      body: blob,
    },
    DEFAULT_UPLOAD_TIMEOUT_MS,
  );
  if (!putRes.ok) {
    throw new Error(
      getActiveLocale() === 'en'
        ? `File upload failed (${putRes.status})`
        : `上传文件失败 (${putRes.status})`,
    );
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
      readUploadError(
        confirmBody,
        getActiveLocale() === 'en'
          ? `Upload confirmation failed (${confirmRes.status})`
          : `上传确认失败 (${confirmRes.status})`,
      ),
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
