# Contributing

x-customize is small on purpose: one content script, one stylesheet, one picker. Changes that
keep it that way are the easiest to merge.

## Setup

Needs Node.js `^22.12`, `^24` or `>=26` (`package.json#engines`) and pnpm 10.33
(`package.json#packageManager`; `corepack enable` installs it, or `npm install -g pnpm@10.33.0`
on Node 25+, which no longer ships Corepack).

```sh
pnpm install        # also runs `wxt prepare`
pnpm build          # unpacked extension in .output/chrome-mv3
```

In `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select
`.output/chrome-mv3`. After each rebuild, reload the extension card and refresh x.com.

For a faster loop, run `pnpm dev` and load `.output/chrome-mv3-dev` once; it reloads itself on
every change while the dev server runs. `pnpm dev` does not open a browser (WXT's optional
`web-ext` runner is not installed).

## Commands

| Command          | What it does                                                                   |
| ---------------- | ------------------------------------------------------------------------------ |
| `pnpm dev`       | WXT dev server; rebuilds `.output/chrome-mv3-dev` on change                    |
| `pnpm build`     | Production build into `.output/chrome-mv3`                                     |
| `pnpm zip`       | Production build zipped into `.output/`, with `LICENSE` and `NOTICE`           |
| `pnpm typecheck` | `tsc --noEmit`                                                                 |
| `pnpm lint`      | Biome lint and format check                                                    |
| `pnpm format`    | Biome with `--write`: fixes formatting and imports                             |
| `pnpm test`      | Vitest unit tests (`tests/unit`)                                               |
| `pnpm check`     | `typecheck`, `lint` and `test` in sequence                                     |
| `pnpm build:e2e` | Build with test-only hooks into `.output/chrome-mv3-e2e`; never ship or zip it |
| `pnpm e2e`       | `build:e2e`, then Playwright against live x.com                                |
| `pnpm theme`     | Turns a palette reference into a built-in theme entry; see below               |

CI runs `typecheck`, `lint`, `test` and `zip` on pushes and pull requests to `main`, and fails
if the zip lacks `LICENSE` or `NOTICE`. It also checks spelling with
[typos](https://github.com/crate-ci/typos) in American English (`color`, `favorite`,
`license`); run it locally with `uvx typos` or `brew install typos-cli`. CodeQL scans every pull
request, and Dependabot proposes grouped dependency updates weekly. A `v*` tag runs the same
checks, fails if the manifest version does not match the tag, and publishes a GitHub release
with the zip, its notes grouped by label (`.github/release.yml`).

## Project layout

```
src/
  theme/
    types.ts         the eight-token theme model and derived roles
    builtin.ts       the built-in themes
    color.ts         color maths: hex, OKLCH, WCAG contrast
    derive.ts        8 tokens -> every role, holding contrast floors; reports adjustments
    compile.ts       settings + themes -> one stylesheet and <html> attributes
    share.ts         `xc1:` share codes for custom themes
  storage/
    settings.ts      settings schema, defaults and normalization
    items.ts         chrome.storage.sync items: settings, favorites, customThemes
  engine/
    engine.ts        state, previews and persistence (storage first, then publish)
    renderer.ts      paints the page: style element, root attributes, X's data-theme pin
    mirror.ts        the first-paint mirror in x.com's localStorage
    shadow.ts        copies the token map into X's open shadow roots (Chat and other sub-apps)
  picker/            the in-page picker: shadow-DOM panel, theme list, editor, Type tab
  background/
    open-picker.ts   what the toolbar button and Alt+Shift+X do (finds or opens an x.com tab)
  entrypoints/
    background.ts    wires the toolbar button and command to open-picker.ts
    x.content/       content script for https://x.com/*, with surfaces.css and jetfuel.css
    shadow-hook.content.ts   page-world hook that announces each new shadow root
tests/
  unit/              Vitest
  e2e/               Playwright; fixtures.ts loads .output/chrome-mv3-e2e
scripts/
  make-icons.mjs     renders assets/icon.svg to public/icon/
  screenshots.mjs    regenerates docs/screenshots/ (run `pnpm build:e2e` first; needs ffmpeg)
  find-unthemed.js   console diagnostic listing unthemed parts of a page
  theme-entry.mjs    `pnpm theme`: palette reference -> checked `builtin.ts` entry
```

## Adding a built-in theme

A theme is eight colors (`src/theme/types.ts` says what each one paints). A built-in theme is
one entry in `src/theme/builtin.ts`, one credit in `NOTICE`, and a passing `pnpm test`.

**Where the palette may come from.** Either a published palette whose license allows reuse
(Monkeytype's themes are GPL-3.0; MIT and BSD palettes are fine), or one you made yourself and
contribute under GPL-3.0-only. A palette you may not relicense stays a custom theme, shared as
an `xc1:` code.

1. Generate the entry from the reference, and let the script add it:

   ```sh
   pnpm theme monkeytype:gruvbox_dark --add            # a Monkeytype theme, pinned to a commit
   pnpm theme https://github.com/o/r/blob/<sha>/palette.json --theme dark --add
   pnpm theme ./my-theme.css --add                     # JSON, TS or CSS; id from the file name
   pnpm theme 'xc1:eyJu...' --add                      # a share code from the picker's editor
   pnpm theme '#282828 #d79921 #fabd2f #665c54 #212121 #ebdbb2 #fb4934 #cc241d' --id my_theme --add
   ```

   Colors in a list go in token order: `bg main caret sub subAlt text error errorExtra`. Files
   may name them `bg`, `bgColor` or `--bg-color` (`--sub-alt-color`, `--error-extra-color`);
   `--theme <key>` picks one palette out of a file that holds several. The id defaults to the
   theme's key in snake_case and the display name to the id with spaces; `--id` and `--name`
   override them. Ids are stored in users' settings, so never rename one once released.
2. Run `pnpm test`. It derives every built-in theme and fails on one that cannot meet the
   contrast floors. Do not tweak colors to pass: `derive.ts` fixes contrast at runtime and
   reports every color it moved, and a palette it cannot rescue does not belong in the set.
   `pnpm theme --remove <id>` takes it out again.
3. Paste the NOTICE entry the script printed under **Themes added later** in `NOTICE`, filling
   in the license and the source's exact copyright line (append the full license text if it is
   not the MIT text already there). Drop the `(none yet)` line with the first entry.
4. Rerun the same `pnpm theme` command without `--add`: it confirms that `builtin.ts` matches
   the source exactly, or lists each color that differs.
5. `pnpm build`, then check the theme in the picker on x.com: home, a profile, a post with
   replies and the compose dialog. Attach a screenshot to the pull request.

Commit as `themes: add <name>`, one theme or one coherent set per pull request.

Coding agents: the same playbook is the `add-theme` skill in `.agents/skills/add-theme/`.

## How the token layer works

x.com styles itself through CSS custom properties named `--x-*` (`--x-bg-primary`,
`--x-fg-secondary`, `--x-btn-brand`, `--x-border-normal`, ...), declared on
`:root[data-theme=...]` and on nested `[data-theme]`, `.dark-theme` and `.light-theme` islands.
x-customize changes only `<html>`, `<head>` and a `<style>` in open shadow roots, never X's markup:

1. `src/theme/derive.ts` turns a theme's eight tokens into roles (page, surface, text, accent,
   like, repost, danger, focus and others).
2. `src/theme/compile.ts` writes the roles as `--xc-*` variables into one
   `<style id="xc-vars">` and sets `data-xc` (plus `data-xc-font` for a chosen font) on
   `<html>`.
3. `src/entrypoints/x.content/surfaces.css`, injected by the manifest, redefines a selected set
   of `--x-*` tokens in terms of the `--xc-*` roles. It is gated on `html:root:root[data-xc]`,
   whose specificity beats X's own declarations; without the attribute, X's colors apply.
4. `src/engine/renderer.ts` applies the result. It also pins X's `data-theme` on `<html>` when a
   single theme needs X in light or dark mode, and points `<meta name="theme-color">` at the
   theme's page color, restoring X's values when theming is off.

**First paint.** Extension storage is async, so the content script first paints from a mirror:
the `xc:boot` entry in x.com's `localStorage`, holding the on/off switch, the scheme mode, the
eight colors of the light and dark themes, the font and the text size. x.com's scripts can read
and write it, so it is untrusted: every field is validated, anything unexpected discards the
whole entry, and the stylesheet is compiled locally from the values. It never holds CSS, theme
names or theme ids, and only saved changes update it, never previews.

**Shadow roots.** Some X sub-apps, Chat among them, render inside an open shadow root that
carries its own copy of X's stylesheet: `:host` and nested `[data-theme]` islands redeclare
every `--x-*` token, so no page-level rule reaches them. A page-world content script
(`shadow-hook.content.ts`) wraps `attachShadow` and only fires a composed `xc-shadow` event on
the new host. `src/engine/shadow.ts` answers by adding `<style data-xc-shadow>` to that root:
the declarations between the `xc:tokens:start`/`xc:tokens:end` markers in `surfaces.css`, each
made `!important` (which beats the sub-app's own declarations), plus `::selection`. The `--xc-*`
values inherit from `<html>`. The styles are removed while theming is off, since the
declarations would be invalid without `--xc-*`. The hook re-checks a host that is not yet in the
document for a few frames, which covers the usual build-then-append order. Closed shadow roots
keep X's colors.

**Jetfuel.** Login, signup and some promo widgets use X's runtime-styled "jetfuel" classes,
whose colors are Tailwind palette literals rather than `--x-*` tokens. Their class names come
from hashing the utility name, so they are stable until X renames a utility. `jetfuel.css`
overrides the known color classes with the theme's roles at a specificity that beats X's;
`tests/e2e/jetfuel.spec.ts` fails when a login-flow element keeps pure black or white. A new
leak there means a new class: find it with `scripts/find-unthemed.js` and add it to the matching
group.

### When X renames or adds tokens

A renamed token shows up as a surface that keeps X's default color. To fix it:

1. Disable x-customize, open x.com logged out (for example `https://x.com/XDevelopers`) and open
   DevTools.
2. List the tokens. For the root in its current light or dark state, read the Styles pane for
   `<html>` or run:

   ```js
   [...getComputedStyle(document.documentElement)].filter((p) => p.startsWith('--x-')).sort();
   ```

   That misses tokens inside `@layer`, `@media` and `@supports` blocks and on nested islands, and
   scripts cannot read X's cross-origin stylesheet. For the full inventory, save X's main
   stylesheet from the Network panel (filter by CSS; it is served from `abs.twimg.com`) and run:

   ```sh
   grep -oE -- '--x-[a-z0-9-]+:' x-styles.css | sort -u
   ```

3. Compare it with the tokens mapped in `surfaces.css` (and the few set in `compile.ts`). Map
   each new or renamed token to the closest `--xc-*` role, using `color-mix()` for in-between
   steps as existing rules do. Remove a mapping only once the full stylesheet no longer declares
   the token, never on the evidence of the computed list.
4. Inspect the unthemed element to confirm which token it reads, then re-enable the extension
   and check the surface in a light and a dark theme.

Map tokens rather than targeting X's class names or DOM structure: class names are generated and
change on every deploy.

### Finding parts of the page that are not themed

Paste the contents of `scripts/find-unthemed.js` into the DevTools console on any x.com page
with the extension on (`pbcopy < scripts/find-unthemed.js` on macOS; Chromium may first ask you
to type `allow pasting`). It compares each visible element's painted colors with and without
the theme and lists those the theme did not change, grouped by color with example selectors.

- **Covers** backgrounds, text, borders, outlines, the `<html>` and `<body>` grounds, and SVG
  fill and stroke, descending into open shadow roots. The output names what it covered.
- **Lists separately** third-party artwork such as Google's sign-in button.
- **Reports structure:** iframes (the content script does not run in them) and shadow hosts that
  keep X's own tokens (`keepsXTokens`), the two places a page-level override cannot reach.
- `window.__xcLeaks.highlight()` outlines the elements on the page; `clear()` removes the
  outlines.

The full report is copied to your clipboard. It holds selectors, colors, the origins of visible
iframes and X's app version, no page text; read it before attaching it to a public bug report.
Media scrims and their white labels are expected in it.

## Commit style

Scoped Commits: `<scope>: <description>`, lowercase, imperative, no trailing period. Pull
request titles use the same format.

```
themes: add gruvbox dark
surfaces: map renamed --x-bg-sheets token
```

Scopes: `repo`, `themes`, `storage`, `surfaces`, `engine`, `picker`, `tests`, `docs`.

## Pull requests

Changes to `main` go through pull requests: CI (`Check`) and CodeQL (`Analyze`) must pass, and
squash merge is the only merge method.

**Tests:** new or changed behavior comes with tests in the same pull request: unit tests in
`tests/unit` for logic, Playwright in `tests/e2e` for what only shows on x.com. A bug fix adds a
test that fails without the fix. Docs, styling and new built-in themes (covered by
`derive.test.ts`) need none.

- [ ] `pnpm check` passes.
- [ ] New or changed behavior has tests (see above).
- [ ] `pnpm build` succeeds and you tested the change on x.com in Chrome.
- [ ] Visual changes include before and after screenshots in a light and a dark theme.
- [ ] New code files, including tests, scripts and config, start with
      `// SPDX-License-Identifier: GPL-3.0-only` (`/* ... */` in CSS). JSON, Markdown and images
      are exempt.
- [ ] No new runtime dependencies, permissions or network requests.
- [ ] Commits follow the commit style above.

## End-to-end tests

`tests/e2e` drives live, logged-out x.com in Chromium with the e2e build loaded. It depends on
X being reachable and on X's markup, so CI does not run it.

1. Install Playwright's Chromium once: `pnpm exec playwright install chromium`
   (`--with-deps chromium` on a minimal Linux host).
2. Run `pnpm e2e`. It builds `.output/chrome-mv3-e2e`, which has test-only hooks such as an
   open picker shadow root, so never load it for daily use or zip it.

**Never commit credentials, cookies or Playwright `storageState` files.** Tests must pass logged
out. `tests/e2e/.auth` is Git-ignored for local experiments only.

## License

By contributing you agree that your contribution is licensed under GPL-3.0-only.
