import { describe, expect, it } from 'bun:test';
import {
  inspectIsoBmffGatewayCompliance,
  isGatewayVideoTimelineOrContainerError,
  shouldCheckLocalVideoForNormalization,
} from '../video-container-check';

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function makeBox(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + body.byteLength);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.byteLength, false);
  for (let i = 0; i < 4; i += 1) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(body, 8);
  return out;
}

function makeFtyp(brand = 'isom'): Uint8Array {
  const body = new Uint8Array(12);
  for (let i = 0; i < 4; i += 1) {
    body[i] = brand.charCodeAt(i);
    body[8 + i] = brand.charCodeAt(i);
  }
  return makeBox('ftyp', body);
}

function makeHdlr(handler: string): Uint8Array {
  const body = new Uint8Array(16);
  for (let i = 0; i < 4; i += 1) {
    body[8 + i] = handler.charCodeAt(i);
  }
  return makeBox('hdlr', body);
}

function makeMdhdV0(timescale: number, duration: number): Uint8Array {
  const body = new Uint8Array(24);
  const view = new DataView(body.buffer);
  view.setUint32(12, timescale, false);
  view.setUint32(16, duration, false);
  return makeBox('mdhd', body);
}

function makeStts(entries: [sampleCount: number, sampleDelta: number][]): Uint8Array {
  const body = new Uint8Array(8 + entries.length * 8);
  const view = new DataView(body.buffer);
  view.setUint32(4, entries.length, false);
  entries.forEach(([sc, sd], idx) => {
    view.setUint32(8 + idx * 8, sc, false);
    view.setUint32(12 + idx * 8, sd, false);
  });
  return makeBox('stts', body);
}

function makeDref(entryType = 'url ', entryFlags = 1): Uint8Array {
  const body = new Uint8Array(20);
  const view = new DataView(body.buffer);
  view.setUint32(0, 0, false);
  view.setUint32(4, 1, false);
  view.setUint32(8, 12, false);
  for (let i = 0; i < 4; i += 1) {
    body[12 + i] = entryType.charCodeAt(i);
  }
  view.setUint32(16, entryFlags, false);
  return makeBox('dref', body);
}

function makeElstV0(entries: [segmentDuration: number, mediaTime: number, rateFixed: number][]): Uint8Array {
  const body = new Uint8Array(8 + entries.length * 12);
  const view = new DataView(body.buffer);
  view.setUint32(4, entries.length, false);
  entries.forEach(([segDur, mediaTime, rateFixed], idx) => {
    view.setUint32(8 + idx * 12, segDur, false);
    view.setInt32(12 + idx * 12, mediaTime, false);
    view.setUint32(16 + idx * 12, rateFixed, false);
  });
  return makeBox('elst', body);
}

function makeElstV1(segmentDuration: bigint, mediaTime: bigint, rateFixed: number): Uint8Array {
  const body = new Uint8Array(28);
  const view = new DataView(body.buffer);
  body[0] = 1;
  view.setUint32(4, 1, false);
  view.setBigUint64(8, segmentDuration, false);
  view.setBigInt64(16, mediaTime, false);
  view.setUint32(24, rateFixed, false);
  return makeBox('elst', body);
}

function makeTrack(opts: {
  handler: string;
  elst?: Uint8Array;
  dref?: Uint8Array;
  timescale?: number;
  stts?: Uint8Array;
}): Uint8Array {
  const children: Uint8Array[] = [];
  if (opts.elst) {
    children.push(makeBox('edts', opts.elst));
  }
  const minfChildren: Uint8Array[] = [makeBox('dinf', opts.dref ?? makeDref())];
  if (opts.stts) {
    minfChildren.push(makeBox('stbl', opts.stts));
  }
  children.push(
    makeBox(
      'mdia',
      concatBytes(
        makeMdhdV0(opts.timescale ?? 15360, 15360 * 5),
        makeHdlr(opts.handler),
        makeBox('minf', concatBytes(...minfChildren)),
      ),
    ),
  );
  return makeBox('trak', concatBytes(...children));
}

function makeMP4(tracks: Uint8Array[], extraTopBoxes: Uint8Array[] = []): Uint8Array {
  return concatBytes(
    makeFtyp(),
    makeBox('moov', concatBytes(...tracks)),
    ...extraTopBoxes,
    makeBox('mdat', new Uint8Array(16)),
  );
}

describe('inspectIsoBmffGatewayCompliance', () => {
  it('accepts a compliant single-video + AAC MP4 with 1-entry elst and self-contained url dref', () => {
    const bytes = makeMP4([
      makeTrack({
        handler: 'vide',
        elst: makeElstV0([[18017, 1280, 65536]]),
        stts: makeStts([[150, 512]]), // 15360 / 512 = 30 fps
      }),
      makeTrack({
        handler: 'soun',
        timescale: 44100,
        elst: makeElstV0([[17995, 1024, 65536]]),
      }),
    ]);

    const res = inspectIsoBmffGatewayCompliance(bytes);
    expect(res.compliant).toBe(true);
    expect(res.reason).toBe('ok');
    expect(res.videoTrackCount).toBe(1);
    expect(res.audioTrackCount).toBe(1);
    expect(res.otherTrackCount).toBe(0);
    expect(res.estimatedFps).toBeCloseTo(30, 3);
  });

  it('rejects 2-entry A/V offset edit lists with elst_multi_entry', () => {
    const bytes = makeMP4([
      makeTrack({ handler: 'vide', elst: makeElstV0([[13017, 1280, 65536]]) }),
      makeTrack({
        handler: 'soun',
        elst: makeElstV0([
          [68, -1, 65536],
          [12934, 0, 65536],
        ]),
      }),
    ]);

    const res = inspectIsoBmffGatewayCompliance(bytes);
    expect(res.compliant).toBe(false);
    expect(res.reason).toBe('elst_multi_entry');
  });

  it('rejects single-entry elst with negative mediaTime', () => {
    const bytes = makeMP4([
      makeTrack({ handler: 'vide', elst: makeElstV0([[5000, -1, 65536]]) }),
    ]);

    const res = inspectIsoBmffGatewayCompliance(bytes);
    expect(res.compliant).toBe(false);
    expect(res.reason).toBe('elst_negative_media_time');
  });

  it('rejects single-entry elst with non-unity dwell rate', () => {
    const bytes = makeMP4([
      makeTrack({ handler: 'vide', elst: makeElstV0([[5000, 0, 0]]) }),
    ]);

    const res = inspectIsoBmffGatewayCompliance(bytes);
    expect(res.compliant).toBe(false);
    expect(res.reason).toBe('elst_unsupported_rate');
  });

  it('rejects QuickTime alis and external url dref entries', () => {
    const alisBytes = makeMP4([
      makeTrack({ handler: 'vide', dref: makeDref('alis', 1) }),
    ]);
    expect(inspectIsoBmffGatewayCompliance(alisBytes).reason).toBe('dref_non_url');

    const externalUrlBytes = makeMP4([
      makeTrack({ handler: 'vide', dref: makeDref('url ', 0) }),
    ]);
    expect(inspectIsoBmffGatewayCompliance(externalUrlBytes).reason).toBe('dref_non_url');
  });

  it('rejects fragmented MP4 containing moof or mvex', () => {
    const withMoof = makeMP4(
      [makeTrack({ handler: 'vide' })],
      [makeBox('moof', new Uint8Array(8))],
    );
    expect(inspectIsoBmffGatewayCompliance(withMoof).reason).toBe('fragmented');

    const withMvex = concatBytes(
      makeFtyp(),
      makeBox('moov', concatBytes(makeTrack({ handler: 'vide' }), makeBox('mvex', new Uint8Array(8)))),
    );
    expect(inspectIsoBmffGatewayCompliance(withMvex).reason).toBe('fragmented');
  });

  it('rejects MOV/MP4 containing extra non-AV tracks such as tmcd', () => {
    const bytes = makeMP4([
      makeTrack({ handler: 'vide' }),
      makeTrack({ handler: 'soun' }),
      makeTrack({ handler: 'tmcd' }),
    ]);

    const res = inspectIsoBmffGatewayCompliance(bytes);
    expect(res.compliant).toBe(false);
    expect(res.reason).toBe('unsupported_tracks');
    expect(res.otherTrackCount).toBe(1);
  });

  it('rejects videos whose stts/mdhd frame rate is outside [24, 60] fps', () => {
    const lowFps = makeMP4([
      makeTrack({
        handler: 'vide',
        timescale: 15000,
        stts: makeStts([[75, 1000]]), // 15 fps
      }),
    ]);
    expect(inspectIsoBmffGatewayCompliance(lowFps).reason).toBe('fps_out_of_range');

    const highFps = makeMP4([
      makeTrack({
        handler: 'vide',
        timescale: 120000,
        stts: makeStts([[240, 1000]]), // 120 fps
      }),
    ]);
    expect(inspectIsoBmffGatewayCompliance(highFps).reason).toBe('fps_out_of_range');
  });

  it('validates 64-bit elst v1 and rejects truncated or tiny boxes safely', () => {
    const validV1 = makeMP4([
      makeTrack({ handler: 'vide', elst: makeElstV1(18000n, 1280n, 65536) }),
    ]);
    expect(inspectIsoBmffGatewayCompliance(validV1).compliant).toBe(true);

    const negV1 = makeMP4([
      makeTrack({ handler: 'vide', elst: makeElstV1(18000n, -1n, 65536) }),
    ]);
    expect(inspectIsoBmffGatewayCompliance(negV1).reason).toBe('elst_negative_media_time');

    expect(inspectIsoBmffGatewayCompliance(new Uint8Array(4)).reason).toBe('too_small');

    const truncated = new Uint8Array([0, 0, 1, 0, 0x6d, 0x6f, 0x6f, 0x76, 0, 0, 0, 0]);
    expect(inspectIsoBmffGatewayCompliance(truncated).reason).toBe('invalid_box');
  });
});

describe('isGatewayVideoTimelineOrContainerError', () => {
  it('matches known gateway timeline, container, codec, and fps rejections', () => {
    expect(isGatewayVideoTimelineOrContainerError(new Error('视频编辑时间线不受支持'))).toBe(true);
    expect(isGatewayVideoTimelineOrContainerError({ code: 'reference_video_invalid', message: 'bad' })).toBe(true);
    expect(isGatewayVideoTimelineOrContainerError(new Error('视频呈现时间线不完整或不受支持'))).toBe(true);
    expect(isGatewayVideoTimelineOrContainerError(new Error('参考视频必须为单画面MP4或MOV'))).toBe(true);
    expect(isGatewayVideoTimelineOrContainerError(new Error('参考视频帧率必须在每秒24至60帧之间'))).toBe(true);
    expect(isGatewayVideoTimelineOrContainerError(new Error('参考视频音轨编码不符合要求'))).toBe(true);
  });

  it('ignores unrelated auth, quota, or network errors', () => {
    expect(isGatewayVideoTimelineOrContainerError(new Error('网络异常，请稍后重试'))).toBe(false);
    expect(isGatewayVideoTimelineOrContainerError({ code: 'insufficient_credits', message: '星钻不足' })).toBe(false);
    expect(isGatewayVideoTimelineOrContainerError(null)).toBe(false);
  });
});

describe('shouldCheckLocalVideoForNormalization', () => {
  it('returns true only for file:// URIs', () => {
    expect(shouldCheckLocalVideoForNormalization('file:///var/mobile/video.mp4')).toBe(true);
    expect(shouldCheckLocalVideoForNormalization('https://files.omnimux.ai/v.mp4')).toBe(false);
    expect(shouldCheckLocalVideoForNormalization('mock://demo.mp4')).toBe(false);
    expect(shouldCheckLocalVideoForNormalization(undefined)).toBe(false);
  });
});
