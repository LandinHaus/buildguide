// The geometry of a drawn board, read from the DOM in the board's own coordinates: tests/board-layout.spec.mjs checks it,
// prototype/compare.mjs counts it.
export const OUTLINE = 3; // the outline of a connection is this much wider than its line (renderer)
export const SLACK = 1.5; // drawing tolerance in pixels: rounded corners, part borders

// runs in the page
const read = () => {
  const all = (sel) => [...document.querySelectorAll(`.ag-board-canvas ${sel}`)];
  const box = (el, g) => {
    const b = el.getBBox(),
      m = g.transform.baseVal.consolidate()?.matrix ?? new DOMMatrix();
    return { x: b.x + m.e, y: b.y + m.f, w: b.width, h: b.height };
  };
  const part = (g) => ({
    body: box(g.querySelector('[joint-selector=body]'), g),
    labels: ['title', 'sub']
      .map((s) => g.querySelector(`[joint-selector=${s}]`))
      .filter((t) => t.textContent.trim())
      .map((t) => box(t, g)),
  });
  return {
    parts: Object.fromEntries(all('g[data-type="buildguide.Part"]').map((g) => [g.getAttribute('model-id'), part(g)])),
    captions: all('g[data-type="buildguide.Caption"]').map((g) => box(g.querySelector('text'), g)),
    paths: all('[data-connection]').map((g) => [
      g.dataset.connection,
      g.querySelector('[joint-selector=line]').getAttribute('d'),
    ]),
    badges: all('.joint-labels-layer g.label').map((g) => ({
      no: g.parentNode.getAttribute('model-id').slice(1),
      text: g.textContent.trim(),
      pill: !!g.querySelector('[joint-selector=pill]'),
      ...box(g, g),
    })),
  };
};

// the corner a rounded bend was drawn around: where the directions at both ends of the curve meet, none on a straight curve
const corner = ([x0, y0], [x1, y1, x2, y2, x, y]) => {
  const a = Math.hypot(x1 - x0, y1 - y0) > 1e-6 ? [x1 - x0, y1 - y0] : [x2 - x0, y2 - y0];
  const b = Math.hypot(x - x2, y - y2) > 1e-6 ? [x - x2, y - y2] : [x - x1, y - y1];
  const det = a[0] * b[1] - a[1] * b[0];
  if (Math.abs(det) <= 1e-6) return [];
  const t = ((x2 - x0) * b[1] - (y2 - y0) * b[0]) / det;
  return [[x0 + a[0] * t, y0 + a[1] * t]];
};
// the points of a connection: its ends and its bends
const polyline = (d) => {
  const cmds = [...d.matchAll(/([MLC])([^MLC]*)/g)].map((m) => ({ c: m[1], n: m[2].trim().split(/\s+/).map(Number) }));
  const pts = [];
  let cur;
  for (const [i, { c, n }] of cmds.entries()) {
    if (c === 'C') pts.push(...corner(cur, n));
    cur = n.slice(-2);
    // a point before a curve is where the curve starts, one after it where it ends: no bend, unless the connection ends there
    if (c === 'C' ? i === cmds.length - 1 : cmds[i + 1]?.c !== 'C') pts.push(cur);
  }
  // a point on a straight line between its neighbors is dropped
  const straight = (p, q, r) => [0, 1].some((k) => Math.abs(p[k] - q[k]) < 0.01 && Math.abs(p[k] - r[k]) < 0.01);
  return pts.filter((p, i) => !i || i === pts.length - 1 || !straight(p, pts[i - 1], pts[i + 1]));
};

/** Every pair of a list, each once. */
export const pairs = (list) => list.flatMap((x, i) => list.slice(i + 1).map((y) => [x, y]));

/** The parts, captions, connections (their points by number) and number badges of the board on the page. */
export async function drawn(page) {
  const { paths, ...rest } = await page.evaluate(read);
  return { ...rest, connections: Object.fromEntries(paths.map(([no, d]) => [no, polyline(d)])) };
}

const inside = (r, g = 0) => ({ x0: r.x + g, y0: r.y + g, x1: r.x + r.w - g, y1: r.y + r.h - g });
const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
// a segment is a degenerate rectangle
const seg = (p, q) => ({
  x0: Math.min(p[0], q[0]),
  y0: Math.min(p[1], q[1]),
  x1: Math.max(p[0], q[0]),
  y1: Math.max(p[1], q[1]),
});
export const segments = (pts) => pts.slice(1).map((q, i) => [pts[i], q]);
export const horizontal = ([p, q]) => Math.abs(p[1] - q[1]) < 1; // the rounded corners of the drawing are off by half a pixel
export const vertical = ([p, q]) => Math.abs(p[0] - q[0]) < 1;

// a connection as segments with the terminals its first and last leg lead into
export const legs = (c, pts = []) =>
  segments(pts).map(([p, q], i, all) => ({ p, q, ends: [i === 0 && c.a, i === all.length - 1 && c.b] }));
// two connections into the same terminal share the leg that ends there
export const shareTerminal = (x, y) => x.ends.some((e) => e && y.ends.includes(e));
// how far two legs of one direction run beside each other, and how far apart; undefined for a horizontal and a vertical one
export const beside = (x, y) => {
  const both = (is) => is([x.p, x.q]) && is([y.p, y.q]);
  if (!both(horizontal) && !both(vertical)) return undefined;
  const [across, on] = both(horizontal) ? [1, 0] : [0, 1];
  const along =
    Math.min(Math.max(x.p[on], x.q[on]), Math.max(y.p[on], y.q[on])) -
    Math.max(Math.min(x.p[on], x.q[on]), Math.min(y.p[on], y.q[on]));
  return { along, apart: Math.abs(x.p[across] - y.p[across]) };
};

// whether a leg runs across a box
export const crosses = ({ p, q }, box) => overlap(seg(p, q), inside(box, SLACK));
// the ids of the parts a leg of a connection runs through; the legs at its terminals may start inside the parts it joins
export const partsUnder = (leg, c, parts) => {
  const joined = leg.ends.some(Boolean) ? [c.a, c.b].map((e) => e.slice(0, e.indexOf(':'))) : [];
  return Object.keys(parts).filter((id) => !joined.includes(id) && crosses(leg, parts[id].body));
};

// whether the badges of two connections lie on each other, or a badge on a box
export const badgesMeet = (x, y) => x.no !== y.no && overlap(inside(x), inside(y));
export const badgeOn = (badge, box) => overlap(inside(badge), inside(box, SLACK));
// the bends under a badge with a pill, which sits on a straight stretch: no bend of any connection under it
export const bendsUnder = (badge, connections) =>
  Object.entries(badge.pill ? connections : {}).flatMap(([no, pts]) =>
    pts
      .slice(1, -1)
      .filter((p) => overlap(inside(badge), seg(p, p)))
      .map((at) => ({ no, at })),
  );
