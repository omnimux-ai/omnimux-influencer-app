export type IsoBmffComplianceReason =
  | 'ok'
  | 'too_small'
  | 'invalid_box'
  | 'depth_or_count_limit'
  | 'fragmented'
  | 'dref_non_url'
  | 'elst_multi_entry'
  | 'elst_negative_media_time'
  | 'elst_unsupported_rate'
  | 'elst_invalid'
  | 'unsupported_tracks'
  | 'fps_out_of_range';

export interface IsoBmffComplianceResult {
  compliant: boolean;
  reason: IsoBmffComplianceReason;
  videoTrackCount: number;
  audioTrackCount: number;
  otherTrackCount: number;
  estimatedFps?: number;
}

const MAX_BOX_DEPTH = 8;
const MAX_BOX_COUNT = 4096;
const MAX_ELST_MEDIA_TIME = 1_000_000_000;
const UNITY_FIXED_RATE_16_16 = 65536;
const MIN_ALLOWED_FPS = 24;
const MAX_ALLOWED_FPS = 60;

const CONTAINER_BOX_TYPES = new Set([
  'moov',
  'trak',
  'edts',
  'mdia',
  'minf',
  'dinf',
  'stbl',
]);

const GATEWAY_VIDEO_TIMELINE_ERROR_PATTERN =
  /视频编辑时间线不受支持|视频呈现时间线不完整或不受支持|视频时间线|参考视频必须为单画面MP4或MOV|参考视频包含不受支持的数据流|参考视频帧率必须在每秒24至60帧之间|参考视频像素比例不受支持|参考视频编码必须为H\.264或H\.265|参考视频音轨编码不符合要求/;

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    ((bytes[offset + 1] << 16) >>> 0) +
    ((bytes[offset + 2] << 8) >>> 0) +
    bytes[offset + 3]
  );
}

function readInt32BE(bytes: Uint8Array, offset: number): number {
  return readUint32BE(bytes, offset) | 0;
}

function readBigUint64BE(bytes: Uint8Array, offset: number): bigint {
  const high = BigInt(readUint32BE(bytes, offset));
  const low = BigInt(readUint32BE(bytes, offset + 4));
  return (high << 32n) | low;
}

function readBigInt64BE(bytes: Uint8Array, offset: number): bigint {
  return BigInt.asIntN(64, readBigUint64BE(bytes, offset));
}

function readFourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

interface TrackFrameTiming {
  handler: string;
  timescale: number;
  sampleCount: number;
  totalDuration: number;
}

/**
 * Inspects raw ISOBMFF (MP4/MOV) bytes against the Gateway reference-video
 * atom-envelope rules before upload so non-compliant files can be normalized on-device.
 */
export function inspectIsoBmffGatewayCompliance(bytes: Uint8Array): IsoBmffComplianceResult {
  const size = bytes.byteLength;
  const fail = (
    reason: IsoBmffComplianceReason,
    videoTrackCount: number,
    audioTrackCount: number,
    otherTrackCount: number,
    estimatedFps?: number,
  ): IsoBmffComplianceResult => ({
    compliant: false,
    reason,
    videoTrackCount,
    audioTrackCount,
    otherTrackCount,
    ...(estimatedFps !== undefined ? { estimatedFps } : {}),
  });

  if (size < 12) {
    return fail('too_small', 0, 0, 0);
  }

  let boxCount = 0;
  let videoTrackCount = 0;
  let audioTrackCount = 0;
  let otherTrackCount = 0;
  let firstError: IsoBmffComplianceReason | null = null;
  const trackTimings: TrackFrameTiming[] = [];

  const walk = (
    start: number,
    end: number,
    depth: number,
    currentTrack: TrackFrameTiming | null,
  ): void => {
    if (firstError !== null) return;
    if (depth > MAX_BOX_DEPTH || end > size) {
      firstError = 'depth_or_count_limit';
      return;
    }

    let pos = start;
    while (pos < end) {
      if (firstError !== null) return;
      boxCount += 1;
      if (boxCount > MAX_BOX_COUNT) {
        firstError = 'depth_or_count_limit';
        return;
      }
      if (end - pos < 8) {
        firstError = 'invalid_box';
        return;
      }

      let length = readUint32BE(bytes, pos);
      const boxType = readFourCC(bytes, pos + 4);
      let headerSize = 8;

      if (length === 1) {
        if (end - pos < 16) {
          firstError = 'invalid_box';
          return;
        }
        const extSize = readBigUint64BE(bytes, pos + 8);
        if (extSize > BigInt(end - pos) || extSize > BigInt(Number.MAX_SAFE_INTEGER)) {
          firstError = 'invalid_box';
          return;
        }
        length = Number(extSize);
        headerSize = 16;
      } else if (length === 0) {
        length = end - pos;
      }

      if (length < headerSize || length > end - pos) {
        firstError = 'invalid_box';
        return;
      }

      const body = pos + headerSize;
      const bodyLen = length - headerSize;

      if (boxType === 'moof' || boxType === 'mvex') {
        firstError = 'fragmented';
        return;
      }

      if (CONTAINER_BOX_TYPES.has(boxType)) {
        if (boxType === 'trak' && depth === 1) {
          const track: TrackFrameTiming = {
            handler: '',
            timescale: 0,
            sampleCount: 0,
            totalDuration: 0,
          };
          trackTimings.push(track);
          walk(body, pos + length, depth + 1, track);
        } else {
          walk(body, pos + length, depth + 1, currentTrack);
        }
      } else if (boxType === 'hdlr' && depth === 3 && currentTrack) {
        if (bodyLen >= 12) {
          const handler = readFourCC(bytes, body + 8);
          currentTrack.handler = handler;
          if (handler === 'vide') {
            videoTrackCount += 1;
          } else if (handler === 'soun') {
            audioTrackCount += 1;
          } else {
            otherTrackCount += 1;
          }
        } else {
          otherTrackCount += 1;
        }
      } else if (boxType === 'mdhd' && depth === 3 && currentTrack) {
        if (bodyLen >= 20) {
          const version = bytes[body];
          if (version === 0) {
            currentTrack.timescale = readUint32BE(bytes, body + 12);
          } else if (version === 1 && bodyLen >= 28) {
            currentTrack.timescale = readUint32BE(bytes, body + 20);
          }
        }
      } else if (boxType === 'stts' && depth === 5 && currentTrack) {
        if (bodyLen >= 8) {
          const entryCount = readUint32BE(bytes, body + 4);
          const maxEntries = Math.floor((bodyLen - 8) / 8);
          const count = Math.min(entryCount, maxEntries);
          let samples = 0;
          let duration = 0;
          for (let i = 0; i < count; i += 1) {
            const entryOffset = body + 8 + i * 8;
            const sc = readUint32BE(bytes, entryOffset);
            const sd = readUint32BE(bytes, entryOffset + 4);
            samples += sc;
            duration += sc * sd;
          }
          currentTrack.sampleCount = samples;
          currentTrack.totalDuration = duration;
        }
      } else if (boxType === 'dref') {
        if (bodyLen !== 20) {
          firstError = 'dref_non_url';
          return;
        }
        const versionAndFlags = readUint32BE(bytes, body);
        const entryCount = readUint32BE(bytes, body + 4);
        const entrySize = readUint32BE(bytes, body + 8);
        const entryType = readFourCC(bytes, body + 12);
        const entryFlags = readUint32BE(bytes, body + 16);
        if (
          versionAndFlags !== 0 ||
          entryCount !== 1 ||
          entrySize !== 12 ||
          entryType !== 'url ' ||
          entryFlags !== 1
        ) {
          firstError = 'dref_non_url';
          return;
        }
      } else if (boxType === 'elst') {
        if (bodyLen < 8) {
          firstError = 'elst_invalid';
          return;
        }
        const version = bytes[body];
        if (bytes[body + 1] !== 0 || bytes[body + 2] !== 0 || bytes[body + 3] !== 0) {
          firstError = 'elst_invalid';
          return;
        }
        const entryCount = readUint32BE(bytes, body + 4);
        if (entryCount !== 1) {
          firstError = 'elst_multi_entry';
          return;
        }
        let mediaTime: bigint;
        if (version === 0 && bodyLen === 20) {
          mediaTime = BigInt(readInt32BE(bytes, body + 12));
        } else if (version === 1 && bodyLen === 28) {
          mediaTime = readBigInt64BE(bytes, body + 16);
        } else {
          firstError = 'elst_invalid';
          return;
        }
        if (mediaTime < 0n) {
          firstError = 'elst_negative_media_time';
          return;
        }
        if (mediaTime > BigInt(MAX_ELST_MEDIA_TIME)) {
          firstError = 'elst_invalid';
          return;
        }
        const rate = readUint32BE(bytes, body + bodyLen - 4);
        if (rate !== UNITY_FIXED_RATE_16_16) {
          firstError = 'elst_unsupported_rate';
          return;
        }
      }

      pos += length;
    }
  };

  walk(0, size, 0, null);

  let estimatedFps: number | undefined;
  const videoTiming = trackTimings.find((track) => track.handler === 'vide');
  if (
    videoTiming &&
    videoTiming.timescale > 0 &&
    videoTiming.sampleCount > 0 &&
    videoTiming.totalDuration > 0
  ) {
    const fps = (videoTiming.sampleCount * videoTiming.timescale) / videoTiming.totalDuration;
    if (Number.isFinite(fps) && fps > 0) {
      estimatedFps = fps;
    }
  }

  if (firstError !== null) {
    return fail(firstError, videoTrackCount, audioTrackCount, otherTrackCount, estimatedFps);
  }

  if (videoTrackCount !== 1 || audioTrackCount > 1 || otherTrackCount > 0) {
    return fail('unsupported_tracks', videoTrackCount, audioTrackCount, otherTrackCount, estimatedFps);
  }

  if (
    estimatedFps !== undefined &&
    (estimatedFps < MIN_ALLOWED_FPS || estimatedFps > MAX_ALLOWED_FPS)
  ) {
    return fail('fps_out_of_range', videoTrackCount, audioTrackCount, otherTrackCount, estimatedFps);
  }

  return {
    compliant: true,
    reason: 'ok',
    videoTrackCount,
    audioTrackCount,
    otherTrackCount,
    ...(estimatedFps !== undefined ? { estimatedFps } : {}),
  };
}

/**
 * Returns true when a Gateway error indicates the reference video's container,
 * edit list, tracks, frame rate, or codec envelope was rejected.
 */
export function isGatewayVideoTimelineOrContainerError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return typeof error === 'string' && GATEWAY_VIDEO_TIMELINE_ERROR_PATTERN.test(error);
  }
  const candidate = error as { code?: unknown; message?: unknown };
  if (candidate.code === 'reference_video_invalid') {
    return true;
  }
  if (typeof candidate.message === 'string') {
    return GATEWAY_VIDEO_TIMELINE_ERROR_PATTERN.test(candidate.message);
  }
  return false;
}

/**
 * Only local `file://` videos can be inspected and normalized directly on-device.
 */
export function shouldCheckLocalVideoForNormalization(uri?: string | null): boolean {
  if (typeof uri !== 'string') return false;
  const trimmed = uri.trim().toLowerCase();
  return trimmed.startsWith('file://');
}
