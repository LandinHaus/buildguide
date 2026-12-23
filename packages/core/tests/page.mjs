// What the browser tests of core and of the docs site share: the tested host, the example guides and checks on a page.
import { expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

const guide = (file) => JSON.parse(readFileSync(new URL(`../example/${file}`, import.meta.url), 'utf8'));
export const D = guide('guide.json');
export const MINIMAL = guide('minimal/all.json');
export const HOME = guide('minimal/wiring.json');

// BUILDGUIDE_PREFIX: the path the tested site lives under, e.g. /docs
export const PREFIX = process.env.BUILDGUIDE_PREFIX ?? '';
export const ORIGIN = 'http://127.0.0.1:8080',
  BASE = `${ORIGIN}${PREFIX}/example/`;
// the core files: lib/ (the emitted output) here, assets/buildguide/ in a site built with a plugin
export const CORE = process.env.BUILDGUIDE_SITE ? `${PREFIX}/assets/buildguide/` : '/lib/';

// every test of the file fails on a page error, a failed request or a request that leaves the test server
export const watchPages = (test) => {
  let problems;
  test.beforeEach(async ({ page }) => {
    problems = { errors: [], missing: [], external: [] };
    page.on('pageerror', (e) => problems.errors.push(String(e)));
    page.on('response', (r) => r.status() >= 400 && problems.missing.push(r.url()));
    page.on(
      'request',
      (r) => /^https?:/.test(r.url()) && !r.url().startsWith(ORIGIN) && problems.external.push(r.url()),
    );
    // nothing outside the test server may load: the route only aborts, the listener above reports
    await page.route('**/*', (r) =>
      r.request().url().startsWith(ORIGIN) || !/^https?:/.test(r.request().url()) ? r.continue() : r.abort(),
    );
  });
  test.afterEach(() => expect(problems).toEqual({ errors: [], missing: [], external: [] }));
};

// the picture part.gif of a BOM item, one transparent pixel
export const servePicture = (page) =>
  page.route(`${BASE}assets/part.gif`, (r) =>
    r.fulfill({
      contentType: 'image/gif',
      body: Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64'),
    }),
  );

export const connectionsOf = (board) => board.steps.flatMap((s) => s.connections);

// the WCAG 2.2 AA violations inside a selector, one line per rule with the elements that break it
export const violationsIn = async (page, selector) => {
  const { violations } = await new AxeBuilder({ page })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
};
// of one component, scrolled to the top of the viewport: the sticky navigation of a board covers the part of the page below it
export const violationsOf = async (page, component) => {
  await component.evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
    el.setAttribute('data-axe', '');
  });
  const found = await violationsIn(page, '[data-axe]');
  await component.evaluate((el) => el.removeAttribute('data-axe'));
  return found;
};

// the number of pixels a canvas has drawn on
export const drawnPixels = (canvas) =>
  canvas.evaluate(async (c) => {
    const img = new Image();
    img.src = c.toDataURL();
    await img.decode();
    const x = new OffscreenCanvas(img.width, img.height).getContext('2d');
    x.drawImage(img, 0, 0);
    return x.getImageData(0, 0, img.width, img.height).data.filter((v, i) => i % 4 === 3 && v > 0).length;
  });
