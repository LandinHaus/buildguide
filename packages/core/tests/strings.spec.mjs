// Browser checks of the texts: a guide in German (the shipped buildguide-de.js) shows and speaks no English, the nearest lang
// attribute or the lang mount option picks the language, and strings from the mount options, the guide and a board replace the texts in that order. Runs against the same hosts as guide.spec.mjs (BUILDGUIDE_SITE, BUILDGUIDE_PREFIX).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { DE } from './german-strings.mjs';
import { BASE, CORE, D, servePicture, watchPages } from './page.mjs';

watchPages(test);
test.beforeEach(({ page }) => servePicture(page));

const inlinePage = (page, path, { data = D, components, lang = '' }) =>
  page.route(BASE + path, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html lang="${lang}"><meta charset="utf-8"><link rel="stylesheet" href="${CORE}buildguide.css">${components}
   <script type="application/json" id="guide-data" data-assets="../assets/">${JSON.stringify(data).replace(/</g, '\\u003c')}</script><script src="${CORE}buildguide.js" defer></script>`,
    }),
  );
const ready = (scope) => expect(scope.locator('.ag-board-canvas[data-ready=true]')).toHaveCount(1);
const csv = async (page, scope) => {
  const download = page.waitForEvent('download');
  await scope.locator('[data-action=export]').click();
  return readFileSync(await (await download).path(), 'utf8').replace(/^\uFEFF/, '');
};

// The words a person meets: every text node and the accessible names, placeholders and alt texts in the page, the CSV files too.
// A word that is neither in the German table nor in the guide data is an English text the table does not reach.
const shown = (page) =>
  page.evaluate(() => {
    const found = [],
      walk = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.nodeType !== Node.TEXT_NODE)
        found.push(...['aria-label', 'placeholder', 'alt', 'title'].flatMap((name) => n.getAttribute(name) ?? []));
      else if (!n.parentElement.closest('script, style')) found.push(n.nodeValue);
    }
    return found;
  });
const words = (text) => text.toLowerCase().match(/\p{L}+/gu) ?? [];
// the example guide with all its prose replaced, so no English word of the data can hide an English word of the components
const PROSE = new Set([
  'title',
  'part',
  'spec',
  'group',
  'note',
  'text',
  'name',
  'sub',
  'label',
  'la',
  'lb',
  'cable',
  'size',
  'linkLabel',
  'imageAlt',
]);
const germanGuide = () => {
  const data = JSON.parse(
    JSON.stringify(D, (key, value) => (typeof value === 'string' && PROSE.has(key) ? 'Inhalt' : value)),
  );
  delete data.$schema;
  for (const board of Object.values(data.boards))
    board.legend = board.legend?.map((l) => (typeof l === 'string' ? 'Inhalt' : l));
  data.bom.items[0].image = 'part.gif';
  return data;
};

// the example guide in German: every component, the wiring board on a diode, whose ends have words of their own
const openGerman = async (page, data) => {
  const views = ['bom', 'steps', 'board" data-board="wiring', 'board" data-board="tubing', 'guide'];
  const components = views.map((v) => `<div data-buildguide="${v}"></div>`).join('');
  await inlinePage(page, 'german/', { data, components: `<div lang="de">${components}</div>` });
  const { steps, colors } = D.boards.wiring;
  const isDiode = (c) => colors[c.color].diode;
  const step = steps.find((s) => s.connections.some(isDiode));
  const connection = step.connections.length > 1 ? `/${encodeURIComponent(step.connections.find(isDiode).no)}` : '';
  await page.goto(`${BASE}german/#wiring=${encodeURIComponent(step.id)}${connection}`);
  // both boards, and the wiring board again in the tab the hash opens
  await expect(page.locator('.ag-board-canvas[data-ready=true]')).toHaveCount(3);
  await expect(page.getByRole('tab')).toHaveCount(5);
};
// The states with texts of their own; `read` takes the texts of the page in each.
// Full screen, the enlarged image and an empty search
const viewStates = async (page, { bom, wiring }, read) => {
  await wiring.locator('[data-action=fullscreen]').click();
  await expect(wiring.locator('[data-action=fullscreen]')).toHaveAttribute('aria-pressed', 'true');
  // the component says it is expanded before the browser's full screen request resolves: leave only once it has
  await page.waitForFunction(() => document.fullscreenElement);
  await read();
  await wiring.locator('[data-action=fullscreen]').click();
  await page.waitForFunction(() => !document.fullscreenElement);
  await bom.locator('[data-zoom]').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  // the dialog sits in the body, outside the element with the language
  await expect(page.getByRole('dialog')).toHaveAttribute('lang', 'de');
  await read();
  await page.keyboard.press('Escape');
  await expect(bom.locator('[data-role=filter] option')).toHaveText([DE.all, DE.missing, DE.done]);
  await bom.locator('[data-role=search]').fill('zzz');
  await bom.locator('[data-role=filter]').selectOption('Missing');
  await expect(bom.locator('.ag-empty')).toBeVisible();
  await read();
};
// every step ticked, a reset with its undo, a refused import; returns the question Reset asks
const progressStates = async (page, { bom, steps }, read) => {
  await steps.evaluate((el) => {
    const next = () => el.querySelector('[data-check]:not(:checked)');
    for (let box = next(); box; box = next()) box.click();
  });
  await expect(steps.locator('.ag-message')).not.toBeEmpty();
  await read();
  const question = page.waitForEvent('dialog').then(async (d) => {
    await d.accept();
    return d.message();
  });
  await steps.locator('[data-action=reset-progress]').click();
  await expect(steps.locator('[data-action=undo-progress]')).toBeVisible();
  await read();
  await steps.locator('[data-action=undo-progress]').click();
  await expect(steps.locator('.ag-message')).toHaveText(DE.restored);
  await read();
  await bom
    .locator('[data-role=import-file]')
    .setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from('[1]') });
  await expect(bom.locator('.ag-message')).not.toBeEmpty();
  await read();
  return question;
};
// the words of the German table and of the values of the data that a component shows (ids, terminal names, color names),
// not its keys and not the values it never shows
const HIDDEN = new Set(['storage', 'export', 'image', 'prefix', 'kind', 'scope', 'level', 'key', 'diodeLoop']);
const germanWords = (guide) => {
  const values = [];
  JSON.stringify(guide, (key, value) => {
    if (typeof value === 'string' && !HIDDEN.has(key)) values.push(value);
    return value;
  });
  const table = Object.values(DE).map((s) => s.replace(/\{\w+\}/g, ''));
  return new Set([...table, ...values].flatMap(words));
};

// Not opened here, so not covered by this test: the error texts (a file that did not load, an unknown component) and storage being unavailable
test('a guide in a German element takes the shipped German texts and shows and speaks no English text in its components and in the states the test opens', async ({
  page,
}) => {
  const guide = germanGuide(),
    texts = [];
  const read = async () => texts.push(...(await shown(page)));
  await openGerman(page, guide);
  const of = (view) => page.locator(`[data-buildguide="${view}"]`);
  const components = {
    bom: of('bom'),
    steps: of('steps'),
    wiring: page.locator('[data-buildguide=board][data-board=wiring]'),
  };
  await read();
  await viewStates(page, components, read);
  texts.push(await progressStates(page, components, read));
  await components.bom.locator('[data-role=search]').fill('');
  texts.push(await csv(page, components.bom), await csv(page, components.wiring));

  const allowed = germanWords(guide);
  expect([...new Set(texts.flatMap(words))].filter((w) => !allowed.has(w))).toEqual([]);
  // and the German texts are there
  const all = texts.join('\n');
  // ("Export", "CSV", "Filter", "Link" are German words too, so the word check above cannot tell the English texts that use them)
  for (const text of [
    DE.bom,
    DE.saved,
    DE.from,
    DE.cable,
    DE.ringEnd,
    DE.exitFullscreen,
    DE.close,
    DE.noMatch,
    'Alle Schritte abgehakt',
    DE.reset,
    DE.undo,
    DE.restored,
    DE.notProgress,
    DE.caution,
    DE.warning,
    DE.byStep,
    DE.exportCsv,
    DE.confirmReset,
  ])
    expect(all).toContain(text);
  expect(all).toContain('"Gruppe","Bauteil","Spezifikation","Menge","Inhalt","Erledigt"');
  expect(all).toContain('"Nr.","Von","Nach","Farbe","Kabel","Größe","Erledigt"');
});

test("the nearest lang attribute picks the language (de-CH is German, en and any other English), and the lang mount option wins over it and sets the element's lang", async ({
  page,
}) => {
  await inlinePage(page, 'lang/', {
    components:
      '<div data-buildguide="bom" id="page"></div><div lang="en"><div data-buildguide="bom" id="english"></div></div><div lang="fr"><div id="option"></div></div>',
    lang: 'de-CH',
  });
  await page.goto(BASE + 'lang/');
  const print = (id) => page.locator(`#${id} [data-action=print]`);
  await expect(print('page')).toHaveText(DE.print);
  await expect(print('english')).toHaveText('Print');
  await page.evaluate((D) => {
    window.BuildGuide.mount(document.getElementById('option'), D, { view: 'guide', lang: 'de' });
    window.BuildGuide.mount(document.getElementById('english'), D, { lang: 'de' });
    window.BuildGuide.mount(document.getElementById('page'), D, { lang: 'en' });
  }, D);
  // the panel of a guide follows the guide's language
  await expect(page.locator('#option').getByRole('tab').first().locator('span:first-child')).toHaveText(DE.bom);
  await expect(print('option')).toHaveText(DE.print);
  await expect(page.locator('#option')).toHaveAttribute('lang', 'de');
  await expect(page.locator('#page')).toHaveAttribute('lang', 'en');
  await expect(print('english')).toHaveText(DE.print);
  await expect(print('page')).toHaveText('Print');
});

test("a key the language file lacks keeps its English text, and a language file that does not load leaves the English texts and the element's language, and the next mount loads it", async ({
  page,
}) => {
  await page.route('**/buildguide-de.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.BuildGuideModules = {...window.BuildGuideModules, de: {print: 'Drucken'}};`,
    }),
  );
  await inlinePage(page, 'partial/', { components: '<div data-buildguide="bom"></div>', lang: 'de' });
  await page.goto(BASE + 'partial/');
  const bom = page.locator('[data-buildguide=bom]');
  await expect(bom.locator('[data-action=print]')).toHaveText('Drucken');
  await expect(bom.locator('[data-action=export]')).toHaveText('↓ Export CSV');
  await page.unroute('**/buildguide-de.js');
  await page.route('**/buildguide-de.js', (r) => r.abort());
  // the guide's own content is German, so screen readers must keep reading it in German
  await inlinePage(page, 'failed/', {
    data: { ...D, strings: { bom: 'Stückliste' } },
    components: '<div data-buildguide="bom"></div>',
    lang: 'de',
  });
  await page.goto(BASE + 'failed/');
  await expect(bom.locator('[data-action=print]')).toHaveText('Print');
  await expect(bom).not.toHaveAttribute('lang');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await page.unroute('**/buildguide-de.js');
  await page.route('**/buildguide-de.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.BuildGuideModules = {...window.BuildGuideModules, de: {print: 'Drucken'}};`,
    }),
  );
  await page.evaluate((D) => window.BuildGuide.mount(document.querySelector('[data-buildguide=bom]'), D), D);
  await expect(bom.locator('[data-action=print]')).toHaveText('Drucken');
});

// each component in the element of its name, with the texts of the mount options
const mountAll = (page, guide, texts) =>
  page.evaluate(
    ([data, strings]) => {
      for (const [id, options] of [
        ['bom', { view: 'bom' }],
        ['wiring', { view: 'board', board: 'wiring' }],
        ['tubing', { view: 'board', board: 'tubing' }],
        ['guide', { view: 'guide' }],
      ])
        window.BuildGuide.mount(document.getElementById(id), data, { ...options, strings });
    },
    [guide, texts],
  );

test('strings of the mount options, the guide and a board replace the English texts in that order, as text, with their placeholders filled', async ({
  page,
}) => {
  const data = structuredClone(D);
  data.strings = {
    print: 'Print (guide)',
    from: 'From (guide)',
    checked: '{m} to check, {n} done {x}',
    saved: '<img src=x onerror="window.injected = 1">',
    search: null,
  };
  data.boards.wiring.strings = { from: 'From (wiring)' };
  await inlinePage(page, 'order/', {
    components: '<div id="bom"></div><div id="wiring"></div><div id="tubing"></div><div id="guide"></div>',
  });
  await page.goto(BASE + 'order/');
  await page.waitForFunction(() => window.BuildGuide);
  // a key without a text (undefined here, null in the data) keeps the English one
  const strings = {
    print: 'Print (mount)',
    from: 'From (mount)',
    fit: 'Fit (mount)',
    bom: 'Parts (mount)',
    saved: 'Saved (mount)',
    exportCsv: undefined,
  };
  await mountAll(page, data, strings);
  const bom = page.locator('#bom'),
    wiring = page.locator('#wiring'),
    tubing = page.locator('#tubing'),
    guide = page.locator('#guide');
  await ready(wiring);
  await ready(tubing);
  await expect(bom.locator('[data-action=print]')).toHaveText('Print (guide)');
  await expect(bom.locator('.ag-progress')).toHaveText(`${D.bom.items.length} to check, 0 done {x}`);
  await expect(bom.locator('.ag-status')).toHaveText(data.strings.saved);
  await expect(bom.locator('.ag-status img')).toHaveCount(0);
  await expect(bom.locator('[data-action=export]')).toHaveText('↓ Export CSV');
  await expect(bom.locator('[data-role=search]')).toHaveAttribute('aria-label', 'Search BOM');
  await expect(wiring.locator('.ag-connection-detail small').first()).toHaveText(/^From \(wiring\)/);
  await expect(tubing.locator('.ag-connection-detail small').first()).toHaveText('From (guide)');
  await expect(wiring.locator('[data-action=zoom-fit]')).toHaveText('Fit (mount)');
  // the combined guide passes the mount options' strings on to the component in its panel
  await expect(guide.getByRole('tab').first().locator('span:first-child')).toHaveText('Parts (mount)');
  await expect(guide.locator('[role=tabpanel] [data-action=print]')).toHaveText('Print (guide)');
  expect(await page.evaluate(() => window.injected)).toBeUndefined();
});
