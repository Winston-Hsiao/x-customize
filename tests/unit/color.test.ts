// SPDX-License-Identifier: GPL-3.0-only
import { describe, expect, it } from 'vitest';
import {
  contrast,
  deltaE,
  ensureContrast,
  hexToOklch,
  isDark,
  isHexColor,
  minContrast,
  mix,
  mixOklab,
  normalizeHex,
  oklchToHex,
} from '../../src/theme/color';

describe('contrast', () => {
  it('matches the WCAG reference values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    // #777 on white is the textbook 4.48:1 case.
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });
});

describe('hex handling', () => {
  it('normalizes short and long forms and drops alpha', () => {
    expect(normalizeHex('#FFF')).toBe('#ffffff');
    expect(normalizeHex('#1a2B3c')).toBe('#1a2b3c');
    expect(normalizeHex('#1a2b3c80')).toBe('#1a2b3c');
  });

  it('validates hex input', () => {
    expect(isHexColor('#abc')).toBe(true);
    expect(isHexColor('#aabbccdd')).toBe(true);
    expect(isHexColor('abc')).toBe(false);
    expect(isHexColor('#abcde')).toBe(false);
    expect(isHexColor('red')).toBe(false);
  });
});

describe('oklch', () => {
  it('round-trips in-gamut colors', () => {
    for (const hex of ['#e2b714', '#282a36', '#bd93f9', '#00e980', '#ffffff', '#000000']) {
      expect(oklchToHex(hexToOklch(hex))).toBe(hex);
    }
  });

  it('gamut-maps out-of-range chroma instead of clipping to garbage', () => {
    const out = oklchToHex([0.7, 0.9, 140]);
    expect(out).toMatch(/^#[0-9a-f]{6}$/);
    expect(hexToOklch(out)[2]).toBeGreaterThan(120);
    expect(hexToOklch(out)[2]).toBeLessThan(160);
  });

  it('classifies dark and light backgrounds', () => {
    expect(isDark('#323437')).toBe(true);
    expect(isDark('#e1e1e3')).toBe(false);
  });
});

describe('mix', () => {
  it('returns the endpoints at t = 0 and t = 1', () => {
    expect(mix('#123456', '#abcdef', 0)).toBe('#123456');
    expect(mix('#123456', '#abcdef', 1)).toBe('#abcdef');
  });

  it('keeps a neutral from turning muddy when mixed with a hue', () => {
    const [, c] = hexToOklch(mix('#000000', '#00e980', 0.5));
    expect(c).toBeGreaterThan(0.05);
  });
});

describe('ensureContrast', () => {
  it('leaves passing colors alone', () => {
    expect(ensureContrast('#ffffff', '#000000', 4.5)).toEqual({ hex: '#ffffff', met: true });
  });

  it('moves failing colors just far enough, keeping their hue', () => {
    const { hex, met } = ensureContrast('#646669', '#323437', 4.5);
    expect(met).toBe(true);
    expect(contrast(hex, '#323437')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hex, '#323437')).toBeLessThan(5);
    expect(deltaE(hex, '#646669')).toBeLessThan(0.3);
  });

  it('pushes the other way on light backgrounds', () => {
    const { hex } = ensureContrast('#e2b714', '#e1e1e3', 4.5);
    expect(contrast(hex, '#e1e1e3')).toBeGreaterThanOrEqual(4.5);
    expect(hexToOklch(hex)[0]).toBeLessThan(hexToOklch('#e2b714')[0]);
  });

  it('takes the direction that can reach the target on a midtone ground', () => {
    // #828282 counts as light, yet white only reaches 3.8:1; black reaches 5.5:1.
    const { hex, met } = ensureContrast('#7a7a7a', '#828282', 4.5);
    expect(met).toBe(true);
    expect(contrast(hex, '#828282')).toBeGreaterThanOrEqual(4.5);
    expect(hexToOklch(hex)[0]).toBeLessThan(hexToOklch('#7a7a7a')[0]);
  });

  it('holds every ground at once', () => {
    const grounds = ['#323437', '#2c2e31', '#45484c'];
    const { hex, met } = ensureContrast('#646669', grounds, 4.5);
    expect(met).toBe(true);
    expect(minContrast(hex, grounds)).toBeGreaterThanOrEqual(4.5);
  });

  it('says so when no lightness reaches the target', () => {
    // Black and mid-gray grounds: white only reaches 3.9:1 on the gray, black 1:1 on black.
    const grounds = ['#000000', '#808080'];
    const { hex, met } = ensureContrast('#808080', grounds, 4.5);
    expect(met).toBe(false);
    expect(minContrast(hex, grounds)).toBeLessThan(4.5);
    expect(minContrast(hex, grounds)).toBeGreaterThan(minContrast('#808080', grounds));
  });
});

describe('mixOklab', () => {
  it('matches CSS color-mix(in oklab) at the endpoints and midpoint', () => {
    expect(mixOklab('#123456', '#abcdef', 0)).toBe('#123456');
    expect(mixOklab('#123456', '#abcdef', 1)).toBe('#abcdef');
    // color-mix(in oklab, black, white) is oklab L 0.5, i.e. #636363.
    expect(mixOklab('#000000', '#ffffff', 0.5)).toBe('#636363');
  });
});
