// Pure TypeScript ISO/IEC 18004 QR Code matrix generator (Byte mode, EC level M, versions 1-6).
// Zero external dependencies so vector QR posters render cleanly on iOS, Android, and Web.

export interface QrMatrix {
  version: number;
  size: number;
  modules: boolean[][];
}

interface VersionSpec {
  version: number;
  dataCodewords: number;
  ecCodewordsPerBlock: number;
  blocks: number[];
  alignments: number[];
}

// Capacity and Reed-Solomon specs for EC level M (versions 1 through 6).
const VERSION_SPECS: readonly VersionSpec[] = [
  { version: 1, dataCodewords: 16, ecCodewordsPerBlock: 10, blocks: [16], alignments: [] },
  { version: 2, dataCodewords: 28, ecCodewordsPerBlock: 16, blocks: [28], alignments: [6, 18] },
  { version: 3, dataCodewords: 44, ecCodewordsPerBlock: 26, blocks: [44], alignments: [6, 22] },
  { version: 4, dataCodewords: 64, ecCodewordsPerBlock: 18, blocks: [32, 32], alignments: [6, 26] },
  { version: 5, dataCodewords: 86, ecCodewordsPerBlock: 24, blocks: [43, 43], alignments: [6, 30] },
  { version: 6, dataCodewords: 108, ecCodewordsPerBlock: 16, blocks: [27, 27, 27, 27], alignments: [6, 34] },
];

// GF(256) exp and log tables with primitive polynomial 0x11d.
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function polyMul(p: number[], q: number[]): number[] {
  const out = new Array<number>(p.length + q.length - 1).fill(0);
  for (let i = 0; i < p.length; i += 1) {
    for (let j = 0; j < q.length; j += 1) {
      out[i + j] ^= gfMul(p[i], q[j]);
    }
  }
  return out;
}

function computeGeneratorPoly(degree: number): number[] {
  let g = [1];
  for (let i = 0; i < degree; i += 1) {
    g = polyMul(g, [1, GF_EXP[i]]);
  }
  return g;
}

function computeRsEcc(data: number[], ecLen: number): number[] {
  const gen = computeGeneratorPoly(ecLen);
  const rem = new Array<number>(data.length + ecLen).fill(0);
  for (let i = 0; i < data.length; i += 1) {
    rem[i] = data[i];
  }
  for (let i = 0; i < data.length; i += 1) {
    const coef = rem[i];
    if (coef !== 0) {
      for (let j = 1; j < gen.length; j += 1) {
        rem[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return rem.slice(data.length);
}

function utf8Encode(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const cp = text.codePointAt(i) ?? 0;
    if (cp > 0xffff) i += 1;
    if (cp <= 0x7f) {
      bytes.push(cp);
    } else if (cp <= 0x7ff) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp <= 0xffff) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return bytes;
}

function selectVersion(byteLen: number): VersionSpec {
  // Byte mode header: 4 bits mode + 8 bits length (v1-v9) + 4 bits terminator max.
  const requiredDataBytes = Math.ceil((4 + 8 + byteLen * 8) / 8);
  const spec = VERSION_SPECS.find((item) => item.dataCodewords >= requiredDataBytes);
  if (!spec) {
    throw new Error(`QR payload too long (${byteLen} bytes, max 106 bytes)`);
  }
  return spec;
}

function buildCodewords(bytes: number[], spec: VersionSpec): number[] {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };
  // Mode indicator 0100 (byte mode)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) {
    pushBits(b, 8);
  }
  const totalBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, totalBits - bits.length);
  pushBits(0, terminatorLen);
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j += 1) {
      val = (val << 1) | bits[i + j];
    }
    data.push(val);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (data.length < spec.dataCodewords) {
    data.push(padBytes[padIdx % 2]);
    padIdx += 1;
  }

  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  let offset = 0;
  for (const blockLen of spec.blocks) {
    const slice = data.slice(offset, offset + blockLen);
    offset += blockLen;
    dataBlocks.push(slice);
    eccBlocks.push(computeRsEcc(slice, spec.ecCodewordsPerBlock));
  }

  const interleaved: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const block of dataBlocks) {
      if (i < block.length) interleaved.push(block[i]);
    }
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i += 1) {
    for (const ecc of eccBlocks) {
      interleaved.push(ecc[i]);
    }
  }
  return interleaved;
}

function bchFormatBits(data5: number): number {
  let d = data5 << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i -= 1) {
    if ((d >> i) & 1) {
      d ^= poly << (i - 10);
    }
  }
  return ((data5 << 10) | d) ^ 0b101010000010010;
}

function maskCondition(maskId: number, row: number, col: number): boolean {
  switch (maskId) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7:
    default:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
  }
}

function placeFormatInfo(modules: boolean[][], size: number, maskId: number): void {
  // EC level M indicator = 00
  const format = bchFormatBits((0b00 << 3) | maskId);
  const bit = (i: number) => ((format >> i) & 1) === 1;

  // Top-left horizontal & vertical
  for (let i = 0; i <= 5; i += 1) modules[8][i] = bit(14 - i);
  modules[8][7] = bit(8);
  modules[8][8] = bit(7);
  modules[7][8] = bit(6);
  for (let i = 0; i <= 5; i += 1) modules[5 - i][8] = bit(i);

  // Bottom-left vertical & top-right horizontal
  for (let i = 0; i <= 6; i += 1) modules[size - 1 - i][8] = bit(14 - i);
  for (let i = 0; i <= 7; i += 1) modules[8][size - 8 + i] = bit(7 - i);
}

function computePenalty(modules: boolean[][], size: number): number {
  let penalty = 0;
  // Rule 1: runs of 5+ identical modules in rows/cols.
  for (let r = 0; r < size; r += 1) {
    let run = 1;
    for (let c = 1; c < size; c += 1) {
      if (modules[r][c] === modules[r][c - 1]) {
        run += 1;
      } else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  for (let c = 0; c < size; c += 1) {
    let run = 1;
    for (let r = 1; r < size; r += 1) {
      if (modules[r][c] === modules[r - 1][c]) {
        run += 1;
      } else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  // Rule 2: 2x2 blocks of identical modules.
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r][c];
      if (modules[r][c + 1] === v && modules[r + 1][c] === v && modules[r + 1][c + 1] === v) {
        penalty += 3;
      }
    }
  }
  // Rule 4: dark module balance.
  let dark = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r][c]) dark += 1;
    }
  }
  const pct = (dark * 100) / (size * size);
  const k = Math.floor(Math.abs(pct - 50) / 5);
  penalty += k * 10;
  return penalty;
}

function buildBaseMatrix(spec: VersionSpec): {
  size: number;
  modules: boolean[][];
  reserved: boolean[][];
} {
  const size = spec.version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const reserved = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  const setFixed = (r: number, c: number, val: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = val;
    reserved[r][c] = true;
  };

  const placeFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isBorder = inOuter && (dr === 0 || dr === 6 || dc === 0 || dc === 6);
        const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFixed(r, c, isBorder || isCenter);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  // Alignment patterns (skip corners overlapping finder patterns)
  for (const rCenter of spec.alignments) {
    for (const cCenter of spec.alignments) {
      if (reserved[rCenter][cCenter]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const isEdge = Math.abs(dr) === 2 || Math.abs(dc) === 2;
          const isDot = dr === 0 && dc === 0;
          setFixed(rCenter + dr, cCenter + dc, isEdge || isDot);
        }
      }
    }
  }

  // Dark module
  setFixed(4 * spec.version + 9, 8, true);

  // Reserve format info strips
  for (let i = 0; i <= 8; i += 1) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  for (let i = 0; i <= 7; i += 1) {
    reserved[8][size - 1 - i] = true;
  }
  for (let i = 0; i <= 6; i += 1) {
    reserved[size - 1 - i][8] = true;
  }

  return { size, modules, reserved };
}

export function generateQrMatrix(text: string): QrMatrix {
  const bytes = utf8Encode(text);
  const spec = selectVersion(bytes.length);
  const codewords = buildCodewords(bytes, spec);
  const { size, modules: baseModules, reserved } = buildBaseMatrix(spec);

  const dataBits: boolean[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i -= 1) {
      dataBits.push(((cw >> i) & 1) === 1);
    }
  }

  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestModules: boolean[][] = baseModules;

  for (let maskId = 0; maskId < 8; maskId += 1) {
    const candidate = baseModules.map((row) => [...row]);
    let bitIdx = 0;
    let upward = true;

    for (let col = size - 1; col > 0; col -= 2) {
      if (col === 6) col -= 1;
      for (let i = 0; i < size; i += 1) {
        const row = upward ? size - 1 - i : i;
        for (let dc = 0; dc < 2; dc += 1) {
          const c = col - dc;
          if (reserved[row][c]) continue;
          const rawBit = bitIdx < dataBits.length ? dataBits[bitIdx] : false;
          bitIdx += 1;
          candidate[row][c] = maskCondition(maskId, row, c) ? !rawBit : rawBit;
        }
      }
      upward = !upward;
    }

    placeFormatInfo(candidate, size, maskId);
    const penalty = computePenalty(candidate, size);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestModules = candidate;
    }
  }

  return {
    version: spec.version,
    size,
    modules: bestModules,
  };
}

export function buildQrSvgPath(matrix: QrMatrix, quietZone = 2): {
  viewBoxSize: number;
  path: string;
} {
  const viewBoxSize = matrix.size + quietZone * 2;
  const parts: string[] = [];
  for (let r = 0; r < matrix.size; r += 1) {
    let c = 0;
    while (c < matrix.size) {
      if (!matrix.modules[r][c]) {
        c += 1;
        continue;
      }
      const start = c;
      while (c < matrix.size && matrix.modules[r][c]) {
        c += 1;
      }
      const width = c - start;
      parts.push(`M${start + quietZone} ${r + quietZone}h${width}v1h-${width}z`);
    }
  }
  return { viewBoxSize, path: parts.join('') };
}
