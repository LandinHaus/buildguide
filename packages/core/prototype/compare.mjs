// Compares the shipped board renderer with the prototype (board-svg.js) on the example boards and on a dense one (dense-guide.json):
// screenshots, the geometry checks of tests/board-layout.spec.mjs as counts, size and time to ready.
// Run from packages/core, with the repository's dependencies installed:  node prototype/compare.mjs
// It also runs the browser tests, unchanged, against the prototype (set SKIP_SPECS=1 to leave that out).
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { vendorFiles } from '../lib/buildguide-check.mjs';
import {
  OUTLINE,
  SLACK,
  badgeOn,
  badgesMeet,
  bendsUnder,
  beside,
  crosses,
  drawn,
  horizontal,
  legs,
  pairs,
  partsUnder,
  shareTerminal,
  vertical,
} from '../tests/board-geometry.mjs';

const CORE = resolve(import.meta.dirname, '..');
const OUT = `${CORE}/prototype/comparison`;
const WORK = `${CORE}/test-results/compare`; // inside the package: the static server serves only folders of the repository
const gz = (file) => gzipSync(readFileSync(file)).length;
// the third-party scripts and the wasm module of a board, from the pinned packages
const thirdParty = vendorFiles().filter((v) => v.fetched && !v.path.startsWith('vendor/three/'));
const SIZES = {
  shipped: thirdParty.reduce((sum, v) => sum + gz(v.file), gz(`${CORE}/lib/buildguide-board.js`)),
  prototype: gz(`${CORE}/prototype/board-svg.js`),
};

// a copy of the package per renderer and guide: the prototype takes the place of the shipped board script, the third-party script is left empty
function copy(name, renderer, guide) {
  const dir = `${WORK}/${name}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const part of ['lib', 'example', 'tests', 'package.json', 'playwright.config.mjs'])
    cpSync(`${CORE}/${part}`, `${dir}/${part}`, { recursive: true });
  for (const v of vendorFiles()) cpSync(v.file, `${dir}/lib/${v.path}`);
  if (renderer === 'prototype') {
    cpSync(`${CORE}/prototype/board-svg.js`, `${dir}/lib/buildguide-board.js`);
    writeFileSync(`${dir}/lib/vendor/joint/joint.min.js`, '');
  }
  if (guide === 'dense') cpSync(`${CORE}/prototype/dense-guide.json`, `${dir}/example/guide.json`);
  return dir;
}

const count = (list, is) => list.filter(is).length;
const total = (list, of) => list.reduce((sum, x) => sum + of(x), 0);

// what a reader sees of one connection
function measureRoute(c, g, [w, h]) {
  const pts = g.connections[c.no],
    route = legs(c, pts),
    labels = [...Object.values(g.parts).flatMap((p) => p.labels), ...g.captions];
  return {
    notOrthogonal: count(route, ({ p, q }) => !horizontal([p, q]) && !vertical([p, q])),
    throughPart: total(route, (leg) => partsUnder(leg, c, g.parts).length),
    acrossLabel: total(route, (leg) => count(labels, (box) => crosses(leg, box))),
    outside: count(pts, ([x, y]) => x < -1 || y < -1 || x > w + 1 || y > h + 1),
    bends: pts.length - 2,
    length: total(route, ({ p, q }) => Math.hypot(q[0] - p[0], q[1] - p[1])),
  };
}

// a horizontal and a vertical leg that meet strictly inside both
function cross(x, y) {
  const [h, v] = horizontal([x.p, x.q]) ? [x, y] : [y, x];
  if (!horizontal([h.p, h.q]) || !vertical([v.p, v.q])) return false;
  const within = (at, a, b) => at > Math.min(a, b) + 1 && at < Math.max(a, b) - 1;
  return within(v.p[0], h.p[0], h.q[0]) && within(h.p[1], v.p[1], v.q[1]);
}

// the checks of the browser tests as counts, plus what a reader sees: bends, crossings, length
function measure(guide, key, g, shown) {
  const board = guide.boards[key],
    width = (c) => (board.colors[c.color].width || 4) + OUTLINE;
  const drawnOnes = shown.filter((c) => g.connections[c.no]?.length >= 2),
    routes = drawnOnes.map((c) => measureRoute(c, g, board.size));
  const legPairs = pairs(drawnOnes).flatMap(([c, d]) =>
    legs(c, g.connections[c.no]).flatMap((x) =>
      legs(d, g.connections[d.no]).map((y) => ({ x, y, near: Math.max(width(c), width(d)) })),
    ),
  );
  const boxes = Object.values(g.parts).flatMap((part) => [part.body, ...part.labels]);
  const sum = (field) => total(routes, (r) => r[field]);
  return {
    notOrthogonal: sum('notOrthogonal'),
    throughPart: sum('throughPart'),
    acrossLabel: sum('acrossLabel'),
    tooClose: count(legPairs, ({ x, y, near }) => {
      const pair = shareTerminal(x, y) ? undefined : beside(x, y);
      return pair && pair.along > SLACK && pair.apart < near - 0.5;
    }),
    badgeOverlap: count(pairs(g.badges), ([x, y]) => badgesMeet(x, y)),
    badgeOnPart: total(g.badges, (badge) => count(boxes, (box) => badgeOn(badge, box))),
    badgeOnBend: total(g.badges, (badge) => bendsUnder(badge, g.connections).length),
    noRoute: shown.length - drawnOnes.length,
    outside: sum('outside'),
    bends: sum('bends'),
    crossings: count(legPairs, ({ x, y }) => cross(x, y)),
    length: Math.round(sum('length')),
  };
}

const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const server = (dir, port) =>
  spawn(process.execPath, ['tests/serve.mjs', String(port), dir], { cwd: CORE, stdio: 'ignore' });

async function waitForServer(port) {
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`http://127.0.0.1:${port}/example/`);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  throw new Error(`no server on port ${port}`);
}

async function run(renderer, dataset, port, browser) {
  const dir = copy(`${renderer}-${dataset}`, renderer, dataset),
    srv = server(dir, port);
  try {
    return await measureAll(renderer, dataset, port, browser, dir);
  } finally {
    srv.kill();
  }
}

async function measureAll(renderer, dataset, port, browser, dir) {
  await waitForServer(port);
  const guide = JSON.parse(readFileSync(`${dir}/example/guide.json`)),
    out = [];
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector('.ag-board-canvas[data-ready=true]')) window.__readyAt ??= performance.now();
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  const base = `http://127.0.0.1:${port}/example`;
  for (const [key, board] of Object.entries(guide.boards)) {
    const all = board.steps.flatMap((s) => s.connections);
    const views = [
      {
        view: 'all',
        shown: all,
        go: async () => {
          await page.goto(`${base}/${key}/`);
          if ((board.scope || 'step') !== 'all') await page.locator('[data-role=scope]').selectOption('all');
        },
      },
      ...board.steps.map((s) => ({
        view: `step ${s.id}`,
        shown: s.connections,
        go: () => page.goto(`${base}/${key}/#${encodeURIComponent(key)}=${encodeURIComponent(s.id)}`),
      })),
    ];
    for (const v of board.scope === 'all' ? views.slice(0, 1) : views) {
      await page.goto('about:blank');
      await v.go(); // each view from a fresh load, as the tests do
      await page.waitForSelector('.ag-board-canvas[data-ready=true]');
      await page.waitForFunction((n) => document.querySelectorAll('[data-connection]').length === n, v.shown.length);
      const row = {
        renderer,
        dataset,
        board: key,
        view: v.view,
        wires: v.shown.length,
        ...measure(guide, key, await drawn(page), v.shown),
      };
      if (v.view === 'all') {
        // the whole board in the shot: the canvas takes the height of the drawing
        await page.locator('.ag-board-canvas').evaluate((el) => {
          el.style.height = 'auto';
          el.style.overflow = 'visible';
        });
        await page.waitForTimeout(200);
        await page.screenshot({
          path: `${OUT}/${dataset}-${key}-all-${renderer}.png`,
          clip: await page.locator('.ag-board-canvas').boundingBox(),
        });
        // cold: a fresh load of the page up to the drawn board; all: drawing every connection after a change of the scope, the page and its scripts loaded
        const cold = [],
          every = [];
        for (let i = 0; i < 5; i++) {
          await page.goto('about:blank');
          await page.goto(`${base}/${key}/`);
          await page.waitForSelector('.ag-board-canvas[data-ready=true]');
          cold.push(await page.evaluate(() => window.__readyAt));
          if ((board.scope || 'step') !== 'all') {
            await page.evaluate(() => {
              window.__t0 = performance.now();
              window.__readyAt = undefined;
            });
            await page.locator('[data-role=scope]').selectOption('all');
            await page.waitForFunction(
              (n) => document.querySelectorAll('[data-connection]').length === n && window.__readyAt,
              all.length,
            );
            every.push(await page.evaluate(() => window.__readyAt - window.__t0));
          }
        }
        row.coldMs = Math.round(median(cold));
        row.allMs = every.length ? Math.round(median(every)) : null;
      }
      out.push(row);
    }
  }
  await page.close();
  return out;
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const rows = [];
let port = 8120;
try {
  for (const dataset of ['demo', 'dense'])
    for (const renderer of ['shipped', 'prototype']) rows.push(...(await run(renderer, dataset, port++, browser)));
} finally {
  await browser.close();
}

// the browser tests, unchanged, against the prototype
let specs = 'not run';
if (!process.env.SKIP_SPECS) {
  const dir = `${WORK}/prototype-demo`;
  try {
    specs = execFileSync(
      process.execPath,
      [fileURLToPath(import.meta.resolve('@playwright/test/cli')), 'test', '--reporter=line'],
      { cwd: dir, encoding: 'utf8', stdio: 'pipe' },
    )
      .trim()
      .split('\n')
      .slice(-3)
      .join(' ');
  } catch (error) {
    specs = `failed: ${String(error.stdout).trim().split('\n').slice(-6).join(' ')}`;
  }
}

const sum = (renderer, dataset, field) =>
  rows.filter((r) => r.renderer === renderer && r.dataset === dataset).reduce((t, r) => t + r[field], 0);
const FIELDS = [
  'notOrthogonal',
  'throughPart',
  'acrossLabel',
  'tooClose',
  'badgeOverlap',
  'badgeOnPart',
  'badgeOnBend',
  'noRoute',
  'outside',
  'bends',
  'crossings',
  'length',
];
const md = [
  '| dataset | renderer | views | ' + FIELDS.join(' | ') + ' |',
  '|' +
    Array(FIELDS.length + 3)
      .fill('---')
      .join('|') +
    '|',
];
for (const dataset of ['demo', 'dense'])
  for (const renderer of ['shipped', 'prototype'])
    md.push(
      `| ${dataset} | ${renderer} | ${rows.filter((r) => r.renderer === renderer && r.dataset === dataset).length} | ${FIELDS.map((f) => sum(renderer, dataset, f)).join(' | ')} |`,
    );
md.push(
  '',
  '| board, all connections | renderer | wires | bends | crossings | too close | cold load to drawn (ms) | all connections drawn (ms) |',
  '|---|---|---|---|---|---|---|---|',
);
for (const r of rows.filter((r) => r.view === 'all'))
  md.push(
    `| ${r.dataset} ${r.board} | ${r.renderer} | ${r.wires} | ${r.bends} | ${r.crossings} | ${r.tooClose} | ${r.coldMs} | ${r.allMs ?? 'n/a'} |`,
  );
md.push(
  '',
  'times: median of 5 runs in headless Chromium on the development machine, loopback server',
  `gzipped bytes: shipped ${SIZES.shipped} (board script, two third-party scripts, wasm), prototype ${SIZES.prototype}`,
  `browser tests against the prototype: ${specs}`,
);
writeFileSync(`${OUT}/results.md`, md.join('\n') + '\n');
writeFileSync(`${OUT}/results.json`, JSON.stringify(rows, null, 1) + '\n');
console.log(md.join('\n'));
