// SPDX-License-Identifier: GPL-3.0-only
// Tiny DOM helpers for the picker. No innerHTML anywhere: x.com ships a strict CSP and
// Trusted Types, so everything is built with createElement and the CSSOM.

import type { Theme } from '../theme/types';

type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** `h('button', { class: 'x', onclick: fn, 'aria-label': 'Close' }, child, ...)`. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2), value as EventListener);
    } else if (key === 'class') {
      el.className = String(value);
    } else {
      el.setAttribute(key, value === true ? '' : String(value));
    }
  }
  append(el, children);
  return el;
}

export function append(el: Element, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child);
  }
}

/**
 * True while an IME is composing: its Enter, Escape and arrows belong to the candidate window,
 * not to picker shortcuts. keyCode 229 covers Chromium's composition-boundary keydown.
 */
export function isComposing(e: KeyboardEvent): boolean {
  return e.isComposing || e.keyCode === 229;
}

const SVG = 'http://www.w3.org/2000/svg';

const ICONS = {
  close: ['M6 6l12 12', 'M18 6L6 18'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-3.5-3.5'],
  star: ['M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  pencil: ['M15.5 5.5l3 3', 'M4.5 19.5l1-4.5 10-10a2.1 2.1 0 0 1 3 3l-10 10z'],
  shuffle: [
    'M4 7h3.5c2 0 3.2 1 4.3 2.7l1.4 2.6c1.1 1.7 2.3 2.7 4.3 2.7H20',
    'M4 17h3.5c1.4 0 2.4-.5 3.2-1.4',
    'M13.3 8.4c.8-.9 1.8-1.4 3.2-1.4H20',
    'M17.5 4.5L20 7l-2.5 2.5',
    'M17.5 14.5L20 17l-2.5 2.5',
  ],
  plus: ['M12 5v14', 'M5 12h14'],
  back: ['M14.5 6l-6 6 6 6'],
  copy: ['M9 9h10v10H9z', 'M5 15V5h10'],
  sun: [
    'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    'M12 2.5v2',
    'M12 19.5v2',
    'M4.6 4.6l1.4 1.4',
    'M18 18l1.4 1.4',
    'M2.5 12h2',
    'M19.5 12h2',
    'M4.6 19.4L6 18',
    'M18 6l1.4-1.4',
  ],
  moon: ['M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z'],
  trash: ['M5 7h14', 'M10 7V5h4v2', 'M7 7l1 12h8l1-12'],
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, cls = 'icon'): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', cls);
  for (const d of ICONS[name]) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** A theme swatch: one element, the theme's ground with main/text/sub dots. */
export function bubble(theme: Pick<Theme, 'tokens'>, cls = 'bubble'): HTMLSpanElement {
  const el = h('span', { class: cls, 'aria-hidden': 'true' });
  paintBubble(el, theme);
  return el;
}

export function paintBubble(el: HTMLElement, theme: Pick<Theme, 'tokens'>): void {
  const { bg, main, text, sub } = theme.tokens;
  el.style.setProperty('--b-bg', bg);
  el.style.setProperty('--b-main', main);
  el.style.setProperty('--b-text', text);
  el.style.setProperty('--b-sub', sub);
}
