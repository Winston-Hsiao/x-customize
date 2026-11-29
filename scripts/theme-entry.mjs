// SPDX-License-Identifier: GPL-3.0-only
// Turns a palette reference into a BUILTIN_THEMES entry, and checks an existing entry against it.
//
//   node scripts/theme-entry.mjs <source> [--theme <key>] [--id <id>] [--name <name>] [--add]
//   node scripts/theme-entry.mjs --remove <id>
//
// <source> is one of:
//   monkeytype:<theme>[@<ref>]  a Monkeytype theme (ref: branch, tag or commit; default master)
//   https://...                 a file holding the palette; GitHub blob links are read raw
//   ./path                      a local JSON, TS or CSS file
//   xc1:...                     an x-customize share code
//   '#hex #hex ...'             eight colors in token order (needs --id)
//
// --theme picks one palette out of a file that holds several, by its key (`gruvbox_dark: {`).
// Keys are read as `bg`/`bgColor`/`"bg"` or as CSS `--bg-color`, `--sub-alt-color` and so on.
// Prints the entry. When the id is already built in, reports whether builtin.ts matches the
// source (exit 1 if not); otherwise --add appends the entry to BUILTIN_THEMES. Errors exit 2.

import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const KEYS = ['bg', 'main', 'caret', 'sub', 'subAlt', 'text', 'error', 'errorExtra'];
const BUILTIN = new URL('../src/theme/builtin.ts', import.meta.url);
const MONKEYTYPE = 'monkeytypegame/monkeytype';
const MONKEYTYPE_FILE = 'frontend/src/ts/constants/themes.ts';
const SHA = /^[0-9a-f]{40}$/;

const fail = (message) => {
  console.error(`error: ${message}`);
  process.exit(2);
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const notes = [];

/** #rgb, #rgba, #rrggbb or #rrggbbaa to lowercase #rrggbb; alpha is dropped, as color.ts does. */
function normalize(hex, key) {
  let h = hex.replace(/^#/, '').toLowerCase();
  if (!/^([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(h)) fail(`${key}: "${hex}" is not hex`);
  if (h.length <= 4) h = [...h].map((c) => c + c).join('');
  if (h.length === 8 && !h.endsWith('ff')) notes.push(`${key}: alpha of ${hex} dropped`);
  return `#${h.slice(0, 6)}`;
}

/** Where `key: {` (any quotes) or builtin.ts's `t('key',` starts, or -1. */
function keyAt(text, key) {
  const k = escapeRe(key);
  return text.search(
    new RegExp(`(?<![\\w.$-])(?:["'\`]?${k}["'\`]?\\s*:\\s*\\{|t\\(\\s*'${k}'\\s*,)`),
  );
}

/** The `{ ... }` block opened at the key, or null. */
function block(text, key) {
  const at = keyAt(text, key);
  if (at < 0) return null;
  const open = text.indexOf('{', at);
  return text.slice(open, text.indexOf('}', open) + 1);
}

function tokensFrom(text, where) {
  const tokens = {};
  for (const k of KEYS) {
    const re = new RegExp(
      `(?:["']?\\b${k}(?:Color)?["']?\\s*:|--${kebab(k)}-color\\s*:)\\s*["']?(#[0-9a-f]+)\\b`,
      'gi',
    );
    const found = [...new Set([...text.matchAll(re)].map((m) => m[1].toLowerCase()))];
    if (found.length === 0) fail(`no ${k} color in ${where}`);
    if (found.length > 1) fail(`${where} holds ${found.length} palettes; pass --theme <key>`);
    tokens[k] = normalize(found[0], k);
  }
  return tokens;
}

const GITHUB_RAW = /^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/(.+)$/;

async function fetchText(url) {
  const raw = url
    .replace(/[?#].*$/, '')
    .replace('://github.com/', '://raw.githubusercontent.com/')
    .replace(/(raw\.githubusercontent\.com\/[^/]+\/[^/]+)\/(?:blob|raw)\//, '$1/');
  const res = await fetch(raw);
  if (!res.ok) fail(`${raw}: HTTP ${res.status}`);
  const gh = raw.match(GITHUB_RAW);
  if (!gh) return { text: await res.text(), url };
  const rest = gh[2].replace(/^refs\/(?:heads|tags)\//, '');
  const ref = rest.split('/')[0];
  if (!SHA.test(ref)) notes.push(`"${ref}" moves; cite a commit permalink in NOTICE`);
  return { text: await res.text(), url: `https://github.com/${gh[1]}/blob/${rest}` };
}

async function commitOf(repo, ref) {
  if (SHA.test(ref)) return ref;
  const res = await fetch(`https://api.github.com/repos/${repo}/commits/${ref}`, {
    headers: { accept: 'application/vnd.github.sha' },
  });
  if (!res.ok) fail(`cannot resolve ${repo}@${ref} (HTTP ${res.status}); pass a commit sha`);
  return (await res.text()).trim();
}

const args = process.argv.slice(2);
const opt = (flag) => {
  const i = args.indexOf(flag);
  if (i < 0) return undefined;
  const [, value] = args.splice(i, 2);
  if (!value) fail(`${flag} needs a value`);
  return value;
};
const builtin = readFileSync(BUILTIN, 'utf8');

const removeId = opt('--remove');
if (removeId) {
  const at = keyAt(builtin, removeId);
  if (at < 0 || !builtin.startsWith('t(', at)) fail(`"${removeId}" is not built in`);
  const defaults = [...builtin.matchAll(/DEFAULT_\w+_ID = '([^']+)'/g)].map((m) => m[1]);
  if (defaults.includes(removeId)) fail(`"${removeId}" is a default theme in builtin.ts`);
  const start = builtin.lastIndexOf('\n', at);
  const close = builtin.indexOf('\n  }),', at);
  if (close < 0) fail(`cannot find the end of "${removeId}" in builtin.ts`);
  const end = close + '\n  }),'.length;
  writeFileSync(BUILTIN, builtin.slice(0, start) + builtin.slice(end));
  console.log(`removed "${removeId}" from src/theme/builtin.ts.`);
  process.exit(0);
}

let theme = opt('--theme');
let id = opt('--id');
let name = opt('--name');
const add = args.includes('--add');
if (add) args.splice(args.indexOf('--add'), 1);
const source = args.join(' ').trim();
if (!source) {
  fail('usage: node scripts/theme-entry.mjs <source> [--theme k] [--id id] [--name n] [--add]');
}

let tokens;
let origin;
if (source.startsWith('monkeytype:')) {
  const [key, ref = 'master'] = source.slice('monkeytype:'.length).split('@');
  theme ??= key;
  const sha = await commitOf(MONKEYTYPE, ref);
  const { text, url } = await fetchText(
    `https://github.com/${MONKEYTYPE}/blob/${sha}/${MONKEYTYPE_FILE}`,
  );
  const body = block(text, theme);
  if (!body) {
    const words = theme.split(/[_\W]+/).filter((w) => w.length >= 3 && !/^(dark|light)$/.test(w));
    const keys = [...text.matchAll(/^ {2}"?(\w+)"?: \{/gm)].map((m) => m[1]);
    const near = keys.filter((k) => words.some((w) => k.includes(w)));
    fail(
      `Monkeytype has no theme "${theme}" at ${sha.slice(0, 7)}; ` +
        (near.length ? `close: ${near.join(', ')}` : 'nothing similar; ask for a link or colors'),
    );
  }
  if (/hasCss\s*:\s*true/.test(body)) {
    notes.push('Monkeytype adds extra CSS to this theme; only its eight colors carry over');
  }
  tokens = tokensFrom(body, `${theme} in ${url}`);
  origin = url;
} else if (source.startsWith('xc1:')) {
  let payload;
  try {
    payload = JSON.parse(Buffer.from(source.slice(4), 'base64url').toString('utf8'));
  } catch {
    fail('that share code is damaged');
  }
  const { n, c } = payload ?? {};
  if (typeof n !== 'string' || !Array.isArray(c) || c.length !== KEYS.length) {
    fail('that share code is incomplete');
  }
  tokens = Object.fromEntries(KEYS.map((k, i) => [k, normalize(String(c[i]), k)]));
  theme ??= n;
  name ??= n.trim();
  origin = 'share code';
} else if (/^https?:\/\//.test(source)) {
  const { text, url } = await fetchText(source);
  const body = theme ? (block(text, theme) ?? fail(`no "${theme}" palette in ${url}`)) : text;
  tokens = tokensFrom(body, theme ? `${theme} in ${url}` : url);
  origin = url;
} else if (existsSync(source) || /^[.~/]|\.(json|[cm]?[jt]s|css)$/.test(source)) {
  if (!existsSync(source) || !statSync(source).isFile()) fail(`${source}: no such file`);
  const text = readFileSync(source, 'utf8');
  const body = theme ? (block(text, theme) ?? fail(`no "${theme}" palette in ${source}`)) : text;
  tokens = tokensFrom(body, theme ? `${theme} in ${source}` : source);
  theme ??= basename(source).replace(/\.[^.]+$/, '');
  origin = source;
} else {
  const hexes = source.match(/#[0-9a-f]+\b/gi) ?? [];
  if (hexes.length !== KEYS.length) {
    fail(`expected ${KEYS.length} hex colors, got ${hexes.length}`);
  }
  tokens = Object.fromEntries(KEYS.map((k, i) => [k, normalize(hexes[i], k)]));
  origin = 'colors given';
}

id ??= theme
  ?.trim()
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '_')
  .replace(/^_|_$/g, '');
if (!id) fail('pass --id <snake_case_id>');
if (!/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(id)) fail(`id "${id}" is not snake_case`);
name = (name ?? id.replaceAll('_', ' ')).toLowerCase();
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it rejects
if (/['\\\x00-\x1f]/.test(name) || !name.trim())
  fail('pass a --name without quotes or backslashes');

const entry = [
  `  t('${id}', '${name}', {`,
  ...KEYS.map((k) => `    ${k}: '${tokens[k]}',`),
  '  }),',
].join('\n');
console.log(`source: ${origin}`);
for (const note of notes) console.log(`note:   ${note}`);
console.log(`\n${entry}\n`);

const existing = block(builtin, id);
if (existing) {
  const current = tokensFrom(existing, `builtin.ts ${id}`);
  const diff = KEYS.filter((k) => current[k] !== tokens[k]);
  if (diff.length === 0) {
    console.log(`"${id}" is built in and matches the source.`);
    process.exit(0);
  }
  for (const k of diff) console.log(`mismatch ${k}: builtin ${current[k]}, source ${tokens[k]}`);
  process.exit(1);
}
if (new RegExp(`\\bt\\(\\s*'[^']+'\\s*,\\s*'${escapeRe(name)}'`).test(builtin)) {
  fail(`another built-in theme is already named "${name}"; pass --name`);
}
if (!add) {
  console.log(`"${id}" is not built in yet; rerun with --add to append it to BUILTIN_THEMES.`);
  process.exit(0);
}
const end = builtin.indexOf('\n];', builtin.indexOf('BUILTIN_THEMES'));
if (end < 0) fail('cannot find the end of BUILTIN_THEMES in builtin.ts');
writeFileSync(BUILTIN, `${builtin.slice(0, end)}\n${entry}${builtin.slice(end)}`);
const license = source.startsWith('monkeytype:')
  ? 'License: GPL-3.0 (Monkeytype); credit the upstream palette too if Monkeytype names one'
  : origin === 'share code' || origin === 'colors given'
    ? 'Contributed by <author> under GPL-3.0-only'
    : '<license, and the exact copyright line of an MIT/BSD-style source>';
console.log(`added "${id}" to src/theme/builtin.ts. NOTICE entry to fill in:\n`);
console.log(`  ${name}, from ${origin}\n    ${license}`);
