// Browser checks of the example guide components. Every expectation is derived from example/guide.json.
// The example pages exist in the core example and the Docusaurus example: /example/{bom,steps,wiring,tubing,assembly,all,guide}/.
import { test, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { TEXT, GRAPHICS } from './contrast-pairs.mjs';

const D = JSON.parse(readFileSync(new URL('../example/guide.json', import.meta.url)));
const MINIMAL = JSON.parse(readFileSync(new URL('../example/minimal/all.json', import.meta.url)));
// BUILDGUIDE_PREFIX: the path the tested site lives under, e.g. /docs
const PREFIX = process.env.BUILDGUIDE_PREFIX ?? '';
const ORIGIN = 'http://127.0.0.1:8080',
  BASE = `${ORIGIN}${PREFIX}/example/`;
// the core files: lib/ (the emitted output) here, assets/buildguide/ in a site built with a plugin
const CORE = process.env.BUILDGUIDE_SITE ? `${PREFIX}/assets/buildguide/` : '/lib/';
const boards = Object.entries(D.boards);
const label = (b, c, side) =>
  c['l' + side] ?? `${b.parts[c[side].split(':')[0]].name} · ${c[side].slice(c[side].indexOf(':') + 1)}`;
const hashOf = (s, c) => encodeURIComponent(s.id) + (s.connections.length > 1 ? '/' + encodeURIComponent(c.no) : '');
const at = (key, s, c) => `${encodeURIComponent(key)}=${hashOf(s, c)}`;
const url = (key) => `${BASE}${key}/`;
// one component of a page: a board by its steps navigation, the BOM by its table
const boardOf = (page, key) =>
  page.locator('.ag-guide').filter({ has: page.locator(`nav[aria-label="${D.boards[key].title} steps"]`) });
const bomOf = (page) => page.locator('.ag-guide').filter({ has: page.locator('.ag-bom') });
const stepsOf = (page) => page.locator('.ag-guide').filter({ has: page.locator('.ag-text-steps') });

let problems;
test.beforeEach(async ({ page }) => {
  problems = { errors: [], missing: [], external: [] };
  page.on('pageerror', (e) => problems.errors.push(String(e)));
  page.on('response', (r) => r.status() >= 400 && problems.missing.push(r.url()));
  page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(ORIGIN) && problems.external.push(r.url()));
  // nothing outside the test server may load: the route only aborts, the listener above reports
  await page.route('**/*', (r) =>
    r.request().url().startsWith(ORIGIN) || !/^https?:/.test(r.request().url()) ? r.continue() : r.abort(),
  );
});
test.afterEach(() => expect(problems).toEqual({ errors: [], missing: [], external: [] }));

// sets the hash and resolves once the page's hashchange handlers have run (the test's own handler is registered last)
const setHash = (page, hash) =>
  page.evaluate(
    (h) =>
      new Promise((done) => {
        addEventListener('hashchange', () => done(), { once: true });
        location.hash = h;
      }),
    hash,
  );
const ready = (scope) => expect(scope.locator('.ag-board-canvas')).toHaveAttribute('data-ready', 'true');

for (const [key, b] of boards) {
  const all = b.steps.flatMap((s) => s.connections);
  test(`${key}: every connection matches the data`, async ({ page }) => {
    for (const s of b.steps)
      for (const c of s.connections) {
        await page.goto(`${url(key)}#${at(key, s, c)}`);
        await ready(page);
        await expect(page.locator('.ag-connection-detail')).toContainText(label(b, c, 'a'));
        await expect(page.locator('.ag-connection-detail')).toContainText(label(b, c, 'b'));
        await expect(page.locator('[data-connection]')).toHaveCount(
          (b.scope || 'step') === 'all' ? all.length : s.connections.length,
        );
        const diode = b.colors[c.color].diode ? '; ring at ' + label(b, c, 'a') : '';
        await expect(page.locator(`[data-connection="${c.no}"]`)).toHaveAttribute(
          'aria-label',
          `${c.no}: ${label(b, c, 'a')} to ${label(b, c, 'b')}${diode}`,
        );
      }
  });
}

// every example page: components only, so the audit covers .ag-guide and not the host's own chrome
const PAGES = ['bom', 'steps', 'wiring', 'tubing', 'all', 'guide'];
const settled = async (page) => {
  for (const canvas of await page.locator('.ag-board-canvas').all())
    await expect(canvas).toHaveAttribute('data-ready', 'true');
};

// every box ticked, one at a time: a tick re-renders the component
const tickAll = (guide) =>
  guide.evaluate((el) => {
    for (let i = 0; i < 200; i++) {
      const box = el.querySelector('[data-check]:not(:checked)');
      if (!box) break;
      box.click();
    }
  });

for (const key of PAGES) {
  for (const width of [390, 1440])
    for (const scheme of ['light', 'dark'])
      for (const ticked of [false, true]) {
        test(`${key}: no accessibility violations in the components (WCAG 2.2 AA) at ${width} px, ${scheme}${ticked ? ', items ticked' : ''}`, async ({
          page,
        }) => {
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({ colorScheme: scheme });
          await page.goto(url(key));
          await settled(page);
          const found = [];
          // one component at a time, scrolled to the top of the viewport: the sticky navigation of a board covers the part of the page below it
          for (const guide of await page.locator('.ag-guide').all()) {
            if (ticked) await tickAll(guide);
            await guide.evaluate((el) => {
              el.scrollIntoView({ block: 'start' });
              el.setAttribute('data-axe', '');
            });
            const { violations } = await new AxeBuilder({ page })
              .include('[data-axe]')
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
              .analyze();
            found.push(...violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`));
            await guide.evaluate((el) => el.removeAttribute('data-axe'));
          }
          expect(found).toEqual([]);
        });
      }
}

// computed colors of a done row, measured: text 4.5:1 on the row (3:1 for the check mark), nothing translucent. In forced colors the system picks the colors.
// a host's color-mix() computes to color(srgb r g b) with channels from 0 to 1, rgb() has 0 to 255
const luminance = (rgb) =>
  rgb
    .match(/[\d.]+/g)
    .slice(0, 3)
    .map((v) => {
      v /= rgb.startsWith('color(') ? 1 : 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    })
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
for (const [name, media] of [
  ['light', { colorScheme: 'light' }],
  ['dark', { colorScheme: 'dark' }],
  ['forced colors', { forcedColors: 'active' }],
]) {
  test(`a done row stays legible: BOM, step and wire rows, ${name}`, async ({ page }) => {
    await page.emulateMedia(media);
    const measure = (row, text) =>
      row.evaluate((tr, sel) => {
        const behind = (el) => {
          for (; el; el = el.parentElement) {
            const bg = getComputedStyle(el).backgroundColor;
            if (!/rgba?\(.*, 0\)$/.test(bg) && bg !== 'transparent') return bg;
          }
          return 'rgb(255, 255, 255)';
        };
        const el = tr.querySelector(sel),
          mark = getComputedStyle(el, '::before');
        return {
          color: getComputedStyle(el).color,
          bg: behind(el),
          opacity: getComputedStyle(el.closest('td,button') ?? el).opacity,
          mark: mark.content,
          markColor: mark.color,
        };
      }, text);
    const check = async (row, text) => {
      const m = await measure(row, text);
      expect(m.opacity).toBe('1');
      expect(m.mark).not.toBe('none');
      expect(contrast(m.color, m.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(m.markColor, m.bg)).toBeGreaterThanOrEqual(3);
    };
    await page.goto(url('bom'));
    await settled(page);
    await page.locator('tbody input[type=checkbox]').first().check();
    await check(page.locator('tbody tr.is-done').first(), 'strong');
    await page.goto(url('steps'));
    await settled(page);
    await page.locator('.ag-step-item input[type=checkbox]').first().check();
    await check(page.locator('.ag-step-item.is-done').first(), '.ag-step-title');
    await page.goto(url('wiring'));
    await settled(page);
    await page.locator('.ag-verify input').check();
    await check(page.locator('.ag-wire-row.is-done').first(), '.ag-wire-number');
  });
}

// forced colors: the markers of the selected row, the done row and the current step are borders and outlines, measured on the computed styles:
// non-zero width, 3:1 against what is behind them (WCAG 1.4.11), text 4.5:1. Without forced colors the same elements keep their look.
test('selected, done and current are visible in forced colors', async ({ page }) => {
  const measure = (el, props) =>
    el.evaluate((node, names) => {
      const behind = (e) => {
        for (; e; e = e.parentElement) {
          const bg = getComputedStyle(e).backgroundColor;
          if (!/rgba?\(.*, 0\)$/.test(bg) && bg !== 'transparent') return bg;
        }
        return 'rgb(255, 255, 255)';
      };
      const style = getComputedStyle(node);
      return { bg: behind(node), color: style.color, ...Object.fromEntries(names.map((n) => [n, style[n]])) };
    }, props);
  const MARKERS = [
    'outlineStyle',
    'outlineWidth',
    'outlineColor',
    'borderInlineStartWidth',
    'borderInlineStartColor',
    'borderTopWidth',
    'borderTopColor',
    'boxShadow',
  ];
  const markers = async () => {
    await page.goto(url('wiring'));
    await settled(page);
    await page.locator('.ag-verify input').check();
    const guide = page.locator('.ag-guide');
    return {
      selected: await measure(guide.locator('.ag-wire-row.selected').first(), MARKERS),
      done: await measure(guide.locator('.ag-wire-row.is-done').first(), MARKERS),
      current: await measure(guide.locator('.ag-steps button[aria-current]').first(), MARKERS),
      other: await measure(guide.locator('.ag-steps button:not([aria-current])').first(), MARKERS),
    };
  };
  await page.emulateMedia({ forcedColors: 'active' });
  const forced = await markers();
  expect(parseFloat(forced.selected.outlineWidth)).toBeGreaterThan(0);
  expect(forced.selected.outlineStyle).not.toBe('none');
  expect(contrast(forced.selected.outlineColor, forced.selected.bg)).toBeGreaterThanOrEqual(3);
  expect(parseFloat(forced.done.borderInlineStartWidth)).toBeGreaterThan(0);
  expect(contrast(forced.done.borderInlineStartColor, forced.done.bg)).toBeGreaterThanOrEqual(3);
  expect(parseFloat(forced.current.borderTopWidth)).toBeGreaterThan(parseFloat(forced.other.borderTopWidth));
  expect(contrast(forced.current.borderTopColor, forced.current.bg)).toBeGreaterThanOrEqual(3);
  for (const m of Object.values(forced)) expect(contrast(m.color, m.bg)).toBeGreaterThanOrEqual(4.5);
  // the border of a done BOM row shifts nothing: the content of its first cell starts where an open row's does
  await page.goto(url('bom'));
  await settled(page);
  await page.locator('tbody input[type=checkbox]').first().check();
  const offsets = await page
    .locator('tbody tr:not(.ag-group)')
    .evaluateAll((rows) =>
      rows.slice(0, 2).map((tr) => tr.firstElementChild.firstElementChild.getBoundingClientRect().left),
    );
  expect(offsets[0]).toBe(offsets[1]);
  // a done step has the same start border, and its content starts where an open step's does
  await page.goto(url('steps'));
  await settled(page);
  await page.locator('.ag-step-item input[type=checkbox]').first().check();
  const step = await measure(page.locator('.ag-step-item.is-done').first(), MARKERS);
  expect(parseFloat(step.borderInlineStartWidth)).toBeGreaterThan(0);
  expect(contrast(step.borderInlineStartColor, step.bg)).toBeGreaterThanOrEqual(3);
  expect(contrast(step.color, step.bg)).toBeGreaterThanOrEqual(4.5);
  const starts = await page
    .locator('.ag-step-item')
    .evaluateAll((rows) => rows.slice(0, 2).map((li) => li.firstElementChild.getBoundingClientRect().left));
  expect(starts[0]).toBe(starts[1]);
  await page.emulateMedia({ forcedColors: 'none' });
  const plain = await markers();
  expect(plain.selected.outlineStyle).toBe('none');
  expect(plain.selected.boxShadow).not.toBe('none');
  expect(plain.done.borderInlineStartWidth).toBe('0px');
  expect(plain.current.borderTopWidth).toBe(plain.other.borderTopWidth);
});

test('screenshots of the example pages', async ({ page }, info) => {
  for (const key of PAGES) {
    await page.goto(url(key));
    await settled(page);
    await page.screenshot({ path: info.outputPath(`${key}.png`), fullPage: true });
  }
});

test('following links between pages mounts each component once', async ({ page }) => {
  // the hashchange listeners of this library: one per mounted component. A host's own listeners differ by source.
  await page.addInitScript(() => {
    const ours = new Set(),
      add = EventTarget.prototype.addEventListener,
      remove = EventTarget.prototype.removeEventListener;
    window.__ours = ours;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if (this === window && type === 'hashchange' && String(fn).includes('readHash')) ours.add(fn);
      return add.call(this, type, fn, opts);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
      if (this === window && type === 'hashchange') ours.delete(fn);
      return remove.call(this, type, fn, opts);
    };
  });
  const link = (name) => page.getByRole('link', { name, exact: true }).first();
  const mounted = async (count) => {
    await expect(page.locator('.ag-guide')).toHaveCount(count);
    await expect.poll(() => page.evaluate(() => window.__ours.size)).toBe(count);
  };
  await page.goto(BASE);
  await mounted(0);
  await link('BOM').click();
  await expect(page.locator('tbody tr:not(.ag-group)')).toHaveCount(D.bom.items.length);
  await mounted(1);
  await link('Wiring').click();
  await ready(page);
  await mounted(1);
  await page.goBack();
  await expect(page.locator('.ag-bom')).toHaveCount(1);
  await mounted(1);
  await page.goForward();
  await ready(page);
  await mounted(1);
  await link('All components').click();
  await ready(page.locator('.ag-guide').nth(1));
  await mounted(3);
  await link('Introduction').click();
  await mounted(0);
  await link('Wiring').click();
  await ready(page);
  await mounted(1);
  // a hash change moves the board once: the new step renders, and the rendering is not repeated by a second listener
  const w = D.boards.wiring,
    s = w.steps[1],
    c = s.connections[1];
  await page.evaluate(() => {
    window.__renders = 0;
    new MutationObserver((m) => {
      window.__renders += m.filter((r) => r.target.classList?.contains('ag-guide') && r.addedNodes.length).length;
    }).observe(document.querySelector('.ag-guide'), { childList: true });
  });
  await setHash(page, at('wiring', s, c));
  await expect(page.locator('.ag-wire-row.selected .ag-wire-number')).toHaveText(c.no);
  expect(await page.evaluate(() => window.__renders)).toBe(1);
});

test('a step change keeps the page and its components, and the back button returns to the step', async ({ page }) => {
  // Material's instant navigation swaps the page on the first popstate: a step change must not cause one
  await page.goto(url('wiring'));
  await ready(page);
  await page.evaluate(() => {
    window.__root = document.querySelector('.ag-guide');
  });
  await page.locator('.ag-steps [data-step="1"]').click();
  await expect(page.locator('.ag-steps [data-step="1"]')).toHaveAttribute('aria-current', 'step');
  expect(
    await page.evaluate(() => window.__root.isConnected && window.__root === document.querySelector('.ag-guide')),
  ).toBe(true);
  await page.locator('.ag-steps [data-step="2"]').click();
  await expect(page.locator('.ag-steps [data-step="2"]')).toHaveAttribute('aria-current', 'step');
  await page.goBack();
  await expect(page.locator('.ag-steps [data-step="1"]')).toHaveAttribute('aria-current', 'step');
  await ready(page);
});

test('components carry no h1 and no page chrome', async ({ page }) => {
  await page.goto(url('wiring'));
  await ready(page);
  await expect(page.locator('.ag-guide h1')).toHaveCount(0);
  await expect(page.locator('.ag-top, .ag-nav, .ag-footer, .ag-notice, .ag-intro')).toHaveCount(0);
  // JointJS numbers its own drawing elements: the component's markup has no ids
  await expect(page.locator('.ag-guide [id]:not(.ag-board-canvas *)')).toHaveCount(0);
});

test('wiring: scopes, ticks per exact connection, the last connection ends the board', async ({ page }) => {
  const b = D.boards.wiring,
    all = b.steps.flatMap((s) => s.connections),
    first = b.steps[0];
  await page.goto(`${url('wiring')}#${at('wiring', first, first.connections[0])}`);
  await ready(page);
  await page.locator('[data-role=scope]').selectOption('single');
  await ready(page);
  await expect(page.locator('[data-connection]')).toHaveCount(1);
  await page.locator('[data-role=scope]').selectOption('all');
  await ready(page);
  await expect(page.locator('[data-connection]')).toHaveCount(all.length);
  await page.locator('[data-role=scope]').selectOption('step');
  await ready(page);
  await expect(page.locator('[data-action=prev-wire]')).toBeDisabled();
  await page.locator('.ag-verify input').check();
  await expect(page.locator('.ag-wire-row.selected input')).toBeChecked();
  await page.reload();
  await expect(page.locator('.ag-verify input')).toBeChecked();
  await expect(page.locator('.ag-progress')).toHaveText(`1 / ${all.length} checked`);
  await page.locator('[data-action=next-wire]').click();
  await expect(page.locator('.ag-wire-row.selected .ag-wire-number')).toHaveText(first.connections[1].no);
  await expect(page.locator('.ag-verify input')).not.toBeChecked();
  // a stored tick for the same number with other ends stays unchecked
  const c = first.connections[1];
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, JSON.stringify({ [value]: true })),
    [D.storage, `${b.prefix}-${c.no}:${c.a}:SOMEWHERE:1`],
  );
  await page.reload();
  await expect(page.locator('.ag-verify input')).not.toBeChecked();
  const last = b.steps.at(-1);
  await page.goto(`${url('wiring')}#${at('wiring', last, last.connections.at(-1))}`);
  await ready(page);
  await expect(page.locator('[data-action=next-wire]')).toBeDisabled();
  await expect(page.locator('[data-action=next-wire]')).toHaveText('Last connection');
});

for (const [key, b] of boards) {
  test(`${key}: the note of a step shows with that step, above its connection list`, async ({ page }) => {
    expect(b.steps.some((s) => s.note)).toBe(true);
    expect(b.steps.some((s) => !s.note)).toBe(true);
    await page.goto(url(key));
    await ready(page);
    for (const [i, s] of b.steps.entries()) {
      await page.locator(`.ag-steps [data-step="${i}"]`).click();
      await expect(page.locator(`.ag-steps [data-step="${i}"]`)).toHaveAttribute('aria-current', 'step');
      await expect(page.locator('.ag-step-note')).toHaveCount(s.note ? 1 : 0);
      if (s.note) {
        await expect(page.locator('.ag-step-note')).toHaveText(
          typeof s.note === 'string' ? s.note : `${s.note.level} ${s.note.text}`,
        );
        await expect(page.locator('.ag-step-note')).toHaveAttribute('data-level', s.note.level ?? '');
        await expect(page.locator('.ag-step-note + .ag-list-heading')).toHaveCount(1);
      }
    }
  });
}

test('a step note is text, not markup', async ({ page }) => {
  const d = structuredClone(D);
  d.boards.wiring.steps[0].note = '<b>Unplug</b> & check <img src=x onerror=window.hit=1>';
  await inlinePage(page, 'note/', d, '<div data-buildguide="board" data-board="wiring"></div>');
  await page.goto(BASE + 'note/');
  await ready(page);
  await expect(page.locator('.ag-step-note')).toHaveText(d.boards.wiring.steps[0].note);
  await expect(page.locator('.ag-step-note b, .ag-step-note img')).toHaveCount(0);
  expect(await page.evaluate(() => window.hit)).toBeUndefined();
});

// acceptance (#71): the level word is text in the note, each level has its own border (so print and forced colors still tell them apart),
// the text stays text, and the note fits a 390 px screen in the light and the dark scheme
test('a leveled note shows its level word as text, with a border of its own, also printed and in forced colors', async ({
  page,
}) => {
  const d = structuredClone(D);
  const levels = ['note', 'caution', 'warning'];
  d.boards.wiring.steps.forEach((step, i) => {
    step.note = i < 3 ? { level: levels[i], text: `<b>Mind</b> level ${levels[i]} & more` } : step.note;
  });
  await inlinePage(page, 'levels/', d, '<div data-buildguide="board" data-board="wiring"></div>');
  await page.goto(BASE + 'levels/');
  await ready(page);
  const look = () =>
    page.locator('.ag-step-note').evaluate((n) => {
      const c = getComputedStyle(n);
      return { style: c.borderLeftStyle, width: c.borderLeftWidth };
    });
  const borders = {};
  for (const [i, level] of levels.entries()) {
    await page.locator(`.ag-steps [data-step="${i}"]`).click();
    const note = page.locator('.ag-step-note');
    await expect(note).toHaveAttribute('data-level', level);
    await expect(note).toHaveText(`${level} <b>Mind</b> level ${level} & more`);
    await expect(note.locator('strong')).toHaveText(level);
    await expect(note.locator('b')).toHaveCount(0);
    borders[level] = JSON.stringify(await look());
    for (const emulate of [{ media: 'print' }, { forcedColors: 'active' }, { colorScheme: 'dark' }]) {
      await page.emulateMedia(emulate);
      expect(JSON.stringify(await look())).toBe(borders[level]);
      await expect(note.locator('strong')).toBeVisible();
      await page.emulateMedia({ media: 'screen', forcedColors: 'none', colorScheme: 'light' });
    }
  }
  expect(new Set(Object.values(borders)).size).toBe(3);
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('keyboard: focus stays on the control after a step or connection changes', async ({ page }) => {
  await page.goto(url('wiring'));
  await ready(page);
  await page.locator('[data-action=next-wire]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-action=next-wire]')).toBeFocused();
  await page.locator('[data-step="1"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-step="1"]')).toBeFocused();
  await page.locator('[data-role=scope]').focus();
  await page.locator('[data-role=scope]').selectOption('all');
  await expect(page.locator('[data-role=scope]')).toBeFocused();
});

test('keyboard: focus follows a connection chosen from another step', async ({ page }) => {
  await page.goto(url('tubing'));
  await ready(page);
  const row = page.locator('.ag-wire-row [data-goto]').first();
  const no = await row.getAttribute('data-conn');
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(`.ag-wire-row [data-conn="${no}"][data-wire]`)).toBeFocused();
});

// Tab follows the drawing without CSS order: on a phone the toolbar sits above the board, on a wide component beside it
for (const [key, b] of boards)
  for (const width of [390, 1440]) {
    test(`${key} at ${width} px: Tab goes from the steps through the toolbar, the board and the connection panel to Previous and Next`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const s = b.steps[1];
      await page.goto(`${url(key)}#${at(key, s, s.connections[0])}`);
      await ready(page);
      const drawn = (b.scope || 'step') === 'all' ? b.steps.flatMap((x) => x.connections).length : s.connections.length;
      const want = [
        'fullscreen',
        'zoom-out',
        'zoom-fit',
        'zoom-in',
        'scope',
        'canvas',
        ...Array(drawn).fill('connection'),
        'check',
        'prev-wire',
        'next-wire',
      ];
      await page.locator('[data-step]').last().focus();
      const seen = [];
      while (seen.length < want.length) {
        await page.keyboard.press('Tab');
        seen.push(
          await page.evaluate(() => {
            const el = document.activeElement;
            return (
              el.dataset.action ||
              el.dataset.role ||
              (el.dataset.connection
                ? 'connection'
                : el.dataset.check
                  ? 'check'
                  : el.classList.contains('ag-board-canvas')
                    ? 'canvas'
                    : el.className)
            );
          }),
        );
      }
      expect(seen).toEqual(want);
      const [tool, canvas] = await Promise.all(
        ['.ag-board-toolbar', '.ag-board-canvas'].map((sel) => page.locator(sel).boundingBox()),
      );
      // the stylesheet's breakpoint is the component's width, which a host page with side columns makes narrower than the window
      if ((await page.locator('.ag-guide').evaluate((el) => el.clientWidth)) < 900)
        expect(tool.y + tool.height).toBeLessThanOrEqual(canvas.y);
      else expect(tool.x).toBeGreaterThanOrEqual(canvas.x + canvas.width);
    });
  }

test('color: --ag-page paints the component', async ({ page }) => {
  await page.goto(url('bom'));
  await page.locator('.ag-guide').evaluate((el) => el.style.setProperty('--ag-page', 'rgb(1, 2, 3)'));
  expect(await page.locator('.ag-guide').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(1, 2, 3)');
});

test('host styles do not restyle the components', async ({ page }) => {
  await page.goto(url('wiring'));
  await ready(page);
  const size = (sel) =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el).fontSize);
  // the stylesheet's own value: 18px in a component narrower than 760px, else 20px
  const narrow = await page.locator('.ag-guide').evaluate((el) => el.clientWidth <= 760);
  expect(await size('.ag-guide .ag-work-heading h2')).toBe(narrow ? '18px' : '20px');
  // Material dims every <small> of its own pages (opacity .75), which would lower the contrast of the component's labels
  const opacity = (sel) =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el).opacity);
  expect([await opacity('.ag-steps small'), await opacity('.ag-connection-detail small')]).toEqual(['1', '1']);
  await page.goto(url('bom'));
  expect(await size('.ag-bom-table th')).toBe('11px');
  // the part name keeps its own rule (a doubled .ag-guide in the selector once dropped it in a standalone BOM)
  expect(
    await page
      .locator('.ag-part-cell strong')
      .first()
      .evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight]),
  ).toEqual(['13px', '600']);
  expect(
    await page
      .locator('.ag-bom-table td')
      .nth(1)
      .evaluate((el) => getComputedStyle(el).paddingLeft),
  ).toBe('17px');
});

// the stylesheet's own colors: --ag-<name>:light-dark(light, dark)
const css = readFileSync(new URL('../src/buildguide.css', import.meta.url), 'utf8');
const rgb = (hex) => {
  const full = hex.length === 4 ? '#' + Array.from(hex.slice(1), (c) => c + c).join('') : hex,
    n = parseInt(full.slice(1), 16);
  return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
};
const token = (name, scheme) =>
  rgb(css.match(new RegExp(`--ag-${name}:\\s*light-dark\\((#[0-9a-f]+), (#[0-9a-f]+)\\)`))[scheme === 'dark' ? 2 : 1]);
// the Docusaurus example loads a host recipe (below) that replaces accent, primary, page and surface: those defaults hold only where there is no recipe
const hasRecipe = (page) =>
  page.evaluate(
    () => document.body.hasAttribute('data-md-color-scheme') || document.documentElement.hasAttribute('data-theme'),
  );
// the signal of the host under test: Material's body attribute, Docusaurus' html attribute, or only the browser preference (core example)
const signal = (page, want) =>
  page.evaluate((scheme) => {
    if (document.body.hasAttribute('data-md-color-scheme')) {
      document.body.setAttribute('data-md-color-scheme', scheme === 'dark' ? 'slate' : 'default');
      return 'host';
    }
    if (document.documentElement.hasAttribute('data-theme')) {
      document.documentElement.setAttribute('data-theme', scheme);
      return 'host';
    }
    if (scheme === 'light') document.documentElement.setAttribute('data-ag-scheme', 'light');
    return 'browser';
  }, want);

for (const os of ['light', 'dark'])
  for (const want of ['light', 'dark']) {
    test(`color scheme: a ${want} host in a browser preferring ${os}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: os });
      await page.goto(url('wiring'));
      await ready(page);
      const kind = await signal(page, want);
      // a host signal beats the browser preference; the core example has none, so the preference decides unless the page opts out
      const expected = kind === 'host' || want === 'light' ? want : os;
      const style = await page.locator('.ag-guide').evaluate((el) => ({
        background: getComputedStyle(el).backgroundColor,
        color: getComputedStyle(el).color,
        scheme: getComputedStyle(el).colorScheme,
        filter: getComputedStyle(el.querySelector('.ag-board-canvas > div')).filter,
        surface: getComputedStyle(el.querySelector('.ag-panel')).backgroundColor,
      }));
      if (!(await hasRecipe(page))) {
        expect(style.background).toBe(token('page', expected));
        expect(style.surface).toBe(token('surface', expected));
      }
      expect(style.color).toBe(token('ink', expected));
      // the browser's own light scheme is 'normal' when no host or rule names one
      expect(style.scheme === 'dark').toBe(expected === 'dark');
      expect(style.filter).toBe('none');
    });
  }

// the drawing stays light and unfiltered in dark, so each wire shows its physical color, and the connection detail names the
// color with a swatch on a phone and in fullscreen, where the connection list is hidden or drops its color column.
// The legend's diode key matches the drawing: a light ring on a dark body, framed so it shows on a dark panel
test('board: in dark the wires keep their data colors and the connection detail shows the swatch and color name, at 390 px and in fullscreen', async ({
  page,
}) => {
  const b = D.boards.wiring,
    s = b.steps.find((x) => x.connections.some((c) => !b.colors[c.color].diode)),
    c = s.connections.find((x) => !b.colors[x.color].diode);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${url('wiring')}#${at('wiring', s, c)}`);
  await ready(page);
  await signal(page, 'dark');
  const look = () =>
    page.locator('.ag-guide').evaluate((el) => {
      const canvas = el.querySelector('.ag-board-canvas'),
        chain = [];
      for (let e = canvas.querySelector('[data-connection] [joint-selector=line]'); e && e !== el; e = e.parentElement)
        chain.push(getComputedStyle(e).filter);
      const key = el.querySelector('.ag-diode-key'),
        prop = (n) => getComputedStyle(key).getPropertyValue(n).trim();
      return {
        dark: getComputedStyle(el).colorScheme === 'dark',
        filters: [...new Set(chain)],
        body: prop('--ag-diode-body'),
        band: prop('--ag-diode-band'),
        frame: getComputedStyle(key).borderTopColor,
        panel: getComputedStyle(el.querySelector('.ag-full-board')).backgroundColor,
        lines: Object.fromEntries(
          [...canvas.querySelectorAll('[data-connection]')].map((g) => [
            g.dataset.connection,
            getComputedStyle(g.querySelector('[joint-selector=line]')).stroke,
          ]),
        ),
      };
    });
  const detail = page.locator('.ag-connection-detail .ag-wire-color');
  for (const expanded of [false, true]) {
    if (expanded) {
      await page.locator('[data-action=fullscreen]').click();
      await expect(page.locator('.ag-guide')).toHaveClass(/ag-expanded/);
      await ready(page);
    }
    const m = await look();
    expect(m.dark, `expanded ${expanded}`).toBe(true);
    expect(m.filters).toEqual(['none']);
    expect(luminance(rgb(m.band))).toBeGreaterThan(luminance(rgb(m.body)));
    expect(contrast(rgb(m.band), rgb(m.body))).toBeGreaterThanOrEqual(3);
    expect(contrast(m.frame, m.panel), `${m.frame} on ${m.panel}`).toBeGreaterThanOrEqual(3);
    for (const x of s.connections)
      if (!b.colors[x.color].diode)
        expect(m.lines[x.no], `${x.no}, expanded ${expanded}`).toBe(rgb(b.colors[x.color].line));
    await expect(detail).toBeVisible();
    await expect(detail.locator('strong')).toHaveText(c.color);
    await expect(detail.locator('i')).toBeVisible();
    expect(await detail.locator('i').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(
      rgb(b.colors[c.color].swatch ?? b.colors[c.color].line),
    );
  }
});

// the selected terminal and the selected connection's outline take the --ag-board-* tokens, defaults in buildguide.css.
// The drawing is light in both schemes and each needs 3:1 against the canvas, the board paper
const BOARD = {
  'board-terminal': '#237b33',
  'board-terminal-bg': '#e1f7df',
  'board-terminal-ink': '#173d23',
  'board-outline': '#198b47',
};
test('board: the selected terminal and outline take the --ag-board-* tokens and keep 3:1 on the canvas in light and dark', async ({
  page,
}) => {
  await page.goto(url('wiring'));
  await ready(page);
  const look = () =>
    page.locator('.ag-guide').evaluate((el) => {
      const canvas = el.querySelector('.ag-board-canvas'),
        of = (s) => [...canvas.querySelectorAll(s)].map((e) => getComputedStyle(e));
      return {
        terminal: of('circle.ag-terminal').map((s) => s.stroke),
        fill: of('circle.ag-terminal').map((s) => s.fill),
        ink: of('text.ag-terminal').map((s) => s.fill),
        outline: of('.ag-hot').map((s) => s.stroke),
        canvas: getComputedStyle(canvas).backgroundColor,
        dark: getComputedStyle(el).colorScheme === 'dark',
      };
    });
  const want = {
    terminal: BOARD['board-terminal'],
    fill: BOARD['board-terminal-bg'],
    ink: BOARD['board-terminal-ink'],
    outline: BOARD['board-outline'],
  };
  let m = await look();
  expect(m.terminal).toEqual([rgb(want.terminal), rgb(want.terminal)]);
  expect(m.fill).toEqual([rgb(want.fill), rgb(want.fill)]);
  expect(m.ink.length).toBeGreaterThan(0);
  expect(m.ink.every((c) => c === rgb(want.ink))).toBe(true);
  expect(m.outline).toEqual([rgb(want.outline)]);
  // each scheme on a fresh page: Material answers a change of the browser preference by setting its own scheme again
  for (const scheme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(url('wiring'));
    await ready(page);
    await signal(page, scheme);
    m = await look();
    expect(m.dark, scheme).toBe(scheme === 'dark');
    for (const c of [...m.terminal, ...m.outline])
      expect(contrast(c, m.canvas), `${scheme}: ${c} on ${m.canvas}`).toBeGreaterThanOrEqual(3);
  }
  // a site's value reaches the drawing without a redraw
  await page.locator('.ag-guide').evaluate((el) => {
    el.style.setProperty('--ag-board-terminal', 'rgb(1, 2, 3)');
    el.style.setProperty('--ag-board-outline', 'rgb(4, 5, 6)');
  });
  m = await look();
  expect(m.terminal).toEqual(['rgb(1, 2, 3)', 'rgb(1, 2, 3)']);
  expect(m.outline).toEqual(['rgb(4, 5, 6)']);
});

// data-ag-scheme on the component or an ancestor; a light host signal still wins over dark
const schemeOf = (page) =>
  page.locator('.ag-guide').evaluate((el) => ({
    scheme: getComputedStyle(el).colorScheme,
    background: getComputedStyle(el).backgroundColor,
    color: getComputedStyle(el).color,
    filter: getComputedStyle(el.querySelector('.ag-board-canvas > div')).filter,
  }));
const expectScheme = async (page, want) => {
  const style = await schemeOf(page);
  if (!(await hasRecipe(page))) expect(style.background).toBe(token('page', want));
  expect(style.color).toBe(token('ink', want));
  expect(style.scheme === 'dark').toBe(want === 'dark');
  expect(style.filter).toBe('none');
};
const setScheme = (page, where, value) =>
  page.evaluate(
    ([w, v]) =>
      (w === 'ancestor' ? document.documentElement : document.querySelector('.ag-guide')).setAttribute(
        'data-ag-scheme',
        v,
      ),
    [where, value],
  );

for (const os of ['light', 'dark']) {
  for (const where of ['component', 'ancestor']) {
    test(`color scheme: data-ag-scheme="dark" on the ${where} in a browser preferring ${os}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: os });
      await page.goto(url('wiring'));
      await ready(page);
      await signal(page, 'dark');
      await setScheme(page, where, 'dark');
      await expectScheme(page, 'dark');
    });
  }
  test(`color scheme: data-ag-scheme="auto" follows the host or, without one, the browser preferring ${os}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: os });
    await page.goto(url('wiring'));
    await ready(page);
    const kind = await signal(page, 'light');
    await setScheme(page, 'ancestor', 'auto');
    await expectScheme(page, kind === 'host' ? 'light' : os);
  });
  test(`color scheme: light wins over dark in either nesting, browser preferring ${os}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: os });
    await page.goto(url('wiring'));
    await ready(page);
    await signal(page, 'light');
    await setScheme(page, 'ancestor', 'dark');
    await setScheme(page, 'component', 'light');
    await expectScheme(page, 'light');
    await setScheme(page, 'ancestor', 'light');
    await setScheme(page, 'component', 'dark');
    await expectScheme(page, 'light');
  });
}

test('color scheme: data-ag-scheme="dark" prints light', async ({ page }) => {
  await page.goto(url('wiring'));
  await ready(page);
  await signal(page, 'dark');
  await setScheme(page, 'component', 'dark');
  await page.emulateMedia({ media: 'print' });
  expect(
    await page
      .locator('.ag-guide')
      .evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).colorScheme]),
  ).toEqual(['rgb(255, 255, 255)', 'light']);
});

test('color scheme: a component prints light on a dark host', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(url('wiring'));
  await ready(page);
  await signal(page, 'dark');
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  expect(
    await page
      .locator('.ag-guide')
      .evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).colorScheme]),
  ).toEqual(['rgb(255, 255, 255)', 'light']);
});

test('color scheme: a host sets a token itself in both schemes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(url('bom'));
  await page.locator('.ag-guide').evaluate((el) => el.style.setProperty('--ag-page', 'rgb(9, 8, 7)'));
  expect(await page.locator('.ag-guide').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(9, 8, 7)');
});

// the host recipe of the theming page (packages/docusaurus/example/src/css/custom.css) is loaded by the Docusaurus example: the component takes the host's font, brand color and background, and every pair keeps its contrast in both schemes
const RECIPE = { docusaurus: { brand: '--ifm-color-primary', background: '--ifm-background-surface-color' } };
// the colors of CSS values (var(), light-dark(), color-mix()) as rgba() strings, resolved on the component through a canvas
const colors = (page, values) =>
  page
    .locator('.ag-guide')
    .first()
    .evaluate((el, values) => {
      const probe = el.appendChild(document.createElement('span')),
        pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const out = Object.fromEntries(
        values.map((v) => {
          probe.style.color = v;
          pixel.clearRect(0, 0, 1, 1);
          pixel.fillStyle = getComputedStyle(probe).color;
          pixel.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
          return [v, `rgba(${r}, ${g}, ${b}, ${a / 255})`];
        }),
      );
      probe.remove();
      return out;
    }, values);

for (const scheme of ['light', 'dark']) {
  test(`host recipe: ${scheme} font, brand color and background of the host, contrast kept`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(url('bom'));
    const host = await page.evaluate(() => (document.documentElement.hasAttribute('data-theme') ? 'docusaurus' : null));
    test.skip(!host, 'the core example has no host');
    await signal(page, scheme);
    const { brand, background } = RECIPE[host];
    const names = [...new Set([...TEXT, ...GRAPHICS].flat())],
      values = [`var(${brand})`, `var(${background})`, ...names.map((n) => `var(--ag-${n})`)];
    const c = await colors(page, values),
      at = (n) => c[`var(--ag-${n})`];
    // the font, the brand color and the background are the host's own
    const fonts = await page.evaluate(() => [
      getComputedStyle(document.querySelector('.ag-guide')).fontFamily,
      getComputedStyle(document.body).fontFamily,
    ]);
    expect(fonts[0]).toBe(fonts[1]);
    expect(at('accent')).toEqual(c[`var(${brand})`]);
    expect(at('primary')).toEqual(c[`var(${brand})`]);
    expect(at('page')).toEqual(c[`var(${background})`]);
    expect(at('surface')).toEqual(c[`var(${background})`]);
    expect(at('page')).toMatch(/, 1\)$/);
    const low = [];
    for (const [pairs, min] of [
      [TEXT, 4.5],
      [GRAPHICS, 3],
    ])
      for (const [a, b] of pairs) {
        const r = contrast(at(a), at(b));
        if (r < min) low.push(`${a} on ${b}: ${r.toFixed(2)}`);
      }
    expect(low).toEqual([]);
    // the pairs above are the stylesheet's; axe measures the rendered rows, links and tinted done rows included
    await tickAll(page.locator('.ag-guide').first());
    const { violations } = await new AxeBuilder({ page }).include('.ag-guide').withRules(['color-contrast']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });
}

const isDocusaurus = async (page) => (await page.locator('meta[name=generator][content^="Docusaurus"]').count()) > 0;

// the Docusaurus plugin writes the data to assets/buildguide/guide.json: no page carries it, the components of a page share one request for it
test('Docusaurus: the data is a file, fetched once per page, and no page holds it', async ({ page }) => {
  await page.goto(BASE);
  test.skip(!(await isDocusaurus(page)), 'only the Docusaurus example');
  const file = `${ORIGIN}${PREFIX}/assets/buildguide/guide.json`;
  expect(await (await page.request.get(file)).json()).toEqual(D);
  for (const key of ['', ...PAGES]) {
    const html = await (await page.request.get(key ? url(key) : BASE)).text();
    expect(html, `${key || 'index'} page`).not.toContain(D.storage);
    expect(html, `${key || 'index'} page`).not.toContain('guide-data');
  }
  const fetched = [];
  page.on('request', (r) => r.url() === file && fetched.push(r.url()));
  await page.goto(url('all'));
  await settled(page);
  await expect(page.locator('.ag-guide')).toHaveCount(3);
  expect(fetched).toHaveLength(1);
});

// the page with both guides: the minimal one and the example one keep their own ticks, and both pass axe in either scheme
const tickTwoGuides = async (page) => {
  const [minimal, main] = await page.locator('.ag-guide').all();
  await expect(minimal.locator('[data-check]')).toHaveCount(MINIMAL.bom.items.length);
  await expect(main.locator('[data-check]')).toHaveCount(D.bom.items.length);
  await minimal.locator('[data-check]').first().check();
  const stored = (key) => page.evaluate((k) => localStorage.getItem(k), key);
  expect(await stored(MINIMAL.storage)).toContain('true');
  expect(await stored(D.storage)).toBeNull();
  await main.locator('[data-check]').first().check();
  expect(await stored(D.storage)).toContain('true');
  expect(JSON.parse(await stored(MINIMAL.storage))).toEqual({
    [`bom-${MINIMAL.bom.items[0].id}:${MINIMAL.bom.items[0].part}`]: true,
  });
  for (const width of [390, 1440])
    for (const scheme of ['light', 'dark']) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      for (const guide of [minimal, main]) {
        await guide.evaluate((el) => {
          el.scrollIntoView({ block: 'start' });
          el.setAttribute('data-axe', '');
        });
        const { violations } = await new AxeBuilder({ page })
          .include('[data-axe]')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(
          violations.map((v) => v.id),
          `${width} px, ${scheme}`,
        ).toEqual([]);
        await guide.evaluate((el) => el.removeAttribute('data-axe'));
      }
    }
};

// the Docusaurus example has the same second guide (`guides.minimal`) on example/second/: a file that its component fetches once, also after client-side navigation
test('Docusaurus: a second guide is a file, no page holds it, each guide is fetched once and ticks its own key', async ({
  page,
}) => {
  await page.goto(BASE);
  test.skip(!(await isDocusaurus(page)), 'only the Docusaurus example');
  const [file, main] = ['guides/minimal.json', 'guide.json'].map(
    (name) => `${ORIGIN}${PREFIX}/assets/buildguide/${name}`,
  );
  expect(await (await page.request.get(file)).json()).toEqual(MINIMAL);
  for (const key of ['', ...PAGES, 'second']) {
    const html = await (await page.request.get(key ? url(key) : BASE)).text();
    expect(html, `${key || 'index'} page`).not.toContain(MINIMAL.storage);
    expect(html, `${key || 'index'} page`).not.toContain('guides/minimal.json');
  }
  const fetched = [];
  page.on('request', (r) => [file, main].includes(r.url()) && fetched.push(r.url().slice(ORIGIN.length)));
  // a page of the example guide first, then the page with both by the site's own navigation: the second guide is requested once, the first one is already there
  await page.goto(url('bom'));
  await settled(page);
  expect(fetched).toEqual([`${PREFIX}/assets/buildguide/guide.json`]);
  await page.getByRole('link', { name: 'Two guides' }).first().click();
  await expect(page.locator('.ag-guide')).toHaveCount(2);
  await settled(page);
  expect(fetched).toEqual([
    `${PREFIX}/assets/buildguide/guide.json`,
    `${PREFIX}/assets/buildguide/guides/minimal.json`,
  ]);
  await tickTwoGuides(page);
  // a fresh load of the page with both: one request for each file
  fetched.length = 0;
  await page.goto(url('second'));
  await expect(page.locator('.ag-guide')).toHaveCount(2);
  await settled(page);
  expect(fetched.sort((x, y) => x.localeCompare(y))).toEqual([
    `${PREFIX}/assets/buildguide/guide.json`,
    `${PREFIX}/assets/buildguide/guides/minimal.json`,
  ]);
});

// the tick keys of every item of a component, in order
const tickKeys = {
  bom: D.bom.items.map((i) => `bom-${i.id}:${i.part}`),
  steps: D.steps.items.map((i) => `step-${i.id}`),
};
for (const [key, b] of boards)
  tickKeys[key] = b.steps.flatMap((s) => s.connections.map((c) => `${b.prefix || key}-${c.no}:${c.a}:${c.b}`));
const WHAT = { bom: 'parts', steps: 'steps' };
const componentOf = (page, key) => (key === 'bom' ? bomOf(page) : key === 'steps' ? stepsOf(page) : boardOf(page, key));
// the page of a component, opened on its last item
const openLast = async (page, key) => {
  const b = D.boards[key],
    s = b?.steps.at(-1);
  await page.goto(WHAT[key] ? url(key) : `${url(key)}#${at(key, s, s.connections.at(-1))}`);
  if (b) await ready(page);
};

for (const key of Object.keys(tickKeys)) {
  test(`${key}: a progress bar, and the all-done state is announced once`, async ({ page }) => {
    const keys = tickKeys[key],
      last = keys.at(-1),
      what = WHAT[key] ?? 'connections',
      n = keys.length;
    // everything but the last item is stored as ticked
    await page.addInitScript(
      ([storage, ticked]) => {
        if (localStorage.getItem(storage) === null)
          localStorage.setItem(storage, JSON.stringify(Object.fromEntries(ticked.map((k) => [k, true]))));
      },
      [D.storage, keys.slice(0, -1)],
    );
    await openLast(page, key);
    const component = componentOf(page, key),
      bar = component.locator('progress'),
      message = component.locator('.ag-message');
    await expect(bar).toHaveAttribute('value', String(n - 1));
    await expect(bar).toHaveAttribute('max', String(n));
    await expect(bar).toHaveAccessibleName(`${what} checked`);
    await expect(component.locator('.ag-progress')).toHaveText(`${n - 1} / ${n} checked`);
    await expect(component).not.toHaveAttribute('data-complete');
    await component.locator(`[data-check="${last}"]`).first().check();
    await expect(component).toHaveAttribute('data-complete', '');
    await expect(component.locator('.ag-progress')).toHaveText(`All ${what} checked`);
    await expect(bar).toHaveAttribute('value', String(n));
    await expect(message).toHaveText(`All ${what} checked`);
    // a later render of the same state, and a reload of a finished guide, stay silent
    await page.evaluate(
      (storage) => dispatchEvent(new StorageEvent('storage', { key: storage, storageArea: localStorage })),
      D.storage,
    );
    await page.waitForTimeout(200);
    await expect(message).toHaveText('');
    await expect(component).toHaveAttribute('data-complete', '');
    await page.reload();
    await page.waitForTimeout(200);
    await expect(componentOf(page, key)).toHaveAttribute('data-complete', '');
    await expect(componentOf(page, key).locator('.ag-message')).toHaveText('');
    // one unticked item ends the state; ticking it again announces again
    await componentOf(page, key).locator(`[data-check="${last}"]`).first().uncheck();
    await expect(componentOf(page, key)).not.toHaveAttribute('data-complete');
    await expect(componentOf(page, key).locator('.ag-progress')).toHaveText(`${n - 1} / ${n} checked`);
    await expect(componentOf(page, key).locator('.ag-message')).toHaveText('');
    await componentOf(page, key).locator(`[data-check="${last}"]`).first().check();
    await expect(componentOf(page, key).locator('.ag-message')).toHaveText(`All ${what} checked`);
  });

  test(`${key}: an item unticked within the announcement delay leaves no stale all-done text`, async ({ page }) => {
    const keys = tickKeys[key],
      last = keys.at(-1);
    await page.addInitScript(
      ([storage, ticked]) => {
        if (localStorage.getItem(storage) === null)
          localStorage.setItem(storage, JSON.stringify(Object.fromEntries(ticked.map((k) => [k, true]))));
      },
      [D.storage, keys.slice(0, -1)],
    );
    await openLast(page, key);
    // both clicks run before the delayed announcement; each render replaces the box, so it is found again
    await componentOf(page, key).evaluate((root, k) => {
      const box = () => root.querySelector(`[data-check="${CSS.escape(k)}"]`);
      box().click();
      box().click();
    }, last);
    await page.waitForTimeout(200);
    await expect(componentOf(page, key)).not.toHaveAttribute('data-complete');
    await expect(componentOf(page, key).locator('.ag-message')).toHaveText('');
  });
}

// the engines paint the fill through their own pseudo-elements, which getComputedStyle does not report: the stylesheet is read
test('the progress fill uses --ag-done in every engine and system colors in forced colors', () => {
  expect(css).toMatch(/progress::-webkit-progress-value\s*\{\s*background:\s*var\(--ag-done\);?\s*\}/);
  expect(css).toMatch(/progress::-moz-progress-bar\s*\{\s*background:\s*var\(--ag-done\);?\s*\}/);
  expect(css).toMatch(
    /forced-colors:\s*active\)\s*\{[\s\S]*progress::-webkit-progress-value\s*\{\s*background:\s*CanvasText;?\s*\}[\s\S]*progress::-moz-progress-bar\s*\{\s*background:\s*CanvasText;?\s*\}/,
  );
});

// the bar sits in the head on a phone and stays visible in forced colors
for (const [name, media, scheme] of [
  ['light', { colorScheme: 'light' }, 'light'],
  ['dark', { colorScheme: 'dark' }, 'dark'],
  ['forced colors', { forcedColors: 'active' }],
]) {
  test(`the progress bar fits the head of a phone, ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia(media);
    for (const key of Object.keys(tickKeys)) {
      await openLast(page, key);
      if (scheme) await signal(page, scheme);
      const m = await componentOf(page, key)
        .locator('progress')
        .evaluate((bar) => {
          const r = bar.getBoundingClientRect(),
            host = bar.closest('.ag-guide').getBoundingClientRect(),
            style = getComputedStyle(bar);
          return {
            inside: r.left >= host.left && r.right <= host.right,
            width: r.width,
            height: r.height,
            border: style.borderTopColor,
            borderWidth: style.borderTopWidth,
            track: style.backgroundColor,
            sideways: document.body.scrollWidth > innerWidth,
          };
        });
      expect(m.inside, key).toBe(true);
      expect(m.sideways, key).toBe(false);
      expect(m.width, key).toBeGreaterThan(0);
      expect(m.height, key).toBeGreaterThan(0);
      if (scheme) expect(m.track, key).toBe(token('line', scheme));
      else {
        expect(parseFloat(m.borderWidth), key).toBeGreaterThan(0);
        expect(m.border, key).not.toBe(m.track);
      }
    }
  });
}

test('tubing: all connections listed, keyboard selection', async ({ page }) => {
  const b = D.boards.tubing,
    all = b.steps.flatMap((s) => s.connections);
  await page.goto(url('tubing'));
  await ready(page);
  await expect(page.locator('.ag-wire-row')).toHaveCount(all.length);
  await expect(page.locator('.ag-list-heading h3')).toHaveText(`All ${b.title.toLowerCase()} connections`);
  await expect(page.locator('.ag-row-color, .ag-wire-color')).toHaveCount(0);
  await page.locator(`[data-connection="${all[2].no}"]`).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${url('tubing')}#${at('tubing', b.steps[2], all[2])}`);
  await expect(page.locator('.ag-wire-row.selected .ag-wire-number')).toHaveText(all[2].no);
});

test('keyboard: focus stays on a connection path after Enter or Space selects it', async ({ page }) => {
  for (const [key, b] of boards) {
    const step = b.steps[0];
    await page.goto(url(key));
    await ready(page);
    for (const [pressed, c] of [
      ['Enter', step.connections.at(-1)],
      ['Space', step.connections[0]],
    ]) {
      const path = page.locator(`[data-connection="${c.no}"]`);
      await path.focus();
      await page.keyboard.press(pressed);
      await ready(page);
      await expect(page.locator('.ag-wire-row.selected .ag-wire-number')).toHaveText(c.no);
      await expect(path).toBeFocused();
    }
  }
});

test('boards: zoom, fullscreen and page scrolling over the canvas', async ({ page }) => {
  for (const [key] of boards) {
    await page.goto(url(key));
    await ready(page);
    const paper = page.locator('.ag-board-canvas .joint-paper');
    const width = (await paper.boundingBox()).width;
    await page.locator('[data-action=zoom-in]').click();
    expect((await paper.boundingBox()).width).toBeGreaterThan(width);
    await page.locator('[data-action=zoom-fit]').click();
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator('.ag-board-canvas').hover();
    const before = await page.evaluate(() => scrollY);
    await page.mouse.wheel(0, 350);
    await page.waitForFunction((b) => scrollY > b, before);
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator('[data-action=fullscreen]').click();
    await expect(page.locator('.ag-guide')).toHaveClass(/ag-expanded/);
    // the step renders on hashchange: until then ready() still sees the old canvas
    await page.locator('.ag-steps [data-step="1"]').click();
    await expect(page.locator('.ag-steps [data-step="1"]')).toHaveAttribute('aria-current', 'step');
    await ready(page);
    expect(await page.evaluate(() => document.fullscreenElement?.classList.contains('ag-guide'))).toBe(true);
    const nav = await page.locator('.ag-wire-navigation').boundingBox();
    expect(nav.y + nav.height).toBeLessThanOrEqual((await page.evaluate(() => innerHeight)) + 1);
    await page.locator('[data-action=fullscreen]').click();
    await page.waitForFunction(() => !document.fullscreenElement);
    await expect(page.locator('.ag-guide')).not.toHaveClass(/ag-expanded/);
    await expect(page.locator('body')).not.toHaveClass(/ag-no-scroll/);
  }
});

// acceptance (#64): a tick and Next connection change the drawing on the same paper, so the user's pan and zoom stay
test('board: a tick and Next connection update the drawing in place, pan and zoom stay', async ({ page }) => {
  const s = D.boards.wiring.steps[0],
    [first, second] = s.connections;
  await page.goto(url('wiring'));
  await ready(page);
  const canvas = page.locator('.ag-board-canvas');
  await page.locator('[data-action=zoom-in]').click();
  await page.locator('[data-action=zoom-in]').click();
  // a mark on the paper element: a new paper would not carry it
  const view = () =>
    canvas.evaluate((el) => {
      const paper = el.querySelector('.joint-paper');
      return {
        kept: paper.dataset.kept,
        left: el.scrollLeft,
        top: el.scrollTop,
        width: paper.getBoundingClientRect().width,
      };
    });
  await canvas.evaluate((el) => {
    el.querySelector('.joint-paper').dataset.kept = 'yes';
    el.scrollTo(el.scrollLeft + 40, el.scrollTop + 30);
  });
  const before = await view();
  expect(before.kept).toBe('yes');
  await page.locator('.ag-verify input').check();
  await expect(canvas.locator(`.joint-labels-layer [model-id="c${first.no}"]`)).toContainText('✓');
  await expect(canvas.locator(`[data-connection="${first.no}"]`)).toHaveAttribute('aria-label', /; checked$/);
  expect(await view()).toEqual(before);
  await page.locator('[data-action=next-wire]').click();
  await expect(page.locator('.ag-wire-row.selected .ag-wire-number')).toHaveText(second.no);
  await expect(canvas.locator(`[data-connection="${second.no}"] [joint-selector=outline]`)).toHaveClass(/ag-hot/);
  await expect(canvas.locator(`[data-connection="${first.no}"] [joint-selector=outline]`)).not.toHaveClass(/ag-hot/);
  const after = await view();
  expect([after.kept, after.width]).toEqual([before.kept, before.width]);
});

test('board: a terminal names itself on hover and highlights the connections at it', async ({ page }) => {
  const b = D.boards.wiring,
    c = b.steps[0].connections[1],
    [id, pin] = [c.a.slice(0, c.a.indexOf(':')), c.a.slice(c.a.indexOf(':') + 1)];
  await page.goto(url('wiring'));
  await ready(page);
  const terminal = page.locator(`.ag-board-canvas g[model-id="${id}"] [port="${pin}"] circle`);
  await expect(terminal.locator('title')).toHaveText(`${b.parts[id].name} · ${pin}`);
  const outline = page.locator(`.ag-board-canvas [data-connection="${c.no}"] [joint-selector=outline]`);
  await expect(outline).not.toHaveClass(/ag-hot/);
  await terminal.hover({ force: true });
  await expect(outline).toHaveClass(/ag-hot/);
  await page.mouse.move(0, 0);
  await expect(outline).not.toHaveClass(/ag-hot/);
});

// acceptance (#64): the printed board fits the column of an A4 page (210 mm less 25 mm margins: 605 px at 96 px per inch)
test('print: each board fits the width of an A4 column and its height, and the screen size comes back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 605, height: 1000 });
  for (const [key] of boards) {
    await page.goto(url(key));
    await ready(page);
    const canvas = page.locator('.ag-board-canvas');
    await page.emulateMedia({ media: 'print' });
    await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
    const fit = await canvas.evaluate((el) => {
      const box = el.getBoundingClientRect(),
        drawn = [...el.querySelectorAll('[model-id]')].map((e) => e.getBoundingClientRect());
      return {
        left: Math.min(...drawn.map((r) => r.left)) - box.left,
        right: box.right - Math.max(...drawn.map((r) => r.right)),
        page: document.documentElement.scrollWidth,
        height: el.querySelector('svg').getBoundingClientRect().height,
      };
    });
    expect(fit.left).toBeGreaterThanOrEqual(0);
    expect(fit.right).toBeGreaterThanOrEqual(0);
    expect(fit.page).toBeLessThanOrEqual(605);
    expect(fit.height).toBeLessThanOrEqual((240 * 96) / 25.4 + 1);
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await page.emulateMedia({ media: 'screen' });
    // emulated print media resizes the canvas too, which a real print does not: the screen sizing is back, in pixels
    await expect(canvas.locator('svg')).not.toHaveAttribute('viewBox', /./);
    await expect(canvas.locator('.joint-paper')).toHaveAttribute('style', /width: [\d.]+px/);
  }
});

test('boards: two quick presses of Fullscreen enter and leave full screen, the board agrees with the browser', async ({
  page,
}) => {
  await page.goto(url(boards[0][0]));
  await ready(page);
  await page.evaluate(() => {
    window.changes = 0;
    document.addEventListener('fullscreenchange', () => {
      window.changes++;
    });
  });
  // keys, not a double click: the expanded board moves the button away from the pointer
  await page.locator('[data-action=fullscreen]').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.changes === 2);
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
  await expect(page.locator('.ag-guide')).not.toHaveClass(/ag-expanded/);
  await expect(page.locator('[data-action=fullscreen]')).toHaveAttribute('aria-pressed', 'false');
});

test('BOM: ticks, search, row click, text selection and CSV export', async ({ page }) => {
  const items = D.bom.items;
  await page.goto(url('bom'));
  await expect(page.locator('tbody tr:not(.ag-group)')).toHaveCount(items.length);
  await expect(page.locator('tr.ag-group')).toHaveText(
    [...new Set(items.map((i) => i.group))].map((g) => `${g} · 0 / ${items.filter((i) => i.group === g).length}`),
  );
  await page.locator('tbody input[type=checkbox]').first().check();
  await page.reload();
  await expect(page.locator('tbody input[type=checkbox]').first()).toBeChecked();
  await page.locator('tbody tr:not(.ag-group)').nth(2).locator('td').nth(2).click();
  await expect(page.locator('.ag-progress')).toHaveText(`2 / ${items.length} checked`);
  // a drag that selects the part name, to copy it, leaves the tick alone; the next plain click on the row ticks it
  const row = page.locator('tbody tr:not(.ag-group)').nth(3),
    name = await row.locator('.ag-part-cell strong').boundingBox();
  await page.mouse.move(name.x + 1, name.y + name.height / 2);
  await page.mouse.down();
  await page.mouse.move(name.x + name.width - 1, name.y + name.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => getSelection().toString())).not.toBe('');
  await expect(row.locator('input')).not.toBeChecked();
  await expect(page.locator('.ag-progress')).toHaveText(`2 / ${items.length} checked`);
  // a double-click selects a word and a triple-click a line: the tick stays as it was
  for (const clickCount of [2, 3]) {
    await row.locator('.ag-part-cell strong').click({ clickCount });
    await expect(row.locator('input'), `${clickCount} clicks`).not.toBeChecked();
  }
  await row.locator('td').nth(2).click();
  await expect(row.locator('input')).toBeChecked();
  await row.locator('input').uncheck();
  // the CSV holds the rows shown: the button says how many while the search hides some
  const valve = items.filter((i) => `${i.part} ${i.spec ?? ''} ${i.group}`.toLowerCase().includes('valve')).length;
  await expect(page.locator('[data-action=export]')).toHaveText('↓ Export CSV');
  await page.locator('[data-role=search]').fill('valve');
  await expect(page.locator('tbody tr:not(.ag-group)')).toHaveCount(valve);
  await expect(page.locator('[data-action=export]')).toHaveText(`↓ Export CSV (${valve} / ${items.length})`);
  await page.locator('[data-role=search]').fill('');
  await expect(page.locator('[data-action=export]')).toHaveText('↓ Export CSV');
  await expect(page.locator('tbody a', { hasText: D.bom.linkLabel })).toHaveCount(items.filter((i) => i.link).length);
  const download = page.waitForEvent('download');
  await page.locator('[data-action=export]').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(D.bom.export);
  const csv = readFileSync(await file.path(), 'utf8')
    .replace(/^\ufeff/, '')
    .split('\r\n');
  expect(csv[0]).toBe(`"Group","Component","Specification","Quantity","${D.bom.linkLabel}","Done"`);
  expect(csv.length).toBe(items.length + 1);
  await page.locator('[data-role=search]').fill('does-not-exist');
  await expect(page.locator('.ag-empty')).toHaveText('No matching components.');
});

test('BOM: filter missing and done with search and ticks, group counts, empty state, CSV Done column', async ({
  page,
}) => {
  const items = D.bom.items,
    groups = [...new Set(items.map((i) => i.group))],
    size = (g) => items.filter((i) => i.group === g).length;
  const rows = page.locator('tbody tr:not(.ag-group)'),
    filter = page.locator('[data-role=filter]'),
    search = page.locator('[data-role=search]');
  const matches = (i, text) => `${i.part} ${i.spec ?? ''} ${i.group}`.toLowerCase().includes(text);
  await page.goto(url('bom'));
  await expect(filter).toHaveValue('All');
  await rows.nth(0).locator('input').check();
  await rows.nth(1).locator('input').check();
  const first = items[0].group,
    ticked = items.slice(0, 2).filter((i) => i.group === first).length;
  await expect(page.locator('tr.ag-group').first()).toHaveText(`${first} · ${ticked} / ${size(first)}`);
  await expect(page.locator('tr.ag-group')).toHaveCount(groups.length);
  await filter.selectOption('Done');
  await expect(rows).toHaveCount(2);
  await expect(page.locator('.ag-result-count')).toHaveText(`2 / ${items.length} components`);
  await expect(page.locator('[data-action=export]')).toHaveText(`↓ Export CSV (2 / ${items.length})`);
  // a group header counts the whole group, not the rows that the filter and the search leave
  await expect(page.locator('tr.ag-group').first()).toHaveText(`${first} · ${ticked} / ${size(first)}`);
  await filter.selectOption('Missing');
  await expect(rows).toHaveCount(items.length - 2);
  await search.fill('valve');
  await expect(rows).toHaveCount(items.slice(2).filter((i) => matches(i, 'valve')).length);
  await expect(filter).toHaveValue('Missing');
  // the empty state names the filter, and the search text stays
  await filter.selectOption('Done');
  await expect(page.locator('.ag-empty')).toHaveText('No matching components. Filter: Done.');
  await expect(search).toHaveValue('valve');
  await search.fill('');
  // a tick keeps the filter; the ticked row leaves the missing list and the focus moves to the filter
  await filter.selectOption('Missing');
  await rows.first().locator('input').click();
  await expect(rows).toHaveCount(items.length - 3);
  await expect(filter).toHaveValue('Missing');
  await expect(filter).toBeFocused();
  await expect(page.locator('.ag-progress')).toHaveText(`3 / ${items.length} checked`);
  const csvOf = async () => {
    const download = page.waitForEvent('download');
    await page.locator('[data-action=export]').click();
    return readFileSync(await (await download).path(), 'utf8')
      .replace(/^\ufeff/, '')
      .split('\r\n');
  };
  let csv = await csvOf();
  expect(csv[0].split(',').at(-1)).toBe('"Done"');
  expect(csv.length).toBe(items.length - 3 + 1);
  expect(csv.slice(1).every((r) => r.endsWith(',"No"'))).toBe(true);
  await filter.selectOption('Done');
  csv = await csvOf();
  expect(csv.length).toBe(3 + 1);
  expect(csv.slice(1).every((r) => r.endsWith(',"Yes"'))).toBe(true);
  await filter.selectOption('All');
  await expect(rows).toHaveCount(items.length);
  csv = await csvOf();
  expect(csv.slice(1).filter((r) => r.endsWith(',"Yes"')).length).toBe(3);
});

test('BOM: the filter fits a 390 px phone and keeps its border and contrast in forced colors and dark', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  for (const media of [{}, { forcedColors: 'active' }, { colorScheme: 'dark' }]) {
    await page.emulateMedia({ forcedColors: 'none', colorScheme: 'light', ...media });
    await page.goto(url('bom'));
    const filter = page.locator('[data-role=filter]'),
      box = await filter.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.height).toBeGreaterThanOrEqual(24);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const look = await filter.evaluate((el) => {
      const c = getComputedStyle(el);
      return { border: parseFloat(c.borderTopWidth), color: c.color, bg: c.backgroundColor };
    });
    expect(look.border).toBeGreaterThan(0);
    expect(contrast(look.color, look.bg)).toBeGreaterThanOrEqual(4.5);
  }
});

test('one page with a BOM and two boards: own hash, ticks, focus, no duplicate ids', async ({ page }) => {
  const [w, t] = [D.boards.wiring, D.boards.tubing];
  await page.goto(url('all'));
  const wiring = boardOf(page, 'wiring'),
    tubing = boardOf(page, 'tubing'),
    bom = bomOf(page);
  await expect(page.locator('.ag-guide')).toHaveCount(3);
  await ready(wiring);
  await ready(tubing);
  const ids = await page.evaluate(() => [...document.querySelectorAll('.ag-guide [id]')].map((e) => e.id));
  expect(ids.length).toBe(new Set(ids).size);
  // each board keeps its own position in the hash
  await wiring.locator('[data-step="1"]').click();
  await tubing.locator('[data-step="2"]').click();
  await expect(wiring.locator('.ag-steps [data-step="1"]')).toHaveAttribute('aria-current', 'step');
  await expect(tubing.locator('.ag-steps [data-step="2"]')).toHaveAttribute('aria-current', 'step');
  expect(await page.evaluate(() => decodeURIComponent(location.hash))).toBe(
    `#wiring=${hashOf(w.steps[1], w.steps[1].connections[0])}&tubing=${hashOf(t.steps[2], t.steps[2].connections[0])}`,
  );
  await wiring.locator('[data-action=next-wire]').click();
  await expect(tubing.locator('.ag-steps [data-step="2"]')).toHaveAttribute('aria-current', 'step');
  await expect(wiring.locator('.ag-wire-row.selected .ag-wire-number')).toHaveText(w.steps[1].connections[1].no);
  expect(await page.evaluate(() => decodeURIComponent(location.hash))).toBe(
    `#wiring=${hashOf(w.steps[1], w.steps[1].connections[1])}&tubing=${hashOf(t.steps[2], t.steps[2].connections[0])}`,
  );
  // ticks of the three components do not overwrite each other
  await bom.locator('tbody input[type=checkbox]').first().check();
  await wiring.locator('.ag-verify input').check();
  await tubing.locator('.ag-verify input').check();
  await bom.locator('tbody input[type=checkbox]').nth(1).check();
  await expect(bom.locator('.ag-progress')).toHaveText(`2 / ${D.bom.items.length} checked`);
  await expect(wiring.locator('.ag-progress')).toHaveText(
    `1 / ${w.steps.flatMap((s) => s.connections).length} checked`,
  );
  await expect(tubing.locator('.ag-progress')).toHaveText(
    `1 / ${t.steps.flatMap((s) => s.connections).length} checked`,
  );
  await page.reload();
  await expect(bom.locator('.ag-progress')).toHaveText(`2 / ${D.bom.items.length} checked`);
  await expect(wiring.locator('.ag-progress')).toHaveText(
    `1 / ${w.steps.flatMap((s) => s.connections).length} checked`,
  );
  await expect(tubing.locator('.ag-progress')).toHaveText(
    `1 / ${t.steps.flatMap((s) => s.connections).length} checked`,
  );
  // focus stays in the component that was used
  await ready(wiring);
  await ready(tubing);
  await tubing.locator('[data-action=next-wire]').focus();
  await page.keyboard.press('Enter');
  await expect(tubing.locator('[data-action=next-wire]')).toBeFocused();
  // each component says where its progress is kept
  await expect(page.locator('.ag-status')).toHaveText(Array(3).fill('Progress saved in this browser.'));
});

// progress export, import and reset: the three components of the all page share one stored object
const progressOf = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), D.storage);
const importFile = (scope, content) =>
  scope.locator('[data-role=import-file]').setInputFiles({
    name: 'progress.json',
    mimeType: 'application/json',
    buffer: Buffer.from(typeof content === 'string' ? content : JSON.stringify(content)),
  });
const bomKey = (i) => `bom-${D.bom.items[i].id}:${D.bom.items[i].part}`;
// Reset progress asks first: clicks the button and accepts the dialog
const confirmed = async (button) => {
  button.page().once('dialog', (d) => d.accept());
  await button.click();
};

test('progress tools: nine buttons on the all page, three per component', async ({ page }) => {
  await page.goto(url('all'));
  for (const action of ['export-progress', 'import-progress', 'reset-progress'])
    await expect(page.locator(`[data-action=${action}]`)).toHaveCount(3);
  await expect(page.locator('.ag-status')).toHaveText(Array(3).fill('Progress saved in this browser.'));
});

test('progress export: downloads <storage>.json with formatVersion 1 and the saved object', async ({ page }) => {
  await page.goto(url('all'));
  await ready(boardOf(page, 'wiring'));
  await bomOf(page).locator('tbody input[type=checkbox]').first().check();
  await boardOf(page, 'wiring').locator('.ag-verify input').check();
  const download = page.waitForEvent('download');
  await boardOf(page, 'tubing').locator('[data-action=export-progress]').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`${D.storage}.json`);
  const { formatVersion, ...ticks } = JSON.parse(readFileSync(await file.path(), 'utf8'));
  expect(formatVersion).toBe(1);
  expect(ticks).toEqual(await progressOf(page));
  expect(Object.keys(ticks)).toHaveLength(2);
  expect(Object.values(ticks).every((v) => v === true)).toBe(true);
});

test('progress import: an export with formatVersion 1 is read, and only its ticks are stored', async ({ page }) => {
  await page.goto(url('bom'));
  await importFile(page, { formatVersion: 1, [bomKey(0)]: true, [bomKey(1)]: false });
  await expect(page.locator('.ag-message')).toContainText('Progress imported.');
  await expect(page.locator('.ag-progress')).toHaveText(`1 / ${D.bom.items.length} checked`);
  expect(await progressOf(page)).toEqual({ [bomKey(0)]: true, [bomKey(1)]: false });
});

test('progress import: a valid file replaces the progress of every component', async ({ page }) => {
  const w = D.boards.wiring,
    c = w.steps[0].connections[0];
  await page.goto(url('all'));
  await ready(boardOf(page, 'wiring'));
  await bomOf(page).locator('tbody input[type=checkbox]').nth(3).check();
  const imported = {
    [bomKey(0)]: true,
    [bomKey(1)]: true,
    [`${w.prefix}-${c.no}:${c.a}:${c.b}`]: true,
    [bomKey(2)]: false,
  };
  await importFile(boardOf(page, 'tubing'), imported);
  await expect(bomOf(page).locator('.ag-progress')).toHaveText(`2 / ${D.bom.items.length} checked`);
  await expect(boardOf(page, 'wiring').locator('.ag-progress')).toHaveText(
    `1 / ${w.steps.flatMap((s) => s.connections).length} checked`,
  );
  expect(await progressOf(page)).toEqual(imported);
  await page.reload();
  await expect(bomOf(page).locator('.ag-progress')).toHaveText(`2 / ${D.bom.items.length} checked`);
});

test('progress import: anything but an object of true and false is refused', async ({ page }) => {
  await page.goto(url('bom'));
  await bomOf(page).locator('tbody input[type=checkbox]').first().check();
  const before = await progressOf(page);
  for (const bad of [
    '{not json',
    '[true]',
    'null',
    '"x"',
    { a: 'yes' },
    { a: 1 },
    { a: null },
    { a: { b: true } },
    { formatVersion: 2, a: true },
    { formatVersion: '1', a: true },
  ]) {
    await importFile(page, bad);
    await expect(page.locator('.ag-message')).toHaveText('Not imported: the file is not a progress export.');
    expect(await progressOf(page)).toEqual(before);
    await expect(page.locator('.ag-progress')).toHaveText(`1 / ${D.bom.items.length} checked`);
  }
});

test('progress reset: asks first, Cancel keeps the progress, OK removes it everywhere', async ({ page }) => {
  await page.goto(url('all'));
  await ready(boardOf(page, 'wiring'));
  await bomOf(page).locator('tbody input[type=checkbox]').first().check();
  await boardOf(page, 'wiring').locator('.ag-verify input').check();
  const before = await progressOf(page),
    dialogs = [];
  page.once('dialog', (d) => {
    dialogs.push([d.type(), d.message()]);
    void d.dismiss();
  });
  await bomOf(page).locator('[data-action=reset-progress]').click();
  await expect.poll(() => dialogs).toEqual([['confirm', 'Reset the saved progress of this guide?']]);
  await expect(bomOf(page).locator('.ag-progress')).toHaveText(`1 / ${D.bom.items.length} checked`);
  await expect(bomOf(page).locator('.ag-message')).toHaveText('');
  expect(await progressOf(page)).toEqual(before);
  await confirmed(bomOf(page).locator('[data-action=reset-progress]'));
  await expect(bomOf(page).locator('.ag-progress')).toHaveText(`0 / ${D.bom.items.length} checked`);
  await expect(boardOf(page, 'wiring').locator('.ag-progress')).toHaveText(
    `0 / ${D.boards.wiring.steps.flatMap((s) => s.connections).length} checked`,
  );
  expect(await page.evaluate((key) => localStorage.getItem(key), D.storage)).toBeNull();
});

test('progress tools: a failed load of buildguide-progress.js is reported, and the next click loads it', async ({
  page,
}) => {
  await page.route('**/buildguide-progress.js', (r) => r.abort(), { times: 1 });
  await page.goto(url('bom'));
  await bomOf(page).locator('tbody input[type=checkbox]').first().check();
  await confirmed(bomOf(page).locator('[data-action=reset-progress]'));
  await expect(page.locator('.ag-message')).toHaveText('Progress tools did not load. Try again.');
  await expect(page.locator('.ag-progress')).toHaveText(`1 / ${D.bom.items.length} checked`);
  await confirmed(bomOf(page).locator('[data-action=reset-progress]'));
  await expect(page.locator('.ag-message')).toContainText('Progress reset.');
  await expect(page.locator('.ag-progress')).toHaveText(`0 / ${D.bom.items.length} checked`);
});

test('progress tools: a buildguide-progress.js that sets no function is reported, and the next click loads it again', async ({
  page,
}) => {
  await page.route('**/buildguide-progress.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }), {
    times: 1,
  });
  await page.goto(url('bom'));
  await bomOf(page).locator('tbody input[type=checkbox]').first().check();
  await confirmed(bomOf(page).locator('[data-action=reset-progress]'));
  await expect(page.locator('.ag-message')).toHaveText('Progress tools did not load. Try again.');
  await confirmed(bomOf(page).locator('[data-action=reset-progress]'));
  await expect(page.locator('.ag-message')).toContainText('Progress reset.');
  await expect(page.locator('.ag-progress')).toHaveText(`0 / ${D.bom.items.length} checked`);
});

// undo after reset and import: the status line offers it until the next tick or 10 s
const blockStorage = (page) =>
  page.addInitScript((key) => {
    const real = window.localStorage,
      no = () => {
        throw Error('blocked');
      };
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: (k) => (k === key ? no() : real.getItem(k)),
        setItem: (k, v) => (k === key ? no() : real.setItem(k, v)),
        removeItem: (k) => real.removeItem(k),
      },
    });
  }, D.storage);
const undoOf = (scope) => scope.locator('.ag-message [data-action=undo-progress]');

for (const how of ['reset', 'import'])
  for (const blocked of [false, true]) {
    test(`progress ${how}${blocked ? ' with storage blocked' : ''}: Undo brings back the previous ticks in every component`, async ({
      page,
    }) => {
      if (blocked) await blockStorage(page);
      await page.goto(url('all'));
      const bom = bomOf(page),
        wiring = boardOf(page, 'wiring'),
        tubing = boardOf(page, 'tubing');
      await ready(wiring);
      await ready(tubing);
      const wires = D.boards.wiring.steps.flatMap((s) => s.connections).length,
        parts = D.bom.items.length;
      await bom.locator('tbody input[type=checkbox]').nth(0).check();
      await bom.locator('tbody input[type=checkbox]').nth(1).check();
      await wiring.locator('.ag-verify input').check();
      if (how === 'reset') await confirmed(tubing.locator('[data-action=reset-progress]'));
      else await importFile(tubing, { [bomKey(5)]: true });
      // the status line carries the message and Undo; the other components offer nothing
      await expect(undoOf(tubing)).toBeVisible();
      await expect(tubing.locator('.ag-message')).toContainText(
        how === 'reset'
          ? blocked
            ? 'Reset for this visit'
            : 'Progress reset.'
          : blocked
            ? 'Imported, but'
            : 'Progress imported.',
      );
      await expect(page.locator('.ag-message [data-action=undo-progress]')).toHaveCount(1);
      await expect(tubing.locator('.ag-message')).toHaveAttribute('role', 'status');
      await expect(wiring.locator('.ag-progress')).toHaveText(`0 / ${wires} checked`);
      await undoOf(tubing).click();
      await expect(bom.locator('.ag-progress')).toHaveText(`2 / ${parts} checked`);
      await expect(wiring.locator('.ag-progress')).toHaveText(`1 / ${wires} checked`);
      await expect(page.locator('.ag-message [data-action=undo-progress]')).toHaveCount(0);
      await expect(tubing.locator('.ag-message')).toContainText(
        blocked ? 'Restored for this visit' : 'Progress restored.',
      );
      await expect(tubing.locator('[data-action=reset-progress]')).toBeFocused();
      // storage holds the restored object when it takes writes
      if (!blocked) expect(Object.keys(await progressOf(page))).toHaveLength(3);
      // a tick after the undo is kept: the restored object is the base
      await bom.locator('tbody input[type=checkbox]').nth(2).check();
      await expect(bom.locator('.ag-progress')).toHaveText(`3 / ${parts} checked`);
    });
  }

test('progress undo: the next tick or 10 seconds take the offer away', async ({ page }) => {
  await page.clock.install();
  await page.goto(url('bom'));
  const ticks = bomOf(page).locator('tbody input[type=checkbox]');
  await ticks.nth(0).check();
  await confirmed(bomOf(page).locator('[data-action=reset-progress]'));
  await expect(undoOf(page)).toBeVisible();
  await ticks.nth(1).check();
  await expect(undoOf(page)).toHaveCount(0);
  await confirmed(bomOf(page).locator('[data-action=reset-progress]'));
  await expect(undoOf(page)).toBeVisible();
  await page.clock.runFor(9000);
  await expect(undoOf(page)).toBeVisible();
  await page.clock.runFor(1500);
  await expect(undoOf(page)).toHaveCount(0);
  await expect(page.locator('.ag-progress')).toHaveText(`0 / ${D.bom.items.length} checked`);
});

test('progress undo: a tick in another component takes the offer away and is not lost', async ({ page }) => {
  await page.goto(url('all'));
  const bom = bomOf(page),
    tubing = boardOf(page, 'tubing');
  await ready(tubing);
  await bom.locator('tbody input[type=checkbox]').nth(0).check();
  await confirmed(tubing.locator('[data-action=reset-progress]'));
  await expect(undoOf(tubing)).toBeVisible();
  await bom.locator('tbody input[type=checkbox]').nth(1).check();
  await expect(page.locator('.ag-message [data-action=undo-progress]')).toHaveCount(0);
  await expect(tubing.locator('.ag-message')).toHaveText('');
  expect(Object.keys(await progressOf(page))).toEqual([bomKey(1)]);
});

test('progress undo: stays while the board view changes and goes when another tab changes the progress', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await page.goto(url('tubing'));
  await other.goto(url('bom'));
  const tubing = boardOf(page, 'tubing');
  await ready(tubing);
  await tubing.locator('.ag-verify input').check();
  await confirmed(tubing.locator('[data-action=reset-progress]'));
  await expect(undoOf(page)).toBeVisible();
  await tubing.locator('[data-step]').nth(1).click();
  await expect(undoOf(page)).toBeVisible();
  await bomOf(other).locator('tbody input[type=checkbox]').nth(3).check();
  await expect(undoOf(page)).toHaveCount(0);
});

test('progress import: a refused file leaves the offer to undo the earlier import', async ({ page }) => {
  await page.goto(url('bom'));
  await bomOf(page).locator('tbody input[type=checkbox]').nth(0).check();
  await importFile(page, { [bomKey(4)]: true });
  await importFile(page, '{not json');
  await expect(page.locator('.ag-message')).toContainText('Not imported: the file is not a progress export.');
  await undoOf(page).click();
  expect(Object.keys(await progressOf(page))).toEqual([bomKey(0)]);
});

for (const how of ['reset', 'import'])
  for (const blocked of [false, true]) {
    test(`progress ${how}${blocked ? ' with storage blocked' : ''}: a tick in another component does not bring the old ticks back`, async ({
      page,
    }) => {
      if (blocked) await blockStorage(page);
      await page.goto(url('all'));
      const bom = bomOf(page),
        wiring = boardOf(page, 'wiring'),
        tubing = boardOf(page, 'tubing');
      await ready(wiring);
      await ready(tubing);
      await bom.locator('tbody input[type=checkbox]').nth(0).check();
      await bom.locator('tbody input[type=checkbox]').nth(1).check();
      await wiring.locator('.ag-verify input').check();
      if (how === 'reset') await confirmed(tubing.locator('[data-action=reset-progress]'));
      else await importFile(tubing, { [bomKey(5)]: true });
      const left = how === 'reset' ? 0 : 1;
      await expect(bom.locator('.ag-progress')).toHaveText(`${left} / ${D.bom.items.length} checked`);
      await expect(wiring.locator('.ag-progress')).toHaveText(
        `0 / ${D.boards.wiring.steps.flatMap((s) => s.connections).length} checked`,
      );
      // a tick in a second component writes its own copy: it must not bring back what was reset or replaced
      await tubing.locator('.ag-verify input').check();
      await expect(tubing.locator('.ag-progress')).toHaveText(
        `1 / ${D.boards.tubing.steps.flatMap((s) => s.connections).length} checked`,
      );
      await expect(bom.locator('.ag-progress')).toHaveText(`${left} / ${D.bom.items.length} checked`);
      await expect(wiring.locator('.ag-progress')).toHaveText(
        `0 / ${D.boards.wiring.steps.flatMap((s) => s.connections).length} checked`,
      );
      await wiring.locator('.ag-verify input').check();
      await expect(bom.locator('.ag-progress')).toHaveText(`${left} / ${D.bom.items.length} checked`);
      if (!blocked) expect(Object.keys(await progressOf(page))).toHaveLength(left + 2);
    });
  }

test('progress: a tick or a reset in another tab shows up here and is not written back over', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await page.goto(url('bom'));
  await other.goto(url('bom'));
  const ticks = (scope) => scope.locator('tbody input[type=checkbox]');
  const counted = (n) => `${n} / ${D.bom.items.length} checked`;
  await ticks(other.locator('body')).nth(0).check();
  await expect(page.locator('.ag-progress')).toHaveText(counted(1));
  await ticks(page.locator('body')).nth(1).check();
  await expect(other.locator('.ag-progress')).toHaveText(counted(2));
  expect(Object.keys(await progressOf(page))).toEqual([bomKey(0), bomKey(1)]);
  await confirmed(other.locator('[data-action=reset-progress]'));
  await expect(page.locator('.ag-progress')).toHaveText(counted(0));
  await ticks(page.locator('body')).nth(2).check();
  expect(Object.keys(await progressOf(page))).toEqual([bomKey(2)]);
});

test('progress: a storage event of sessionStorage does not re-render, one of localStorage does', async ({ page }) => {
  await page.goto(url('bom'));
  const counted = (n) => `${n} / ${D.bom.items.length} checked`;
  await expect(page.locator('.ag-progress')).toHaveText(counted(0));
  // a write in the same tab fires no event: only the events below make the component read it
  await page.evaluate(
    ([key, tick]) => localStorage.setItem(key, JSON.stringify({ [tick]: true })),
    [D.storage, bomKey(0)],
  );
  await page.evaluate(
    (key) => dispatchEvent(new StorageEvent('storage', { key, storageArea: sessionStorage })),
    D.storage,
  );
  await page.waitForTimeout(200);
  await expect(page.locator('.ag-progress')).toHaveText(counted(0));
  await page.evaluate(
    (key) => dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage })),
    D.storage,
  );
  await expect(page.locator('.ag-progress')).toHaveText(counted(1));
});

test('print: the BOM has a Print button that calls window.print', async ({ page }) => {
  await page.goto(url('bom'));
  await page.evaluate(() => {
    window.print = () => {
      window.__printed = (window.__printed || 0) + 1;
    };
  });
  await page.locator('[data-action=print]').click();
  expect(await page.evaluate(() => window.__printed)).toBe(1);
  await expect(page.locator('.ag-bom-actions [data-action=print]')).toHaveText('Print');
});

test('phones: no sideways scrolling, the next action stays on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['', 'bom/', 'steps/', 'wiring/', 'tubing/', 'all/']) {
    await page.goto(BASE + path);
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  }
  for (const [key] of boards) {
    await page.goto(url(key));
    await ready(page);
    await page.waitForFunction(() => {
      const r = document.querySelector('.ag-wire-navigation').getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight;
    });
  }
  // a board behind a tab of the combined guide (a guide inside the guide): its navigation follows the page as it scrolls
  await page.goto(url('guide'));
  for (const [, b] of boards) {
    await tabOf(page, b.title).click();
    await ready(panelOf(page));
    await page.evaluate(() => scrollTo(0, 300));
    await page.waitForFunction(() => {
      const r = document.querySelector('.ag-wire-navigation').getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight;
    });
  }
});

// a host token set before the component mounts: .ag-guide.ag-guide outranks the stylesheet wherever it sits in the page
const withTokens = (page, rule) =>
  page.addInitScript(
    (r) =>
      document.addEventListener('DOMContentLoaded', () =>
        document.head.insertAdjacentHTML('beforeend', `<style>.ag-guide.ag-guide{${r}}</style>`),
      ),
    rule,
  );

test('tick boxes are at least 24 x 24 px at 390 px, without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const key of ['bom', 'steps', ...Object.keys(D.boards)]) {
    await page.goto(url(key));
    if (D.boards[key]) await ready(page);
    await page.locator('.ag-guide input[type=checkbox]').first().waitFor();
    const sizes = await page.locator('.ag-guide input[type=checkbox]').evaluateAll((boxes) =>
      boxes.map((b) => {
        const r = b.getBoundingClientRect();
        return [r.width, r.height];
      }),
    );
    expect(sizes.length, key).toBeGreaterThan(0);
    for (const [width, height] of sizes) {
      expect(width, key).toBeGreaterThanOrEqual(24);
      expect(height, key).toBeGreaterThanOrEqual(24);
    }
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth), key).toBe(true);
  }
});

test.describe('a touch screen (coarse pointer)', () => {
  test.use({ hasTouch: true });
  test('every control is a 44 px target, the form fields take 16 px text, without sideways scrolling', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const key of ['bom', 'steps', 'assembly', 'guide', ...Object.keys(D.boards)]) {
      await page.goto(url(key));
      if (D.boards[key]) await ready(page);
      await page.locator('.ag-guide .ag-progress-tools button').first().waitFor();
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), key).toBe(true);
      const small = await page
        .locator('.ag-guide')
        .first()
        .evaluate((root) =>
          [...root.querySelectorAll('button, select, input[type=search], .ag-source-link')]
            .filter((e) => e.checkVisibility())
            .map((e) => [e.outerHTML.slice(0, 80), e.getBoundingClientRect()])
            .filter(([, r]) => r.width < 44 || r.height < 44)
            .map(([html, r]) => `${html}: ${r.width} x ${r.height}`),
        );
      expect(small, key).toEqual([]);
      const fonts = await page
        .locator('.ag-guide select, .ag-guide input[type=search]')
        .evaluateAll((fields) => fields.map((f) => getComputedStyle(f).fontSize));
      expect(
        fonts.filter((size) => size !== '16px'),
        key,
      ).toEqual([]);
      expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth), key).toBe(true);
    }
  });
});

test('--ag-font sets the font of the text, the controls and the drawing', async ({ page }) => {
  await withTokens(page, '--ag-font:Georgia,serif');
  await page.goto(url('wiring'));
  await ready(page);
  const families = await page.evaluate(() =>
    ['.ag-guide', '.ag-steps button', '.ag-board-toolbar select', '.ag-guide .joint-paper text'].map(
      (sel) => getComputedStyle(document.querySelector(sel)).fontFamily,
    ),
  );
  for (const family of families) expect(family).toContain('Georgia');
});

test('--ag-text-small is the smallest text: 11 px by default, no HTML or drawn text below it', async ({ page }) => {
  expect(css).not.toContain('.ag-part-cell small');
  for (const [width, token] of [
    [1280, 11],
    [390, 11],
    [390, 12],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    if (token !== 11) await withTokens(page, `--ag-text-small:${token}px`);
    const smallest = async (key) => {
      await page.goto(url(key));
      if (D.boards[key]) await ready(page);
      await page.locator('.ag-guide .ag-status').first().waitFor();
      return page.evaluate(() =>
        Math.min(
          ...[...document.querySelectorAll('.ag-guide *')]
            .filter((el) =>
              el.closest('svg') ? false : [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()),
            )
            .map((el) => Number.parseFloat(getComputedStyle(el).fontSize)),
        ),
      );
    };
    for (const key of ['bom', 'steps', ...Object.keys(D.boards)])
      expect(await smallest(key), `${key} at ${width} px, token ${token}`).toBeGreaterThanOrEqual(token);
    if (width === 390)
      for (const key of Object.keys(D.boards)) {
        await page.goto(url(key));
        await ready(page);
        expect(Math.min(...(await labelSizes(page))), key).toBeGreaterThanOrEqual(token - 0.01);
      }
  }
});

// the font size of every drawn text as the reader sees it: font size x drawing scale
const labelSizes = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.ag-board-canvas svg text')]
      .filter((t) => t.textContent.trim())
      .map((t) => Number.parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a),
  );

for (const [key] of boards) {
  test(`${key}: phones keep every label at 11 px, Fit shows the whole board`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url(key));
    await ready(page);
    expect(Math.min(...(await labelSizes(page)))).toBeGreaterThanOrEqual(11 - 0.01);
    const canvas = page.locator('.ag-board-canvas'),
      paper = canvas.locator('.joint-paper');
    expect((await paper.boundingBox()).width).toBeGreaterThan((await canvas.boundingBox()).width);
    // the selected connection is in view, not the empty corner of the drawing
    const selected = await page.locator('[data-connection] [joint-selector=line]').first().boundingBox(),
      view = await canvas.boundingBox();
    expect(selected.x + selected.width).toBeGreaterThan(view.x);
    expect(selected.x).toBeLessThan(view.x + view.width);
    // zoom works from the phone size: + enlarges it, - and + again return to it
    const width = async () => Math.round((await paper.boundingBox()).width);
    const start = await width();
    await page.locator('[data-action=zoom-in]').click();
    const larger = await width();
    expect(larger).toBeGreaterThan(start);
    await page.locator('[data-action=zoom-out]').click();
    expect(await width()).toBe(start);
    await page.locator('[data-action=zoom-out]').click();
    expect(await width()).toBeLessThan(start);
    await page.locator('[data-action=zoom-fit]').click();
    expect((await paper.boundingBox()).width).toBeLessThanOrEqual((await canvas.boundingBox()).width + 1);
    await page.locator('[data-action=zoom-in]').click();
    expect((await paper.boundingBox()).width).toBeGreaterThan((await canvas.boundingBox()).width);
  });

  test(`${key}: the board ratio is on the component`, async ({ page }) => {
    await page.goto(url(key));
    await ready(page);
    const [w, h] = D.boards[key].size;
    expect(
      await boardOf(page, key).evaluate((el) => getComputedStyle(el).getPropertyValue('--ag-board-ratio').trim()),
    ).toBe(`${w} / ${h}`);
    // the documented use: a host sets the canvas height from the ratio
    await page.addStyleTag({ content: '.ag-guide .ag-board-canvas{height:auto;aspect-ratio:var(--ag-board-ratio)}' });
    const canvas = await page.locator('.ag-board-canvas').boundingBox();
    expect(canvas.height).toBeCloseTo((canvas.width * h) / w, 0);
  });

  test(`${key}: fullscreen on a phone gives the board half the screen`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url(key));
    await ready(page);
    await page.locator('[data-action=fullscreen]').click();
    await expect(page.locator('.ag-guide')).toHaveClass(/ag-expanded/);
    await ready(page);
    const canvas = await page.locator('.ag-board-canvas').boundingBox();
    expect(canvas.height).toBeGreaterThanOrEqual(844 / 2);
    // the way out stays on screen
    const exit = await page.locator('[data-action=fullscreen]').boundingBox();
    expect(exit.y + exit.height).toBeLessThanOrEqual(844);
  });
}

test('a board mounted in a hidden box keeps its scale and takes its size when shown', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await inlinePage(
    page,
    'hidden/',
    D,
    '<div id="box" style="display:none"><div data-buildguide="board" data-board="wiring"></div></div>',
  );
  await page.goto(BASE + 'hidden/');
  await ready(page);
  // no size to fit to: the drawing keeps its own scale instead of collapsing to a point or turning to NaN
  expect(
    await page.locator('.joint-layers').evaluate((g) => new DOMMatrix(g.getAttribute('transform') ?? '').a),
  ).toBeGreaterThan(0.01);
  await page.evaluate(() => {
    document.getElementById('box').style.display = '';
  });
  await expect.poll(async () => Math.min(...(await labelSizes(page)))).toBeGreaterThanOrEqual(10 - 0.01);
});

test('storage blocked: ticks last for the visit, each component says so', async ({ page }) => {
  // the guide's key is blocked; a host's own use of localStorage (Material's palette) keeps working
  await page.addInitScript((key) => {
    const real = window.localStorage,
      blocked = () => {
        throw Error('blocked');
      };
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: (k) => (k === key ? blocked() : real.getItem(k)),
        setItem: (k, v) => (k === key ? blocked() : real.setItem(k, v)),
        removeItem: (k) => real.removeItem(k),
      },
    });
  }, D.storage);
  await page.goto(url('wiring'));
  await expect(page.locator('.ag-status')).toHaveText('Storage unavailable: progress is not saved.');
  await page.locator('.ag-verify input').check();
  await expect(page.locator('.ag-verify input')).toBeChecked();
  // a second tick keeps the first one in memory
  await page.locator('[data-action=next-wire]').click();
  await page.locator('.ag-verify input').check();
  await expect(page.locator('.ag-progress')).toHaveText(
    `2 / ${D.boards.wiring.steps.flatMap((s) => s.connections).length} checked`,
  );
  await page.locator('[data-action=prev-wire]').click();
  await expect(page.locator('.ag-verify input')).toBeChecked();
});

// a page that mounts the given data inline, as a third-party site would
const inlinePage = (page, path, data, components) =>
  page.route(BASE + path, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${CORE}buildguide.css">${components}
   <script type="application/json" id="guide-data" data-assets="../assets/">${typeof data === 'string' ? data : JSON.stringify(data).replace(/</g, '\\u003c')}</script><script src="${CORE}buildguide.js" defer></script>`,
    }),
  );

test('inline data in #guide-data works like data-src', async ({ page }) => {
  await inlinePage(page, 'inline/', D, '<div data-buildguide="bom"></div>');
  await page.goto(BASE + 'inline/');
  await expect(page.locator('tbody tr:not(.ag-group)')).toHaveCount(D.bom.items.length);
});

test('data of another format version is refused whole, data without one is read as format 1', async ({ page }) => {
  await inlinePage(page, 'newer/', { ...D, formatVersion: 2 }, '<div data-buildguide="bom"></div>');
  await page.goto(BASE + 'newer/');
  await expect(page.locator('[data-buildguide]')).toHaveText('Guide data unavailable.');
  const texts = await page.evaluate(
    (data) =>
      [2, null, '1'].map((formatVersion) => {
        const el = document.createElement('div');
        document.body.append(el);
        window.BuildGuide.mount(el, { ...data, formatVersion }, { view: 'bom' });
        return el.textContent;
      }),
    D,
  );
  expect(texts).toEqual(Array(3).fill('Guide data unavailable.'));
  const unversioned = structuredClone(D);
  delete unversioned.formatVersion;
  await inlinePage(page, 'unversioned/', unversioned, '<div data-buildguide="bom"></div>');
  await page.goto(BASE + 'unversioned/');
  await expect(page.locator('tbody tr:not(.ag-group)')).toHaveCount(D.bom.items.length);
});

test('BOM images are decorative by default: empty alt, the part name sits in the same cell and names the zoom button', async ({
  page,
}) => {
  const data = structuredClone(D);
  data.bom.items[0].image = 'part.gif';
  await page.route(`${BASE}assets/part.gif`, (r) =>
    r.fulfill({
      contentType: 'image/gif',
      body: Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64'),
    }),
  );
  await inlinePage(page, 'bom-image/', data, '<div data-buildguide="bom"></div>');
  await page.goto(BASE + 'bom-image/');
  const cell = page.locator('.ag-part-cell').filter({ has: page.locator('img') });
  await expect(cell).toHaveCount(1);
  await expect(cell.locator('img')).toHaveAttribute('alt', '');
  await expect(cell).toContainText(data.bom.items[0].part);
  await expect(cell.getByRole('button', { name: `Enlarge image: ${data.bom.items[0].part}` })).toBeVisible();
});

test('BOM image zoom: a dialog with the image and its imageAlt, Escape and Close return the focus, the tick stays', async ({
  page,
}) => {
  const data = structuredClone(D),
    item = data.bom.items[0],
    alt = 'Top view: the screw terminals sit on the left edge';
  Object.assign(item, { image: 'part.gif', imageAlt: alt });
  await page.route(`${BASE}assets/part.gif`, (r) =>
    r.fulfill({
      contentType: 'image/gif',
      body: Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64'),
    }),
  );
  await inlinePage(page, 'bom-zoom/', data, '<div data-buildguide="bom"></div>');
  await page.goto(BASE + 'bom-zoom/');
  const opener = page.getByRole('button', { name: `Enlarge image: ${alt}` }),
    dialog = page.getByRole('dialog', { name: item.part });
  await expect(opener.locator('img')).toHaveAttribute('alt', alt);
  await opener.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('img', { name: alt })).toBeVisible();
  await expect(dialog.locator('figcaption')).toHaveText(alt);
  // the click opened the dialog and did not tick the row
  await expect(page.getByRole('checkbox', { name: item.part, exact: true })).not.toBeChecked();
  const { violations } = await new AxeBuilder({ page }).include('.ag-zoom-dialog').analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  // a render of the component meanwhile (a tick in another component of the page) keeps the dialog; Close returns the focus to the new button
  await page.evaluate(() => document.querySelector('.ag-guide [data-check]').click());
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(await page.evaluate(() => document.querySelectorAll('dialog').length)).toBe(0);
});

test('BOM image zoom: the dialog takes the tokens and scheme of the component, one dialog per activation, the filter takes the focus when the row is gone', async ({
  page,
}) => {
  const data = structuredClone(D),
    item = data.bom.items[0];
  item.image = 'part.gif';
  await page.route(`${BASE}assets/part.gif`, (r) =>
    r.fulfill({
      contentType: 'image/gif',
      body: Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64'),
    }),
  );
  // a slow first load: two clicks before it arrives open one dialog
  await page.route(
    '**/buildguide-zoom.js',
    async (r) => {
      await new Promise((done) => setTimeout(done, 300));
      await r.continue();
    },
    { times: 1 },
  );
  await inlinePage(
    page,
    'bom-zoom-look/',
    data,
    '<div data-ag-scheme="dark"><div data-buildguide="bom" style="--ag-page: rgb(1, 2, 3)"></div></div>',
  );
  await page.goto(BASE + 'bom-zoom-look/');
  const opener = page.locator('.ag-zoom');
  await opener.click();
  await opener.click({ force: true });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => document.querySelectorAll('dialog').length)).toBe(1);
  expect(await dialog.evaluate((d) => [getComputedStyle(d).backgroundColor, getComputedStyle(d).colorScheme])).toEqual([
    'rgb(1, 2, 3)',
    'dark',
  ]);
  // a render meanwhile hides the row (filter Missing, the item ticked): Close puts the focus on the filter
  await page.evaluate(() => {
    const f = document.querySelector('[data-role=filter]');
    f.value = 'Missing';
    f.dispatchEvent(new Event('change'));
    document.querySelector('.ag-guide [data-check]').click();
  });
  await expect(page.locator('.ag-zoom')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-role=filter]')).toBeFocused();
});

test('BOM image zoom: each image opens its own item by id, and a row hidden while the file loads opens nothing', async ({
  page,
}) => {
  const data = structuredClone(D),
    [a, b] = data.bom.items;
  // the two progress keys are the same (bom-cap:usb:adapter), the ids differ
  Object.assign(a, { id: 'cap:usb', part: 'adapter', image: 'part.gif' });
  Object.assign(b, { id: 'cap', part: 'usb:adapter', image: 'part.gif', imageAlt: 'the second item' });
  await page.route(`${BASE}assets/part.gif`, (r) =>
    r.fulfill({
      contentType: 'image/gif',
      body: Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64'),
    }),
  );
  await page.route(
    '**/buildguide-zoom.js',
    async (r) => {
      await new Promise((done) => setTimeout(done, 300));
      await r.continue();
    },
    { times: 1 },
  );
  await inlinePage(page, 'bom-zoom-ids/', data, '<div data-buildguide="bom"></div>');
  await page.goto(BASE + 'bom-zoom-ids/');
  // the first activation: the search hides the row before the file arrives
  await page.locator('.ag-zoom').first().click();
  await page.locator('[data-role=search]').fill('nothing matches this');
  await page.waitForTimeout(500);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('[data-role=search]').fill('');
  await page.getByRole('button', { name: 'Enlarge image: the second item' }).click();
  await expect(page.getByRole('dialog', { name: 'usb:adapter' })).toBeVisible();
  await expect(page.getByRole('dialog').locator('figcaption')).toHaveText('the second item');
});

test('BOM image zoom: a failed load of buildguide-zoom.js is reported, and the next click loads it', async ({
  page,
}) => {
  const data = structuredClone(D);
  data.bom.items[0].image = 'part.gif';
  await page.route(`${BASE}assets/part.gif`, (r) =>
    r.fulfill({
      contentType: 'image/gif',
      body: Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64'),
    }),
  );
  await page.route('**/buildguide-zoom.js', (r) => r.abort(), { times: 1 });
  await inlinePage(page, 'bom-zoom-fail/', data, '<div data-buildguide="bom"></div>');
  await page.goto(BASE + 'bom-zoom-fail/');
  await page.locator('.ag-zoom').click();
  await expect(page.locator('.ag-message')).toContainText('Image zoom did not load. Try again.');
  await expect(page.locator('.ag-zoom')).toBeFocused();
  await page.locator('.ag-zoom').click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

// the small examples of the docs, one component each: they mount and show what the docs say
const minimal = (name) => JSON.parse(readFileSync(new URL(`../example/minimal/${name}.json`, import.meta.url)));
test('minimal examples: a BOM, steps, a wiring board and a tubing board each mount from their own small guide', async ({
  page,
}) => {
  const bom = minimal('bom'),
    steps = minimal('steps'),
    wiring = minimal('wiring'),
    tubing = minimal('tubing');
  await inlinePage(page, 'minimal-steps/', steps, '<div data-buildguide="steps"></div>');
  await page.goto(BASE + 'minimal-steps/');
  await expect(page.locator('.ag-step-item')).toHaveCount(steps.steps.items.length);
  await inlinePage(page, 'minimal-bom/', bom, '<div data-buildguide="bom"></div>');
  await page.goto(BASE + 'minimal-bom/');
  await expect(page.locator('tbody tr:not(.ag-group)')).toHaveCount(bom.bom.items.length);
  for (const [name, data] of [
    ['wiring', wiring],
    ['tubing', tubing],
  ]) {
    await inlinePage(page, `minimal-${name}/`, data, `<div data-buildguide="board" data-board="${name}"></div>`);
    await page.goto(`${BASE}minimal-${name}/`);
    await ready(page);
    const all = data.boards[name].steps.flatMap((s) => s.connections);
    await expect(page.locator('.ag-wire-row')).toHaveCount(all.length);
    await expect(page.locator('.ag-steps [data-step]')).toHaveCount(data.boards[name].steps.length);
  }
});

test('untrusted data: script URLs become #, ids with spaces and slashes reach their step, CSV formulas stay text', async ({
  page,
}) => {
  const d = structuredClone(D),
    w = d.boards.wiring;
  d.bom.items[0].link = 'javascript:window.hit=1';
  d.bom.items[0].image = 'javascript:window.hit=1';
  d.bom.items[0].part = '=1+1';
  w.steps[1].id = 'Schritt ü/2';
  await inlinePage(
    page,
    'odd/',
    d,
    '<div data-buildguide="bom"></div><div data-buildguide="board" data-board="wiring"></div>',
  );
  const s = w.steps[1],
    c = s.connections[1];
  await page.goto(`${BASE}odd/#${at('wiring', s, c)}`);
  await ready(page);
  await expect(page.locator('tbody a').first()).toHaveAttribute('href', '#');
  expect(await page.evaluate(() => window.hit)).toBeUndefined();
  const download = page.waitForEvent('download');
  await bomOf(page).locator('[data-action=export]').click();
  expect(readFileSync(await (await download).path(), 'utf8').split('\r\n')[1]).toContain(`"'=1+1"`);
  await expect(page.locator('.ag-wire-row.selected .ag-wire-number')).toHaveText(c.no);
});

// a board prints every connection grouped by step and exports them as CSV (buildguide-export.js)
const connectionCells = (b, c, done = 'No') => [
  c.no,
  label(b, c, 'a'),
  label(b, c, 'b'),
  c.color ?? '',
  c.cable ?? '',
  c.size ?? '',
  done,
];
for (const [key, b] of boards) {
  const all = b.steps.flatMap((s) => s.connections);
  test(`${key}: print shows every connection grouped by step, the screen does not`, async ({ page }) => {
    await page.goto(url(key));
    await ready(page);
    const rows = page.locator('.ag-print-list tbody tr:not(.ag-group)');
    await expect(rows).toHaveCount(all.length);
    await expect(rows.first()).toBeHidden();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.ag-wire-list')).toBeHidden();
    await expect(page.locator('.ag-print-list .ag-group th')).toHaveText(b.steps.map((s) => s.title));
    for (const r of await rows.all()) await expect(r).toBeVisible();
    await expect(rows.first().locator('td')).toHaveText(connectionCells(b, all[0]));
    // a wide component prints the table across both columns of its grid, not in the side column
    await page.setViewportSize({ width: 1400, height: 900 });
    const [list, work] = await Promise.all(
      ['.ag-print-list', '.ag-work'].map((s) => page.locator(s).evaluate((e) => e.getBoundingClientRect().width)),
    );
    expect(list).toBeGreaterThan(work - 2);
  });
  test(`${key}: Export CSV writes every connection with its tick`, async ({ page }) => {
    await page.goto(url(key));
    await ready(page);
    const csvOf = async () => {
      const download = page.waitForEvent('download');
      await page.locator('[data-action=export]').click();
      const file = await download;
      expect(file.suggestedFilename()).toBe(`${key}.csv`);
      return readFileSync(await file.path(), 'utf8')
        .replace(/^\ufeff/, '')
        .split('\r\n');
    };
    let csv = await csvOf();
    expect(csv[0]).toBe('"No","From","To","Color","Cable","Size","Done"');
    expect(csv.length).toBe(all.length + 1);
    expect(csv[1]).toBe(
      connectionCells(b, all[0])
        .map((v) => `"${v}"`)
        .join(','),
    );
    await page.locator('.ag-wire-row [data-check]').first().check();
    csv = await csvOf();
    expect(csv.filter((r) => r.endsWith(',"Yes"')).length).toBe(1);
    // the print list follows the tick
    await expect(page.locator('.ag-print-list td:last-child', { hasText: 'Yes' })).toHaveCount(1);
  });
}

test('untrusted data: connection CSV cells that start with a formula character stay text', async ({ page }) => {
  const d = structuredClone(D),
    c = d.boards.wiring.steps[0].connections[0];
  Object.assign(c, { la: '=1+1', lb: '+2', cable: '-3', size: '@4' });
  await inlinePage(page, 'odd-csv/', d, '<div data-buildguide="board" data-board="wiring"></div>');
  await page.goto(`${BASE}odd-csv/`);
  await ready(page);
  const download = page.waitForEvent('download');
  await page.locator('[data-action=export]').click();
  const row = readFileSync(await (await download).path(), 'utf8').split('\r\n')[1];
  expect(row).toContain(`"'=1+1","'+2"`);
  expect(row).toContain(`"'-3","'@4"`);
});

test('export: a failed load of buildguide-export.js is reported on Export CSV, and the next click loads it', async ({
  page,
}) => {
  await page.route('**/buildguide-export.js', (r) => r.abort(), { times: 1 });
  await page.goto(url('bom'));
  await page.locator('[data-action=export]').click();
  await expect(page.locator('.ag-message')).toContainText('Export did not load. Try again.');
  const download = page.waitForEvent('download');
  await page.locator('[data-action=export]').click();
  expect((await download).suggestedFilename()).toBe(D.bom.export || 'bom.csv');
});

test('a foreign hash fragment keeps the boards where they are and stays in the hash', async ({ page }) => {
  const t = D.boards.tubing;
  await inlinePage(
    page,
    'anchors/',
    D,
    '<h2 id="top">Top</h2><div data-buildguide="board" data-board="wiring"></div><div data-buildguide="board" data-board="tubing"></div>',
  );
  await page.goto(BASE + 'anchors/#top');
  const wiring = boardOf(page, 'wiring'),
    tubing = boardOf(page, 'tubing');
  await ready(wiring);
  await ready(tubing);
  await wiring.locator('[data-step="1"]').click();
  await expect(wiring.locator('.ag-steps [data-step="1"]')).toHaveAttribute('aria-current', 'step');
  await setHash(page, 'top');
  await expect(wiring.locator('.ag-steps [data-step="1"]')).toHaveAttribute('aria-current', 'step');
  await tubing.locator('[data-step="2"]').click();
  await expect(tubing.locator('.ag-steps [data-step="2"]')).toHaveAttribute('aria-current', 'step');
  // the anchor click replaced the hash: the wiring pair is gone from the URL, the board keeps its step, the anchor stays
  expect(await page.evaluate(() => decodeURIComponent(location.hash))).toBe(
    `#top&tubing=${hashOf(t.steps[2], t.steps[2].connections[0])}`,
  );
  await expect(wiring.locator('.ag-steps [data-step="1"]')).toHaveAttribute('aria-current', 'step');
});

test('the anchor stays in view when a board pair follows it', async ({ page }) => {
  const w = D.boards.wiring,
    s = w.steps[1],
    c = s.connections[1];
  await inlinePage(
    page,
    'scrolled/',
    D,
    `<div style="height:3000px"></div><h2 id="top">Top</h2><div data-buildguide="board" data-board="wiring"></div>`,
  );
  await page.goto(`${BASE}scrolled/#top&${at('wiring', s, c)}`);
  await ready(page);
  await expect(page.locator('#top')).toBeInViewport();
  await expect(page.locator('.ag-wire-row.selected .ag-wire-number')).toHaveText(c.no);
});

test('the anchor below a guide is in view once its tabs are drawn, also when the tabs file is slow', async ({
  page,
}) => {
  await page.route('**/buildguide-tabs.js', async (r) => {
    await new Promise((done) => setTimeout(done, 300));
    await r.continue();
  });
  // without scroll anchoring, which would keep the heading in view even when the scroll came too early
  await inlinePage(
    page,
    'below-guide/',
    D,
    '<style>*{overflow-anchor:none}</style><div data-buildguide="guide"></div><h2 id="below">Below</h2><div style="height:3000px"></div>',
  );
  await page.goto(`${BASE}below-guide/#below&guide=wiring`);
  await ready(panelOf(page));
  await expect(page.locator('#below')).toBeInViewport();
});

test('a name-only fragment equal to a board key is an anchor, not a position', async ({ page }) => {
  await inlinePage(
    page,
    'same/',
    D,
    '<h2 id="wiring">Wiring</h2><div data-buildguide="board" data-board="wiring"></div>',
  );
  await page.goto(BASE + 'same/');
  const wiring = boardOf(page, 'wiring');
  await ready(wiring);
  await wiring.locator('[data-step="1"]').click();
  await expect(wiring.locator('.ag-steps [data-step="1"]')).toHaveAttribute('aria-current', 'step');
  await setHash(page, 'wiring');
  await expect(wiring.locator('.ag-steps [data-step="1"]')).toHaveAttribute('aria-current', 'step');
});

test('history navigation without a hashchange moves the board', async ({ page }) => {
  const w = D.boards.wiring,
    s = w.steps[1],
    c = s.connections[1];
  await page.goto(url('wiring'));
  await ready(page);
  await page.evaluate(
    (h) => {
      history.pushState(null, '', h);
      dispatchEvent(new PopStateEvent('popstate'));
    },
    `#${at('wiring', s, c)}`,
  );
  await expect(page.locator('.ag-wire-row.selected .ag-wire-number')).toHaveText(c.no);
});

test('a board without title still renders, named by its key', async ({ page }) => {
  const d = structuredClone(D);
  delete d.boards.wiring.title;
  delete d.boards.wiring.label;
  await inlinePage(page, 'untitled/', d, '<div data-buildguide="board" data-board="wiring"></div>');
  await page.goto(BASE + 'untitled/');
  await ready(page);
  await expect(page.locator('nav.ag-steps')).toHaveAttribute('aria-label', 'wiring steps');
  await expect(page.locator('.ag-board-canvas')).toHaveAttribute('aria-label', /^wiring\. /);
});

test('a component without any data source says so', async ({ page }) => {
  await page.route(BASE + 'nodata/', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta charset="utf-8"><div data-buildguide="bom"></div><script src="${CORE}buildguide.js" defer></script>`,
    }),
  );
  await page.goto(BASE + 'nodata/');
  await expect(page.locator('[data-buildguide]')).toHaveText('Guide data unavailable.');
});

test('a pending all-done announcement does not reach a later mount on the same element', async ({ page }) => {
  await inlinePage(page, 'pending/', D, '');
  await page.goto(BASE + 'pending/');
  await page.waitForFunction(() => window.BuildGuide);
  const text = await page.evaluate(async (data) => {
    const keys = data.bom.items.map((i) => `bom-${i.id}:${i.part}`);
    localStorage.setItem(data.storage, JSON.stringify(Object.fromEntries(keys.slice(0, -1).map((k) => [k, true]))));
    const el = document.createElement('div');
    document.body.append(el);
    const stop = window.BuildGuide.mount(el, data, { view: 'bom' });
    el.querySelector(`[data-check="${CSS.escape(keys.at(-1))}"]`).click();
    stop();
    window.BuildGuide.mount(el, data, { view: 'bom' });
    await new Promise((r) => setTimeout(r, 200));
    return el.querySelector('.ag-message').textContent;
  }, D);
  expect(text).toBe('');
});

test('a stale or repeated unmount leaves the current mount alone', async ({ page }) => {
  await inlinePage(page, 'stale/', D, '');
  await page.goto(BASE + 'stale/');
  await page.waitForFunction(() => window.BuildGuide);
  const alive = await page.evaluate((data) => {
    const el = document.createElement('div');
    document.body.append(el);
    const first = window.BuildGuide.mount(el, data, { view: 'bom' }),
      second = window.BuildGuide.mount(el, data, { view: 'bom' });
    first();
    const afterStale = el.classList.contains('ag-guide');
    second();
    second();
    return [afterStale, el.classList.contains('ag-guide'), el.childElementCount];
  }, D);
  expect(alive).toEqual([true, false, 0]);
});

test('invalid inline data and unknown components say so', async ({ page }) => {
  await inlinePage(page, 'broken/', '{not json', '<div data-buildguide="bom"></div>');
  await page.goto(BASE + 'broken/');
  await expect(page.locator('[data-buildguide]')).toHaveText('Guide data unavailable.');
  await inlinePage(
    page,
    'unknown/',
    D,
    '<div data-buildguide="board" data-board="nowhere"></div><div data-buildguide="intro"></div><div data-buildguide="board" data-board="constructor"></div><div data-buildguide="board" data-board="__proto__"></div>',
  );
  await page.goto(BASE + 'unknown/');
  await expect(page.locator('[data-buildguide]')).toHaveText([
    'Unknown guide component: board nowhere.',
    'Unknown guide component: intro.',
    'Unknown guide component: board constructor.',
    'Unknown guide component: board __proto__.',
  ]);
});

// window and document listeners added after the marker and not removed yet
const trackListeners = (page) =>
  page.addInitScript(() => {
    const live = [],
      add = EventTarget.prototype.addEventListener,
      remove = EventTarget.prototype.removeEventListener;
    window.__live = live;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if ((this === window || this === document) && window.__mark) live.push([this, type, fn]);
      return add.call(this, type, fn, opts);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
      const i = live.findIndex((l) => l[0] === this && l[1] === type && l[2] === fn);
      if (i >= 0) live.splice(i, 1);
      return remove.call(this, type, fn, opts);
    };
  });

test('unmounting removes every listener and the markup, mounting again works', async ({ page }) => {
  await trackListeners(page);
  await inlinePage(page, 'remount/', D, '<div id="host"></div>');
  await page.goto(BASE + 'remount/');
  await page.waitForFunction(() => window.BuildGuide);
  await page.evaluate(() => {
    window.__mark = true;
  });
  for (let round = 0; round < 3; round++) {
    await page.evaluate((data) => {
      window.__stops = [];
      const host = document.getElementById('host');
      host.replaceChildren(...['bom', 'wiring', 'tubing'].map(() => document.createElement('div')));
      [...host.children].forEach((el, i) => {
        window.__stops.push(
          window.BuildGuide.mount(
            el,
            data,
            i ? { view: 'board', board: ['', 'wiring', 'tubing'][i] } : { view: 'bom' },
          ),
        );
      });
    }, D);
    await expect(page.locator('.ag-guide')).toHaveCount(3);
    await ready(page.locator('.ag-guide').nth(1));
    expect(await page.evaluate(() => window.__live.length)).toBeGreaterThan(0);
    await page.evaluate(() => {
      for (const stop of window.__stops) stop();
    });
    expect(await page.evaluate(() => window.__live.length)).toBe(0);
    await expect(page.locator('.ag-guide')).toHaveCount(0);
    expect(await page.evaluate(() => document.getElementById('host').textContent)).toBe('');
  }
  // a hash change after unmounting renders nothing
  await setHash(page, 'wiring=B');
  await expect(page.locator('.ag-guide')).toHaveCount(0);
});

test('mounting again on the same root after an unmount: one render per hash change, body class follows the live mount', async ({
  page,
}) => {
  await inlinePage(page, 'same-root/', D, '<div id="host"></div>');
  await page.goto(BASE + 'same-root/');
  await page.waitForFunction(() => window.BuildGuide);
  const [, second] = D.boards.wiring.steps,
    body = page.locator('body'),
    host = page.locator('#host');
  const mount = () =>
    page.evaluate((data) => {
      window.__stop = window.BuildGuide.mount(document.getElementById('host'), data, {
        view: 'board',
        board: 'wiring',
      });
    }, D);
  await mount();
  await ready(host);
  // unmounted while expanded: the first instance takes its body class with it
  await host.locator('[data-action=fullscreen]').click();
  await expect(body).toHaveClass(/ag-no-scroll/);
  await page.evaluate(() => window.__stop());
  await expect(body).not.toHaveClass(/ag-no-scroll/);
  await mount();
  await ready(host);
  await expect(body).not.toHaveClass(/ag-no-scroll/);
  // a leaked first instance would render into the same root a second time
  await page.evaluate(() => {
    window.__renders = [];
    new MutationObserver((r) => window.__renders.push(...r)).observe(document.getElementById('host'), {
      childList: true,
    });
  });
  await setHash(page, `wiring=${hashOf(second, second.connections[0])}`);
  await expect(host.locator('.ag-steps [data-step="1"]')).toHaveAttribute('aria-current', 'step');
  expect(await page.evaluate(() => window.__renders.filter((r) => r.addedNodes.length).length)).toBe(1);
  await host.locator('[data-action=fullscreen]').click();
  await expect(body).toHaveClass(/ag-no-scroll/);
  await page.evaluate(() => window.__stop());
  await expect(body).not.toHaveClass(/ag-no-scroll/);
});

// the text steps: the list, the shared storage, escaping, keyboard and print
const items = D.steps.items,
  partName = (id) => D.bom.items.find((p) => p.id === id).part;
test('steps: every step with its title, text, note and part names, a tick per step in the shared storage', async ({
  page,
}) => {
  await page.goto(url('steps'));
  const component = stepsOf(page),
    rows = component.locator('.ag-step-item');
  await expect(rows).toHaveCount(items.length);
  for (const [i, s] of items.entries()) {
    const row = rows.nth(i);
    await expect(row.locator('.ag-step-title')).toHaveText(s.title);
    await expect(row.locator('.ag-step-text')).toHaveCount(s.text ? 1 : 0);
    if (s.text) await expect(row.locator('.ag-step-text')).toHaveText(s.text.replace(/\n/g, ' ').replace(/\s+/g, ' '));
    const note = row.locator('.ag-step-note');
    await expect(note).toHaveCount(s.note ? 1 : 0);
    if (s.note) {
      await expect(note).toHaveAttribute('data-level', s.note.level ?? '');
      await expect(note).toContainText(s.note.text ?? s.note);
      if (s.note.level) await expect(note.locator('strong')).toHaveText(s.note.level);
    }
    if (s.parts) await expect(row.locator('.ag-step-parts')).toHaveText(`Parts: ${s.parts.map(partName).join(', ')}`);
    else await expect(row.locator('.ag-step-parts')).toHaveCount(0);
    await expect(row.locator('[data-check]')).toHaveAttribute('data-check', `step-${s.id}`);
    await expect(row.getByRole('checkbox', { name: s.title })).not.toBeChecked();
  }
  await expect(component.locator('.ag-head')).toContainText(D.steps.note);
  await expect(component.locator('.ag-progress')).toHaveText(`0 / ${items.length} checked`);
  await rows.nth(1).getByRole('checkbox').check();
  await expect(rows.nth(1)).toHaveClass(/is-done/);
  await expect(component.locator('.ag-progress')).toHaveText(`1 / ${items.length} checked`);
  expect(await page.evaluate((storage) => JSON.parse(localStorage.getItem(storage)), D.storage)).toEqual({
    [`step-${items[1].id}`]: true,
  });
  await page.reload();
  await expect(stepsOf(page).locator('.ag-step-item').nth(1).getByRole('checkbox')).toBeChecked();
  // the other components of the guide keep their own ticks next to it
  await page.goto(url('bom'));
  await bomOf(page).locator('tbody input[type=checkbox]').first().check();
  expect(await page.evaluate((storage) => Object.keys(JSON.parse(localStorage.getItem(storage))), D.storage)).toEqual([
    `step-${items[1].id}`,
    `bom-${D.bom.items[0].id}:${D.bom.items[0].part}`,
  ]);
});

test('steps: titles, texts, notes and part ids are text, not markup', async ({ page }) => {
  const d = structuredClone(D),
    s = d.steps.items[0];
  s.title = '<img src=x onerror="window.hit=1">Title';
  s.text = '<b>bold</b>\nsecond line';
  s.note = { level: 'warning', text: '<i>note</i>' };
  s.parts = ['nowhere<u>'];
  s.id = 'a b/c';
  await inlinePage(page, 'steps-odd/', d, '<div data-buildguide="steps"></div>');
  await page.goto(BASE + 'steps-odd/');
  const row = page.locator('.ag-step-item').first();
  await expect(row.locator('.ag-step-title')).toHaveText(s.title);
  await expect(row.locator('.ag-step-text')).toHaveText('<b>bold</b> second line');
  await expect(row.locator('.ag-step-note')).toContainText('<i>note</i>');
  await expect(row.locator('.ag-step-parts')).toHaveText('Parts: nowhere<u>');
  await expect(row.locator('b, i, u, img')).toHaveCount(0);
  expect(await page.evaluate(() => window.hit)).toBeUndefined();
  await row.getByRole('checkbox').check();
  expect(await page.evaluate((storage) => Object.keys(JSON.parse(localStorage.getItem(storage))), d.storage)).toEqual([
    'step-a b/c',
  ]);
});

test('steps: keyboard, Space ticks and the focus stays on the box', async ({ page }) => {
  await page.goto(url('steps'));
  const boxes = stepsOf(page).locator('.ag-step-item input[type=checkbox]');
  await boxes.first().focus();
  await page.keyboard.press('Space');
  await expect(boxes.first()).toBeChecked();
  await expect(boxes.first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(boxes.nth(1)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(boxes.nth(1)).toBeChecked();
  await expect(boxes.nth(1)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(boxes.nth(1)).not.toBeChecked();
  await expect(stepsOf(page).locator('.ag-progress')).toHaveText(`1 / ${items.length} checked`);
});

test('steps: the Print button calls window.print, and a printed step is whole, light and without the tools', async ({
  page,
}) => {
  await page.goto(url('steps'));
  await page.evaluate(() => {
    window.print = () => {
      window.__printed = (window.__printed || 0) + 1;
    };
  });
  await stepsOf(page).locator('[data-action=print]').click();
  expect(await page.evaluate(() => window.__printed)).toBe(1);
  await stepsOf(page).locator('.ag-step-item input[type=checkbox]').first().check();
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect(stepsOf(page).locator('.ag-progress-tools')).toBeHidden();
  await expect(stepsOf(page).locator('[data-action=print]')).toBeHidden();
  const m = await stepsOf(page)
    .locator('.ag-step-item')
    .first()
    .evaluate((li) => ({
      breakInside: getComputedStyle(li).breakInside,
      opacity: getComputedStyle(li.querySelector('.ag-step-title')).opacity,
      scheme: getComputedStyle(li.closest('.ag-guide')).colorScheme,
    }));
  expect(m).toEqual({ breakInside: 'avoid', opacity: '1', scheme: 'light' });
});

test('steps: a guide without steps says so', async ({ page }) => {
  const d = structuredClone(D);
  delete d.steps;
  await inlinePage(page, 'no-steps/', d, '<div data-buildguide="steps"></div><div data-buildguide="guide"></div>');
  await page.goto(BASE + 'no-steps/');
  await expect(page.locator('[data-buildguide]').first()).toHaveText('Unknown guide component: steps.');
  await expect(titlesOf(page)).toHaveText(['Bill of materials', ...boards.map(([, b]) => b.title), '3D assembly']);
});

// the combined component: a tab for the BOM, one for the steps, one per board and one for the assembly, the active tab's component in one panel.
// A tab holds its title, then its count
const TABS = ['Bill of materials', D.steps.title, ...boards.map(([, b]) => b.title), '3D assembly'];
const titlesOf = (page) => page.getByRole('tab').locator('span:first-child');
const tabOf = (page, name) => page.getByRole('tab').filter({ has: page.getByText(name, { exact: true }) });
const panelOf = (page) => page.getByRole('tabpanel');
const hashNow = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const selected = (page, name) =>
  expect(page.getByRole('tab', { selected: true }).locator('span:first-child')).toHaveText(name);

test('guide: a tab for the BOM, one for the steps, one per board and one for the assembly, in the order of the data, and the BOM component in the panel', async ({
  page,
}) => {
  await page.goto(url('guide'));
  await expect(titlesOf(page)).toHaveText(TABS);
  await expect(page.getByRole('tablist')).toHaveCount(1);
  await selected(page, TABS[0]);
  await expect(panelOf(page)).toHaveAccessibleName(TABS[0]);
  await expect(panelOf(page).locator('tbody tr:not(.ag-group)')).toHaveCount(D.bom.items.length);
  // only the active tab's component exists
  await expect(page.locator('.ag-steps')).toHaveCount(0);
  await tabOf(page, TABS[1]).click();
  await selected(page, TABS[1]);
  await expect(panelOf(page)).toHaveAccessibleName(TABS[1]);
  await expect(panelOf(page).locator('.ag-step-item')).toHaveCount(D.steps.items.length);
  await expect(page.locator('.ag-bom')).toHaveCount(0);
  await tabOf(page, TABS[2]).click();
  await selected(page, TABS[2]);
  await ready(panelOf(page));
  await expect(panelOf(page)).toHaveAccessibleName(TABS[2]);
  await expect(panelOf(page).locator(`nav[aria-label="${boards[0][1].title} steps"]`)).toHaveCount(1);
  await expect(page.locator('.ag-bom')).toHaveCount(0);
});

for (const [key, b] of boards) {
  test(`guide: ${key} is drawn at its real size when its tab is first shown, zoom and fit work`, async ({ page }) => {
    await page.goto(url('guide'));
    await tabOf(page, b.title).click();
    await ready(panelOf(page));
    const canvas = panelOf(page).locator('.ag-board-canvas'),
      paper = canvas.locator('.joint-paper');
    expect((await canvas.boundingBox()).height).toBeGreaterThan(200);
    const width = (await paper.boundingBox()).width;
    expect(width).toBeGreaterThan(200);
    await panelOf(page).locator('[data-action=zoom-in]').click();
    expect((await paper.boundingBox()).width).toBeGreaterThan(width);
    await panelOf(page).locator('[data-action=zoom-fit]').click();
    expect((await paper.boundingBox()).width).toBe(width);
    // the connections of the first step are drawn, not squeezed into a hidden box
    await expect(canvas.locator('[data-connection]')).toHaveCount(
      (b.scope || 'step') === 'all' ? b.steps.flatMap((s) => s.connections).length : b.steps[0].connections.length,
    );
  });
}

test('guide: keyboard, arrows move between the tabs, Home and End jump, one tab stop', async ({ page }) => {
  await page.goto(url('guide'));
  const tabs = page.getByRole('tab');
  await expect(tabs.first()).toHaveAttribute('tabindex', '0');
  await expect(tabs.nth(1)).toHaveAttribute('tabindex', '-1');
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await selected(page, TABS[1]);
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute('tabindex', '0');
  await expect(tabs.first()).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('End');
  await selected(page, TABS.at(-1));
  await expect(tabs.last()).toBeFocused();
  await drawn(panelOf(page));
  await page.keyboard.press('ArrowRight');
  await selected(page, TABS[0]);
  await expect(tabs.first()).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await selected(page, TABS.at(-1));
  await drawn(panelOf(page));
  await page.keyboard.press('Home');
  await selected(page, TABS[0]);
  await expect(panelOf(page).locator('.ag-bom')).toHaveCount(1);
  // Tab leaves the tab list for the panel
  await page.keyboard.press('Tab');
  await expect(tabs.first()).not.toBeFocused();
});

test('guide: the tab is in the hash next to the board pairs, and the back button returns through the tabs', async ({
  page,
}) => {
  const [w, t] = [D.boards.wiring, D.boards.tubing];
  await page.goto(url('guide'));
  expect(await hashNow(page)).toBe('');
  await tabOf(page, w.title).click();
  await ready(panelOf(page));
  expect(await hashNow(page)).toBe('#guide=wiring');
  await panelOf(page).locator('[data-step="1"]').click();
  await expect(panelOf(page).locator('[data-step="1"]')).toHaveAttribute('aria-current', 'step');
  expect(await hashNow(page)).toBe(`#guide=wiring&wiring=${hashOf(w.steps[1], w.steps[1].connections[0])}`);
  await tabOf(page, t.title).click();
  await ready(panelOf(page));
  expect(await hashNow(page)).toBe(`#guide=tubing&wiring=${hashOf(w.steps[1], w.steps[1].connections[0])}`);
  // the board that was left keeps its place
  await tabOf(page, w.title).click();
  await ready(panelOf(page));
  await expect(panelOf(page).locator('[data-step="1"]')).toHaveAttribute('aria-current', 'step');
  await page.goBack();
  await selected(page, t.title);
  await ready(panelOf(page));
  await page.goBack();
  await selected(page, w.title);
  await ready(panelOf(page));
  await page.goBack();
  await selected(page, w.title);
  await page.goBack();
  await selected(page, TABS[0]);
  await expect(panelOf(page).locator('.ag-bom')).toHaveCount(1);
  await page.goForward();
  await selected(page, w.title);
});

test('guide: the tab comes back from the hash on load, a board pair opens its tab, the guide pair wins over it', async ({
  page,
}) => {
  const [w, t] = [D.boards.wiring, D.boards.tubing],
    tubingAt = at('tubing', t.steps[2], t.steps[2].connections[0]),
    wiringAt = at('wiring', w.steps[1], w.steps[1].connections[0]);
  await page.goto(`${url('guide')}#guide=tubing`);
  await selected(page, t.title);
  await ready(panelOf(page));
  await expect(panelOf(page).locator('[data-step="0"]')).toHaveAttribute('aria-current', 'step');
  await page.goto(`${url('guide')}#guide=bom`);
  await selected(page, TABS[0]);
  await page.goto(`${url('guide')}#${tubingAt}`);
  await selected(page, t.title);
  await ready(panelOf(page));
  await expect(panelOf(page).locator('[data-step="2"]')).toHaveAttribute('aria-current', 'step');
  await page.goto(`${url('guide')}#${wiringAt}&guide=tubing&${tubingAt}`);
  await selected(page, t.title);
  await ready(panelOf(page));
  await page.reload();
  await selected(page, t.title);
  await ready(panelOf(page));
  // an unknown tab is no tab: the first one stays
  await page.goto(`${url('guide')}#guide=nowhere`);
  await selected(page, TABS[0]);
  // a link to a board pair opens that board's tab
  await page.goto(url('guide'));
  await selected(page, TABS[0]);
  await setHash(page, wiringAt);
  await selected(page, w.title);
  await ready(panelOf(page));
  await expect(panelOf(page).locator('[data-step="1"]')).toHaveAttribute('aria-current', 'step');
  await setHash(page, `${wiringAt}&${tubingAt}`);
  await selected(page, t.title);
  await ready(panelOf(page));
  await expect(panelOf(page).locator('[data-step="2"]')).toHaveAttribute('aria-current', 'step');
  // the pair of the tab that is shown moves its board and keeps the tab
  await setHash(page, `${wiringAt}&${at('tubing', t.steps[1], t.steps[1].connections[0])}`);
  await selected(page, t.title);
  await expect(panelOf(page).locator('[data-step="1"]')).toHaveAttribute('aria-current', 'step');
  // an anchor leaves the tab where it is
  await setHash(page, 'top');
  await selected(page, t.title);
});

test('guide: a tab that is already shown keeps its component, Alt+Arrow is left to the browser', async ({ page }) => {
  await page.goto(url('guide'));
  const search = panelOf(page).locator('[data-role=search]');
  await search.fill('relay');
  await tabOf(page, TABS[0]).click();
  await expect(search).toHaveValue('relay');
  await tabOf(page, TABS[0]).focus();
  await page.keyboard.press('Home');
  await expect(search).toHaveValue('relay');
  await tabOf(page, TABS[0]).focus();
  await page.keyboard.press('Alt+ArrowRight');
  await selected(page, TABS[0]);
});

test('guide: a hash set from outside opens one tab, and back to a board pair without tab pair opens that board', async ({
  page,
}) => {
  const [w, t] = [D.boards.wiring, D.boards.tubing],
    wiringAt = at('wiring', w.steps[1], w.steps[1].connections[0]);
  await page.goto(url('guide'));
  await page.evaluate(() => {
    window.__drawn = new Set();
    new MutationObserver(() =>
      document.querySelectorAll('nav.ag-steps').forEach((n) => {
        window.__drawn.add(n.getAttribute('aria-label'));
      }),
    ).observe(document.body, { childList: true, subtree: true });
  });
  await setHash(page, `guide=tubing&${wiringAt}`);
  await selected(page, t.title);
  await ready(panelOf(page));
  expect(await page.evaluate(() => [...window.__drawn])).toEqual([`${t.title} steps`]);
  await page.goto(`${url('guide')}#${wiringAt}`);
  await selected(page, w.title);
  await ready(panelOf(page));
  await tabOf(page, t.title).click();
  await ready(panelOf(page));
  await page.goBack();
  await selected(page, w.title);
});

test('guide: ticks of the BOM and the boards survive switching tabs and reloading', async ({ page }) => {
  const w = D.boards.wiring,
    all = w.steps.flatMap((s) => s.connections);
  await page.goto(url('guide'));
  await panelOf(page).locator('tbody input[type=checkbox]').first().check();
  await tabOf(page, w.title).click();
  await ready(panelOf(page));
  await panelOf(page).locator('.ag-verify input').check();
  await expect(panelOf(page).locator('.ag-progress')).toHaveText(`1 / ${all.length} checked`);
  await tabOf(page, TABS[0]).click();
  await expect(panelOf(page).locator('.ag-progress')).toHaveText(`1 / ${D.bom.items.length} checked`);
  await expect(panelOf(page).locator('tbody input[type=checkbox]').first()).toBeChecked();
  await page.reload();
  await expect(panelOf(page).locator('.ag-progress')).toHaveText(`1 / ${D.bom.items.length} checked`);
  // the status line and the progress tools exist once: those of the shown component
  await expect(page.locator('.ag-status')).toHaveCount(1);
  await expect(panelOf(page).locator('[data-role=import-file]')).toHaveCount(1);
});

test('guide: the steps tab is in the hash as guide=steps, opens from it, and keeps its ticks', async ({ page }) => {
  await page.goto(url('guide'));
  await tabOf(page, TABS[1]).click();
  expect(await hashNow(page)).toBe('#guide=steps');
  await panelOf(page).locator('.ag-step-item input[type=checkbox]').first().check();
  await tabOf(page, TABS[0]).click();
  await page.goto(`${url('guide')}#guide=steps`);
  await page.reload();
  await selected(page, TABS[1]);
  await expect(panelOf(page).locator('.ag-step-item input[type=checkbox]').first()).toBeChecked();
  await expect(panelOf(page).locator('.ag-progress')).toHaveText(`1 / ${items.length} checked`);
});

test('guide: each tab counts its ticks as done/total, and the count follows a tick, a reset and another browser tab', async ({
  page,
  context,
}) => {
  const w = D.boards.wiring,
    connections = w.steps.flatMap((s) => s.connections).length;
  const countOf = (name) => tabOf(page, name).locator('.ag-tab-count');
  await page.goto(url('guide'));
  await expect(page.locator('.ag-tab-count')).toHaveText([
    `0/${D.bom.items.length}`,
    `0/${D.steps.items.length}`,
    ...boards.map(([, b]) => `0/${b.steps.flatMap((s) => s.connections).length}`),
    `0/${A.steps.length}`,
  ]);
  await panelOf(page).locator('tbody input[type=checkbox]').first().check();
  await expect(countOf(TABS[0])).toHaveText(`1/${D.bom.items.length}`);
  // the panel is named by the title alone
  await expect(panelOf(page)).toHaveAccessibleName(TABS[0]);
  await tabOf(page, w.title).click();
  await ready(panelOf(page));
  await panelOf(page).locator('.ag-verify input').check();
  await expect(countOf(w.title)).toHaveText(`1/${connections}`);
  await expect(countOf(TABS[0])).toHaveText(`1/${D.bom.items.length}`);
  // a tick in another browser tab
  const other = await context.newPage();
  await other.goto(url('assembly'));
  await asmOf(other).locator(`[data-check="asm-${A.steps[0].id}"]`).check();
  await expect(countOf(TABS.at(-1))).toHaveText(`1/${A.steps.length}`);
  await other.close();
  await confirmed(panelOf(page).locator('[data-action=reset-progress]'));
  await expect(page.locator('.ag-tab-count')).toHaveText([
    `0/${D.bom.items.length}`,
    `0/${D.steps.items.length}`,
    ...boards.map(([, b]) => `0/${b.steps.flatMap((s) => s.connections).length}`),
    `0/${A.steps.length}`,
  ]);
});

test('guide: with the storage blocked the counts show the ticks of this visit', async ({ page }) => {
  await blockStorage(page);
  await page.goto(url('guide'));
  await panelOf(page).locator('tbody input[type=checkbox]').first().check();
  await expect(tabOf(page, TABS[0]).locator('.ag-tab-count')).toHaveText(`1/${D.bom.items.length}`);
});

test('guide: the assembly tab mounts the 3D view, keeps its step as assembly=<step> in the hash, and a link to that pair opens the tab', async ({
  page,
}) => {
  await page.goto(url('guide'));
  await tabOf(page, TABS.at(-1)).click();
  await drawn(panelOf(page));
  expect(await hashNow(page)).toBe('#guide=assembly');
  await expect(panelOf(page)).toHaveAccessibleName('3D assembly');
  await panelOf(page).locator('[data-action=asm-next]').click();
  expect(await hashNow(page)).toBe(`#guide=assembly&assembly=${A.steps[1].id}`);
  // a link to the assembly pair alone opens its tab at that step
  await page.goto(`${url('guide')}#assembly=${encodeURIComponent(A.steps[2].id)}`);
  await selected(page, TABS.at(-1));
  await drawn(panelOf(page));
  await expect(panelOf(page).locator('.ag-asm-count')).toHaveText(`Step 3 of ${A.steps.length}`);
  await tabOf(page, TABS[0]).click();
  await page.goBack();
  await selected(page, TABS.at(-1));
  await drawn(panelOf(page));
  await expect(panelOf(page).locator('.ag-asm-count')).toHaveText(`Step 3 of ${A.steps.length}`);
});

test('guide: data-board picks tabs in the order given, an unknown key says so', async ({ page }) => {
  await inlinePage(page, 'subset/', D, '<div data-buildguide="guide" data-board="tubing   bom wiring"></div>');
  await page.goto(BASE + 'subset/');
  await expect(titlesOf(page)).toHaveText([D.boards.tubing.title, TABS[0], D.boards.wiring.title]);
  await selected(page, D.boards.tubing.title);
  await ready(panelOf(page));
  await tabOf(page, D.boards.wiring.title).click();
  await ready(panelOf(page));
  await inlinePage(page, 'one/', D, '<div data-buildguide="guide" data-board="wiring"></div>');
  await page.goto(BASE + 'one/');
  await expect(titlesOf(page)).toHaveText([D.boards.wiring.title]);
  await ready(panelOf(page));
  const noBom = structuredClone(D);
  delete noBom.bom;
  await inlinePage(page, 'nobom/', noBom, '<div data-buildguide="guide"></div>');
  await page.goto(BASE + 'nobom/');
  await expect(titlesOf(page)).toHaveText(TABS.slice(1));
  await inlinePage(
    page,
    'unknown-tabs/',
    D,
    '<div data-buildguide="guide" data-board="wiring nowhere"></div><div data-buildguide="guide" data-board="constructor"></div>',
  );
  await page.goto(BASE + 'unknown-tabs/');
  await expect(page.locator('[data-buildguide]')).toHaveText([
    'Unknown guide component: guide wiring nowhere.',
    'Unknown guide component: guide constructor.',
  ]);
  await inlinePage(page, 'empty-tabs/', { storage: 'x' }, '<div data-buildguide="guide"></div>');
  await page.goto(BASE + 'empty-tabs/');
  await expect(page.locator('[data-buildguide]')).toHaveText('Unknown guide component: guide.');
});

test('guide: the minimal example with a BOM and both boards mounts as three tabs', async ({ page }) => {
  const all = minimal('all');
  await inlinePage(page, 'minimal-guide/', all, '<div data-buildguide="guide"></div>');
  await page.goto(BASE + 'minimal-guide/');
  await expect(titlesOf(page)).toHaveText(['Bill of materials', all.boards.wiring.title, all.boards.tubing.title]);
  await expect(panelOf(page).locator('tbody tr:not(.ag-group)')).toHaveCount(all.bom.items.length);
  await tabOf(page, all.boards.tubing.title).click();
  await ready(panelOf(page));
  await expect(panelOf(page).locator('.ag-steps [data-step]')).toHaveCount(all.boards.tubing.steps.length);
});

test('guide: unmounting removes the tabs, the panel and every listener, mounting again works', async ({ page }) => {
  await trackListeners(page);
  await inlinePage(page, 'tabs-remount/', D, '<div id="host"></div>');
  await page.goto(BASE + 'tabs-remount/');
  await page.waitForFunction(() => window.BuildGuide);
  await page.evaluate(() => {
    window.__mark = true;
  });
  for (const subset of ['', 'tubing wiring']) {
    await page.evaluate(
      ([data, board]) => {
        const host = document.getElementById('host'),
          el = document.createElement('div');
        host.replaceChildren(el);
        window.__stop = window.BuildGuide.mount(el, data, { view: 'guide', board });
      },
      [D, subset || undefined],
    );
    await expect(page.getByRole('tab')).toHaveCount(subset ? 2 : TABS.length);
    await tabOf(page, D.boards.wiring.title).click();
    await ready(panelOf(page));
    expect(await page.evaluate(() => window.__live.length)).toBeGreaterThan(0);
    await page.evaluate(() => window.__stop());
    expect(await page.evaluate(() => window.__live.length)).toBe(0);
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(page.locator('.ag-guide')).toHaveCount(0);
    expect(await page.evaluate(() => document.getElementById('host').textContent)).toBe('');
  }
  await setHash(page, 'tubing=B&guide=wiring');
  await expect(page.locator('.ag-guide')).toHaveCount(0);
});

test('guide: buildguide-tabs.js is requested while the data loads, not after it', async ({ page }) => {
  // a host with inline data makes no request for it
  let release;
  const held = new Promise((done) => {
    release = done;
  });
  await page.route('**/guide.json', async (r) => {
    await held;
    await r.continue();
  });
  const tabsFile = page.waitForRequest((r) => r.url().endsWith('/buildguide-tabs.js'));
  await page.goto(url('guide'));
  await tabsFile;
  release();
  await expect(titlesOf(page)).toHaveText(TABS);
});

test('guide: an unmount while buildguide-tabs.js loads leaves the root empty; a failed load says so and the next mount loads the file', async ({
  page,
}) => {
  await inlinePage(page, 'tabs-load/', D, '<div id="host"></div>');
  let release;
  const held = new Promise((done) => {
    release = done;
  });
  await page.route(
    '**/buildguide-tabs.js',
    async (r) => {
      await held;
      await r.continue();
    },
    { times: 1 },
  );
  await page.goto(BASE + 'tabs-load/');
  await page.waitForFunction(() => window.BuildGuide);
  const mount = () =>
    page.evaluate((data) => {
      window.__stop = window.BuildGuide.mount(document.getElementById('host'), data, { view: 'guide' });
    }, D);
  await mount();
  await page.evaluate(() => window.__stop());
  release();
  await page.waitForFunction(() => window.BuildGuideModules?.tabs);
  await page.evaluate(() => new Promise((done) => setTimeout(done, 100)));
  expect(await page.evaluate(() => document.getElementById('host').outerHTML)).toBe('<div id="host"></div>');
  await mount();
  await expect(titlesOf(page)).toHaveText(TABS);
  await page.evaluate(() => window.__stop());
  await expect(page.getByRole('tab')).toHaveCount(0);

  await inlinePage(page, 'tabs-failed/', D, '<div data-buildguide="guide"></div>');
  // scan() requests the file with the data and the mount tries once more before it says so
  await page.route('**/buildguide-tabs.js', (r) => r.abort(), { times: 2 });
  await page.goto(BASE + 'tabs-failed/');
  await expect(page.locator('[data-buildguide]')).toHaveText('Guide tabs did not load.');
  await page.evaluate((data) => window.BuildGuide.mount(document.querySelector('[data-buildguide]'), data), D);
  await expect(titlesOf(page)).toHaveText(TABS);
});

test('guide: a print shows the active component without the tabs', async ({ page }) => {
  await page.goto(url('guide'));
  await tabOf(page, D.boards.wiring.title).click();
  await ready(panelOf(page));
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('tablist')).toBeHidden();
  await expect(panelOf(page).locator('.ag-board-canvas')).toBeVisible();
  await expect(panelOf(page).locator('[data-action=print]')).toBeHidden();
});

for (const want of ['light', 'dark']) {
  test(`guide: the tabs follow a ${want} scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: want });
    await page.goto(url('guide'));
    await signal(page, want);
    const colors = await page.locator('.ag-tabs').evaluate((el) => {
      const [on, off] = [el.querySelector('[aria-selected=true]'), el.querySelector('[aria-selected=false]')];
      return {
        on: getComputedStyle(on).color,
        bar: getComputedStyle(on).borderBottomColor,
        off: getComputedStyle(off).color,
      };
    });
    // the tab bar is the accent: a host recipe sets it
    expect(colors).toEqual({
      on: token('ink', want),
      ...((await hasRecipe(page)) ? { bar: colors.bar } : { bar: token('accent', want) }),
      off: token('muted', want),
    });
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('a component says it needs JavaScript', async ({ page }) => {
    await page.goto(url('bom'));
    expect(await page.content()).toContain('This guide needs JavaScript.');
  });
});

// the 3D assembly: the example page /example/assembly/ mounts it from example/guide.json
const A = D.assembly;
const asmOf = (page) => page.locator('.ag-guide').filter({ has: page.locator('.ag-assembly') });
const drawn = (scope) => expect(scope.locator('.ag-asm-canvas')).toHaveAttribute('data-ready', 'true');
// the share of pixels that differ between two screenshots of the same size: two draws of one view need not match byte for byte
const changed = (page, a, b) =>
  page.evaluate(
    async ([a, b]) => {
      const pixels = async (src) => {
        const img = new Image();
        img.src = `data:image/png;base64,${src}`;
        await img.decode();
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
        c.drawImage(img, 0, 0);
        return c.getImageData(0, 0, img.width, img.height).data;
      };
      const [x, y] = [await pixels(a), await pixels(b)];
      let n = 0;
      for (let i = 0; i < x.length; i += 4)
        if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 24) n++;
      return n / (x.length / 4);
    },
    [a.toString('base64'), b.toString('base64')],
  );

test('assembly: mounts the 3D view, requests each model once and steps through', async ({ page }) => {
  const models = [];
  page.on(
    'request',
    (r) => r.url().endsWith('.stl') && models.push(new URL(r.url()).pathname.split('/').slice(-2).join('/')),
  );
  await page.goto(url('assembly'));
  const asm = asmOf(page);
  await drawn(asm);
  await expect(asm.locator('canvas')).toHaveAttribute(
    'aria-label',
    `3D view, step 1: ${A.steps[0].title}. Arrow keys turn, + and - zoom, Home resets the view.`,
  );
  expect(models.sort((a, b) => a.localeCompare(b))).toEqual(Object.values(A.models).sort((a, b) => a.localeCompare(b)));
  await expect(asm.locator('.ag-step-list li')).toHaveText(A.steps.map((s, i) => `${i + 1} ${s.title}`));
  await expect(asm.locator('.ag-asm-count')).toHaveText(`Step 1 of ${A.steps.length}`);
  await asm.locator('[data-action=asm-next]').click();
  await expect(asm.locator('.ag-asm-count')).toHaveText(`Step 2 of ${A.steps.length}`);
  await expect(asm.locator('.ag-step-title')).toHaveText(A.steps[1].title);
  await expect(asm.locator('.ag-step-parts')).toHaveText('Fasteners: 4 × M3x14');
  await expect(asm.locator('[data-action=asm-next]')).toBeFocused();
  await asm.locator('[data-role=asm-2]').click();
  await expect(asm.locator('.ag-step-list li').nth(2)).toHaveAttribute('aria-current', 'step');
  await expect(asm.locator('canvas')).toHaveAttribute('aria-label', new RegExp(`step 3: ${A.steps[2].title}`));
});

test('assembly: arrow keys turn the view and Home brings the first view back', async ({ page }) => {
  await page.goto(url('assembly'));
  const canvas = asmOf(page).locator('canvas');
  await drawn(asmOf(page));
  await canvas.focus();
  const first = await canvas.screenshot();
  await page.keyboard.press('ArrowLeft');
  expect((await canvas.screenshot()).equals(first)).toBe(false);
  await page.keyboard.press('Home');
  expect((await canvas.screenshot()).equals(first)).toBe(true);
});

test('assembly: a plain wheel scrolls the page over the view, ctrl or cmd with the wheel zooms it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 600 });
  await page.goto(url('assembly'));
  await drawn(asmOf(page));
  await page.addStyleTag({ content: 'body { padding-bottom: 150vh }' });
  // whether the view kept the last wheel event from the page: read after the canvas handler, as the event bubbles up
  await page.evaluate(() =>
    addEventListener('wheel', (e) => {
      window.kept = e.defaultPrevented;
    }),
  );
  const canvas = asmOf(page).locator('canvas');
  const pointAt = async () => {
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  };
  await pointAt();
  const y = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 120);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y);
  expect(await page.evaluate(() => window.kept)).toBe(false);
  for (const key of ['Control', 'Meta']) {
    await pointAt();
    const before = await page.evaluate(() => scrollY),
      shown = await canvas.screenshot();
    await page.keyboard.down(key);
    await page.mouse.wheel(0, -100);
    await page.keyboard.up(key);
    await expect.poll(() => page.evaluate(() => window.kept), key).toBe(true);
    expect(await page.evaluate(() => scrollY)).toBe(before);
    expect(await changed(page, await canvas.screenshot(), shown), key).toBeGreaterThan(0.01);
  }
});

test('assembly: a step change while the models load shows that step once they are in', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('**/*.stl', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(url('assembly'));
  const asm = asmOf(page),
    canvas = asm.locator('canvas');
  await asm.locator('[data-action=asm-next]').click();
  await expect(asm.locator('.ag-asm-count')).toHaveText(`Step 2 of ${A.steps.length}`);
  release();
  await drawn(asm);
  const loaded = await canvas.screenshot();
  await asm.locator('[data-action=asm-prev]').click();
  expect(await changed(page, await canvas.screenshot(), loaded)).toBeGreaterThan(0.01);
  await asm.locator('[data-action=asm-next]').click();
  expect(await changed(page, await canvas.screenshot(), loaded)).toBeLessThan(0.001);
});

test('assembly: play all names its state in the label only, without aria-pressed', async ({ page }) => {
  await page.goto(url('assembly'));
  const all = asmOf(page).locator('[data-action=asm-all]');
  await drawn(asmOf(page));
  await expect(all).toHaveText('Play all steps');
  await all.click();
  await expect(all).toHaveText('Stop');
  await expect(all).not.toHaveAttribute('aria-pressed');
});

test('assembly: model keys that name members of every object, constructor and toString, load their models', async ({
  page,
}) => {
  const renamed = { base: 'constructor', bolt: 'toString' };
  await page.route('**/guide.json', async (route) => {
    const response = await route.fetch(),
      guide = await response.json(),
      a = guide.assembly;
    a.models = Object.fromEntries(Object.entries(a.models).map(([key, path]) => [renamed[key] ?? key, path]));
    for (const p of [...a.parts, ...a.fasteners]) p.model = renamed[p.model] ?? p.model;
    await route.fulfill({ response, json: guide });
  });
  const models = [];
  page.on('request', (r) => r.url().endsWith('.stl') && models.push(new URL(r.url()).pathname.split('/').pop()));
  await page.goto(url('assembly'));
  await drawn(asmOf(page));
  expect(models.sort((a, b) => a.localeCompare(b))).toEqual(['base.stl', 'block.stl', 'bolt.stl', 'lid.stl']);
});

test('assembly: a step tick is stored in the guide storage with the other ticks', async ({ page }) => {
  await page.goto(url('assembly'));
  const asm = asmOf(page);
  await asm.locator(`[data-check="asm-${A.steps[0].id}"]`).check();
  await expect(asm.locator('.ag-progress')).toHaveText(`1 / ${A.steps.length} checked`);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), D.storage)).toEqual({
    [`asm-${A.steps[0].id}`]: true,
  });
  await page.reload();
  await expect(asmOf(page).locator(`[data-check="asm-${A.steps[0].id}"]`)).toBeChecked();
});

for (const width of [390, 1440])
  for (const scheme of ['light', 'dark']) {
    test(`assembly: no accessibility violations (WCAG 2.2 AA) at ${width} px, ${scheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(url('assembly'));
      await drawn(asmOf(page));
      const { violations } = await new AxeBuilder({ page })
        .include('.ag-guide')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    });
  }

test('assembly: a page without one loads neither the 3D view nor three.js', async ({ page }) => {
  const asked = [];
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.endsWith('/buildguide-assembly.js') || path.includes('/vendor/three/') || path.endsWith('.stl'))
      asked.push(path);
  });
  await page.goto(url('steps'));
  await expect(stepsOf(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
});

test('assembly: the step is in the hash as assembly=<step>, comes back on load and follows the back button', async ({
  page,
}) => {
  // each step shows its end state at once, so a screenshot never catches a motion
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url('assembly'));
  const asm = asmOf(page),
    count = asm.locator('.ag-asm-count'),
    canvas = asm.locator('canvas');
  await drawn(asm);
  expect(await hashNow(page)).toBe('');
  await asm.locator('[data-action=asm-next]').click();
  expect(await hashNow(page)).toBe(`#assembly=${A.steps[1].id}`);
  await page.reload();
  await drawn(asm);
  await expect(count).toHaveText(`Step 2 of ${A.steps.length}`);
  const second = await canvas.screenshot();
  await asm.locator('[data-role=asm-2]').click();
  expect(await hashNow(page)).toBe(`#assembly=${A.steps[2].id}`);
  expect(await changed(page, await canvas.screenshot(), second)).toBeGreaterThan(0.001);
  // back: the list and the 3D view show the step of the hash
  await page.goBack();
  await expect(count).toHaveText(`Step 2 of ${A.steps.length}`);
  await expect(asm.locator('.ag-step-list li').nth(1)).toHaveAttribute('aria-current', 'step');
  expect(await changed(page, await canvas.screenshot(), second)).toBeLessThan(0.001);
  // an unknown step shows the first
  await setHash(page, 'assembly=nowhere');
  await expect(count).toHaveText(`Step 1 of ${A.steps.length}`);
  // play all writes the step it ends on
  await asm.locator('[data-action=asm-all]').click();
  await expect(asm.locator('[data-action=asm-all]')).toHaveText('Play all steps');
  expect(await hashNow(page)).toBe(`#assembly=${A.steps.at(-1).id}`);
});

test('assembly: the section slider cuts the view along its axis, and a tick keeps its position', async ({ page }) => {
  // each step shows its end state at once, so a screenshot never catches a motion
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url('assembly'));
  const asm = asmOf(page),
    canvas = asm.locator('canvas'),
    slider = asm.getByRole('slider', { name: 'Section cut' });
  await drawn(asm);
  await asm.locator(`[data-role=asm-${A.steps.length - 1}]`).click();
  await expect(slider).toHaveValue('100');
  const whole = await canvas.screenshot();
  await slider.fill('50');
  expect(await changed(page, await canvas.screenshot(), whole)).toBeGreaterThan(0.01);
  await asm.locator(`[data-check="asm-${A.steps[0].id}"]`).check();
  await expect(slider).toHaveValue('50');
  await slider.fill('100');
  expect(await changed(page, await canvas.screenshot(), whole)).toBeLessThan(0.001);
  // without section in the data there is no slider
  const d = structuredClone(D);
  delete d.assembly.section;
  // the models of the example sit next to its data: example/ in core, the plugin's folder in a site
  await inlinePage(
    page,
    'no-section/',
    d,
    `<div data-buildguide="assembly" data-models="${process.env.BUILDGUIDE_SITE ? ORIGIN + CORE : BASE}"></div>`,
  );
  await page.goto(BASE + 'no-section/');
  await drawn(asmOf(page));
  await expect(asmOf(page).getByRole('slider')).toHaveCount(0);
});

test('assembly: the downloads are links to files next to the data', async ({ page }) => {
  await page.goto(url('assembly'));
  const links = asmOf(page).locator('.ag-asm-downloads a');
  await expect(asmOf(page).locator('.ag-asm-downloads')).toHaveText(
    `CAD files: ${A.downloads.map((d) => d.title).join(', ')}`,
  );
  await expect(links).toHaveCount(A.downloads.length);
  for (const [i, d] of A.downloads.entries()) {
    const href = await links.nth(i).getAttribute('href');
    expect(href.endsWith(`/${d.file}`), href).toBe(true);
    await expect(links.nth(i)).toHaveAttribute('download', '');
    expect((await page.request.get(href)).ok(), href).toBe(true);
  }
});

test('assembly: the view keeps its picture for printing', async ({ page }) => {
  await page.goto(url('assembly'));
  await drawn(asmOf(page));
  // a drawing buffer that is not kept reads back empty outside the frame that drew it
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const opaque = await asmOf(page)
    .locator('canvas')
    .evaluate(async (c) => {
      const img = new Image();
      img.src = c.toDataURL();
      await img.decode();
      const x = new OffscreenCanvas(img.width, img.height).getContext('2d');
      x.drawImage(img, 0, 0);
      return x.getImageData(0, 0, img.width, img.height).data.filter((v, i) => i % 4 === 3 && v > 0).length;
    });
  expect(opaque).toBeGreaterThan(1000);
  await page.emulateMedia({ media: 'print' });
  await expect(asmOf(page).locator('canvas')).toBeVisible();
  await expect(asmOf(page).locator('.ag-asm-controls').first()).toBeHidden();
});
