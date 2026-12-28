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

  it('places identical ISO-compliant BCH(15,5) format info strips in primary and backup locations', () => {
    const matrix = generateQrMatrix('https://xingjingpai.pages.dev/?ref=STAR2345');
    const { size, modules } = matrix;

    // Primary strip (top-left): bits 14..0.
    let primary = 0;
    for (let i = 0; i <= 5; i += 1) primary = (primary << 1) | (modules[8][i] ? 1 : 0);
    primary = (primary << 1) | (modules[8][7] ? 1 : 0);
    primary = (primary << 1) | (modules[8][8] ? 1 : 0);
    primary = (primary << 1) | (modules[7][8] ? 1 : 0);
    for (let i = 5; i >= 0; i -= 1) primary = (primary << 1) | (modules[i][8] ? 1 : 0);

    // Backup strip (bottom-left bits 14..8, top-right bits 7..0).
    let backup = 0;
    for (let i = 0; i <= 6; i += 1) backup = (backup << 1) | (modules[size - 1 - i][8] ? 1 : 0);
    for (let i = 0; i <= 7; i += 1) backup = (backup << 1) | (modules[8][size - 8 + i] ? 1 : 0);

    expect(primary).toBe(backup);

    // Unmask and verify BCH(15,5) remainder is 0 with EC level M (0b00).
    const unmasked = primary ^ 0b101010000010010;
    expect((unmasked >> 13) & 0b11).toBe(0b00);
    let rem = unmasked;
    const poly = 0b10100110111;
    for (let i = 14; i >= 10; i -= 1) {
      if ((rem >> i) & 1) {
        rem ^= poly << (i - 10);
      }
    }
    expect(rem).toBe(0);
  });

  it('rejects oversized payloads beyond version 6 EC-M capacity', () => {
    expect(() => generateQrMatrix('https://example.com/' + 'a'.repeat(120))).toThrow(
      /too long/i,
    );
  });
});
