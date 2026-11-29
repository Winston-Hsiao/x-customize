// SPDX-License-Identifier: GPL-3.0-only
// Small color toolkit: hex <-> sRGB <-> OKLCH, WCAG 2.x contrast, OKLCH mixing.
// No dependencies; everything the theme engine needs to keep derived colors readable.

export type Rgb = [number, number, number];
export type Oklch = [number, number, number];

/** Parses #rgb, #rgba, #rrggbb or #rrggbbaa into 0..1 sRGB (alpha is dropped). */
export function hexToRgb(hex: string): Rgb {
  let h = hex.trim().replace(/^#/, '');
  if (h.length <= 4) h = [...h].map((c) => c + c).join('');
  const n = (i: number) => Number.parseInt(h.slice(i, i + 2), 16) / 255;
  return [n(0), n(2), n(4)];
}

export function rgbToHex(rgb: Rgb): string {
  const part = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${part(rgb[0])}${part(rgb[1])}${part(rgb[2])}`;
}

export function isHexColor(value: string): boolean {
  return /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim());
}

/** Normalizes any accepted hex form to lowercase #rrggbb. */
export function normalizeHex(hex: string): string {
  return rgbToHex(hexToRgb(hex));
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio, 1..21. */
export function contrast(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

export function hexToOklch(hex: string): Oklch {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}

function oklchToLinearRgb([L, C, H]: Oklch): Rgb {
  const A = C * Math.cos((H * Math.PI) / 180);
  const B = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** OKLCH -> hex, reducing chroma until the color fits sRGB (hue and lightness preserved). */
export function oklchToHex(lch: Oklch): string {
  const L = Math.min(1, Math.max(0, lch[0]));
  let C = lch[1];
  const H = lch[2];
  for (let i = 0; i < 40; i++) {
    const rgb = oklchToLinearRgb([L, C, H]);
    if (rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4)) return rgbToHex(rgb);
    C *= 0.93;
  }
  return rgbToHex(oklchToLinearRgb([L, 0, H]));
}

/** Equivalent of CSS `color-mix(in oklch, a, b t)` (shorter hue), returned as hex. */
export function mix(a: string, b: string, t: number): string {
  const p = hexToOklch(a);
  const q = hexToOklch(b);
  let h1 = p[2];
  let h2 = q[2];
  // Only a true gray has no hue (CSS's powerless hue); a faint tint keeps its own.
  if (p[1] < 1e-4) h1 = h2;
  if (q[1] < 1e-4) h2 = h1;
  let dh = h2 - h1;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  return oklchToHex([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, h1 + dh * t]);
}

/** Equivalent of CSS `color-mix(in oklab, a, b t)`, returned as hex. */
export function mixOklab(a: string, b: string, t: number): string {
  const [L1, C1, H1] = hexToOklch(a);
  const [L2, C2, H2] = hexToOklch(b);
  const rad = Math.PI / 180;
  const A = C1 * Math.cos(H1 * rad) * (1 - t) + C2 * Math.cos(H2 * rad) * t;
  const B = C1 * Math.sin(H1 * rad) * (1 - t) + C2 * Math.sin(H2 * rad) * t;
  return oklchToHex([L1 + (L2 - L1) * t, Math.hypot(A, B), (Math.atan2(B, A) / rad + 360) % 360]);
}

export function isDark(hex: string): boolean {
  return hexToOklch(hex)[0] < 0.6;
}

/** The weakest contrast of `fg` against any of `grounds`. */
export function minContrast(fg: string, grounds: readonly string[]): number {
  return Math.min(...grounds.map((bg) => contrast(fg, bg)));
}

export interface ContrastFix {
  hex: string;
  /** False when no lightness of this hue reaches the target on every ground. */
  met: boolean;
}

const SCAN_STEPS = 32;

/**
 * Moves the OKLCH lightness of `fg` (keeping chroma and hue as far as sRGB allows) the shortest
 * distance that reaches `target` contrast against every ground. Both directions are tried, so a
 * midtone ground gets whichever of lighter or darker actually works. When neither does, the
 * lightness with the best worst-case contrast is returned with `met: false`.
 */
export function ensureContrast(
  fg: string,
  grounds: string | readonly string[],
  target: number,
): ContrastFix {
  const bgs = typeof grounds === 'string' ? [grounds] : grounds;
  if (minContrast(fg, bgs) >= target) return { hex: fg, met: true };
  const [L0, C, H] = hexToOklch(fg);
  const at = (L: number) => oklchToHex([L, C, H]);
  let best = { hex: fg, score: minContrast(fg, bgs) };
  let found: { hex: string; distance: number } | undefined;

  for (const end of [1, 0]) {
    let prev = L0;
    for (let i = 1; i <= SCAN_STEPS; i++) {
      const L = L0 + ((end - L0) * i) / SCAN_STEPS;
      const hex = at(L);
      const score = minContrast(hex, bgs);
      if (score > best.score) best = { hex, score };
      if (score < target) {
        prev = L;
        continue;
      }
      // The first passing step: bisect back towards the last failing one for the closest pass.
      let fail = prev;
      let pass = L;
      for (let j = 0; j < 20; j++) {
        const mid = (fail + pass) / 2;
        if (minContrast(at(mid), bgs) >= target) pass = mid;
        else fail = mid;
      }
      const distance = Math.abs(pass - L0);
      if (!found || distance < found.distance) found = { hex: at(pass), distance };
      break;
    }
  }
  return found ? { hex: found.hex, met: true } : { hex: best.hex, met: false };
}

/** Distance between two colors in OKLab, a rough "do these look the same" measure. */
export function deltaE(a: string, b: string): number {
  const [L1, C1, h1] = hexToOklch(a);
  const [L2, C2, h2] = hexToOklch(b);
  const ab = (C: number, h: number): [number, number] => [
    C * Math.cos((h * Math.PI) / 180),
    C * Math.sin((h * Math.PI) / 180),
  ];
  const [a1, b1] = ab(C1, h1);
  const [a2, b2] = ab(C2, h2);
  return Math.hypot(L1 - L2, a1 - a2, b1 - b2);
}
