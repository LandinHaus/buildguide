// A page opened from a file: address: what the offline page (site/docs/offline.mdx) states about file: rests on this test.
import { test, expect } from '@playwright/test';
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { vendorFiles } from '../lib/buildguide-check.mjs';

// the core files of this package only: a built site has no file: page to test
test.skip(!!process.env.BUILDGUIDE_SITE, 'core files only');

const LIB_DIR = fileURLToPath(new URL('../lib', import.meta.url));
const minimal = (name) => new URL(`../example/minimal/${name}.json`, import.meta.url);
const json = (name) => readFileSync(minimal(name), 'utf8');
// a page in the test's output folder, core and its resolved vendor files linked next to it; inline data (json) needs no fetch
const filePage = (body, data = '') => {
  const dir = test.info().outputPath('core');
  mkdirSync(dir, { recursive: true });
  for (const name of readdirSync(LIB_DIR)) symlinkSync(join(LIB_DIR, name), join(dir, name));
  for (const { path: rel, file } of vendorFiles()) {
    const target = join(dir, rel);
    mkdirSync(dirname(target), { recursive: true });
    symlinkSync(file, target);
  }
  const base = `${pathToFileURL(dir).href}/`;
  const file = test.info().outputPath('index.html');
  writeFileSync(
    file,
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>file:</title><link rel="stylesheet" href="${base}buildguide.css"></head>
<body>${body}${data && `<script type="application/json" id="guide-data">${data}</script>`}<script src="${base}buildguide.js" defer></script></body></html>`,
  );
  return pathToFileURL(file).href;
};

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
});
test.afterEach(() => expect(pageErrors).toEqual([]));

test('BOM and text steps work from a file: address with inline data, and a tick is saved', async ({ page }) => {
  const D = JSON.parse(json('steps'));
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  await page.goto(filePage('<div data-buildguide="bom"></div><div data-buildguide="steps"></div>', json('steps')));
  expect(page.url()).toMatch(/^file:/);
  await expect(page.locator('.ag-bom [data-check]')).toHaveCount(D.bom.items.length);
  await expect(page.locator('.ag-text-steps')).toContainText(D.steps.items[0].title);
  await page.locator('.ag-text-steps [data-check]').first().check();
  await page.reload();
  await expect(page.locator('.ag-text-steps [data-check]').first()).toBeChecked();
  expect(consoleErrors).toEqual([]);
});

// Chromium refuses fetch() of a file: address, so data-src does not load there
test('data-src does not load from a file: address', async ({ page }) => {
  await page.goto(filePage(`<div data-buildguide="bom" data-src="${minimal('steps').href}"></div>`));
  await expect(page.locator('[data-buildguide]')).toContainText('Guide data unavailable');
});

// the router is an ES module, and Chromium refuses a module script from a file: address: the board falls back to its labeled connection list
test('a board from a file: address shows its connection list, without the router', async ({ page }) => {
  const D = JSON.parse(json('all'));
  await page.goto(filePage('<div data-buildguide="board" data-board="wiring"></div>', json('all')));
  await expect(page.locator('.ag-board-canvas')).toHaveAttribute('data-ready', 'error');
  await expect(page.locator('[data-buildguide]')).toContainText(
    'Router unavailable. Use the labeled connection list below.',
  );
  const first = D.boards.wiring.steps[0].connections[0];
  await expect(page.locator('.ag-connection-detail')).toContainText(
    `${D.boards.wiring.parts[first.a.split(':')[0]].name} · `,
  );
  await expect(page.locator('[data-buildguide] [data-check]').first()).toBeVisible();
});
