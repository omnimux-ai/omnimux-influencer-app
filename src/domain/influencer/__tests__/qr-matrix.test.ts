import { describe, expect, it } from 'bun:test';
import { buildQrSvgPath, generateQrMatrix } from '../qr-matrix';

describe('pure TS QR matrix generator', () => {
  it('encodes the Starmiro referral landing URL into a valid square matrix with finder patterns', () => {
    const url = 'https://xingjingpai.pages.dev/?ref=STAR2345';
    const matrix = generateQrMatrix(url);

    expect(matrix.version).toBeGreaterThanOrEqual(2);
    expect(matrix.version).toBeLessThanOrEqual(4);
    expect(matrix.size).toBe(matrix.version * 4 + 17);
    expect(matrix.modules).toHaveLength(matrix.size);
    for (const row of matrix.modules) {
      expect(row).toHaveLength(matrix.size);
    }

    // Top-left, top-right, bottom-left finder corners must be dark modules.
    expect(matrix.modules[0][0]).toBe(true);
    expect(matrix.modules[3][3]).toBe(true);
    expect(matrix.modules[0][matrix.size - 1]).toBe(true);
    expect(matrix.modules[matrix.size - 1][0]).toBe(true);

    // Deterministic output for identical input.
    const second = generateQrMatrix(url);
    expect(second.modules).toEqual(matrix.modules);

    const svg = buildQrSvgPath(matrix, 2);
    expect(svg.viewBoxSize).toBe(matrix.size + 4);
    expect(svg.path.startsWith('M')).toBe(true);
    expect(svg.path.length).toBeGreaterThan(200);
  });

  it('rejects oversized payloads beyond version 6 EC-M capacity', () => {
    expect(() => generateQrMatrix('https://example.com/' + 'a'.repeat(120))).toThrow(
      /too long/i,
    );
  });
});
