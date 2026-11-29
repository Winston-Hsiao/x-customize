// SPDX-License-Identifier: GPL-3.0-only
// The "Type" tab: font cards and the text-size slider.
// Hover and drag preview live; click and release persist.

import {
  DEFAULT_SETTINGS,
  FONT_CHOICES,
  FONT_SCALE_RANGE,
  type Settings,
} from '../storage/settings';
import { FONT_STACKS } from '../theme/compile';
import { errorMessage, type PickerContext } from './context';
import { h } from './dom';

/** X's own stack: Chirp is a page web font, which shadow trees can use. */
const X_STACK = 'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif';

export interface TypeView {
  body: HTMLElement;
  render(): void;
}

type Lever = 'fontScale';

/** Radio-group arrows: one Tab stop for the group, arrows move and choose. */
const ARROW_STEP: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

function fontSample(stack: string): HTMLElement {
  const el = h('span', { class: 'font-sample' }, 'Aa');
  el.style.fontFamily = stack;
  return el;
}

export function createTypeView(ctx: PickerContext): TypeView {
  const { engine } = ctx;
  const persist = (patch: Partial<Settings>): void =>
    void engine.update(patch).catch((err) => ctx.status(errorMessage(err), 'error'));

  const cards = FONT_CHOICES.map((choice) =>
    h(
      'button',
      {
        class: 'font-card',
        type: 'button',
        role: 'radio',
        'data-font': choice.id,
        onpointerenter: () => engine.preview({ settings: { font: choice.id } }),
        onclick: () => persist({ font: choice.id }),
      },
      fontSample(choice.id === 'x' ? X_STACK : FONT_STACKS[choice.id]),
      h(
        'span',
        { class: 'font-label', title: choice.label },
        choice.label.replace(/^System (.)/, (_, c: string) => c.toUpperCase()),
      ),
    ),
  );
  const fontGrid = h(
    'div',
    {
      class: 'font-grid',
      role: 'radiogroup',
      'aria-label': 'Font',
      onpointerleave: () => engine.endPreview(),
      onkeydown: (e: KeyboardEvent) => {
        const step = ARROW_STEP[e.key];
        const from = cards.indexOf(e.target as HTMLButtonElement);
        if (!step || from < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        // A held key would save on every repeat and spend chrome.storage.sync's write quota.
        if (e.repeat) return;
        const next = cards[(from + step + cards.length) % cards.length] as HTMLButtonElement;
        for (const card of cards) card.tabIndex = card === next ? 0 : -1;
        next.focus();
        engine.endPreview();
        persist({ font: next.dataset.font as Settings['font'] });
      },
    },
    ...cards,
  );

  const slider = (
    lever: Lever,
    label: string,
    range: { min: number; max: number; step: number },
    format: (v: number) => string,
  ) => {
    const input = h('input', {
      type: 'range',
      class: 'range',
      min: range.min,
      max: range.max,
      step: range.step,
      'aria-label': label,
    });
    const readout = h('output', { class: 'readout' });
    const reset = h(
      'button',
      {
        class: 'link-btn',
        type: 'button',
        onclick: () => persist({ [lever]: DEFAULT_SETTINGS[lever] }),
      },
      'Reset',
    );
    const paint = (v: number) => {
      input.style.setProperty('--fill', `${((v - range.min) / (range.max - range.min)) * 100}%`);
      readout.textContent = format(v);
      input.setAttribute('aria-valuetext', format(v));
      reset.disabled = v === DEFAULT_SETTINGS[lever];
    };
    input.addEventListener('input', () => {
      const v = Number(input.value);
      paint(v);
      engine.preview({ settings: { [lever]: v } });
    });
    input.addEventListener('change', () => persist({ [lever]: Number(input.value) }));
    const el = h(
      'div',
      { class: 'lever' },
      h('div', { class: 'lever-head' }, h('span', { class: 'label' }, label), readout, reset),
      input,
    );
    return {
      el,
      set(v: number) {
        input.value = String(v);
        paint(v);
      },
    };
  };

  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const size = slider('fontScale', 'Text size', FONT_SCALE_RANGE, pct);

  const body = h(
    'div',
    { class: 'type scroll' },
    h('div', { class: 'group-label' }, 'Font'),
    fontGrid,
    h('div', { class: 'group-label' }, 'Size'),
    size.el,
    h(
      'p',
      { class: 'type-note' },
      'Hover a font or drag the slider to preview it on x.com. Click or release to keep it.',
    ),
  );

  return {
    body,
    render() {
      const { settings } = engine.getState();
      for (const card of cards) {
        const checked = card.dataset.font === settings.font;
        card.setAttribute('aria-checked', String(checked));
        card.tabIndex = checked ? 0 : -1;
      }
      size.set(settings.fontScale);
    },
  };
}
