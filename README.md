# x-customize

[![CI](https://github.com/Winston-Hsiao/x-customize/actions/workflows/ci.yml/badge.svg)](https://github.com/Winston-Hsiao/x-customize/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Winston-Hsiao/x-customize)](https://github.com/Winston-Hsiao/x-customize/releases/latest)
[![License: GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-blue)](LICENSE)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/Winston-Hsiao/x-customize/badge)](https://scorecard.dev/viewer/?uri=github.com/Winston-Hsiao/x-customize)

A Chrome extension that re-themes all of x.com, chosen from a picker that previews each theme
live on the page.

<img src="docs/screenshots/preview.gif" width="720" alt="Typing a theme's name in the picker previews it live on an x.com profile">

## Install

**From a release** (no tools needed):

1. Download the `…-chrome.zip` file from the [latest release](https://github.com/Winston-Hsiao/x-customize/releases/latest)
   and unzip it to a folder you will keep.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select that folder.
4. On x.com, click the toolbar icon or press **Alt+Shift+X**.

**From source**, with Node.js `^22.12`, `^24` or `>=26` and pnpm 10.33 (`corepack enable`, or
`npm install -g pnpm@10.33.0` on Node 25+, which no longer ships Corepack):

```sh
git clone https://github.com/Winston-Hsiao/x-customize.git
cd x-customize
pnpm install
pnpm build
```

Then follow steps 2–4 above, selecting `x-customize/.output/chrome-mv3` in step 3. After
`git pull` and `pnpm build`, click reload on the extension's card in `chrome://extensions`.

Needs Chrome 111+ or a Chromium browser based on it. Not on the Chrome Web Store yet.

## Features

- **Live preview**: hover or arrow through themes; nothing is saved until you apply.
- **Built-in themes** from Monkeytype and friends; [add one](CONTRIBUTING.md#adding-a-built-in-theme) in a short pull request.
- **Favorites and Random**: star the themes you like, or let the picker choose.
- **Custom themes**: eight colors, a readability check, and shareable `xc1:` codes.
- **Light and dark pairing**: one theme, or a pair that follows X's display setting.
- **Type**: swap X's font and scale the text.

<img src="docs/screenshots/themes.png" width="560" alt="Eight built-in themes applied to the same profile">

<img src="docs/screenshots/editor.png" width="560" alt="The custom theme editor with its readability check">

## Usage

Click the toolbar icon or press **Alt+Shift+X** (rebind at `chrome://extensions/shortcuts`).
From another tab, it switches to an open x.com tab and opens the picker there, or opens x.com
if none is open.

| Key                  | Action                                                         |
| -------------------- | -------------------------------------------------------------- |
| Alt+Shift+X          | Open or close the picker                                       |
| Type                 | Filter themes by name (the search box has focus on open)       |
| /                    | Focus the search box                                           |
| Up / Down            | Move the highlight and preview that theme                      |
| Home / End           | Jump to the first or last theme                                |
| Enter                | Apply the highlighted theme; the picker stays open             |
| Esc                  | Clear the search; if it is empty, revert the preview and close |
| Tab                  | Move between controls, including Favorite and Edit             |
| Left / Right on tabs | Switch between Themes and Type                                 |
| Arrows on font cards | Choose a font                                                  |

Favorite and Edit act on the highlighted theme, or the applied one. On the Type tab,
Esc closes at once; in the custom theme editor it discards the draft and returns to the list.
While an IME is composing, Enter and Esc go to the IME.

Settings, favorites and custom themes live in Chrome sync storage. They follow your Chrome
profile to other machines only where the extension has the same ID; an unpacked install's ID
depends on the folder it was loaded from.

## How it works

- x.com colors itself through CSS design tokens (`--x-bg-primary`, `--x-btn-brand`, ...).
  x-customize overrides those tokens, not X's generated class names, so the whole site retints
  and most X deploys do not break it.
- A theme's eight colors expand into roles (page, surface, text, accent, like, repost, danger,
  focus) with WCAG AA contrast floors for text. The editor reports any color it moved.
- A content script at `document_start` paints from a validated copy of your settings in x.com's
  `localStorage`, so pages load in your theme without a flash of X's colors.
- Previews never touch storage. The extension makes no network requests and loads no remote
  code.

Details: [How the token layer works](CONTRIBUTING.md#how-the-token-layer-works).

## Limitations

- Built against logged-out pages of the x.com app that uses `--x-*` tokens, and spot-checked
  logged in. Accounts still served X's older React Native Web app are unverified and likely
  only partly themed.
- Chat and other X sub-apps that render in an open shadow root are themed through a tiny
  page-world script that only announces new shadow roots; closed shadow roots cannot be reached
  and keep X's colors. Chat has not been checked logged in.
- Some pages (Creator Studio, video players) use X's raw palette colors. They are mapped, but
  not every surface has been checked. Report any that still show X's colors.
- X can rename tokens at any time; a surface back in X's default colors usually means one did.
  See [When X renames or adds tokens](CONTRIBUTING.md#when-x-renames-or-adds-tokens).

## Privacy

x-customize collects nothing and stores only your settings and themes. See
[PRIVACY.md](PRIVACY.md).

## Development

```sh
pnpm dev     # dev build in .output/chrome-mv3-dev; load it once, it reloads on change
pnpm check   # typecheck, lint, unit tests
pnpm e2e     # Playwright against live, logged-out x.com
```

Commands, project layout, adding a theme and commit style: [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

The first built-in themes were pulled from [Monkeytype](https://github.com/monkeytypegame/monkeytype)
(GPL-3.0), and the eight-color theme format follows its themes. Full attribution in
[NOTICE](NOTICE).

## License

[GPL-3.0-only](LICENSE). Copyright (C) 2026 Winston Hsiao and x-customize contributors.

"X" and "x.com" are trademarks of X Corp. x-customize is not affiliated with, endorsed by or
sponsored by X Corp.
