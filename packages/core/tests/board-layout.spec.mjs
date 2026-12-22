// Browser checks of the geometry of the example boards: what the router and the renderer drew, read from the DOM.
// Expectations come from example/guide.json. The example pages exist in the core example and the Docusaurus example.
import { test, expect } from '@playwright/test';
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
  segments,
  shareTerminal,
  vertical,
} from './board-geometry.mjs';
import { BASE, D } from './page.mjs';

const GAP = 2; // background in pixels between two parallel connections, so their outlines do not merge into one track

// the names and boxes of the texts no connection may cross
const texts = (g) => [
  ...Object.entries(g.parts).flatMap(([id, p]) => p.labels.map((l) => [id + ' label', l])),
  ...g.captions.map((l) => ['caption', l]),
];
function routeProblems(c, g) {
  const pts = g.connections[c.no];
  if (!pts || pts.length < 2) return [`${c.no}: no route`];
  return legs(c, pts).flatMap((leg, i) => {
    const straight = horizontal([leg.p, leg.q]) || vertical([leg.p, leg.q]);
    return [
      ...(straight ? [] : [`not orthogonal ${leg.p} to ${leg.q}`]),
      ...partsUnder(leg, c, g.parts).map((id) => `through the body of ${id}`),
      ...texts(g).flatMap(([name, box]) => (crosses(leg, box) ? [`across ${name}`] : [])),
    ].map((what) => `${c.no} segment ${i + 1}: ${what}`);
  });
}
function parallelProblems(b, g, [c, d]) {
  const needed = Math.max(...[c, d].map((x) => (D.boards[b].colors[x.color].width || 4) + OUTLINE)) + GAP;
  return legs(c, g.connections[c.no]).flatMap((x) =>
    legs(d, g.connections[d.no])
      .map((y) => (shareTerminal(x, y) ? undefined : beside(x, y)))
      .filter((pair) => pair && pair.along > SLACK && pair.apart < needed)
      .map((pair) => `${c.no} and ${d.no}: parallel ${pair.apart.toFixed(1)} px apart, at least ${needed} needed`),
  );
}
function badgeProblems(badge, g) {
  const boxes = [
    ...Object.entries(g.parts).flatMap(([id, part]) => [part.body, ...part.labels].map((box) => [id, box])),
    ...g.captions.map((box) => ['a caption', box]),
  ];
  return [
    ...boxes.filter(([, box]) => badgeOn(badge, box)).map(([name]) => `badge ${badge.no} on ${name}`),
    ...bendsUnder(badge, g.connections).map(({ no, at }) => `badge ${badge.no} on a bend of ${no} at ${at}`),
  ];
}
const problems = (b, g, shown) => [
  ...shown.flatMap((c) => routeProblems(c, g)),
  ...pairs(shown).flatMap((pair) => parallelProblems(b, g, pair)),
  ...pairs(g.badges).flatMap(([x, y]) => (badgesMeet(x, y) ? [`badges ${x.no} and ${y.no} overlap`] : [])),
  ...g.badges.flatMap((badge) => badgeProblems(badge, g)),
];

// each end of a connection lies on the ring of its own terminal, and the connection is painted there, not hidden under a part
async function loose(page, shown) {
  await page.locator('.ag-board-canvas').scrollIntoViewIfNeeded();
  return page.evaluate(
    (list) => {
      const found = [],
        canvas = document.querySelector('.ag-board-canvas');
      for (const c of list) {
        const line = canvas.querySelector(`[data-connection="${c.no}"] [joint-selector=line]`),
          m = line.getScreenCTM(),
          len = line.getTotalLength();
        for (const [end, at, back] of [
          [c.a, 0, 4],
          [c.b, len, len - 4],
        ]) {
          const id = end.slice(0, end.indexOf(':')),
            port = end.slice(end.indexOf(':') + 1);
          const r = canvas
            .querySelector(`g[model-id="${CSS.escape(id)}"] [port="${CSS.escape(port)}"] circle`)
            .getBoundingClientRect();
          const p = line.getPointAtLength(at).matrixTransform(m),
            q = line.getPointAtLength(back).matrixTransform(m);
          const off = Math.hypot(p.x - (r.x + r.width / 2), p.y - (r.y + r.height / 2)) - r.width / 2;
          if (Math.abs(off) > 1.5) found.push(`${c.no}: ends ${off.toFixed(1)} px off the ring of ${end}`);
          // a connection that shares the terminal may lie on top
          const top = document.elementFromPoint(q.x, q.y)?.closest('[model-id]')?.getAttribute('model-id');
          if (!list.some((d) => 'c' + d.no === top && [d.a, d.b].includes(end)))
            found.push(`${c.no}: hidden under ${top} at ${end}`);
        }
      }
      return found;
    },
    shown.map(({ no, a, b }) => ({ no, a, b })),
  );
}

// the pairs of connections that cross: a horizontal and a vertical segment meeting strictly inside both, so shared terminals do not count
function crossings(g) {
  const found = [],
    nos = Object.keys(g.connections);
  const meet = ([p, q], [r, s]) => {
    if (!horizontal([p, q]) || !vertical([r, s])) return false;
    const x = r[0],
      y = p[1];
    return (
      Math.min(p[0], q[0]) + SLACK < x &&
      x < Math.max(p[0], q[0]) - SLACK &&
      Math.min(r[1], s[1]) + SLACK < y &&
      y < Math.max(r[1], s[1]) - SLACK
    );
  };
  for (const [i, a] of nos.entries())
    for (const b of nos.slice(i + 1)) {
      const sa = segments(g.connections[a]),
        sb = segments(g.connections[b]);
      if (sa.some((x) => sb.some((y) => meet(x, y) || meet(y, x)))) found.push(`${a}x${b}`);
    }
  return found;
}

// the example wiring board keeps to the crossings its layout cannot avoid: wire 9 stays clear of wires 6 and 7, wires 8, 10 and 12 do not interleave at relay K1,
// and a new crossing in any view fails here
const wiring = D.boards.wiring,
  wiringAll = wiring.steps.flatMap((s) => s.connections);
for (const [view, shown, go, expected] of [
  ...wiring.steps.map((s) => [
    `step ${s.id}`,
    s.connections,
    (page) => page.goto(`${BASE}wiring/#wiring=${s.id}`),
    s.id === 'D' ? ['11x12'] : [],
  ]),
  [
    'all connections',
    wiringAll,
    async (page) => {
      await page.goto(`${BASE}wiring/`);
      await page.locator('[data-role=scope]').selectOption('all');
    },
    ['2x3', '2x7', '5x11', '6x11', '7x11', '7x12', '9x11', '11x12'],
  ],
]) {
  test(`wiring, ${view}: only the crossings the layout cannot avoid`, async ({ page }) => {
    await go(page);
    await expect(page.locator('.ag-board-canvas')).toHaveAttribute('data-ready', 'true');
    await expect(page.locator('[data-connection]')).toHaveCount(shown.length);
    expect(crossings(await drawn(page))).toEqual(expected);
  });
}

// the tick keys of a board's connections, stored as the component stores them
const ticks = (key, b, list) => Object.fromEntries(list.map((c) => [`${b.prefix || key}-${c.no}:${c.a}:${c.b}`, true]));
const tick = (page, key, b, list) =>
  page.addInitScript(
    ([storage, saved]) => localStorage.setItem(storage, JSON.stringify(saved)),
    [D.storage, ticks(key, b, list)],
  );

for (const [key, b] of Object.entries(D.boards)) {
  const all = b.steps.flatMap((s) => s.connections);
  const views = [
    {
      name: 'all connections',
      shown: all,
      go: async (page) => {
        await page.goto(`${BASE}${key}/`);
        if ((b.scope || 'step') !== 'all') await page.locator('[data-role=scope]').selectOption('all');
      },
    },
    ...b.steps.map((s) => ({
      name: `step ${s.id}`,
      shown: s.connections,
      go: async (page) => {
        await page.goto(`${BASE}${key}/#${encodeURIComponent(key)}=${encodeURIComponent(s.id)}`);
      },
    })),
  ];
  for (const ticked of [false, true])
    for (const v of b.scope === 'all' ? views.slice(0, 1) : views) {
      test(`${key}, ${v.name}${ticked ? ', all ticked' : ''}: wires reach their terminals, are orthogonal, apart, clear of parts, labels and each other's numbers`, async ({
        page,
      }) => {
        if (ticked) await tick(page, key, b, all);
        await v.go(page);
        await expect(page.locator('.ag-board-canvas')).toHaveAttribute('data-ready', 'true');
        await expect(page.locator('[data-connection]')).toHaveCount(v.shown.length);
        const g = await drawn(page);
        expect(problems(key, g, v.shown)).toEqual([]);
        expect(await loose(page, v.shown)).toEqual([]);
        // the wider label of a ticked connection is a check mark before the number
        expect(g.badges.map((x) => x.text)).toEqual(
          expect.arrayContaining(v.shown.map((c) => (ticked ? '\u2713 ' : '') + c.no)),
        );
      });
    }

  test(`${key}: a ticked connection shows a check mark and a tinted pill in the drawing, an unticked one does not`, async ({
    page,
  }) => {
    const [first, ...rest] = all;
    await tick(page, key, b, [first]);
    await page.goto(`${BASE}${key}/`);
    if ((b.scope || 'step') !== 'all') await page.locator('[data-role=scope]').selectOption('all');
    await expect(page.locator('.ag-board-canvas')).toHaveAttribute('data-ready', 'true');
    const mark = (no) => page.locator(`.ag-board-canvas .joint-labels-layer [model-id="c${no}"]`);
    const conn = (no) => page.locator(`.ag-board-canvas [data-connection="${no}"]`);
    await expect(conn(first.no)).toHaveAttribute('aria-label', /; checked$/);
    await expect(mark(first.no)).toContainText('\u2713');
    await expect(mark(first.no).locator('[joint-selector=pill]')).not.toHaveAttribute('fill', '#ffffff');
    for (const c of rest) {
      await expect(conn(c.no)).not.toHaveAttribute('aria-label', /checked/);
      await expect(mark(c.no)).not.toContainText('\u2713');
    }
    // a tick made in the list shows up in the drawing, and unticking takes it away again
    const next = rest[0];
    await page.locator(`[data-check="${b.prefix || key}-${next.no}:${next.a}:${next.b}"]`).check();
    await expect(mark(next.no)).toContainText('\u2713');
    await page.locator(`[data-check="${b.prefix || key}-${next.no}:${next.a}:${next.b}"]`).uncheck();
    await expect(mark(next.no)).not.toContainText('\u2713');
  });
}

// acceptance (#64): numbers longer than two digits, such as D10 or W112, get a pill around their whole text, placed clear of the others.
// The wiring board with every wire renumbered to four characters, served in place of the example data
const wide = structuredClone(D),
  wideAll = wide.boards.wiring.steps.flatMap((s) => s.connections);
for (const c of wideAll) if (!wide.boards.wiring.colors[c.color].diode) c.no = 'W1' + c.no.padStart(2, '0');
test('wiring, all connections: numbers longer than two digits fit their pills, which keep clear of each other', async ({
  page,
}) => {
  await page.route('**/guide.json', (r) => r.fulfill({ json: wide }));
  await page.goto(`${BASE}wiring/`);
  await page.locator('[data-role=scope]').selectOption('all');
  await expect(page.locator('.ag-board-canvas')).toHaveAttribute('data-ready', 'true');
  const g = await drawn(page);
  expect(g.badges.map((x) => x.text)).toEqual(expect.arrayContaining(wideAll.map((c) => c.no)));
  expect(problems('wiring', g, wideAll)).toEqual([]);
  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll('.ag-board-canvas .joint-labels-layer g.label')]
      .filter((l) => {
        const pill = l.querySelector('[joint-selector=pill]')?.getBBox(),
          text = l.querySelector('[joint-selector=num]')?.getBBox();
        return pill && !(pill.x <= text.x && text.x + text.width <= pill.x + pill.width);
      })
      .map((l) => l.textContent),
  );
  expect(clipped).toEqual([]);
});
