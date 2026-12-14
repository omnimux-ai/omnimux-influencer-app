import { getApiBaseUrl } from '@/config/env';
import { validatePresignUploadTarget } from '@/domain/influencer/media-validation';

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
  fileSize: number;
  purpose?: 'influencer_reference_video';
}): Promise<{ fileUrl: string }> {
  const baseUrl = getApiBaseUrl();
  const presignRes = await fetch(`${baseUrl}/api/v1/files/upload/presign`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      file_name: params.fileName,
      mime_type: params.mimeType,
      file_size: params.fileSize,
      ...(params.purpose ? { purpose: params.purpose } : {}),
    }),
  });

  if (presignRes.status === 501) {
    const form = new FormData();
    form.append('file', {
      uri: params.localUri,
      name: params.fileName,
      type: params.mimeType,
    } as unknown as Blob);
    if (params.purpose) form.append('purpose', params.purpose);

    const streamRes = await fetch(`${baseUrl}/api/v1/files/upload/stream`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${params.token}` },
      body: form,
    });
    const streamBody = (await streamRes.json().catch(() => ({}))) as ConfirmEnvelope;
    if (!streamRes.ok || streamBody.success === false || !streamBody.data?.file_url) {
      throw new Error(readUploadError(streamBody, `媒体上传失败 (${streamRes.status})`));
    }
    return { fileUrl: streamBody.data.file_url };
  }

  const presignBody = (await presignRes.json().catch(() => ({}))) as PresignEnvelope;
  const ticket = presignBody.data;
  if (!presignRes.ok || presignBody.success === false || !ticket?.upload_url || ticket.upload_method !== 'PUT') {
    throw new Error(readUploadError(presignBody, `无法获取上传凭证 (${presignRes.status})`));
  }

  const check = validatePresignUploadTarget(ticket.upload_url, ticket.upload_headers);
  if (!check.ok) {
    throw new Error(check.reason || '上传地址校验失败');
  }

  const fileBlobRes = await fetch(params.localUri);
  const blob = await fileBlobRes.blob();

  const putRes = await fetch(ticket.upload_url, {
    method: 'PUT',
    headers: check.cleanHeaders,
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
      file_size: params.fileSize,
    }),
  });
  const confirmBody = (await confirmRes.json().catch(() => ({}))) as ConfirmEnvelope;
  if (!confirmRes.ok || confirmBody.success === false || !confirmBody.data?.file_url) {
    throw new Error(readUploadError(confirmBody, `上传确认失败 (${confirmRes.status})`));
  }
  return { fileUrl: confirmBody.data.file_url };
}
