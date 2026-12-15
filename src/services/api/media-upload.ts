import { Platform } from 'react-native';
import { getApiBaseUrl } from '@/config/env';
import {
  normalizeUploadMimeType,
  validatePresignUploadTarget,
} from '@/domain/influencer/media-validation';
import { MAX_EXTRACTED_VIDEO_BYTES } from '@/domain/influencer/research-video';
import { GatewayError } from './gateway-client';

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
    file_url?: string;
    expires_at?: string;
  };
}

export async function uploadLocalMediaToGateway(params: {
  token: string;
  localUri: string;
  fileName: string;
  mimeType: string;
  fileSize?: number;
}): Promise<{ fileUrl: string }> {
  const baseUrl = getApiBaseUrl();
  const fileBlobRes = await fetch(params.localUri);
  const blob = await fileBlobRes.blob();
  const actualSize = blob.size > 0 ? blob.size : (params.fileSize ?? 0);
  if (!Number.isFinite(actualSize) || actualSize <= 0) {
    throw new Error('无法读取本地媒体文件大小，请重新选择');
  }
  if (actualSize > MAX_EXTRACTED_VIDEO_BYTES) {
    throw new Error('文件大小超过 200 MB 上限');
  }
  const normalizedMime = normalizeUploadMimeType(params.mimeType || blob.type, params.fileName);

  const presignRes = await fetch(`${baseUrl}/api/v1/files/upload/presign`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      file_name: params.fileName,
      mime_type: normalizedMime,
      file_size: actualSize,
    }),
  });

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

    const streamRes = await fetch(`${baseUrl}/api/v1/files/upload/stream`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${params.token}` },
      body: form,
    });
    const streamBody = (await streamRes.json().catch(() => ({}))) as ConfirmEnvelope;
    if (!streamRes.ok || streamBody.success === false || !streamBody.data?.file_url) {
      throw new GatewayError(
        readUploadError(streamBody, `媒体上传失败 (${streamRes.status})`),
        `http_${streamRes.status}`,
        streamRes.status,
      );
    }
    return { fileUrl: streamBody.data.file_url };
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

  const check = validatePresignUploadTarget(ticket.upload_url, ticket.upload_headers);
  if (!check.ok) {
    throw new Error(check.reason || '上传地址校验失败');
  }

  const putHeaders: Record<string, string> = { ...check.cleanHeaders };
  const hasContentType = Object.keys(putHeaders).some((k) => k.toLowerCase() === 'content-type');
  if (!hasContentType) {
    putHeaders['Content-Type'] = normalizedMime;
  }

  const putRes = await fetch(ticket.upload_url, {
    method: 'PUT',
    headers: putHeaders,
    body: blob,
  });
  if (!putRes.ok) {
    throw new Error(`上传文件失败 (${putRes.status})`);
  }

  const confirmRes = await fetch(`${baseUrl}/api/v1/files/upload/confirm`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      file_id: ticket.file_id,
      file_size: actualSize,
    }),
  });
  const confirmBody = (await confirmRes.json().catch(() => ({}))) as ConfirmEnvelope;
  if (!confirmRes.ok || confirmBody.success === false || !confirmBody.data?.file_url) {
    throw new GatewayError(
      readUploadError(confirmBody, `上传确认失败 (${confirmRes.status})`),
      `http_${confirmRes.status}`,
      confirmRes.status,
    );
  }
  return { fileUrl: confirmBody.data.file_url };
}
