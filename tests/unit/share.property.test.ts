// SPDX-License-Identifier: GPL-3.0-only
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decodeTheme, encodeTheme } from '../../src/theme/share';
import { type ThemeTokens, TOKEN_KEYS } from '../../src/theme/types';

const NORMALIZED = /^#[0-9a-f]{6}$/;
const NUM_RUNS = 300;

/** Mixed-case hex digits, `n` of them. */
const hexDigits = (n: number) =>
  fc
    .array(fc.constantFrom(...'0123456789abcdefABCDEF'), { minLength: n, maxLength: n })
    .map((d) => d.join(''));

/** Any hex form the theme engine accepts: #rgb, #rgba, #rrggbb or #rrggbbaa. */
const anyHex = fc.oneof(hexDigits(3), hexDigits(4), hexDigits(6), hexDigits(8)).map((d) => `#${d}`);

/** The #rrggbb every accepted form normalizes to (alpha dropped, short forms doubled). */
const expectedHex = (hex: string) => {
  const d = hex.slice(1).toLowerCase();
  const rgb = d.length <= 4 ? [...d.slice(0, 3)].map((c) => c + c).join('') : d.slice(0, 6);
  return `#${rgb}`;
};

const tokensArb = fc
  .tuple(...TOKEN_KEYS.map(() => anyHex))
  .map(
    (hexes) =>
      Object.fromEntries(TOKEN_KEYS.map((k, i) => [k, hexes[i]])) as unknown as ThemeTokens,
  );

/** Names with anything in them: lone surrogates, emoji, quotes, backslashes, control chars. */
const nameArb = fc.oneof(
  fc.string({ unit: 'binary', maxLength: 80 }),
  fc.string({ unit: 'grapheme', maxLength: 80 }),
  fc.string({
    unit: fc.constantFrom('"', '\\', '\u0000', '\n', '😀', '\u2028', 'é'),
    maxLength: 80,
  }),
);

const expectWellFormed = (result: ReturnType<typeof decodeTheme>) => {
  if (result instanceof Error) return;
  expect(typeof result.name).toBe('string');
  expect(result.name.length).toBeLessThanOrEqual(40);
  expect(Object.keys(result.tokens).sort()).toEqual([...TOKEN_KEYS].sort());
  for (const k of TOKEN_KEYS) expect(result.tokens[k]).toMatch(NORMALIZED);
};

describe('decodeTheme on arbitrary input', () => {
  it('never throws on arbitrary strings', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.string({ unit: 'binary' })), (s) => {
        expectWellFormed(decodeTheme(s));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('never throws on xc1: codes with an arbitrary base64url-ish body', () => {
    const body = fc.string({
      unit: fc.constantFrom(
        ...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_=+/ ',
      ),
      maxLength: 600,
    });
    fc.assert(
      fc.property(body, (b) => {
        expectWellFormed(decodeTheme(`xc1:${b}`));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('never throws on well-encoded payloads of the wrong shape', () => {
    const encode = (v: unknown) =>
      `xc1:${btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(v))))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replace(/=+$/, '')}`;
    const payload = fc.oneof(
      fc.jsonValue({ maxDepth: 3 }),
      fc.record({
        n: fc.oneof(fc.string(), fc.jsonValue({ maxDepth: 1 })),
        c: fc.array(fc.oneof(anyHex, fc.string({ maxLength: 10 }), fc.jsonValue({ maxDepth: 1 })), {
          maxLength: 10,
        }),
      }),
    );
    fc.assert(
      fc.property(payload, (p) => {
        expectWellFormed(decodeTheme(encode(p)));
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('encodeTheme / decodeTheme round trip', () => {
  it('returns the name cut to 40 and the normalized tokens, in a code of at most 512 chars', () => {
    fc.assert(
      fc.property(nameArb, tokensArb, (name, tokens) => {
        const code = encodeTheme({ name, tokens });
        expect(code.length).toBeLessThanOrEqual(512);
        const decoded = decodeTheme(code);
        if (decoded instanceof Error) throw decoded;
        expect(decoded.name).toBe(name.slice(0, 40));
        expect(decoded.tokens).toEqual(
          Object.fromEntries(TOKEN_KEYS.map((k) => [k, expectedHex(tokens[k])])),
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
