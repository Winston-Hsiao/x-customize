// SPDX-License-Identifier: GPL-3.0-only
// Custom theme editor: 8 tokens with live preview, a readability report straight from
// derive(), and share codes. Nothing persists until Save.

import { BUILTIN_THEMES } from '../theme/builtin';
import { contrast, hexToOklch, isHexColor, normalizeHex } from '../theme/color';
import { activeThemes } from '../theme/compile';
import { derive } from '../theme/derive';
import { decodeTheme, encodeTheme } from '../theme/share';
import { type Adjustment, type Theme, type ThemeTokens, TOKEN_KEYS } from '../theme/types';
import { errorMessage, type PickerContext } from './context';
import { bubble, h, icon, isComposing, paintBubble } from './dom';
import { createThemeSelect } from './theme-select';

const BUILTIN_BY_NAME = [...BUILTIN_THEMES].sort((a, b) => a.name.localeCompare(b.name));

type TokenKey = keyof ThemeTokens;

const TOKEN_INFO: Record<TokenKey, { label: string; hint: string }> = {
  bg: { label: 'Background', hint: 'Page background' },
  main: { label: 'Main', hint: 'Accent: buttons, active tab, links' },
  caret: { label: 'Caret', hint: 'Focus ring and text caret' },
  sub: { label: 'Sub', hint: 'Secondary text: handles, timestamps, counts' },
  subAlt: { label: 'Sub alt', hint: 'Raised surface: cards, search field, inputs' },
  text: { label: 'Text', hint: 'Primary text' },
  error: { label: 'Error', hint: 'Like heart and destructive actions' },
  errorExtra: { label: 'Error extra', hint: 'Pressed state of destructive actions' },
};

/** Which author token each derived role came from, and what the move was for. */
const ADJUSTED: Partial<Record<Adjustment['role'], { token: TokenKey; purpose: string }>> = {
  text: { token: 'text', purpose: 'readability and to stand apart from links' },
  textSecondary: { token: 'sub', purpose: 'readability' },
  link: { token: 'main', purpose: 'link text' },
  accent: { token: 'main', purpose: 'icons' },
  like: { token: 'error', purpose: 'the like icon' },
  danger: { token: 'error', purpose: 'destructive text' },
  dangerStrong: { token: 'errorExtra', purpose: 'destructive buttons when pressed' },
  focus: { token: 'caret', purpose: 'the focus ring' },
};

export interface EditorView {
  body: HTMLElement;
  footer: HTMLElement;
  /** Opens on a custom theme, or a new draft seeded from `base`. */
  open(theme: Theme | undefined): void;
  /** Ends the preview and leaves without saving. */
  cancel(): void;
  /** Saved state changed underneath the editor: re-preview the draft on top of it. */
  stateChanged(): void;
  /** Stops timers and detaches any in-flight save or delete from the UI. */
  destroy(): void;
}

export function createEditorView(ctx: PickerContext, leave: () => void): EditorView {
  const { engine } = ctx;
  let draft: Theme = {
    id: '',
    name: '',
    tokens: BUILTIN_THEMES[0]?.tokens as ThemeTokens,
    builtin: false,
  };
  let isNew = true;
  let confirmTimer: number | undefined;
  let copyTimer: number | undefined;
  /** Bumped whenever the editor opens or leaves, so a slow write can't act on a later draft. */
  let session = 0;
  /** The session whose save or delete is in flight, if any. */
  let pending: number | undefined;

  const title = h('span', { class: 'editor-title' });
  const titleBubble = bubble(draft, 'bubble small');
  const top = h(
    'div',
    { class: 'editor-top' },
    h(
      'button',
      {
        class: 'icon-btn',
        type: 'button',
        'aria-label': 'Back to themes',
        onclick: () => cancel(),
      },
      icon('back'),
    ),
    titleBubble,
    title,
  );

  const name = h('input', {
    class: 'field',
    type: 'text',
    maxlength: '40',
    spellcheck: 'false',
    autocomplete: 'off',
    'aria-label': 'Theme name',
    placeholder: 'my theme',
    oninput: () => {
      draft = { ...draft, name: name.value };
    },
  });
  const startFrom = createThemeSelect({
    label: 'Start from',
    placeholder: 'Copy colors from…',
    groups: () => {
      const custom = engine.getState().custom.filter((t) => t.id !== draft.id);
      return [
        ...(custom.length ? [{ title: 'Custom', themes: custom }] : []),
        { title: 'Built-in', themes: BUILTIN_BY_NAME },
      ];
    },
    onPick: (source) => setTokens(source.tokens),
  });

  const rows = new Map<
    TokenKey,
    { row: HTMLElement; swatch: HTMLElement; color: HTMLInputElement; hex: HTMLInputElement }
  >();
  const colors = h('div', { class: 'tokens' });
  for (const key of TOKEN_KEYS) {
    const info = TOKEN_INFO[key];
    const color = h('input', {
      type: 'color',
      class: 'color-native',
      'aria-label': `${info.label} color picker`,
      oninput: () => setToken(key, color.value),
    });
    const swatch = h(
      'label',
      { class: 'swatch', title: `Pick ${info.label.toLowerCase()}` },
      color,
    );
    const hex = h('input', {
      class: 'field hex',
      type: 'text',
      maxlength: '7',
      spellcheck: 'false',
      autocomplete: 'off',
      'aria-label': `${info.label} hex`,
      'data-token': key,
      oninput: () => {
        const value = hex.value.trim();
        const withHash = value.startsWith('#') ? value : `#${value}`;
        const valid = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(withHash) && isHexColor(withHash);
        if (!valid) {
          hex.setAttribute('aria-invalid', 'true');
          return;
        }
        hex.removeAttribute('aria-invalid');
        setToken(key, withHash, hex);
      },
      onblur: () => {
        if (!hex.hasAttribute('aria-invalid')) hex.value = draft.tokens[key];
      },
    });
    const row = h(
      'div',
      { class: 'token' },
      swatch,
      h(
        'div',
        { class: 'token-text' },
        h('span', { class: 'token-label' }, info.label),
        h('span', { class: 'token-hint' }, info.hint),
      ),
      hex,
    );
    rows.set(key, { row, swatch, color, hex });
    colors.append(row);
  }

  const report = h('div', { class: 'report' });

  const copyBtn = h(
    'button',
    { class: 'btn', type: 'button', onclick: () => copyCode() },
    icon('copy'),
    'Copy code',
  );
  const importField = h('input', {
    class: 'field mono',
    type: 'text',
    placeholder: 'Paste an xc1: code',
    // A real code (40-character name, 8 colors) stays well under this.
    maxlength: '512',
    spellcheck: 'false',
    autocomplete: 'off',
    'aria-label': 'Theme code to import',
    onkeydown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !isComposing(e)) {
        e.preventDefault();
        importCode();
      }
    },
  });
  const importBtn = h(
    'button',
    { class: 'btn', type: 'button', onclick: () => importCode() },
    'Import',
  );
  const shareNote = h('div', { class: 'share-note', role: 'status' });

  const body = h(
    'div',
    { class: 'editor scroll' },
    h(
      'div',
      { class: 'fields' },
      h('label', { class: 'field-row' }, h('span', { class: 'label' }, 'Name'), name),
      startFrom.el,
    ),
    h('div', { class: 'group-label' }, 'Colors'),
    colors,
    h('div', { class: 'group-label' }, 'Readability on X'),
    report,
    h('div', { class: 'group-label' }, 'Share'),
    h(
      'div',
      { class: 'share' },
      copyBtn,
      h('div', { class: 'import' }, importField, importBtn),
      shareNote,
    ),
  );

  const deleteBtn = h(
    'button',
    { class: 'btn danger-ghost', type: 'button', onclick: () => deleteDraft() },
    icon('trash'),
    'Delete',
  );
  const footer = h(
    'div',
    { class: 'footer' },
    deleteBtn,
    h('span', { class: 'spacer' }),
    h('button', { class: 'btn ghost', type: 'button', onclick: () => cancel() }, 'Cancel'),
    h('button', { class: 'btn primary', type: 'button', onclick: () => save() }, 'Save'),
  );
  const view = h('div', { class: 'editor-view' }, top, body);

  function setTokens(tokens: ThemeTokens): void {
    draft = { ...draft, tokens: { ...tokens } };
    for (const key of TOKEN_KEYS) paintToken(key);
    refresh();
  }

  /** One token changed: repaint its row only, so other rows keep their in-progress text. */
  function setToken(key: TokenKey, value: string, typing?: HTMLInputElement): void {
    draft = { ...draft, tokens: { ...draft.tokens, [key]: normalizeHex(value) } };
    paintToken(key, typing);
    refresh();
  }

  /** Paints a token row from the draft; its hex field turns valid unless it is being typed in. */
  function paintToken(key: TokenKey, typing?: HTMLInputElement): void {
    const r = rows.get(key);
    if (!r) return;
    const value = draft.tokens[key];
    r.swatch.style.setProperty('--swatch', value);
    r.color.value = value;
    if (r.hex === typing) return;
    r.hex.value = value;
    r.hex.removeAttribute('aria-invalid');
  }

  /** Repaints what depends on the whole draft and previews it. */
  function refresh(): void {
    paintBubble(titleBubble, draft);
    renderReport();
    preview();
  }

  /** Shows the draft on x.com on top of the latest saved custom themes. */
  function preview(): void {
    const others = engine.getState().custom.filter((t) => t.id !== draft.id);
    engine.preview({
      custom: [...others, draft],
      settings: { [ctx.themeKey()]: draft.id, enabled: true },
    });
  }

  function renderReport(): void {
    const { roles, checks, adjustments } = derive(draft);
    const icons = Math.min(
      contrast(roles.accent, roles.page),
      contrast(roles.like, roles.page),
      contrast(roles.repost, roles.page),
    );
    const pill = (label: string, value: string, state: 'great' | 'ok' | 'fail', note: string) =>
      h(
        'div',
        { class: 'check-card', 'data-state': state },
        h('span', { class: 'check-label' }, label),
        h('span', { class: 'check-value' }, value),
        h('span', { class: 'pill' }, note),
      );
    const ratio = (n: number) => `${n.toFixed(1)}:1`;
    const grade = (n: number, floor: number, target?: number) =>
      target && n >= target ? 'great' : n >= floor ? 'ok' : 'fail';
    const noteFor = (n: number, floor: number, target?: number) =>
      target && n >= target ? 'AAA' : n >= floor ? 'AA' : 'Low';
    const linkDistinct = checks.linkVsTextDistance >= 0.08;
    const linkState = checks.linkOnPage < 4.5 ? 'fail' : linkDistinct ? 'great' : 'ok';
    const linkNote = checks.linkOnPage < 4.5 ? 'Low' : linkDistinct ? 'Distinct' : 'Close to text';

    const grid = h(
      'div',
      { class: 'checks' },
      pill(
        'Text',
        ratio(checks.textOnPage),
        grade(checks.textOnPage, 4.5, 7),
        noteFor(checks.textOnPage, 4.5, 7),
      ),
      pill(
        'Secondary',
        ratio(checks.secondaryOnSurface),
        grade(checks.secondaryOnSurface, 4.5),
        noteFor(checks.secondaryOnSurface, 4.5),
      ),
      pill('Links', ratio(checks.linkOnPage), linkState, linkNote),
      pill('Icons', ratio(icons), icons >= 3 ? 'great' : 'fail', icons >= 3 ? 'Clear' : 'Low'),
    );
    const notes = adjustments.flatMap((a) => {
      const info = ADJUSTED[a.role];
      if (!info) return [];
      const verb = hexToOklch(a.to)[0] >= hexToOklch(a.from)[0] ? 'lightened' : 'darkened';
      return [
        h(
          'li',
          { class: 'adjustment' },
          h(
            'span',
            {},
            `We ${verb} ${TOKEN_INFO[info.token].label.toLowerCase()} for ${info.purpose}`,
          ),
          h(
            'span',
            { class: 'adjust-swatches', 'aria-label': `${a.from} to ${a.to}` },
            chip(a.from),
            h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
            chip(a.to),
          ),
        ),
      ];
    });
    report.replaceChildren(
      grid,
      notes.length
        ? h('ul', { class: 'adjustments' }, ...notes)
        : h('p', { class: 'muted small' }, 'Shown exactly as you picked: no color needed moving.'),
    );
  }

  function chip(hex: string): HTMLElement {
    const el = h('span', { class: 'chip', title: hex });
    el.style.setProperty('--swatch', hex);
    return el;
  }

  function resetConfirm(): void {
    clearTimeout(confirmTimer);
    deleteBtn.classList.remove('confirm');
    deleteBtn.lastChild?.replaceWith('Delete');
  }

  /** Leaves the editor: drops the draft preview and detaches any pending write from the UI. */
  function cancel(): void {
    resetConfirm();
    session++;
    engine.endPreview();
    startFrom.close();
    leave();
  }

  async function save(): Promise<void> {
    if (pending === session) return;
    const invalid = TOKEN_KEYS.find((k) => rows.get(k)?.hex.hasAttribute('aria-invalid'));
    if (invalid) {
      ctx.status(`Fix the ${TOKEN_INFO[invalid].label.toLowerCase()} color first.`, 'error');
      rows.get(invalid)?.hex.focus();
      return;
    }
    // Everything the completion needs is fixed now: the user may move on while storage works.
    const mine = session;
    const theme = draft;
    const key = ctx.themeKey();
    const done = isNew ? `Saved “${theme.name.trim()}”.` : 'Changes saved.';
    pending = mine;
    try {
      // One write: a failure leaves neither, and a later selection can't be overwritten by it.
      await engine.saveCustom(theme, { [key]: theme.id, enabled: true });
    } catch (err) {
      ctx.status(errorMessage(err), 'error');
      return;
    } finally {
      if (pending === mine) pending = undefined;
    }
    ctx.status(done, 'info');
    if (mine === session) cancel();
  }

  async function deleteDraft(): Promise<void> {
    if (pending === session) return;
    if (!deleteBtn.classList.contains('confirm')) {
      deleteBtn.classList.add('confirm');
      deleteBtn.lastChild?.replaceWith('Delete for good?');
      confirmTimer = window.setTimeout(resetConfirm, 4000);
      return;
    }
    resetConfirm();
    const mine = session;
    const { id, name } = draft;
    pending = mine;
    try {
      await engine.deleteCustom(id);
    } catch (err) {
      ctx.status(errorMessage(err), 'error');
      return;
    } finally {
      if (pending === mine) pending = undefined;
    }
    ctx.status(`Deleted “${name.trim()}”.`, 'info');
    if (mine === session) cancel();
  }

  async function copyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(encodeTheme(draft));
    } catch {
      shareNote.dataset.tone = 'error';
      shareNote.textContent = 'Clipboard is blocked here. Focus the page and try again.';
      return;
    }
    shareNote.dataset.tone = 'info';
    shareNote.textContent = 'Copied. Anyone with x-customize can import it.';
    copyBtn.lastChild?.replaceWith('Copied');
    clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => copyBtn.lastChild?.replaceWith('Copy code'), 1600);
  }

  function importCode(): void {
    const decoded = decodeTheme(importField.value);
    if (decoded instanceof Error) {
      shareNote.dataset.tone = 'error';
      shareNote.textContent = decoded.message;
      importField.setAttribute('aria-invalid', 'true');
      return;
    }
    importField.removeAttribute('aria-invalid');
    importField.value = '';
    name.value = decoded.name;
    draft = { ...draft, name: decoded.name };
    setTokens(decoded.tokens);
    shareNote.dataset.tone = 'info';
    shareNote.textContent = `Loaded “${decoded.name}”. Save to keep it.`;
  }

  return {
    body: view,
    footer,
    open(theme) {
      resetConfirm();
      session++;
      isNew = !theme;
      const state = engine.getState();
      if (theme) {
        draft = { ...theme, tokens: { ...theme.tokens } };
      } else {
        const [light, dark] = activeThemes(state.settings, state.custom);
        const key = ctx.themeKey();
        const base = key === 'light' ? light : key === 'dark' ? dark : light;
        draft = {
          id: `custom:${crypto.randomUUID()}`,
          name: `${base.name} remix`,
          tokens: { ...base.tokens },
          builtin: false,
        };
      }
      title.textContent = isNew ? 'New theme' : 'Edit theme';
      name.value = draft.name;
      deleteBtn.hidden = isNew;
      importField.value = '';
      importField.removeAttribute('aria-invalid');
      shareNote.textContent = '';
      startFrom.close();
      body.scrollTop = 0;
      setTokens(draft.tokens);
      name.focus();
    },
    cancel,
    stateChanged() {
      if (pending !== session) preview();
    },
    destroy() {
      resetConfirm();
      clearTimeout(copyTimer);
      session++;
    },
  };
}
