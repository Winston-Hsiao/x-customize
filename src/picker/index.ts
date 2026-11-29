// SPDX-License-Identifier: GPL-3.0-only
// The in-page theme picker: a shadow-DOM card docked top-right, painted with the live theme.
// The content script imports this lazily on the first toggle.

import type { Engine, EngineState, XScheme } from '../engine/engine';
import type { Settings } from '../storage/settings';
import { activeThemes } from '../theme/compile';
import { errorMessage, type PickerContext, type ThemeKey } from './context';
import { h, icon, isComposing, paintBubble } from './dom';
import { createEditorView } from './editor';
import { PICKER_CSS } from './styles';
import { createThemesView } from './themes';
import { createTypeView } from './type';

export interface Picker {
  toggle(): void;
  open(): void;
  /** Removes the host and releases listeners, observers, timers and the engine subscription. */
  destroy(): void;
}

type Tab = 'themes' | 'type';

const FOCUSABLE = 'button, input, select, textarea, [tabindex="0"]';
const TEXT_ENTRY = 'input:not([type=range]):not([type=color]), textarea, select';

/**
 * Closed in production: through an open root (`host.shadowRoot`) x.com's scripts could read the
 * names of synced custom themes and favorites and press the picker's save and delete buttons.
 * The e2e build opens it so Playwright locators can reach the panel.
 */
const SHADOW_MODE: ShadowRootMode = import.meta.env.MODE === 'e2e' ? 'open' : 'closed';

export function createPicker(engine: Engine): Picker {
  // A picker left behind by a content script whose extension context died can't clean up itself.
  document.getElementById('xc-picker')?.remove();
  // Explicit language and direction: an English, left-to-right UI on any page locale.
  const host = h('div', { id: 'xc-picker', lang: 'en', dir: 'ltr' });
  const shadow = host.attachShadow({ mode: SHADOW_MODE });
  let opened = false;
  let destroyed = false;
  let tab: Tab = 'themes';
  let view: 'main' | 'editor' = 'main';
  let slot: XScheme = engine.xScheme();
  let restoreFocus: Element | null = null;
  let statusTimer: number | undefined;

  const statusLine = h('div', { class: 'status', role: 'status', 'aria-live': 'polite' });

  const ctx: PickerContext = {
    engine,
    themeKey: (): ThemeKey => (engine.getState().settings.scheme === 'auto' ? slot : 'theme'),
    selectedId: (state = engine.getState()) => state.settings[ctx.themeKey()],
    status(message, tone = 'info') {
      clearTimeout(statusTimer);
      statusTimer = undefined;
      statusLine.textContent = message;
      statusLine.dataset.tone = tone;
      if (message && tone === 'info') statusTimer = window.setTimeout(() => ctx.status(''), 3200);
    },
    openEditor(theme) {
      themes.cancelPreview();
      engine.endPreview();
      view = 'editor';
      layout();
      editor.open(theme);
    },
  };
  const persist = (patch: Partial<Settings>): void =>
    void engine.update(patch).catch((err) => ctx.status(errorMessage(err), 'error'));

  const themes = createThemesView(ctx);
  const type = createTypeView(ctx);
  const editor = createEditorView(ctx, () => {
    view = 'main';
    layout();
    renderAll();
    themes.focusSearch();
  });

  // Header: wordmark, master switch, close.
  const power = h('button', {
    class: 'switch',
    type: 'button',
    role: 'switch',
    'aria-label': 'Theme x.com',
    title: 'Turn theming on or off',
    onclick: () => persist({ enabled: !engine.getState().settings.enabled }),
  });
  const header = h(
    'div',
    { class: 'header' },
    h('span', { class: 'wordmark' }, h('span', { class: 'wordmark-x' }, 'x'), '-customize'),
    h('span', { class: 'spacer' }),
    power,
    h(
      'button',
      { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => close() },
      icon('close'),
    ),
  );

  // Scheme: one theme, or a light and a dark slot that follow X.
  const segment = (onclick: () => void, ...children: (Node | string)[]) =>
    h(
      'button',
      { class: 'seg-btn', type: 'button', 'aria-pressed': 'false', onclick },
      ...children,
    );
  const single = segment(() => setScheme('single'), 'One theme');
  const auto = segment(() => setScheme('auto'), 'Light & dark');
  const lightBubble = h('span', { class: 'bubble tiny', 'aria-hidden': 'true' });
  const darkBubble = h('span', { class: 'bubble tiny', 'aria-hidden': 'true' });
  const lightSlot = segment(() => setSlot('light'), icon('sun'), 'Light slot', lightBubble);
  const darkSlot = segment(() => setSlot('dark'), icon('moon'), 'Dark slot', darkBubble);
  const hint = h('div', { class: 'scheme-hint' });
  const slots = h(
    'div',
    { class: 'slots' },
    h(
      'div',
      { class: 'seg small', role: 'group', 'aria-label': 'Slot to assign' },
      lightSlot,
      darkSlot,
    ),
    hint,
  );
  const scheme = h(
    'div',
    { class: 'scheme' },
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Scheme' }, single, auto),
    slots,
  );

  // Tabs: one Tab stop (the selected tab); arrows switch and keep focus on the tablist.
  const tabBtn = (id: Tab, label: string) =>
    h(
      'button',
      {
        class: 'tab',
        type: 'button',
        role: 'tab',
        id: `xc-tab-${id}`,
        'aria-controls': `xc-panel-${id}`,
        onclick: () => selectTab(id),
      },
      label,
    );
  const themesTab = tabBtn('themes', 'Themes');
  const typeTab = tabBtn('type', 'Type');
  const tabs = h(
    'div',
    { class: 'tabs', role: 'tablist', 'aria-label': 'Picker sections' },
    themesTab,
    typeTab,
  );
  tabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next: Tab = tab === 'themes' ? 'type' : 'themes';
    selectTab(next);
    (next === 'themes' ? themesTab : typeTab).focus();
  });

  const themesPanel = h(
    'div',
    {
      class: 'tab-panel',
      role: 'tabpanel',
      id: 'xc-panel-themes',
      'aria-labelledby': 'xc-tab-themes',
    },
    themes.body,
  );
  const typePanel = h(
    'div',
    { class: 'tab-panel', role: 'tabpanel', id: 'xc-panel-type', 'aria-labelledby': 'xc-tab-type' },
    type.body,
  );
  const main = h('div', { class: 'main' }, scheme, tabs, themesPanel, typePanel);
  const footerSlot = h('div', { class: 'footer-slot' });

  const panel = h(
    'div',
    {
      class: 'panel',
      role: 'dialog',
      'aria-label': 'x-customize theme picker',
      'data-state': 'closed',
    },
    header,
    main,
    editor.body,
    statusLine,
    footerSlot,
  );
  const style = h('style', {}, PICKER_CSS);
  shadow.append(style, panel);

  function setScheme(next: 'single' | 'auto'): void {
    if (next === 'auto') slot = engine.xScheme();
    persist({ scheme: next });
  }

  function setSlot(next: XScheme): void {
    slot = next;
    themes.cancelPreview();
    engine.endPreview();
    renderAll();
  }

  /** Switches tab. A preview belongs to the tab that started it, so it ends here. */
  function selectTab(next: Tab): void {
    if (next === tab) return;
    tab = next;
    themes.cancelPreview();
    engine.endPreview();
    layout();
    if (next === 'themes') themes.reveal();
  }

  function layout(): void {
    const inEditor = view === 'editor';
    main.hidden = inEditor;
    editor.body.hidden = !inEditor;
    // The draft previews with theming on; the switch returns with the list.
    power.hidden = inEditor;
    themesPanel.hidden = tab !== 'themes';
    typePanel.hidden = tab !== 'type';
    themesTab.setAttribute('aria-selected', String(tab === 'themes'));
    typeTab.setAttribute('aria-selected', String(tab === 'type'));
    themesTab.tabIndex = tab === 'themes' ? 0 : -1;
    typeTab.tabIndex = tab === 'type' ? 0 : -1;
    const footer = inEditor ? editor.footer : tab === 'themes' ? themes.footer : null;
    footerSlot.replaceChildren(...(footer ? [footer] : []));
  }

  function renderScheme(state: EngineState): void {
    const { settings } = state;
    const isAuto = settings.scheme === 'auto';
    single.setAttribute('aria-pressed', String(!isAuto));
    auto.setAttribute('aria-pressed', String(isAuto));
    slots.hidden = !isAuto;
    lightSlot.setAttribute('aria-pressed', String(slot === 'light'));
    darkSlot.setAttribute('aria-pressed', String(slot === 'dark'));
    const [light, dark] = activeThemes({ ...settings, scheme: 'auto' }, state.custom);
    paintBubble(lightBubble, light);
    paintBubble(darkBubble, dark);
    lightSlot.title = `Light: ${light.name}`;
    darkSlot.title = `Dark: ${dark.name}`;
    hint.textContent = `X is showing ${engine.xScheme()} right now`;
  }

  function renderAll(): void {
    const state = engine.getState();
    power.setAttribute('aria-checked', String(state.settings.enabled));
    renderScheme(state);
    themes.render();
    type.render();
  }

  const unsubscribe = engine.subscribe(() => {
    if (!opened) return;
    if (view === 'main') renderAll();
    else editor.stateChanged();
  });
  // In auto mode X's own scheme decides which slot shows; keep the hint honest.
  const observer = new MutationObserver(() => {
    if (opened) hint.textContent = `X is showing ${engine.xScheme()} right now`;
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // Keyboard inside the panel: focus trap, Escape, and `/` to search. Keys that drive an IME's
  // candidate window are left alone.
  panel.addEventListener('keydown', (e) => {
    if (isComposing(e)) return;
    const target = e.composedPath()[0] as HTMLElement;
    if (e.key === 'Tab') {
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.checkVisibility(),
      );
      const first = items[0];
      const last = items[items.length - 1];
      const current = shadow.activeElement;
      if (e.shiftKey && (current === first || !current)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && (current === last || !current)) {
        e.preventDefault();
        first?.focus();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (view === 'editor') editor.cancel();
      else if (tab !== 'themes' || !themes.escape()) close();
    } else if (e.key === '/' && view === 'main' && !target.matches(TEXT_ENTRY)) {
      e.preventDefault();
      selectTab('themes');
      themes.focusSearch(true);
    }
  });

  // Bubble-phase isolation: keys and clicks inside the picker stop at its host, so X's bubbling
  // handlers (shortcuts, outside-click dismissal) never see them. Listeners X registers in the
  // capture phase on window or document still run first; only a separate frame would stop those.
  for (const name of ['keydown', 'keyup', 'keypress', 'pointerdown', 'mousedown', 'click']) {
    host.addEventListener(name, (e) => e.stopPropagation());
  }
  // Wheel over non-scrolling parts never scrolls the timeline behind. Ctrl+wheel and trackpad
  // pinch (which Chromium reports with ctrlKey) are browser zoom and pass through.
  panel.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) return;
      const scroller = e
        .composedPath()
        .find((n): n is HTMLElement => n instanceof HTMLElement && n.classList.contains('scroll'));
      if (!scroller || scroller.scrollHeight <= scroller.clientHeight) e.preventDefault();
    },
    { passive: false },
  );

  function open(): void {
    if (opened || destroyed) return;
    opened = true;
    if (!host.isConnected) document.documentElement.append(host);
    restoreFocus = document.activeElement;
    slot = engine.xScheme();
    view = 'main';
    layout();
    renderAll();
    // Flush the closed state so the open transition runs, and so focus() below can land.
    panel.getBoundingClientRect();
    panel.dataset.state = 'open';
    if (tab === 'themes') {
      themes.reveal();
      themes.focusSearch();
    } else {
      typeTab.focus();
    }
  }

  function close(): void {
    if (!opened) return;
    opened = false;
    themes.cancelPreview();
    if (view === 'editor') editor.cancel();
    engine.endPreview();
    panel.dataset.state = 'closed';
    ctx.status('');
    if (restoreFocus instanceof HTMLElement && restoreFocus.isConnected) {
      restoreFocus.focus({ preventScroll: true });
    } else {
      (shadow.activeElement as HTMLElement | null)?.blur();
    }
    restoreFocus = null;
  }

  function destroy(): void {
    if (destroyed) return;
    close();
    destroyed = true;
    editor.destroy();
    clearTimeout(statusTimer);
    unsubscribe();
    observer.disconnect();
    host.remove();
  }

  return {
    toggle: () => (opened ? close() : open()),
    open,
    destroy,
  };
}
