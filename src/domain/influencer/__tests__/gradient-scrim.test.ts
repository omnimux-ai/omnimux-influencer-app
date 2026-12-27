import { describe, expect, it } from 'bun:test';
import { compileGradientScrimCss } from '../gradient-scrim';

describe('compileGradientScrimCss', () => {
  it('returns empty string for empty stops and duplicates single stop for RN compatibility', () => {
    expect(compileGradientScrimCss([])).toBe('');
    expect(
      compileGradientScrimCss([{ offset: '0%', color: '#09090B', opacity: 0.5 }]),
    ).toBe('linear-gradient(to bottom, rgba(9, 9, 11, 0.5) 0%, rgba(9, 9, 11, 0.5) 0%)');
  });

  it('compiles 3/4/6/8-digit hex and rgb/rgba colors with stop opacity multiplication', () => {
    expect(
      compileGradientScrimCss([
        { offset: '0%', color: '#0f0', opacity: 0.5 },
        { offset: '50%', color: '#0f08', opacity: 0.5 },
        { offset: '100%', color: '#09090B80', opacity: 0.5 },
      ]),
    ).toBe(
      'linear-gradient(to bottom, rgba(0, 255, 0, 0.5) 0%, rgba(0, 255, 0, 0.2667) 50%, rgba(9, 9, 11, 0.251) 100%)',
    );

    expect(
      compileGradientScrimCss(
        [
          { offset: '0%', color: 'rgb(19, 19, 22)', opacity: 0 },
          { offset: '100%', color: 'rgba(19, 19, 22, 0.8)', opacity: 0.5 },
        ],
        'horizontal',
      ),
    ).toBe(
      'linear-gradient(to right, rgba(19, 19, 22, 0) 0%, rgba(19, 19, 22, 0.4) 100%)',
    );
  });

  it('clamps out-of-range opacity and returns deterministic cached results', () => {
    const stops = [
      { offset: '55%', color: '#09090B', opacity: -0.2 },
      { offset: '100%', color: '#09090B', opacity: 1.5 },
    ];
    const first = compileGradientScrimCss(stops);
    const second = compileGradientScrimCss(stops);
    expect(first).toBe('linear-gradient(to bottom, rgba(9, 9, 11, 0) 55%, rgba(9, 9, 11, 1) 100%)');
    expect(second).toBe(first);
  });
});
