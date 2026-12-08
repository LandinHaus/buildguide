// A page opened from a file: address, with the guide data inline: what the offline page (site/docs/offline.mdx) states about file: rests on this test.
import { test, expect } from '@playwright/test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// the core files of this package only: a built site has no file: page to test
test.skip(!!process.env.BUILDGUIDE_SITE, 'core files only');

const LIB = new URL('../lib/', import.meta.url).href;
const data = name => readFileSync(new URL(`../example/minimal/${name}.json`, import.meta.url), 'utf8');
// a page in a temporary folder, the core files by absolute file: URL; the data is inline, so nothing is fetched
const page = (data, body) => {
  const file = join(mkdtempSync(join(tmpdir(), 'buildguide-file-')), 'index.html');
  writeFileSync(file, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>file:</title><link rel="stylesheet" href="${LIB}buildguide.css"></head>
<body>${body}<script type="application/json" id="guide-data">${data}</script><script src="${LIB}buildguide.js" defer></script></body></html>`);
  return pathToFileURL(file).href;
};

let errors;
test.beforeEach(({ page: p }) => { errors = []; p.on('pageerror', e => errors.push(String(e))); p.on('console', m => m.type() === 'error' && errors.push(m.text())); });

test('BOM and text steps work from a file: address', async ({ page: p }) => {
  const D = JSON.parse(data('steps'));
  await p.goto(page(data('steps'), '<div data-buildguide="bom"></div><div data-buildguide="steps"></div>'));
  expect(p.url()).toMatch(/^file:/);
  await expect(p.locator('.ag-bom [data-check]')).toHaveCount(D.bom.items.length);
  await expect(p.locator('.ag-text-steps')).toContainText(D.steps.items[0].title);
  // a tick works without a server
  const box = p.locator('.ag-text-steps [data-check]').first();
  await box.check();
  await expect(box).toBeChecked();
  expect(errors).toEqual([]);
});

// the router is an ES module, and Chromium refuses a module script from a file: address: the board falls back to its labeled connection list
test('a board from a file: address shows its connection list, without the router', async ({ page: p }) => {
  const D = JSON.parse(data('all'));
  await p.goto(page(data('all'), '<div data-buildguide="board" data-board="wiring"></div>'));
  await expect(p.locator('.ag-board-canvas')).toHaveAttribute('data-ready', 'error');
  await expect(p.locator('[data-buildguide]')).toContainText('Router unavailable. Use the labeled connection list below.');
  const first = D.boards.wiring.steps[0];
  await expect(p.locator('.ag-connection-detail')).toContainText(`${D.boards.wiring.parts[first.connections[0].a.split(':')[0]].name} · `);
  await expect(p.locator('[data-buildguide] [data-check]').first()).toBeVisible();
  expect(errors.some(e => e.includes('vendor/libavoid/index.js') && e.includes('CORS'))).toBe(true);
});
