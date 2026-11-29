// SPDX-License-Identifier: GPL-3.0-only
import { type Engine, startEngine } from '../../engine/engine';
import { decodeMirror, readMirrorText } from '../../engine/mirror';
import { createRenderer } from '../../engine/renderer';
import type { Picker } from '../../picker';
import './jetfuel.css';
import './surfaces.css';

export default defineContentScript({
  matches: ['https://x.com/*'],
  runAt: 'document_start',
  // Invalidation of an older copy still works through a DOM event; this only stops WXT from also
  // announcing the script (and the extension id in the message type) to x.com via postMessage.
  noScriptStartedPostMessage: true,
  main(ctx) {
    // WXT invalidates this context when a newer copy of the script starts in the same document
    // (the background re-injects after install/update and when a toggle finds no receiver).
    // That copy builds its own renderer, engine and picker, so this one must let go of all of
    // them: otherwise two engines fight over data-theme and one toggle opens two pickers.
    const renderer = createRenderer();
    // Synchronous, before X's own scripts: paint the last known look from localStorage.
    const boot = decodeMirror(readMirrorText());
    if (boot) renderer.paint(boot);

    // Authoritative read from extension storage. A failed start is retried on the next toggle.
    let engine: Promise<Engine> | undefined;
    const getEngine = () => {
      engine ??= startEngine(renderer).catch((err: unknown) => {
        engine = undefined;
        throw err;
      });
      return engine;
    };

    // The picker is built on first use: the toolbar button and Alt+Shift+X send these messages.
    let picker: Promise<Picker> | undefined;
    const getPicker = () => {
      picker ??= Promise.all([import('../../picker'), getEngine()])
        // An invalidated copy must not build a picker: createPicker removes any #xc-picker,
        // which by now may be the newer copy's.
        .then(([m, e]) => (ctx.isValid ? m.createPicker(e) : ctx.block<Picker>()))
        .catch((err: unknown) => {
          picker = undefined;
          throw err;
        });
      return picker;
    };
    const onMessage = (message: unknown) => {
      const type =
        typeof message === 'object' && message !== null && 'type' in message
          ? message.type
          : undefined;
      if ((type !== 'toggle-picker' && type !== 'open-picker') || ctx.isInvalid) return;
      getPicker().then(
        (p) => {
          if (ctx.isInvalid) return;
          if (type === 'open-picker') p.open();
          else p.toggle();
        },
        (err: unknown) => console.error('x-customize:', err),
      );
    };
    chrome.runtime.onMessage.addListener(onMessage);

    ctx.onInvalidated(() => {
      try {
        chrome.runtime.onMessage.removeListener(onMessage);
      } catch {
        // Reloaded: Chrome removed the extension API, and the listener with it.
      }
      // Pending starts are disposed when they settle.
      void picker?.then(
        (p) => p.destroy(),
        () => undefined,
      );
      void engine?.then(
        (e) => e.destroy(),
        () => undefined,
      );
      renderer.dispose();
    });

    getEngine().catch((err: unknown) => console.error('x-customize:', err));
  },
});
