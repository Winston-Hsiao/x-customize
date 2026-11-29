// SPDX-License-Identifier: GPL-3.0-only
// The editor's "Start from" menu: a button that opens a searchable listbox of themes, each shown
// with its palette. A native <select> can't style its popup, so this replaces it.

import type { Theme } from '../theme/types';
import { h, icon, isComposing } from './dom';

export interface ThemeGroup {
  title: string;
  themes: readonly Theme[];
}

export interface ThemeSelect {
  /** Label, trigger and menu, ready to place in a form. */
  el: HTMLElement;
  /** Closes the menu without picking. */
  close(): void;
}

let seq = 0;

/** The theme's ground as a pill holding its main, sub and text colors. */
function pill(theme: Theme): HTMLElement {
  const { bg, main, sub, text } = theme.tokens;
  const dot = (color: string) => {
    const el = h('span', { class: 'pill-dot' });
    el.style.background = color;
    return el;
  };
  const el = h('span', { class: 'pill', 'aria-hidden': 'true' }, dot(main), dot(sub), dot(text));
  el.style.background = bg;
  return el;
}

export function createThemeSelect(opts: {
  label: string;
  placeholder: string;
  groups: () => ThemeGroup[];
  onPick: (theme: Theme) => void;
}): ThemeSelect {
  const id = `xc-select-${++seq}`;
  let options: { theme: Theme; el: HTMLElement }[] = [];
  let active = -1;

  const trigger = h(
    'button',
    {
      class: 'field select select-trigger',
      type: 'button',
      'aria-haspopup': 'listbox',
      'aria-expanded': 'false',
      'aria-labelledby': `${id}-label`,
      onclick: () => (menu.hidden ? show() : close()),
      onkeydown: (e: KeyboardEvent) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        show();
      },
    },
    opts.placeholder,
  );
  const search = h('input', {
    class: 'menu-search',
    type: 'text',
    placeholder: 'Search themes',
    spellcheck: 'false',
    autocomplete: 'off',
    role: 'combobox',
    'aria-label': 'Search themes',
    'aria-controls': `${id}-list`,
    'aria-expanded': 'true',
    'aria-autocomplete': 'list',
    oninput: () => render(),
  });
  const list = h('div', {
    class: 'menu-list scroll',
    id: `${id}-list`,
    role: 'listbox',
    'aria-label': opts.label,
  });
  const menu = h(
    'div',
    { class: 'menu', hidden: true },
    h('div', { class: 'menu-search-wrap' }, icon('search', 'icon menu-search-icon'), search),
    list,
  );
  const el = h(
    'div',
    { class: 'field-row select-wrap' },
    h('span', { class: 'label', id: `${id}-label` }, opts.label),
    trigger,
    menu,
  );

  function render(): void {
    const q = search.value.trim().toLowerCase();
    options = [];
    const children: Node[] = [];
    for (const group of opts.groups()) {
      const themes = group.themes.filter((t) => !q || t.name.toLowerCase().includes(q));
      if (!themes.length) continue;
      const headId = `${id}-g${children.length}`;
      const groupEl = h(
        'div',
        { role: 'group', 'aria-labelledby': headId },
        h('div', { class: 'menu-head', id: headId }, group.title),
      );
      for (const theme of themes) {
        const option = h(
          'div',
          { class: 'menu-option', role: 'option', id: `${id}-o${options.length}` },
          h('span', { class: 'menu-name' }, theme.name),
          pill(theme),
        );
        options.push({ theme, el: option });
        groupEl.append(option);
      }
      children.push(groupEl);
    }
    if (!options.length) children.push(h('div', { class: 'empty small' }, 'No themes match.'));
    list.replaceChildren(...children);
    setActive(q && options.length ? 0 : -1, true);
  }

  function setActive(index: number, scroll: boolean): void {
    active = index;
    options.forEach((o, i) => {
      o.el.classList.toggle('active', i === index);
      o.el.setAttribute('aria-selected', String(i === index));
    });
    const option = options[index];
    if (!option) {
      search.removeAttribute('aria-activedescendant');
      return;
    }
    search.setAttribute('aria-activedescendant', option.el.id);
    if (!scroll) return;
    // Least-distance scroll inside the list only; scrollIntoView would move the editor too.
    const { offsetTop: top, offsetHeight: height } = option.el;
    if (top < list.scrollTop) list.scrollTop = top - 4;
    else if (top + height > list.scrollTop + list.clientHeight) {
      list.scrollTop = top + height - list.clientHeight + 4;
    }
  }

  function show(): void {
    search.value = '';
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    render();
    list.scrollTop = 0;
    search.focus();
  }

  function close(): void {
    if (menu.hidden) return;
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  }

  function pick(index: number): void {
    const option = options[index];
    if (!option) return;
    close();
    trigger.focus();
    opts.onPick(option.theme);
  }

  menu.addEventListener('keydown', (e) => {
    if (isComposing(e)) return;
    let next: number | undefined;
    if (e.key === 'Escape' || e.key === 'Tab') {
      // Escape closes the menu, not the editor behind it; Tab returns to the trigger.
      e.preventDefault();
      e.stopPropagation();
      close();
      trigger.focus();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      pick(active);
      return;
    }
    if (e.key === 'ArrowDown') next = Math.min(options.length - 1, active + 1);
    else if (e.key === 'ArrowUp') next = Math.max(0, active < 0 ? options.length - 1 : active - 1);
    if (next === undefined) return;
    e.preventDefault();
    setActive(next, true);
  });
  // Pressing inside the menu must not move focus off the search field, or focusout closes it.
  menu.addEventListener('pointerdown', (e) => {
    if (e.target !== search) e.preventDefault();
  });
  list.addEventListener('pointermove', (e) => {
    const option = (e.target as Element).closest('.menu-option');
    const index = options.findIndex((o) => o.el === option);
    if (index >= 0 && index !== active) setActive(index, false);
  });
  list.addEventListener('click', (e) => {
    const option = (e.target as Element).closest('.menu-option');
    pick(options.findIndex((o) => o.el === option));
  });
  el.addEventListener('focusout', (e) => {
    if (!el.contains(e.relatedTarget as Node | null)) close();
  });

  return { el, close };
}
