// SPDX-License-Identifier: GPL-3.0-only
// Theme share codes: `xc1:` + base64url of {"n": name, "c": [8 hex colors]}.
// Short enough to paste in a chat, versioned so the format can grow.

import { isHexColor, normalizeHex } from './color';
import { type Theme, type ThemeTokens, TOKEN_KEYS } from './types';

const PREFIX = 'xc1:';
/** Names longer than this are cut on both ends, so every exported code imports again. */
const MAX_NAME_LENGTH = 40;
/** A code with a 40-character name stays under ~300 characters; longer input is not decoded. */
const MAX_CODE_LENGTH = 512;

const toBase64Url = (s: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

const fromBase64Url = (s: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0)),
  );

export function encodeTheme(theme: Pick<Theme, 'name' | 'tokens'>): string {
  const payload = {
    n: theme.name.slice(0, MAX_NAME_LENGTH),
    c: TOKEN_KEYS.map((k) => normalizeHex(theme.tokens[k])),
  };
  return PREFIX + toBase64Url(JSON.stringify(payload));
}

/** Returns the parsed name and tokens, or an Error describing what is wrong with the code. */
export function decodeTheme(code: string): { name: string; tokens: ThemeTokens } | Error {
  const trimmed = code.trim();
  if (trimmed.length > MAX_CODE_LENGTH) return new Error('That theme code is too long.');
  if (!trimmed.startsWith(PREFIX)) return new Error('Not an x-customize theme code.');
  let payload: unknown;
  try {
    payload = JSON.parse(fromBase64Url(trimmed.slice(PREFIX.length)));
  } catch {
    return new Error('That theme code is damaged.');
  }
  const { n, c } = (payload ?? {}) as { n?: unknown; c?: unknown };
  if (typeof n !== 'string' || !Array.isArray(c) || c.length !== TOKEN_KEYS.length) {
    return new Error('That theme code is incomplete.');
  }
  if (!c.every((v) => typeof v === 'string' && isHexColor(v))) {
    return new Error('That theme code has an invalid color.');
  }
  const tokens = Object.fromEntries(
    TOKEN_KEYS.map((k, i) => [k, normalizeHex(c[i] as string)]),
  ) as unknown as ThemeTokens;
  return { name: n.slice(0, MAX_NAME_LENGTH), tokens };
}
