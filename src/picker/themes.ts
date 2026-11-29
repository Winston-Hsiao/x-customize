// SPDX-License-Identifier: GPL-3.0-only
// The Themes tab: search, the listbox of themes with hover/keyboard preview, the action bar for
// the highlighted (or applied) theme, and Random.

import type { EngineState } from '../engine/engine';
import { BUILTIN_THEMES } from '../theme/builtin';
import { hexToOklch, isDark } from '../theme/color';
import { activeThemes, findTheme } from '../theme/compile';
import type { Theme } from '../theme/types';
import { errorMessage, type PickerContext } from './context';
import { bubble, h, icon, isComposing, paintBubble } from './dom';

const PREVIEW_DELAY = 60;

const FAVORITES = 'Favorites';
const CUSTOM = 'Custom';
const ALL = 'All themes';

export interface ThemesView {
  /** Search field + list. */
  body: HTMLElement;
  /** Action bar for the target theme, Random and the key hint. */
  footer: HTMLElement;
  render(): void;
  /** Drops the highlight and scrolls the list back to the top. */
  reveal(): void;
  /** Escape handling: true when it cleared the search instead of closing. */
  escape(): boolean;
  focusSearch(selectAll?: boolean): void;
  /** Cancels a pending hover preview (the shell ends the preview itself). */
  cancelPreview(): void;
}

interface Row {
  theme: Theme;
  section: string;
  el: HTMLElement;
}

const lightness = (t: Theme) => hexToOklch(t.tokens.bg)[0];

/** Built-ins ordered lightest page first, then by name. */
const ALL_SORTED = [...BUILTIN_THEMES].sort(
  (a, b) => lightness(b) - lightness(a) || a.name.localeCompare(b.name),
);

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
  return items;
}

export function createThemesView(ctx: PickerContext): ThemesView {
  const { engine } = ctx;
  let rows: Row[] = [];
  let active = -1;
  /** Whether the highlight follows the mouse (cleared on leave) or the keyboard (kept). */
  let activeByMouse = false;
  let timer: number | undefined;
  let bag: string[] = [];
  let optionSeq = 0;
  /** The theme the action bar's buttons act on. */
  let target: Theme | undefined;

  const search = h('input', {
    class: 'search-input',
    type: 'text',
    placeholder: 'Search themes',
    spellcheck: 'false',
    autocomplete: 'off',
    'aria-label': 'Search themes',
    'aria-controls': 'xc-list',
    role: 'combobox',
    'aria-expanded': 'true',
    'aria-autocomplete': 'list',
    oninput: () => {
      render();
      if (query() && rows.length) {
        // The typed query owns the highlight now, so the action bar follows it.
        activeByMouse = false;
        highlight(0, { preview: true, scroll: true });
      } else {
        cancelPreview();
        engine.endPreview();
      }
    },
  });
  const clear = h(
    'button',
    {
      class: 'search-clear icon-btn small',
      type: 'button',
      'aria-label': 'Clear search',
      hidden: true,
      onclick: () => {
        clearSearch();
        search.focus();
      },
    },
    icon('close'),
  );
  const list = h('div', {
    class: 'list scroll',
    id: 'xc-list',
    role: 'listbox',
    'aria-label': 'Themes',
    tabindex: '-1',
  });
  const searchBox = h(
    'div',
    { class: 'search' },
    icon('search', 'icon search-icon'),
    search,
    clear,
  );
  const createBtn = h(
    'button',
    {
      class: 'icon-btn create-btn',
      type: 'button',
      'data-action': 'new-theme',
      'aria-label': 'Create your own theme',
      title: 'Create your own theme',
      onclick: () => ctx.openEditor(),
    },
    icon('plus'),
  );
  const body = h(
    'div',
    { class: 'themes' },
    h('div', { class: 'search-wrap' }, searchBox, createBtn),
    list,
  );

  // Action bar: ordinary Tab stops for what the row's pointer-only star and pencil do.
  const targetBubble = h('span', { class: 'bubble small', 'aria-hidden': 'true' });
  const targetName = h('span', { class: 'target-name', id: 'xc-target-name' });
  const targetNote = h('span', { class: 'target-note', id: 'xc-target-note' });
  const favoriteLabel = h('span', {}, 'Favorite');
  const favoriteBtn = h(
    'button',
    {
      class: 'btn small ghost',
      type: 'button',
      'data-action': 'favorite',
      onclick: () => target && toggleFavorite(target),
    },
    icon('star'),
    favoriteLabel,
  );
  const editBtn = h(
    'button',
    {
      class: 'btn small ghost',
      type: 'button',
      'data-action': 'edit',
      onclick: () => target && editTheme(target),
    },
    icon('pencil'),
    'Edit',
  );
  const targetBar = h(
    'div',
    { class: 'target', role: 'group', 'aria-labelledby': 'xc-target-name xc-target-note' },
    targetBubble,
    h('span', { class: 'target-text' }, targetName, targetNote),
    favoriteBtn,
    editBtn,
  );

  const random = h(
    'button',
    { class: 'btn ghost', type: 'button', onclick: () => pickRandom() },
    icon('shuffle'),
    'Random',
  );
  const footer = h(
    'div',
    { class: 'footer stack' },
    targetBar,
    h(
      'div',
      { class: 'footer-row' },
      random,
      h(
        'span',
        { class: 'hint', 'aria-hidden': 'true' },
        h('kbd', {}, '↑↓'),
        ' preview · ',
        h('kbd', {}, 'enter'),
        ' apply · ',
        h('kbd', {}, 'esc'),
        ' close',
      ),
    ),
  );

  const query = () => search.value.trim().toLowerCase();

  function sections(state: EngineState): { title: string; themes: Theme[]; custom?: boolean }[] {
    const q = query();
    const match = (t: Theme) => !q || t.name.toLowerCase().includes(q);
    const favorites = state.favorites
      .map((id) => findTheme(id, state.custom))
      .filter((t): t is Theme => !!t && match(t));
    const out = [];
    if (favorites.length) out.push({ title: FAVORITES, themes: favorites });
    if (state.custom.length) {
      out.push({ title: CUSTOM, themes: state.custom.filter(match), custom: true });
    }
    out.push({ title: ALL, themes: ALL_SORTED.filter(match) });
    return out;
  }

  /** The `data-focus` key of the focused control inside the list, if one has focus. */
  function focusedInList(): string | undefined {
    const focused = (list.getRootNode() as ShadowRoot).activeElement;
    if (!(focused instanceof HTMLElement) || focused === list || !list.contains(focused)) {
      return undefined;
    }
    return focused.dataset.focus ?? '';
  }

  function render(): void {
    const state = engine.getState();
    const selected = ctx.selectedId(state);
    const previous = rows[active];
    const focusKey = focusedInList();
    rows = [];
    clear.hidden = !search.value;

    const children: Node[] = [];
    for (const section of sections(state)) {
      if (!section.themes.length && !section.custom) continue;
      const headingId = `xc-h-${section.title.replace(/\s/g, '')}`;
      const heading = h(
        'div',
        { class: 'section-head' },
        h('span', { id: headingId }, section.title),
        section.custom &&
          h(
            'button',
            {
              class: 'link-btn',
              type: 'button',
              'data-action': 'new-theme',
              'data-focus': 'new-theme',
              onclick: () => ctx.openEditor(),
            },
            icon('plus'),
            'New theme',
          ),
      );
      const group = h('div', { role: 'group', 'aria-labelledby': headingId }, heading);
      for (const theme of section.themes) {
        const el = renderRow(theme, section.title, state, theme.id === selected);
        rows.push({ theme, section: section.title, el });
        group.append(el);
      }
      if (section.custom && !section.themes.length) {
        group.append(h('div', { class: 'empty small' }, 'No custom themes match.'));
      }
      children.push(group);
    }
    if (!rows.length) {
      children.push(h('div', { class: 'empty' }, `No themes match “${search.value.trim()}”.`));
    }
    if (!state.custom.length && !query()) {
      children.push(
        h(
          'button',
          {
            class: 'create-row',
            type: 'button',
            'data-action': 'new-theme',
            'data-focus': 'create',
            onclick: () => ctx.openEditor(),
          },
          h('span', { class: 'create-plus' }, icon('plus')),
          h(
            'span',
            { class: 'create-text' },
            h('span', {}, 'Create your own theme'),
            h('span', { class: 'muted' }, 'Eight colors, live preview, shareable code'),
          ),
        ),
      );
    }
    list.replaceChildren(...children);

    // Keep the highlight on the same row, or on the same theme if its row moved section.
    active = previous
      ? rows.findIndex((r) => r.section === previous.section && r.theme.id === previous.theme.id)
      : -1;
    if (previous && active < 0) active = rows.findIndex((r) => r.theme.id === previous.theme.id);
    paintActive();

    // A rebuild must not drop focus out of the panel (Escape and Tab are handled there).
    if (focusKey !== undefined) {
      const same = [...list.querySelectorAll<HTMLElement>('[data-focus]')].find(
        (el) => el.dataset.focus === focusKey,
      );
      (same ?? search).focus({ preventScroll: true });
    }
  }

  function renderRow(theme: Theme, section: string, state: EngineState, current: boolean) {
    const favorite = state.favorites.includes(theme.id);
    const rowKey = `${section}:${theme.id}`;
    // Pointer shortcuts only (tabindex -1): the action bar offers both to the keyboard.
    const star = h(
      'button',
      {
        class: 'icon-btn star',
        type: 'button',
        tabindex: '-1',
        'data-focus': `star:${rowKey}`,
        'aria-pressed': String(favorite),
        'aria-label': favorite ? `Unfavorite ${theme.name}` : `Favorite ${theme.name}`,
        title: favorite ? 'Remove from favorites' : 'Add to favorites',
        onclick: (e: Event) => {
          e.stopPropagation();
          toggleFavorite(theme);
        },
      },
      icon('star'),
    );
    const edit =
      !theme.builtin &&
      h(
        'button',
        {
          class: 'icon-btn edit',
          type: 'button',
          tabindex: '-1',
          'data-focus': `edit:${rowKey}`,
          'aria-label': `Edit ${theme.name}`,
          title: 'Edit theme',
          onclick: (e: Event) => {
            e.stopPropagation();
            editTheme(theme);
          },
        },
        icon('pencil'),
      );
    return h(
      'div',
      {
        class: current ? 'row current' : 'row',
        role: 'option',
        id: `xc-opt-${++optionSeq}`,
        // A theme shows in Favorites and in its source section; only the latter is its option.
        'aria-selected': String(current && section === (theme.builtin ? ALL : CUSTOM)),
        'data-id': theme.id,
        'data-section': section,
      },
      bubble(theme),
      h('span', { class: 'name' }, theme.name),
      h('span', { class: 'mode' }, isDark(theme.tokens.bg) ? 'dark' : 'light'),
      h('span', { class: 'row-actions' }, edit, star),
      h('span', { class: 'check' }, current && icon('check')),
    );
  }

  /** The theme saved under the slot being assigned, resolved the way the engine shows it. */
  function appliedTheme(state: EngineState): Theme {
    const key = ctx.themeKey();
    const scheme = key === 'theme' ? 'single' : 'auto';
    const [light, dark] = activeThemes({ ...state.settings, scheme }, state.custom);
    return key === 'dark' ? dark : light;
  }

  function paintActive(): void {
    rows.forEach((r, i) => {
      r.el.classList.toggle('active', i === active);
    });
    const el = rows[active]?.el;
    if (el) search.setAttribute('aria-activedescendant', el.id);
    else search.removeAttribute('aria-activedescendant');
    paintTarget();
  }

  /** Points the action bar at the keyboard highlight, else at the applied theme. */
  function paintTarget(): void {
    const state = engine.getState();
    const theme = (!activeByMouse && rows[active]?.theme) || appliedTheme(state);
    target = theme;
    paintBubble(targetBubble, theme);
    targetName.textContent = theme.name;
    targetNote.textContent = theme.id === ctx.selectedId(state) ? 'applied' : 'highlighted';
    const favorite = state.favorites.includes(theme.id);
    favoriteLabel.textContent = favorite ? 'Unfavorite' : 'Favorite';
    favoriteBtn.classList.toggle('on', favorite);
    const editHadFocus = (editBtn.getRootNode() as ShadowRoot).activeElement === editBtn;
    editBtn.hidden = theme.builtin;
    if (editHadFocus && editBtn.hidden) favoriteBtn.focus();
  }

  /** Scrolls the least distance that shows the row (and its section heading, if it is first). */
  function scrollToRow(el: HTMLElement): void {
    const pad = 8;
    const first = el.previousElementSibling?.classList.contains('section-head');
    const top = first && el.parentElement ? el.parentElement.offsetTop : el.offsetTop;
    const bottom = el.offsetTop + el.offsetHeight;
    if (top - pad < list.scrollTop) list.scrollTop = top - pad;
    else if (bottom + pad > list.scrollTop + list.clientHeight) {
      list.scrollTop = bottom + pad - list.clientHeight;
    }
  }

  function highlight(index: number, opts: { preview: boolean; scroll: boolean }): void {
    active = rows.length ? Math.max(0, Math.min(rows.length - 1, index)) : -1;
    paintActive();
    const row = rows[active];
    if (!row) return;
    if (opts.scroll) scrollToRow(row.el);
    if (opts.preview) schedulePreview(row.theme.id);
  }

  function schedulePreview(id: string): void {
    cancelPreview();
    timer = window.setTimeout(() => {
      timer = undefined;
      engine.preview({ settings: { [ctx.themeKey()]: id, enabled: true } });
    }, PREVIEW_DELAY);
  }

  function cancelPreview(): void {
    clearTimeout(timer);
    timer = undefined;
  }

  function apply(id: string): void {
    cancelPreview();
    engine
      .update({ [ctx.themeKey()]: id, enabled: true })
      .catch((err) => ctx.status(errorMessage(err), 'error'));
  }

  function toggleFavorite(theme: Theme): void {
    engine.toggleFavorite(theme.id).catch((err) => ctx.status(errorMessage(err), 'error'));
  }

  function editTheme(theme: Theme): void {
    cancelPreview();
    ctx.openEditor(theme);
  }

  function pickRandom(): void {
    const current = ctx.selectedId();
    const pool = [...new Set(rows.map((r) => r.theme.id))].filter((id) => id !== current);
    if (!pool.length) {
      ctx.status('No other themes to pick from.', 'info');
      return;
    }
    bag = bag.filter((id) => pool.includes(id));
    if (!bag.length) bag = shuffle(pool);
    const id = bag.pop() as string;
    apply(id);
    const index = rows.findIndex((r) => r.theme.id === id);
    active = index;
    activeByMouse = false;
    paintActive();
    const row = rows[index];
    if (row) scrollToRow(row.el);
  }

  function clearSearch(): void {
    search.value = '';
    render();
    cancelPreview();
    engine.endPreview();
  }

  // Keyboard: the search field keeps focus; arrows move a roving highlight (aria-activedescendant).
  body.addEventListener('keydown', (e) => {
    if (isComposing(e) || e.altKey || e.ctrlKey || e.metaKey) return;
    const target = e.target as HTMLElement;
    if (target !== search && target !== list) return;
    const start = active < 0 ? rows.findIndex((r) => r.el.ariaSelected === 'true') : active;
    let next: number | undefined;
    if (e.key === 'ArrowDown') next = active < 0 ? Math.max(0, start) : active + 1;
    else if (e.key === 'ArrowUp') next = active < 0 ? Math.max(0, start) : active - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = rows.length - 1;
    else if (e.key === 'Enter') {
      const row = rows[active];
      if (row) {
        e.preventDefault();
        apply(row.theme.id);
      }
      return;
    }
    if (next === undefined) return;
    e.preventDefault();
    activeByMouse = false;
    highlight(next, { preview: true, scroll: true });
  });

  // Pointer: follow real mouse movement only, so keyboard scrolling under a still cursor
  // doesn't steal the highlight.
  list.addEventListener('pointermove', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('.row');
    if (!el) return;
    const index = rows.findIndex((r) => r.el === el);
    if (index === active && activeByMouse) return;
    activeByMouse = true;
    highlight(index, { preview: true, scroll: false });
  });
  list.addEventListener('pointerleave', () => {
    cancelPreview();
    engine.endPreview();
    if (activeByMouse) {
      active = -1;
      paintActive();
    }
  });
  list.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('.row');
    const row = rows.find((r) => r.el === el);
    if (row) apply(row.theme.id);
  });

  return {
    body,
    footer,
    render,
    reveal() {
      active = -1;
      activeByMouse = false;
      paintActive();
      list.scrollTop = 0;
    },
    escape() {
      if (!search.value) return false;
      clearSearch();
      return true;
    },
    focusSearch(selectAll = false) {
      search.focus();
      if (selectAll) search.select();
    },
    cancelPreview,
  };
}
