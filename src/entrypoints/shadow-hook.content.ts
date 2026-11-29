// SPDX-License-Identifier: GPL-3.0-only
// Some X sub-apps (Chat among them) render inside a shadow root that carries its own copy of X's
// stylesheet, so the page-level token map never reaches them. The isolated-world content script
// cannot see a shadow root being created, so this page-world script announces each one: it
// wraps attachShadow, lets the original run, then fires a composed `xc-shadow` event on the
// host. It reads nothing, changes no argument and returns the original root untouched;
// src/engine/shadow.ts does the theming.

const HOOKED = Symbol.for('xc.shadowHook');

/** An event only reaches the content script once the host is in the document. */
const announce = (host: Element) => {
  try {
    host.dispatchEvent(new CustomEvent('xc-shadow', { bubbles: true, composed: true }));
  } catch {
    // Never let theming break the page's own call.
  }
};

/**
 * Frameworks usually create the host, attach the root and only then append the host. Check
 * right after the current task's microtasks, then once per frame for a few frames.
 */
function announceWhenConnected(host: Element, frames = 4): void {
  if (host.isConnected) {
    announce(host);
    return;
  }
  if (frames === 0) return;
  requestAnimationFrame(() => announceWhenConnected(host, frames - 1));
}

export default defineContentScript({
  matches: ['https://x.com/*'],
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    const proto = Element.prototype as Element & { [HOOKED]?: true };
    // The background re-injects this script into tabs that were open before an update.
    if (proto[HOOKED]) return;
    const original = proto.attachShadow;
    proto.attachShadow = function attachShadow(this: Element, init: ShadowRootInit) {
      const root = original.call(this, init);
      if (this.isConnected) announce(this);
      else queueMicrotask(() => announceWhenConnected(this));
      return root;
    };
    Object.defineProperty(proto, HOOKED, { value: true });
  },
});
