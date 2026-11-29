// SPDX-License-Identifier: GPL-3.0-only
//
// Finds parts of x.com that x-customize did not recolor.
//
// Paste this whole file into the DevTools console on a page where the extension is on, in any
// logged-in or logged-out view. It compares the painted colors of <html>, <body> and every
// visible element with and without the theme. A color that is the same in both passes was not
// touched by the theme; unless it equals one of the theme's own colors, it is reported.
//
//   copy(JSON.stringify(window.__xcLeaks.groups, null, 2))   // paste into an issue
//   window.__xcLeaks.highlight()                              // outline leaks in red on the page
//   window.__xcLeaks.clear()                                  // remove the outlines
//
// Nothing is sent anywhere. The check removes and restores one attribute on <html> inside a
// single task, with transitions frozen, so the page never paints the unthemed state.
(() => {
  const root = document.documentElement;
  if (!root.hasAttribute('data-xc')) {
    console.warn('x-customize is not active on this page (no data-xc on <html>).');
    return;
  }

  const COVERED =
    'background-color, color (elements with their own text), border and outline colors ' +
    '(where drawn), SVG fill and stroke (currentColor resolved)';
  const NOT_COVERED =
    'gradients and background images, shadows, images, video, canvas, closed shadow roots, ' +
    'cross-origin iframes (iframes and shadow hosts are listed in the structure report)';

  // [computed property, painted only when this width is non-zero]
  const BOX = [
    ['backgroundColor'],
    ['color'],
    ['borderTopColor', 'borderTopWidth'],
    ['borderBottomColor', 'borderBottomWidth'],
    ['borderLeftColor', 'borderLeftWidth'],
    ['borderRightColor', 'borderRightWidth'],
    ['outlineColor', 'outlineWidth'],
  ];
  const SVG_SHAPES = new Set([
    'path',
    'circle',
    'ellipse',
    'line',
    'polygon',
    'polyline',
    'rect',
    'text',
    'tspan',
    'use',
  ]);
  // SVG definitions paint only where referenced; the referencing shape is sampled instead.
  const SVG_DEFS = 'defs, symbol, clipPath, mask, marker, pattern, linearGradient, radialGradient';
  const SKIP = new Set(['IMG', 'VIDEO', 'CANVAS', 'IFRAME', 'SCRIPT', 'STYLE', 'NOSCRIPT']);
  // Branded artwork that must keep its own colors: listed separately, never as a leak. Google's
  // sign-in button, as X's own fallback link and inside the login form's .jf-gsi-shell.
  const THIRD_PARTY =
    '.jf-gsi-shell, a:has([data-icon^="icon-logo-google"]), [data-icon^="icon-logo-google"]';

  /** Alpha of a computed color; Chromium serializes opaque black as `rgb(0, 0, 0)`. */
  const alpha = (c) => {
    if (c === 'transparent') return 0;
    const slash = c.match(/\/\s*([\d.]+)(%?)\s*\)$/);
    if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
    const legacy = c.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/);
    return legacy ? Number(legacy[1]) : 1;
  };

  // Resolve every --xc-* role to the color string the browser reports for it.
  const probe = document.createElement('span');
  const resolve = (value) => {
    probe.style.color = value;
    root.appendChild(probe);
    const out = getComputedStyle(probe).color;
    probe.remove();
    return out;
  };
  const cs = getComputedStyle(root);
  const own = new Set(
    [...cs]
      .filter((p) => p.startsWith('--xc-') && p !== '--xc-scheme' && p !== '--xc-font')
      .map((p) => cs.getPropertyValue(p).trim())
      .filter((v) => v.startsWith('#'))
      .map(resolve),
  );

  const selectorOf = (el) => {
    const parts = [el.localName];
    if (el.getAttribute('data-testid'))
      parts.push(`[data-testid="${el.getAttribute('data-testid')}"]`);
    else if (el.getAttribute('data-slot'))
      parts.push(`[data-slot="${el.getAttribute('data-slot')}"]`);
    else if (el.getAttribute('data-icon'))
      parts.push(`[data-icon="${el.getAttribute('data-icon')}"]`);
    else if (el.getAttribute('role')) parts.push(`[role="${el.getAttribute('role')}"]`);
    const stable = [...el.classList]
      .filter((c) => !/^(css-|r-|jf-[a-z0-9]{6,})/.test(c))
      .slice(0, 3);
    if (stable.length) parts.push(`.${stable.join('.')}`);
    const host = el.getRootNode().host;
    const here = parts.join('');
    return host ? `${selectorOf(host)} >>> ${here}` : here;
  };

  const visible = (el) => {
    if (el === root || el === document.body) return true;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };

  const paints = (el, style) => {
    const entry = {};
    const svg = el instanceof SVGElement;
    if (svg) {
      if (!SVG_SHAPES.has(el.localName)) return entry;
      for (const prop of ['fill', 'stroke']) {
        let value = style[prop];
        if (value === 'currentcolor') value = style.color;
        if (!value || value === 'none' || value.startsWith('url(') || alpha(value) === 0) continue;
        if (prop === 'stroke' && Number.parseFloat(style.strokeWidth) === 0) continue;
        entry[prop] = value;
      }
      return entry;
    }
    for (const [prop, widthProp] of BOX) {
      const value = style[prop];
      if (alpha(value) === 0) continue;
      if (widthProp && Number.parseFloat(style[widthProp]) === 0) continue;
      if (prop === 'outlineColor' && style.outlineStyle === 'none') continue;
      // Text color only matters where the element draws its own text (SVG reads it via
      // currentColor, resolved above).
      if (
        prop === 'color' &&
        ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      )
        continue;
      entry[prop] = value;
    }
    return entry;
  };

  /** Every element of the page, descending into open shadow roots. */
  const everyElement = () => {
    const out = [];
    const walk = (scope) => {
      for (const el of scope.querySelectorAll('*')) {
        out.push(el);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(document);
    return out;
  };

  const sample = () => {
    const out = new Map();
    for (const el of everyElement()) {
      if (el.closest('head') || SKIP.has(el.tagName) || el.closest('#xc-picker')) continue;
      if (el.closest(SVG_DEFS) || !visible(el)) continue;
      const entry = paints(el, getComputedStyle(el));
      if (Object.keys(entry).length) out.set(el, entry);
    }
    return out;
  };

  // Transitions would report a themed color still animating from X's own as "unchanged":
  // freeze them, and flush styles before the first and after the last sample.
  const freezeCss = '*,*::before,*::after{transition:none!important}';
  const freeze = document.createElement('style');
  freeze.textContent = freezeCss;
  const shadowFreezes = everyElement()
    .filter((el) => el.shadowRoot)
    .map((el) => {
      const s = document.createElement('style');
      s.textContent = freezeCss;
      el.shadowRoot.append(s);
      return s;
    });
  const themedShadowStyles = everyElement()
    .filter((el) => el.shadowRoot)
    .flatMap((el) => [...el.shadowRoot.querySelectorAll('style[data-xc-shadow]')]);
  // Layout needs current styles, so this forces a style recalculation of the whole document.
  const flush = () => root.getBoundingClientRect();
  let themed;
  let original;
  document.head.append(freeze);
  try {
    flush();
    themed = sample();
    root.removeAttribute('data-xc');
    // Open shadow roots carry their own copy of the theme; switch it off for the baseline too.
    for (const s of themedShadowStyles) s.disabled = true;
    flush();
    original = sample();
  } finally {
    root.setAttribute('data-xc', '');
    flush();
    freeze.remove();
    for (const s of shadowFreezes) s.remove();
    for (const s of themedShadowStyles) s.disabled = false;
  }

  const groups = new Map();
  const thirdParty = new Map();
  const leaked = [];
  for (const [el, after] of themed) {
    const before = original.get(el);
    if (!before) continue;
    const branded = el.closest(THIRD_PARTY);
    for (const [prop, value] of Object.entries(after)) {
      if (before[prop] !== value || own.has(value)) continue;
      const bucket = branded ? thirdParty : groups;
      const key = `${prop} ${value}`;
      const g = bucket.get(key) ?? { prop, color: value, count: 0, examples: [] };
      g.count += 1;
      if (g.examples.length < 4) g.examples.push(selectorOf(el));
      bucket.set(key, g);
      if (!branded) leaked.push(el);
    }
  }

  const MARK = 'data-xc-leak';
  const highlightSheet = document.createElement('style');
  highlightSheet.textContent = `[${MARK}]{outline:2px solid red!important;outline-offset:-2px!important}`;
  const list = [...groups.values()].sort((a, b) => b.count - a.count);
  window.__xcLeaks = {
    covered: COVERED,
    notCovered: NOT_COVERED,
    groups: list,
    thirdParty: [...thirdParty.values()],
    elements: [...new Set(leaked)],
    highlight() {
      for (const el of this.elements) el.setAttribute(MARK, '');
      document.head.append(highlightSheet);
    },
    clear() {
      for (const el of this.elements) el.removeAttribute(MARK);
      highlightSheet.remove();
    },
  };

  console.log(`Checked: ${COVERED}.\nNot checked: ${NOT_COVERED}.`);
  if (list.length === 0) console.log('No unthemed colors found on the visible page.');
  else {
    console.log(
      `${list.length} unthemed color(s) on ${window.__xcLeaks.elements.length} element(s):`,
    );
    console.table(
      list.map((g) => ({
        property: g.prop,
        color: g.color,
        elements: g.count,
        examples: g.examples.join('  |  '),
      })),
    );
  }
  if (thirdParty.size) {
    console.log(
      `${thirdParty.size} color(s) kept on branded third-party artwork (expected): ` +
        'window.__xcLeaks.thirdParty',
    );
  }

  // Structure report: places this color check cannot recolor or see into, with enough detail
  // to map them. An iframe is its own document; a shadow host may redeclare X's tokens on :host,
  // which the page-level override does not reach.
  const size = (el) => {
    const r = el.getBoundingClientRect();
    return `${Math.round(r.width)}x${Math.round(r.height)}`;
  };
  const iframes = everyElement()
    .filter((el) => el.localName === 'iframe' && visible(el))
    .map((el) => {
      let sameOrigin = false;
      try {
        sameOrigin = Boolean(el.contentDocument);
      } catch {
        sameOrigin = false;
      }
      let origin = '';
      try {
        origin = new URL(el.src, location.href).origin;
      } catch {
        origin = '(none)';
      }
      return { selector: selectorOf(el), origin, sameOrigin, size: size(el) };
    });
  const outside = cs.getPropertyValue('--x-bg-primary').trim();
  const shadowHosts = everyElement()
    .filter((el) => el.shadowRoot && visible(el))
    .map((el) => {
      const inner = el.shadowRoot.firstElementChild;
      const inside = inner ? getComputedStyle(inner).getPropertyValue('--x-bg-primary').trim() : '';
      return {
        selector: selectorOf(el),
        size: size(el),
        // The page maps --x-bg-primary to --xc-page; anything else means the host kept X's own.
        keepsXTokens: Boolean(inner) && inside !== outside,
      };
    });
  window.__xcLeaks.structure = { iframes, shadowHosts };
  if (iframes.length) {
    console.log('Iframes (their content is a separate document):');
    console.table(iframes);
  }
  if (shadowHosts.length) {
    console.log(
      'Open shadow roots (keepsXTokens=true: the host redeclares X tokens, so it is not themed):',
    );
    console.table(shadowHosts);
  }

  const report = JSON.stringify(
    {
      appVersion: root.getAttribute('data-app-version'),
      theme: root.getAttribute('data-theme'),
      groups: list,
      thirdParty: [...thirdParty.values()],
      iframes,
      shadowHosts,
    },
    null,
    2,
  );
  window.__xcLeaks.report = report;
  // `copy` exists only in the DevTools console; elsewhere, read window.__xcLeaks.report.
  if (typeof copy === 'function') {
    copy(report);
    console.log(
      'The full report is on your clipboard: selectors, colors, iframe origins and X’s app ' +
        'version, no page text. Read it before posting it publicly.',
    );
  }
})();
