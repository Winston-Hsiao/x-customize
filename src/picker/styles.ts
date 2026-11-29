// SPDX-License-Identifier: GPL-3.0-only
// The picker's stylesheet. Painted with the live --xc-* theme variables (they inherit into the
// shadow tree from <html>), with a neutral dark fallback for when theming is switched off.

export const PICKER_CSS = `
:host {
  all: initial;
  position: fixed;
  top: 0;
  right: 0;
  z-index: 2147483647;
}

*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }

.panel {
  --page: var(--xc-page, #15171b);
  --surface: var(--xc-surface, #1d2026);
  --elevated: var(--xc-elevated, #1f2228);
  --text: var(--xc-text, #e8eaed);
  --text-2: var(--xc-text-2, #9ba1ab);
  --border: var(--xc-border, #3a3e47);
  --accent: var(--xc-accent, #8ab4f8);
  --accent-fill: var(--xc-accent-fill, #8ab4f8);
  --on-accent: var(--xc-on-accent, #111317);
  --focus: var(--xc-focus, #8ab4f8);
  --hover: var(--xc-hover, color-mix(in oklab, #e8eaed 8%, transparent));
  --danger: var(--xc-danger, #f28b82);
  --on-danger: var(--xc-on-danger, #111317);
  --repost: var(--xc-repost, #81c995);

  --well: color-mix(in oklab, var(--text) 7%, transparent);
  --line: color-mix(in oklab, var(--text) 10%, transparent);
  --ease: cubic-bezier(0.2, 0, 0, 1);

  position: fixed;
  top: 16px;
  right: 16px;
  width: min(384px, calc(100vw - 32px));
  height: min(680px, calc(100vh - 32px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--text);
  background: color-mix(in oklab, var(--elevated) 94%, transparent);
  -webkit-backdrop-filter: blur(24px) saturate(1.5);
  backdrop-filter: blur(24px) saturate(1.5);
  border: 1px solid color-mix(in oklab, var(--text) 14%, transparent);
  border-radius: 18px;
  box-shadow:
    0 0 0 0.5px rgb(0 0 0 / 0.12),
    0 2px 4px rgb(0 0 0 / 0.08),
    0 12px 28px -6px rgb(0 0 0 / 0.22),
    0 32px 72px -16px rgb(0 0 0 / 0.38);
  font: 400 14px/1.4 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, Roboto,
    'Helvetica Neue', Arial, sans-serif;
  letter-spacing: normal;
  text-align: left;
  -webkit-font-smoothing: antialiased;
  color-scheme: var(--xc-scheme, dark);
  transform-origin: top right;
  transition:
    opacity 140ms ease,
    transform 140ms ease,
    visibility 0s;
}
.panel[data-state='closed'] {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity 140ms ease,
    transform 140ms ease,
    visibility 0s linear 140ms;
}
/* Reduced motion: the OS preference, or X's own setting (data-reduce-motion on <html>). The
   switch knob still moves, it just doesn't slide. */
@media (prefers-reduced-motion: reduce) {
  .panel, .panel *, .panel *::before, .panel *::after, .range::-webkit-slider-thumb {
    transition-duration: 0s !important;
    transition-delay: 0s !important;
  }
  .panel, .swatch, .range::-webkit-slider-thumb { transform: none !important; }
}
:host-context(html[data-reduce-motion='true']) .panel,
:host-context(html[data-reduce-motion='true']) .panel *,
:host-context(html[data-reduce-motion='true']) .panel *::before,
:host-context(html[data-reduce-motion='true']) .panel *::after,
:host-context(html[data-reduce-motion='true']) .range::-webkit-slider-thumb {
  transition-duration: 0s !important;
  transition-delay: 0s !important;
}
:host-context(html[data-reduce-motion='true']) .panel,
:host-context(html[data-reduce-motion='true']) .swatch,
:host-context(html[data-reduce-motion='true']) .range::-webkit-slider-thumb {
  transform: none !important;
}

button, input, select { font: inherit; color: inherit; letter-spacing: inherit; margin: 0; }
button { cursor: pointer; background: none; border: 0; padding: 0; }
button:disabled { cursor: default; }
:focus { outline: none; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }

.icon { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.spacer { flex: 1; }
.muted { color: var(--text-2); }
.small { font-size: 12px; }

/* Header */
.header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 12px 8px 18px;
  flex: none;
}
.wordmark { font-size: 14px; font-weight: 600; letter-spacing: -0.01em; color: var(--text); }
.wordmark-x { color: var(--accent); }

.icon-btn {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  color: var(--text-2);
  transition: background-color 120ms ease, color 120ms ease;
}
.icon-btn:hover { background: var(--hover); color: var(--text); }
.icon-btn.small { width: 24px; height: 24px; border-radius: 6px; }
.icon-btn.small .icon { width: 14px; height: 14px; }

.switch {
  position: relative;
  width: 34px;
  height: 20px;
  border-radius: 10px;
  background: color-mix(in oklab, var(--text) 18%, transparent);
  transition: background-color 140ms ease;
  margin-right: 4px;
}
.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--text);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.25);
  transition: transform 140ms var(--ease), background-color 140ms ease;
}
.switch[aria-checked='true'] { background: var(--accent-fill); }
.switch[aria-checked='true']::after { transform: translateX(14px); background: var(--on-accent); }

/* Main column */
.main, .editor-view { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.tab-panel { display: flex; flex-direction: column; flex: 1; min-height: 0; }

/* Scheme */
.scheme { padding: 4px 16px 0; display: grid; gap: 8px; flex: none; }
.seg {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  padding: 3px;
  gap: 2px;
  border-radius: 10px;
  background: var(--well);
}
.seg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-2);
  transition: background-color 120ms ease, color 120ms ease, box-shadow 120ms ease;
}
.seg-btn:hover { color: var(--text); }
.seg-btn[aria-pressed='true'] {
  background: color-mix(in oklab, var(--accent-fill) 18%, var(--elevated));
  color: var(--accent);
  font-weight: 600;
  box-shadow:
    inset 0 0 0 1px color-mix(in oklab, var(--accent-fill) 35%, transparent),
    0 1px 2px rgb(0 0 0 / 0.12);
}
.seg.small .seg-btn { height: 26px; font-size: 12px; }
.seg.small .seg-btn[aria-pressed='true'] {
  background: var(--elevated);
  color: var(--text);
  font-weight: 500;
  box-shadow: 0 0 0 1px var(--line), 0 1px 3px rgb(0 0 0 / 0.16);
}
.seg-btn .icon { width: 14px; height: 14px; }
.slots { display: grid; gap: 6px; }
.scheme-hint { font-size: 12px; color: var(--text-2); padding-left: 2px; }
.scheme-hint::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  margin: 0 6px 1px 0;
  border-radius: 50%;
  background: var(--repost);
  vertical-align: middle;
}

/* Tabs */
.tabs {
  display: flex;
  gap: 20px;
  padding: 0 16px;
  margin-top: 12px;
  border-bottom: 1px solid var(--line);
  flex: none;
}
.tab {
  position: relative;
  height: 36px;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-2);
  transition: color 120ms ease;
}
.tab:hover { color: var(--text); }
.tab[aria-selected='true'] { color: var(--text); }
.tab[aria-selected='true']::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--accent-fill);
}
.tab:focus-visible { outline-offset: -2px; border-radius: 4px; }

/* Search */
.themes { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.search-wrap { display: flex; align-items: center; gap: 8px; padding: 12px 16px 4px; flex: none; }
.create-btn { width: 36px; height: 36px; border-radius: 10px; background: var(--well); color: var(--text); flex: none; }
.create-btn:hover { background: var(--hover); color: var(--accent); }
.create-btn .icon { stroke-width: 2.2; }
.search {
  flex: 1;
  min-width: 0;
  position: relative;
  display: flex;
  align-items: center;
  height: 36px;
  border-radius: 10px;
  background: var(--well);
  box-shadow: inset 0 0 0 1px transparent;
  transition: box-shadow 120ms ease, background-color 120ms ease;
}
.search:focus-within { box-shadow: inset 0 0 0 1.5px var(--focus); background: transparent; }
.search-icon { position: absolute; left: 11px; color: var(--text-2); pointer-events: none; }
.search-input {
  flex: 1;
  height: 100%;
  min-width: 0;
  padding: 0 36px 0 34px;
  border: 0;
  background: none;
  font-size: 14px;
  caret-color: var(--focus);
}
.search-input:focus-visible { outline: none; }
.search-input::placeholder { color: var(--text-2); opacity: 1; }
.search-clear { position: absolute; right: 6px; }

/* List */
.scroll { overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: color-mix(in oklab, var(--text) 22%, transparent) transparent; }
.list { position: relative; flex: 1; min-height: 0; padding: 4px 8px 12px; }
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 32px;
  padding: 8px 8px 0 10px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
}
.link-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 500;
  color: var(--accent);
  border-radius: 6px;
  padding: 2px 4px;
}
.link-btn .icon { width: 13px; height: 13px; stroke-width: 2.2; }
.link-btn:hover { text-decoration: underline; text-underline-offset: 2px; }
.link-btn:disabled { color: var(--text-2); opacity: 0.5; text-decoration: none; }

.row {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 44px;
  padding: 0 8px 0 8px;
  border-radius: 10px;
  cursor: pointer;
  user-select: none;
}
.row.active { background: var(--hover); }
.name {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 14px;
}
.row.current .name { font-weight: 600; }
.mode {
  flex: none;
  font-size: 11px;
  line-height: 16px;
  padding: 0 6px;
  border-radius: 5px;
  color: var(--text-2);
  background: var(--well);
}
.row-actions { display: flex; align-items: center; margin-left: auto; }
.row-actions .icon-btn { width: 26px; height: 26px; }
.star .icon { width: 15px; height: 15px; }
.star, .edit { opacity: 0; }
.row:hover .star, .row.active .star, .row:hover .edit, .row.active .edit { opacity: 1; }
.star[aria-pressed='true'] { opacity: 1; color: var(--accent); }
.star[aria-pressed='true'] .icon { fill: currentColor; }
.check { width: 16px; height: 16px; flex: none; display: grid; place-items: center; color: var(--accent); }
.check .icon { stroke-width: 2.4; }

.bubble {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background:
    radial-gradient(circle at 36% 40%, var(--b-main) 0 5.5px, transparent 6px),
    radial-gradient(circle at 70% 34%, var(--b-text) 0 3px, transparent 3.5px),
    radial-gradient(circle at 64% 70%, var(--b-sub) 0 3px, transparent 3.5px),
    var(--b-bg);
  box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--b-text) 16%, transparent);
  transition: box-shadow 120ms ease;
}
.row.active .bubble { box-shadow: inset 0 0 0 2px var(--accent-fill); }
.bubble.small { width: 22px; height: 22px; }
.bubble.tiny {
  width: 14px;
  height: 14px;
  background:
    radial-gradient(circle at 38% 42%, var(--b-main) 0 3px, transparent 3.5px),
    radial-gradient(circle at 70% 62%, var(--b-text) 0 1.8px, transparent 2.2px),
    var(--b-bg);
}

.empty { padding: 28px 16px; text-align: center; color: var(--text-2); font-size: 13px; }
.empty.small { padding: 8px 10px; text-align: left; }

.create-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  margin-top: 12px;
  padding: 10px 8px;
  border-radius: 12px;
  border: 1px dashed color-mix(in oklab, var(--text) 20%, transparent);
  text-align: left;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.create-row:hover { background: var(--hover); border-color: var(--accent); }
.create-plus {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--well);
  color: var(--accent);
}
.create-text { display: grid; font-size: 13px; font-weight: 500; }
.create-text .muted { font-size: 12px; font-weight: 400; }

/* Footer + status */
.footer-slot { flex: none; }
.footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 12px 10px 12px;
  border-top: 1px solid var(--line);
}
.footer.stack { flex-direction: column; align-items: stretch; gap: 4px; padding-top: 6px; }
.footer-row { display: flex; align-items: center; gap: 8px; }
.hint { margin-left: auto; font-size: 12px; color: var(--text-2); white-space: nowrap; }
@media (max-width: 440px) { .hint { display: none; } }

/* Action bar: what the keyboard can do to the highlighted (or applied) theme. */
.target { display: flex; align-items: center; gap: 8px; min-height: 32px; padding-left: 4px; }
.target-text { display: flex; align-items: baseline; gap: 6px; flex: 1; min-width: 0; }
.target-name {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 13px;
  font-weight: 600;
}
.target-note { flex: none; font-size: 12px; color: var(--text-2); }
.btn.small { height: 28px; padding: 0 10px; font-size: 12px; gap: 5px; }
.btn.small .icon { width: 14px; height: 14px; }
.btn.on .icon { color: var(--accent); fill: currentColor; }
kbd {
  font: 500 11px/16px ui-monospace, 'SF Mono', Menlo, monospace;
  padding: 0 4px;
  border-radius: 4px;
  background: var(--well);
  color: var(--text);
}
.status {
  flex: none;
  padding: 0 16px;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-2);
}
.status:empty { display: none; }
.status:not(:empty) { padding-bottom: 8px; padding-top: 8px; border-top: 1px solid var(--line); }
.status[data-tone='error'] { color: var(--danger); }

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 9px;
  font-size: 13px;
  font-weight: 500;
  background: var(--well);
  color: var(--text);
  white-space: nowrap;
  transition: background-color 120ms ease, color 120ms ease, filter 120ms ease;
}
.btn:hover { background: color-mix(in oklab, var(--text) 12%, transparent); }
.btn.ghost { background: none; }
.btn.ghost:hover { background: var(--hover); }
.btn.primary { background: var(--accent-fill); color: var(--on-accent); padding: 0 16px; }
.btn.primary:hover { filter: brightness(1.06) saturate(1.05); }
.btn.danger-ghost { background: none; color: var(--danger); padding: 0 10px; }
.btn.danger-ghost:hover { background: color-mix(in oklab, var(--danger) 12%, transparent); }
.btn.danger-ghost.confirm { background: var(--danger); color: var(--on-danger); }
.btn .icon { width: 15px; height: 15px; }

/* Type */
.type { flex: 1; min-height: 0; padding: 4px 16px 16px; }
.group-label {
  margin: 16px 0 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
}
.font-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
.font-card {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 4px;
  height: 76px;
  border-radius: 12px;
  background: var(--well);
  box-shadow: inset 0 0 0 1px transparent;
  transition: background-color 120ms ease, box-shadow 120ms ease;
}
.font-card:hover { background: color-mix(in oklab, var(--text) 11%, transparent); }
.font-card[aria-checked='true'] { box-shadow: inset 0 0 0 2px var(--accent-fill); background: color-mix(in oklab, var(--accent-fill) 12%, transparent); }
.font-sample { font-size: 24px; line-height: 30px; color: var(--text); }
.font-label {
  max-width: 100%;
  padding: 0 4px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 11px;
  color: var(--text-2);
}
.font-card[aria-checked='true'] .font-label { color: var(--text); font-weight: 500; }

.lever { display: grid; gap: 6px; padding: 8px 0; }
.type-note {
  margin: 16px 0 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--well);
  font-size: 12px;
  line-height: 1.45;
  color: var(--text-2);
}
.lever-head { display: flex; align-items: baseline; gap: 8px; }
.label { font-size: 13px; font-weight: 500; color: var(--text); }
.readout { margin-left: auto; font-size: 13px; color: var(--text-2); font-variant-numeric: tabular-nums; }
.lever .link-btn { padding: 0 2px; }

.range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 22px;
  background: none;
  cursor: pointer;
  --fill: 50%;
}
.range:focus-visible { outline: none; }
.range::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(
    to right,
    var(--accent-fill) var(--fill),
    color-mix(in oklab, var(--text) 16%, transparent) var(--fill)
  );
}
.range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 18px;
  height: 18px;
  margin-top: -7px;
  border-radius: 50%;
  background: var(--accent-fill);
  border: 3px solid var(--elevated);
  box-shadow: 0 0 0 1px var(--line), 0 1px 3px rgb(0 0 0 / 0.3);
  transition: transform 120ms var(--ease);
}
.range:active::-webkit-slider-thumb { transform: scale(1.12); }
.range:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 2px var(--focus); }
.range::-moz-range-track { height: 4px; border-radius: 2px; background: color-mix(in oklab, var(--text) 16%, transparent); }
.range::-moz-range-progress { height: 4px; border-radius: 2px; background: var(--accent-fill); }
.range::-moz-range-thumb { width: 12px; height: 12px; border-radius: 50%; background: var(--accent-fill); border: 3px solid var(--elevated); }

/* Editor */
.editor-top {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 16px 12px 10px;
  border-bottom: 1px solid var(--line);
  flex: none;
}
.editor-title { font-size: 15px; font-weight: 600; }
.editor { flex: 1; min-height: 0; padding: 4px 16px 20px; }
.fields { display: grid; gap: 10px; margin-top: 12px; }
.field-row { display: grid; gap: 6px; }
.field {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border-radius: 9px;
  border: 0;
  background: var(--well);
  box-shadow: inset 0 0 0 1px transparent;
  font-size: 14px;
  transition: box-shadow 120ms ease;
}
.field:focus-visible { outline: none; box-shadow: inset 0 0 0 1.5px var(--focus); }
.field[aria-invalid='true'] { box-shadow: inset 0 0 0 1.5px var(--danger); color: var(--danger); }
.field.mono, .field.hex { font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 13px; font-variant-numeric: tabular-nums; }
.select {
  appearance: none;
  padding-right: 30px;
  background-image:
    linear-gradient(45deg, transparent 50%, var(--text-2) 50%),
    linear-gradient(135deg, var(--text-2) 50%, transparent 50%);
  background-position: calc(100% - 15px) 15px, calc(100% - 10px) 15px;
  background-size: 5px 5px;
  background-repeat: no-repeat;
  background-color: var(--well);
  cursor: pointer;
}

/* Start from: a styled menu instead of a native <select> */
.select-wrap { position: relative; }
.select-trigger { display: flex; align-items: center; text-align: left; color: var(--text-2); }
.select-trigger:hover { color: var(--text); }
.select-trigger[aria-expanded='true'] { box-shadow: inset 0 0 0 1.5px var(--focus); color: var(--text); }
.menu {
  position: absolute;
  z-index: 5;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  max-height: 320px;
  border-radius: 12px;
  background: var(--elevated);
  box-shadow: 0 12px 32px rgb(0 0 0 / 0.32), inset 0 0 0 1px var(--line);
  overflow: hidden;
}
.menu[hidden] { display: none; }
.menu-search-wrap { position: relative; display: flex; align-items: center; flex: none; border-bottom: 1px solid var(--line); }
.menu-search-icon { position: absolute; left: 12px; color: var(--text-2); pointer-events: none; }
.menu-search {
  flex: 1;
  min-width: 0;
  height: 40px;
  padding: 0 12px 0 36px;
  border: 0;
  background: none;
  font-size: 14px;
  caret-color: var(--focus);
}
.menu-search:focus-visible { outline: none; }
.menu-search::placeholder { color: var(--text-2); opacity: 1; }
.menu-list { position: relative; flex: 1; min-height: 0; padding: 2px 6px 6px; }
.menu-head { padding: 10px 8px 4px; font-size: 12px; font-weight: 600; color: var(--text-2); }
.menu-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: 36px;
  padding: 0 8px;
  border-radius: 8px;
  font-size: 14px;
  cursor: pointer;
  user-select: none;
}
.menu-option.active { background: var(--hover); }
.menu-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pill {
  display: inline-flex;
  gap: 4px;
  flex: none;
  padding: 4px 6px;
  border-radius: 999px;
  box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--text) 14%, transparent);
}
.pill-dot { width: 10px; height: 10px; border-radius: 50%; }

.tokens { display: grid; gap: 2px; }
.token { display: flex; align-items: center; gap: 12px; min-height: 48px; }
.swatch {
  position: relative;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: var(--swatch);
  box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--text) 18%, transparent);
  cursor: pointer;
  transition: transform 120ms var(--ease);
}
.swatch:hover { transform: scale(1.06); }
.swatch:focus-within { outline: 2px solid var(--focus); outline-offset: 2px; }
.color-native { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; border: 0; padding: 0; }
.token-text { display: grid; flex: 1; min-width: 0; }
.token-label { font-size: 13px; font-weight: 500; }
.token-hint { font-size: 12px; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.field.hex { width: 92px; flex: none; height: 32px; text-transform: lowercase; }

.checks { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.check-card {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  row-gap: 2px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--well);
}
.check-label { font-size: 12px; color: var(--text-2); }
.check-value { grid-row: 2; font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; }
.pill {
  grid-row: 1 / span 2;
  grid-column: 2;
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  padding: 0 7px;
  border-radius: 9px;
}
.check-card[data-state='great'] .pill { background: color-mix(in oklab, var(--repost) 20%, transparent); color: var(--repost); }
.check-card[data-state='ok'] .pill { background: color-mix(in oklab, var(--accent) 18%, transparent); color: var(--accent); }
.check-card[data-state='fail'] .pill { background: color-mix(in oklab, var(--danger) 20%, transparent); color: var(--danger); }
.adjustments { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 4px; }
.adjustment {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-2);
  padding: 4px 0;
}
.adjust-swatches { display: inline-flex; align-items: center; gap: 4px; flex: none; }
.chip { width: 14px; height: 14px; border-radius: 4px; background: var(--swatch); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--text) 18%, transparent); }
.arrow { font-size: 11px; color: var(--text-2); }
.report p { margin: 8px 0 0; }

.share { display: grid; gap: 8px; justify-items: start; }
.import { display: flex; gap: 6px; width: 100%; }
.import .field { flex: 1; height: 32px; }
.share-note { font-size: 12px; color: var(--text-2); min-height: 16px; }
.share-note[data-tone='error'] { color: var(--danger); }

/* Forced colors drop box-shadows: focus, the highlight and checked states need real outlines. */
@media (forced-colors: active) {
  .search:focus-within, .field:focus-visible, .range:focus-visible, .swatch:focus-within {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .row.active, .menu-option.active { outline: 2px solid Highlight; outline-offset: -2px; }
  .seg-btn[aria-pressed='true'], .font-card[aria-checked='true'] {
    outline: 2px solid SelectedItem;
    outline-offset: -2px;
  }
}
`;
