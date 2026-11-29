---

name: add-theme
description: Add one or more built-in color themes to x-customize (src/theme/builtin.ts) from a reference — a Monkeytype theme name, a repo/file link, a share code (xc1:...), a JSON/CSS file, or eight hex colors — and verify them against that reference. Use for "add the X theme", "add themes A, B, C", "bundle my custom theme".
---

# Add a built-in theme

One theme = one `t(...)` entry in `src/theme/builtin.ts` + one credit in `NOTICE`.
`pnpm -s theme` (`scripts/theme-entry.mjs`) fetches the reference, writes or removes the entry
and checks it. Do not read `builtin.ts`, `derive.ts` or the script: the commands below and
`derive.test.ts` cover them. Human version: CONTRIBUTING.md § Adding a built-in theme.

A batch is independent per theme: one theme that cannot be added never blocks the others.

## 1. Map each request to a source

| User gives                            | Source argument                                                        |
| ------------------------------------- | ---------------------------------------------------------------------- |
| A theme name only                     | `monkeytype:<key>` (snake_case: `gruvbox_dark`)                        |
| Monkeytype name + commit/branch       | `monkeytype:<key>@<ref>`                                               |
| A file link (+ theme name)            | the URL; `--theme <key>` if the file holds several palettes            |
| A repo link only                      | find the palette file (one `curl` of the tree or README), pass its URL |
| Their own theme as a share code       | `'xc1:...'`                                                            |
| Their own theme as a JSON/TS/CSS file | the path (keys `bg`/`bgColor`/`--bg-color` …)                          |
| Eight colors                          | `'#bg #main #caret #sub #subAlt #text #error #errorExtra' --id <id>`   |

`--id <snake_case>` / `--name '<lowercase name>'` override the defaults (id from the key, name =
id with spaces; a share code keeps its own name). Never invent hex values.

## 2. License gate

- Monkeytype: GPL-3.0, OK. If the theme is a known upstream scheme (nord, gruvbox, solarized,
  catppuccin …), also credit that upstream: its license and the copyright line from its
  LICENSE; if it only declares the license in a README, quote that and say no copyright line is
  published.
- Other sources: MIT, BSD, Apache-2.0 or other GPL-3.0-compatible only. No or incompatible
  license: skip it and tell the user it can only be a custom theme (share code).
- The user's own palette: contributed under GPL-3.0-only, credited as "Contributed by <name>";
  take the name from the request, else `git config user.name`.

## 3. Add each theme

```sh
pnpm -s theme <source> [--theme <key>] [--id <id>] [--name '<name>'] --add
```

| Result                           | Meaning / action                                                    |
| -------------------------------- | ------------------------------------------------------------------- |
| exit 0, `added`                  | done; keep the printed NOTICE stub                                  |
| exit 0, `matches the source`     | already built in; skip                                              |
| exit 1, `mismatch`               | an entry with that id differs; report it, do not overwrite          |
| exit 2, `no theme … close: a, b` | retry with the intended close key; `nothing similar` → ask the user |
| exit 2, other                    | fix per message (`--theme`, `--id`, `--name`) or report             |

Pass any `note:` lines (alpha dropped, extra Monkeytype CSS, moving ref) to the final report.

## 4. Test, then drop failures

```sh
npx vitest run tests/unit/derive.test.ts   # every built-in through the contrast floors
```

A failing theme cannot be made readable by derivation: `pnpm -s theme --remove <id>`, report
which check failed. Never edit colors to pass.

## 5. Credit the survivors

One `NOTICE` edit: put each stub under `Themes added later` (delete `(none yet)` on first use),
filling license and copyright lines. Non-MIT license text not yet in `NOTICE`: append it at the
end.

## 6. Final checks

```sh
pnpm test && pnpm exec biome check src/theme/builtin.ts
```

Rerun each step-3 command without `--add`; each prints `matches the source`. Visual check
(`pnpm build`, picker on x.com) is the user's unless asked.

## 7. Report

Per theme: id, added/skipped/removed and why, source permalink, license, notes. Commit only if
asked: `themes: add <name>[, <name>]`.
