// SPDX-License-Identifier: GPL-3.0-only
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  contrast,
  hexToOklch,
  hexToRgb,
  isHexColor,
  minContrast,
  mix,
  normalizeHex,
  oklchToHex,
} from '../../src/theme/color';
import { derive } from '../../src/theme/derive';
import { type ThemeTokens, TOKEN_KEYS } from '../../src/theme/types';

const NORMALIZED = /^#[0-9a-f]{6}$/;
const NUM_RUNS = 300;
const AA_TEXT = 4.5;
const UI = 3;

const hexDigits = (n: number) =>
  fc
    .array(fc.constantFrom(...'0123456789abcdefABCDEF'), { minLength: n, maxLength: n })
    .map((d) => d.join(''));

/** Any accepted hex form, mixed case. */
const anyHex = fc.oneof(hexDigits(3), hexDigits(4), hexDigits(6), hexDigits(8)).map((d) => `#${d}`);

/** Canonical #rrggbb, drawn uniformly over all 16.7M colors. */
const rrggbb = fc
  .integer({ min: 0, max: 0xffffff })
  .map((n) => `#${n.toString(16).padStart(6, '0')}`);

/** The largest per-channel difference between two colors, in 0..255 steps. */
const channelDiff = (a: string, b: string) => {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return Math.round(255 * Math.max(Math.abs(r1 - r2), Math.abs(g1 - g2), Math.abs(b1 - b2)));
};

describe('normalizeHex', () => {
  it('accepts every generated form and returns lowercase #rrggbb', () => {
    fc.assert(
      fc.property(anyHex, (hex) => {
        expect(isHexColor(hex)).toBe(true);
        expect(normalizeHex(hex)).toMatch(NORMALIZED);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('is idempotent', () => {
    fc.assert(
      fc.property(anyHex, (hex) => {
        const once = normalizeHex(hex);
        expect(normalizeHex(once)).toBe(once);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('contrast', () => {
  it('is symmetric and within 1..21', () => {
    fc.assert(
      fc.property(anyHex, anyHex, (a, b) => {
        const ab = contrast(a, b);
        expect(ab).toBe(contrast(b, a));
        expect(ab).toBeGreaterThanOrEqual(1);
        expect(ab).toBeLessThanOrEqual(21 + 1e-9);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('is 1 for a color against itself', () => {
    fc.assert(
      fc.property(anyHex, (a) => {
        expect(contrast(a, a)).toBe(1);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('OKLCH', () => {
  it('round trips every sRGB color within 1/255 per channel', () => {
    fc.assert(
      fc.property(rrggbb, (hex) => {
        expect(channelDiff(oklchToHex(hexToOklch(hex)), hex)).toBeLessThanOrEqual(1);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('maps any OKLCH input, in or out of gamut, to a valid hex', () => {
    const lch = fc.tuple(
      fc.double({ min: -0.5, max: 1.5, noNaN: true }),
      fc.double({ min: 0, max: 0.5, noNaN: true }),
      fc.double({ min: 0, max: 360, noNaN: true }),
    );
    fc.assert(
      fc.property(lch, (v) => {
        expect(oklchToHex(v)).toMatch(NORMALIZED);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('mixes to the endpoints at t=0 and t=1', () => {
    fc.assert(
      fc.property(rrggbb, rrggbb, (a, b) => {
        for (const [t, want] of [
          [0, a],
          [1, b],
        ] as const) {
          expect(channelDiff(mix(a, b, t), want)).toBeLessThanOrEqual(1);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('derive on arbitrary palettes', () => {
  // Uniform colors rarely land on the hard cases, so midtone grays (where neither black nor
  // white text clears 4.5:1 easily) and the extremes are drawn as often as arbitrary colors.
  const midGray = fc.integer({ min: 0x60, max: 0x90 }).map((v) => {
    const h = v.toString(16);
    return `#${h}${h}${h}`;
  });
  const token = fc.oneof(anyHex, midGray, fc.constantFrom('#000000', '#ffffff'));
  const palette = fc
    .tuple(...TOKEN_KEYS.map(() => token))
    .map(
      (hexes) =>
        Object.fromEntries(TOKEN_KEYS.map((k, i) => [k, hexes[i]])) as unknown as ThemeTokens,
    );

  // Regression: a color already at the end of its range that still missed the floor used to be
  // kept with no adjustment, so the miss was silent.
  it('reports body text it cannot bring to 4.5:1 (bg #7c7c7c, text #000000)', () => {
    const tokens: ThemeTokens = {
      bg: '#7c7c7c',
      main: '#000000',
      caret: '#000000',
      sub: '#000000',
      subAlt: '#000000',
      text: '#000000',
      error: '#000000',
      errorExtra: '#000000',
    };
    const { roles, adjustments } = derive({ tokens });
    expect(minContrast(roles.text, [roles.page, roles.surface, roles.elevated])).toBeLessThan(
      AA_TEXT,
    );
    expect(adjustments.find((a) => a.role === 'text')?.reason).toContain('as far as it goes');
  });

  /**
   * derive does not promise 4.5:1 for every palette (a #777777 page with a #737373 card has no
   * reachable body text color). What it promises is that a floor is either met on every ground
   * or reported as unreachable ("as far as it goes"), never silently missed.
   */
  it('meets each text and icon floor on every ground, or reports it unreachable', () => {
    fc.assert(
      fc.property(palette, (tokens) => {
        const { roles, adjustments } = derive({ tokens });
        for (const role of Object.keys(roles) as (keyof typeof roles)[]) {
          if (role !== 'hover' && role !== 'dark') expect(roles[role]).toMatch(NORMALIZED);
        }
        const grounds = [roles.page, roles.surface, roles.elevated];
        // Each floored role and its floor.
        const floors = [
          ['text', AA_TEXT],
          ['textSecondary', AA_TEXT],
          ['link', AA_TEXT],
          ['danger', AA_TEXT],
          ['accent', UI],
          ['like', UI],
          ['focus', UI],
        ] as const;
        for (const [role, floor] of floors) {
          const adjustment = adjustments.find((a) => a.role === role);
          if (adjustment?.reason.includes('as far as it goes')) continue;
          expect(
            minContrast(roles[role], grounds),
            `${role} ${roles[role]} on ${grounds.join(' ')}`,
          ).toBeGreaterThanOrEqual(floor);
        }
        // Button labels: 4.5:1, or else the better of black and white.
        expect(contrast(roles.onAccent, roles.accentFill)).toBeGreaterThanOrEqual(
          Math.min(
            AA_TEXT,
            Math.max(contrast('#000000', roles.accentFill), contrast('#ffffff', roles.accentFill)),
          ),
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
