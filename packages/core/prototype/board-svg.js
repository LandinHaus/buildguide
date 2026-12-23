// Prototype of the BuildGuide board renderer without third-party code: plain SVG parts and an orthogonal A* router with a nudging pass.
// Same entry point (window.BuildGuideBoard(root, board, options)), same options, same DOM hooks as src/buildguide-board.ts,
// so the component and the browser tests run against it as they are. See README.md for how to try it.
(() => {
  const FONT = 'inherit'; // the drawing's text follows --ag-font through the canvas
  const PIN_TEXT = { '-': '−' };
  const DEFAULT_KIND = { fill: '#f1f5f9', stroke: '#17202a' };
  const SMALLEST = 8.5,
    PHONE = 560; // px: smallest font size drawn below, canvas width of a phone
  const NS = 'http://www.w3.org/2000/svg';
  // guide colors reach fill and stroke: only a hex value or a color name passes, so url(...) never makes a request
  const paint = (v, fallback) => (typeof v === 'string' && /^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(v) ? v : fallback);
  const inkOn = (fill) => {
    const n = /^#[0-9a-f]{6}$/i.test(fill) ? Number.parseInt(fill.slice(1), 16) : 0xffffff;
    return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 128 ? { fill: '#e2e8f0' } : {};
  };
  const end = (e) => {
    const at = e.indexOf(':');
    return [e.slice(0, at), e.slice(at + 1)];
  };
  const wheelPx = (delta, mode) => delta * [1, 16, 400][mode || 0];
  const wheelFactor = (delta, mode) => Math.exp(-Math.max(-30, Math.min(30, wheelPx(delta, mode))) * 0.01);

  // ---- router: obstacles in, one polyline per wire out -------------------------------------------------------------
  // obstacles: {id, x0, y0, x1, y1, pins: [{key, x, y, side}]}; a wire leaves its terminal towards `side`, a rectangle each part
  // wires: [{a: pin key, b: pin key}]; result: [[{x, y}, ...]] from terminal to terminal, every leg horizontal or vertical
  const SIDE = { top: 0, bottom: 1, left: 2, right: 3 };
  const STEP = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ]; // per heading; heading ^ 1 is the opposite one
  const q3 = (v) => Math.round(v * 1000);

  const heap = () => {
    const f = [],
      s = [];
    return {
      get size() {
        return f.length;
      },
      push(cost, state) {
        let i = f.push(cost) - 1;
        s.push(state);
        while (i) {
          const p = (i - 1) >> 1;
          if (f[p] <= cost) break;
          f[i] = f[p];
          s[i] = s[p];
          i = p;
        }
        f[i] = cost;
        s[i] = state;
      },
      pop() {
        const top = [f[0], s[0]],
          cost = f.pop(),
          state = s.pop();
        if (f.length) {
          let i = 0;
          for (;;) {
            let k = 2 * i + 1;
            if (k >= f.length) break;
            if (k + 1 < f.length && f[k + 1] < f[k]) k++;
            if (f[k] >= cost) break;
            f[i] = f[k];
            s[i] = s[k];
            i = k;
          }
          f[i] = cost;
          s[i] = state;
        }
        return top;
      },
    };
  };

  // drop repeated points and the middle one of three on a line
  const simplify = (pts) => {
    const out = [];
    for (const p of pts) {
      const last = out.at(-1);
      if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) continue;
      out.push({ x: p.x, y: p.y });
      const n = out.length;
      if (n > 2) {
        const [a, b, c] = out.slice(-3);
        if (
          (Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - c.x) < 0.01) ||
          (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - c.y) < 0.01)
        )
          out.splice(n - 2, 1);
      }
    }
    return out;
  };

  // the grid lines of one axis: every edge and terminal once, and the middle of wide gaps
  const axis = (list) => {
    const u = [...new Set(list.map(q3))].sort((p, q) => p - q).map((v) => v / 1000),
      out = [];
    u.forEach((v, i) => {
      if (i && v - u[i - 1] >= 16) out.push((v + u[i - 1]) / 2);
      out.push(v);
    });
    return out;
  };
  // every box grown by `buffer`, inside the board: the fences of the glands reach far above it, and a wire must not go round their tops
  function grown(obstacles, buffer, bounds) {
    const [W, H] = bounds ?? [Infinity, Infinity],
      inset = bounds ? 6 : -Infinity;
    return obstacles
      .map((b) => ({
        x0: Math.max(b.x0 - buffer, inset),
        y0: Math.max(b.y0 - buffer, inset),
        x1: Math.min(b.x1 + buffer, W - inset),
        y1: Math.min(b.y1 + buffer, H - inset),
      }))
      .filter((b) => b.x1 > b.x0 && b.y1 > b.y0);
  }
  // the point where a wire leaves the grown box of its terminal
  const stubOf = ({ x, y, dir, box }, buffer) =>
    [
      { x, y: box.y0 - buffer },
      { x, y: box.y1 + buffer },
      { x: box.x0 - buffer, y },
      { x: box.x1 + buffer, y },
    ][dir];
  // the outer grid lines: the border of the board, else a margin around the boxes
  function limits(boxes, bounds) {
    if (bounds) return { x: [6, bounds[0] - 6], y: [6, bounds[1] - 6] };
    return {
      x: [Math.min(...boxes.map((b) => b.x0)) - 24, Math.max(...boxes.map((b) => b.x1)) + 24],
      y: [Math.min(...boxes.map((b) => b.y0)) - 24, Math.max(...boxes.map((b) => b.y1)) + 24],
    };
  }
  // the grid of the free space: the edges of every box, the points where wires leave the terminals, the middle of wide gaps
  function gridOf(boxes, stubs, bounds) {
    const limit = limits(boxes, bounds),
      xs = axis([...boxes.flatMap((b) => [b.x0, b.x1]), ...stubs.map((p) => p.x), ...limit.x]),
      ys = axis([...boxes.flatMap((b) => [b.y0, b.y1]), ...stubs.map((p) => p.y), ...limit.y]);
    const ix = new Map(xs.map((v, i) => [q3(v), i])),
      iy = new Map(ys.map((v, i) => [q3(v), i]));
    const nx = xs.length,
      ny = ys.length,
      cw = nx - 1;
    const cell = new Uint8Array(cw * (ny - 1)); // 1: inside some box
    for (const b of boxes)
      for (let j = iy.get(q3(b.y0)); j < iy.get(q3(b.y1)); j++)
        cell.fill(1, j * cw + ix.get(q3(b.x0)), j * cw + ix.get(q3(b.x1)));
    // an edge is shut when both its sides are inside boxes; along the border of a box it is free
    const shutV = (i, row) => i > 0 && i < cw && cell[row * cw + i - 1] && cell[row * cw + i];
    const shutH = (col, j) => j > 0 && j < ny - 1 && cell[(j - 1) * cw + col] && cell[j * cw + col];
    return {
      nx,
      size: nx * ny,
      node: (p) => iy.get(q3(p.y)) * nx + ix.get(q3(p.x)),
      at: (n) => ({ x: xs[n % nx], y: ys[Math.trunc(n / nx)] }),
      // the nodes one step from `n` over an open edge, each with its direction
      around(n) {
        const i = n % nx,
          j = Math.trunc(n / nx);
        return STEP.flatMap(([dx, dy], d) => {
          const i2 = i + dx,
            j2 = j + dy;
          if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny) return [];
          const shut = dx ? shutH(Math.min(i, i2), j) : shutV(i, Math.min(j, j2));
          return shut ? [] : [[d, j2 * nx + i2]];
        });
      },
    };
  }

  // the wires on the grid so far: how many run along each edge, and straight through each node (horizontal, vertical)
  function traffic({ nx, size }) {
    const useH = new Uint16Array(size),
      useV = new Uint16Array(size),
      pass = new Uint16Array(size * 2);
    const edge = (n, d) => (d < 2 ? [useV, d ? n : n - nx] : [useH, d === 3 ? n : n - 1]);
    return {
      shared(n, d) {
        const [use, at] = edge(n, d);
        return use[at];
      },
      crossed: (n, d) => pass[n * 2 + (d < 2 ? 0 : 1)],
      add(states) {
        states.forEach((s, k) => {
          if (!k) return;
          const [use, at] = edge(states[k - 1] >> 2, s & 3);
          use[at]++;
          if (k < states.length - 1 && (states[k + 1] & 3) === (s & 3)) pass[(s >> 2) * 2 + ((s & 3) < 2 ? 1 : 0)]++;
        });
      },
    };
  }
  const apart = (p, q) => Math.abs(q.x - p.x) + Math.abs(q.y - p.y);

  // what a way of `wire` costs: its length, each bend, each crossing of a routed wire and each edge another wire uses
  function costs(grid, used, wire, { bend, cross, share }) {
    const start = grid.node(wire.stubs[0]),
      goal = grid.node(wire.stubs[1]),
      want = wire.ends[1].dir ^ 1,
      aim = grid.at(goal);
    return {
      start,
      goal,
      // at least this much from node `n` to the goal
      ahead: (n) => apart(grid.at(n), aim),
      // into the terminal after arriving with heading `hd`
      arrival: (hd) => (hd === want ? 0 : bend),
      // up to node `n2`, one step in direction `d` from node `n`, which was reached with heading `hd` for `spent`
      step(spent, n, n2, [hd, d]) {
        const len = apart(grid.at(n), grid.at(n2));
        let c = spent + len;
        if (d !== hd) c += bend;
        else if (n !== start && used.crossed(n, d)) c += cross;
        return used.shared(n, d) ? c + (share + len / 2) : c;
      },
    };
  }
  // A* over states of (node, heading), node * 4 + heading, from the stub of the first terminal to that of the second:
  // the states of the best way, null when there is none
  function search(grid, used, wire, o) {
    const { start, goal, ahead, arrival, step } = costs(grid, used, wire, o),
      dist = new Float64Array(grid.size * 4).fill(Infinity),
      prev = new Int32Array(grid.size * 4),
      open = heap();
    const reach = (s, from, c) => {
      if (c >= dist[s]) return;
      dist[s] = c;
      prev[s] = from;
      open.push(c + ahead(s >> 2), s);
    };
    reach(start * 4 + wire.ends[0].dir, -1, 0);
    let best = Infinity,
      last = -1;
    while (open.size) {
      const [f, s] = open.pop(),
        n = s >> 2,
        hd = s & 3;
      if (f >= best) break;
      if (f > dist[s] + ahead(n) + 1e-9) continue; // a state that was improved after it was queued
      if (n === goal) {
        const total = dist[s] + arrival(hd);
        if (total < best) [best, last] = [total, s];
        continue;
      }
      for (const [d, n2] of grid.around(n)) if (d !== (hd ^ 1)) reach(n2 * 4 + d, s, step(dist[s], n, n2, [hd, d]));
    }
    if (last < 0) return null;
    const states = [];
    for (let s = last; s >= 0; s = prev[s]) states.unshift(s);
    return states;
  }

  // the order in which wires are routed: by the distance of their terminals, or as given
  const ORDER = { short: 1, long: -1 };
  function attempt(obstacles, wires, buffer, o) {
    const runs = wires.map((ends) => ({ ends, stubs: ends.map((p) => stubOf(p, buffer)) })),
      grid = gridOf(
        grown(obstacles, buffer, o.bounds),
        runs.flatMap((r) => r.stubs),
        o.bounds,
      ),
      used = traffic(grid),
      result = [];
    const span = (w) => apart(...wires[w]) * (ORDER[o.order] ?? 0);
    const order = wires.map((_, w) => w).sort((a, b) => span(a) - span(b) || a - b);
    for (const w of order) {
      const states = search(grid, used, runs[w], o);
      if (states) used.add(states);
      result[w] = states && simplify([wires[w][0], ...states.map((s) => grid.at(s >> 2)), wires[w][1]]);
    }
    return result;
  }

  // the legs of every path that run across `perp`, each with its place `c` and its extent; the legs at the terminals are fixed
  function legsOf(paths, perp, along) {
    const segs = [];
    for (const [w, pts] of paths.entries())
      pts.slice(0, -1).forEach((p, k) => {
        const q = pts[k + 1];
        if (Math.abs(p[perp] - q[perp]) >= 0.01 || Math.abs(p[along] - q[along]) <= 0.01) return;
        segs.push({
          w,
          k,
          fixed: !k || k === pts.length - 2,
          c: p[perp],
          lo: Math.min(p[along], q[along]),
          hi: Math.max(p[along], q[along]),
        });
      });
    return segs;
  }
  // the legs that run side by side closer than `gap`, as groups
  function bundles(segs, gap) {
    const parent = segs.map((_, i) => i),
      find = (i) => {
        while (parent[i] !== i) i = parent[i];
        return i;
      };
    const beside = (a, b) => Math.abs(a.c - b.c) < gap - 0.5 && Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) > 1;
    for (const [i, a] of segs.entries())
      for (let j = i + 1; j < segs.length; j++) if (beside(a, segs[j])) parent[find(i)] = find(j);
    return [...Map.groupBy(segs, (_, i) => find(i)).values()];
  }
  // the free room around a group of legs, up to the next parts on both sides
  function roomAround(members, obstacles, perp, along) {
    const cs = members.map((s) => s.c),
      cMin = Math.min(...cs) + 0.5,
      cMax = Math.max(...cs) - 0.5,
      from = Math.min(...members.map((s) => s.lo)),
      to = Math.max(...members.map((s) => s.hi));
    let low = -Infinity,
      high = Infinity;
    for (const b of obstacles) {
      if (b[`${along}0`] >= to || b[`${along}1`] <= from) continue;
      const [near, far] = [b[`${perp}0`], b[`${perp}1`]];
      if (far <= cMin) low = Math.max(low, far);
      else if (near >= cMax) high = Math.min(high, near);
    }
    return [low, high];
  }
  function spread(members, [low, high], move, gap) {
    const pinned = members.filter((s) => s.fixed).map((s) => s.c),
      m = 4,
      room = high - low - 2 * m;
    if (room < 0) return;
    const step = Math.min(gap, room / (members.length - 1)),
      span = step * (members.length - 1),
      mean = members.reduce((t, s) => t + s.c, 0) / members.length;
    let at = Math.min(Math.max(mean - span / 2, low + m), high - m - span);
    // a leg that came from and goes to the lower side lies below the others: fewer crossings
    for (const s of members
      .filter((s) => !s.fixed)
      .sort((a, b) => move.side(a) - move.side(b) || a.c - b.c || a.w - b.w)) {
      for (const f of pinned) if (Math.abs(at - f) < step - 0.5) at = f + step;
      move.to(s, at);
      at += step;
    }
  }
  // a jog of a few pixels between two parallel legs, left by two nudges, is straightened
  function straighten(pts) {
    for (let i = 1; i < pts.length - 3; i++) {
      const [p, q, r] = [pts[i], pts[i + 1], pts[i + 2]],
        [axis, other] = Math.abs(p.y - q.y) < 0.01 ? ['x', 'y'] : ['y', 'x'];
      if (
        Math.abs(p[other] - q[other]) < 0.01 &&
        Math.abs(p[axis] - q[axis]) < 3 &&
        Math.abs(q[axis] - r[axis]) < 0.01
      ) {
        q[axis] = r[axis] = p[axis];
      }
    }
  }
  // Parallel legs that run side by side are spread over the room between the parts. The legs at the terminals stay where they are
  // and the others keep clear of them.
  // shortcut: one pass, horizontal legs then vertical ones; the legs of a group keep to the room between the parts and do not look at each other's bends, upgrade to a nudging graph if crossings between groups show
  function nudge(paths, obstacles, o) {
    for (const [perp, along] of [
      ['y', 'x'],
      ['x', 'y'],
    ]) {
      const move = {
        // -2 to 2: the sides a leg comes from and goes to
        side: ({ w, k, c }) => Math.sign(paths[w][k - 1][perp] - c) + Math.sign(paths[w][k + 2][perp] - c),
        to({ w, k }, at) {
          paths[w][k][perp] = paths[w][k + 1][perp] = at;
        },
      };
      for (const members of bundles(legsOf(paths, perp, along), o.gap))
        if (members.length > 1 && members.some((s) => !s.fixed))
          spread(members, roomAround(members, obstacles, perp, along), move, o.gap);
    }
    for (const pts of paths) straighten(pts);
    return paths.map(simplify);
  }

  function route(obstacles, wires, options = {}) {
    // shortest wires first: they take the direct ways, the long ones go round
    const o = { levels: [14, 8, 4, 0], gap: 14, bend: 80, cross: 500, share: 50, order: 'short', ...options };
    const pins = {};
    for (const b of obstacles) for (const p of b.pins) pins[p.key] = { ...p, dir: SIDE[p.side], box: b };
    const ends = wires.map((w) => [pins[w.a], pins[w.b]]);
    let paths = [];
    // the room between parts shrinks with the buffer around them: the widest that finds a route for every wire wins
    if (wires.length)
      for (const buffer of o.levels) {
        paths = attempt(obstacles, ends, buffer, o);
        if (paths.every(Boolean)) break;
      }
    // no way round: the straight line, which is not orthogonal and shows
    paths = paths.map((p, i) => p ?? ends[i].map((q) => ({ x: q.x, y: q.y })));
    return nudge(paths, obstacles, o);
  }

  // ---- renderer ------------------------------------------------------------------------------------------------------
  const cachedRoutes = new Map();
  const svg = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, v);
    parent?.appendChild(e);
    return e;
  };
  const sel = (tag, selector, attrs, parent) => svg(tag, { 'joint-selector': selector, ...attrs }, parent);
  const text = (selector, content, attrs, parent) => {
    const t = sel('text', selector, { 'font-family': FONT, ...attrs }, parent);
    t.textContent = content;
    return t;
  };
  const length = (pts) => pts.slice(1).reduce((t, p, i) => t + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);
  // the point at arc length `at` of a polyline, with the heading of its leg
  function along(pts, at) {
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1],
        q = pts[i],
        len = Math.hypot(q.x - p.x, q.y - p.y);
      if (at <= len || i === pts.length - 1) {
        const t = len ? Math.min(at, len) / len : 0;
        return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, angle: Math.atan2(q.y - p.y, q.x - p.x) };
      }
      at -= len;
    }
    return undefined; // fewer than two points
  }
  // a polyline with its corners rounded: the line to the start of each curve, a curve around the corner
  function rounded(pts, radius) {
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]],
        toward = (p, r) => {
          const len = Math.hypot(p.x - b.x, p.y - b.y) || 1;
          return { x: b.x + ((p.x - b.x) / len) * r, y: b.y + ((p.y - b.y) / len) * r };
        };
      const p1 = toward(a, Math.min(radius, Math.hypot(a.x - b.x, a.y - b.y) / 2)),
        p2 = toward(c, Math.min(radius, Math.hypot(c.x - b.x, c.y - b.y) / 2));
      d += ` L ${p1.x} ${p1.y} C ${b.x} ${b.y} ${b.x} ${b.y} ${p2.x} ${p2.y}`;
    }
    return `${d} L ${pts.at(-1).x} ${pts.at(-1).y}`;
  }

  const kindOf = (B, p) => {
    const k = { ...DEFAULT_KIND, ...B.kinds?.[p.kind] };
    return {
      ...k,
      fill: paint(k.fill, DEFAULT_KIND.fill),
      stroke: paint(k.stroke, DEFAULT_KIND.stroke),
      band: k.band === true || paint(k.band),
    };
  };
  // the look of a connection; a diode has its own
  const colorOf = (B, c) => {
    const k = B.colors?.[c.color],
      outline = paint(k?.outline, '#1f2937');
    if (k?.diode) return { diode: true, line: '#9ca3af', width: 3, outline, edge: '#4b5563', edgeWidth: 5 };
    const width = k?.width || 4;
    return { line: paint(k?.line, '#64748b'), width, outline, edge: outline, edgeWidth: width + 3 };
  };

  // ---- the parts of the drawing: each function adds its elements to `cells` and what the router keeps wires off to `boxes` ----
  /** The empty drawing: its layers and what the other functions keep of it. */
  function sheet([W, H]) {
    const holder = document.createElement('div');
    holder.className = 'joint-paper';
    holder.style.userSelect = 'none'; // a drag pans the board, it selects no text
    const canvas = svg('svg', { width: W, height: H }, holder),
      layers = svg('g', { class: 'joint-layers' }, canvas);
    return {
      holder,
      canvas,
      layers,
      cells: svg('g', { class: 'joint-cells-layer' }, layers),
      labelsLayer: svg('g', { class: 'joint-labels-layer' }, layers),
      boxes: [], // {id, x0, y0, x1, y1, pins}
      partEls: {},
      portEls: {},
    };
  }
  const cell = (type, id, [x, y], parent) =>
    svg(
      'g',
      { class: 'joint-cell joint-element', 'model-id': id, 'data-type': type, transform: `translate(${x},${y})` },
      parent,
    );
  function caption(s, id, [x, y], { content, width, fill, size = 14 }) {
    text(
      'label',
      content,
      {
        x: 0,
        y: 14,
        'font-size': size,
        'font-weight': 700,
        fill,
        stroke: '#ffffff',
        'stroke-width': 4,
        'paint-order': 'stroke',
      },
      cell('buildguide.Caption', id, [x, y], s.cells),
    );
    s.boxes.push({ id, x0: x, y0: y, x1: x + width, y1: y + 18, pins: [] });
  }
  // an area (frame: false = a zone title inside another area)
  function addArea(s, key, a) {
    const frame = a.frame !== false,
      fill = paint(a.color, '#64748b'),
      [x, y] = a.at;
    if (frame)
      sel(
        'rect',
        'body',
        {
          width: a.size[0],
          height: a.size[1],
          rx: 12,
          fill: '#f8fafc',
          stroke: fill,
          'stroke-width': 1.5,
          'stroke-dasharray': '6 5',
        },
        cell('buildguide.Area', 'area-' + key, a.at, s.cells),
      );
    const title = { content: a.title, width: a.title.length * 8, fill };
    caption(s, 'caption-' + key, frame ? [x + 14, y + 10] : a.at, title);
    for (const [gx, name] of a.glands || [])
      caption(s, 'gland-' + name, [gx + 26, y - 9], { content: name, width: 22, fill, size: 12 });
  }
  function addProp(s, p, i) {
    const id = 'prop-' + i,
      [w, h] = p.size,
      g = cell('standard.Rectangle', id, p.at, s.cells);
    sel('rect', 'body', { width: w, height: h, rx: 4, fill: '#e5e7eb', stroke: '#475569', 'stroke-width': 2 }, g);
    text(
      'label',
      p.name,
      {
        x: w / 2,
        y: h / 2,
        'text-anchor': 'middle',
        dy: '.35em',
        'font-size': 12,
        'font-weight': 600,
        fill: '#475569',
      },
      g,
    );
    s.boxes.push({ id, x0: p.at[0], y0: p.at[1], x1: p.at[0] + w, y1: p.at[1] + h, pins: [] });
  }

  // where a terminal sits, in board coordinates: spread evenly along its side, the kind may move it in
  const portAt = (B, id, pin) => {
    const p = B.parts[id],
      { inset = 0, offset = {} } = kindOf(B, p),
      [w, h] = p.size;
    const side = Object.keys(p.ports).find((s) => p.ports[s].includes(pin)),
      list = p.ports[side],
      t = (list.indexOf(pin) + 0.5) / list.length;
    const [x, y] = {
      left: [inset, t * h],
      right: [w - inset, t * h],
      top: [t * w, offset.top || 0],
      bottom: [t * w, h + (offset.bottom || 0)],
    }[side];
    return { x: p.at[0] + x, y: p.at[1] + y, side };
  };
  // a terminal: its name in a ring, or a dot in the color of its core
  function terminal(pin, [x, y], core, parent) {
    const port = svg('g', { class: 'joint-port', transform: `translate(${x},${y})` }, parent);
    return [
      sel(
        'circle',
        'pb',
        core ? { r: 6, fill: core, stroke: core } : { r: 9.5, fill: '#e5e7eb', stroke: '#9ca3af', 'stroke-width': 1 },
        port,
      ),
      text(
        'pt',
        core ? '' : PIN_TEXT[pin] || pin,
        {
          'text-anchor': 'middle',
          y: 3.6,
          'font-size': pin.length > 2 ? 8.5 : 10,
          'font-weight': 700,
          fill: '#475569',
          'pointer-events': 'none',
        },
        port,
      ),
    ];
  }
  const bodyOf = (p, k) =>
    k.round
      ? { fill: paint(p.color, k.fill), stroke: k.stroke, rx: p.size[0] / 2 }
      : { fill: k.fill, stroke: k.stroke, ...(k.rx != null && { rx: k.rx }) };
  const bandOf = ({ band }, [w, h]) =>
    band ? { x: w - 14, y: 0, width: 7, height: h, fill: band === true ? '#d1d5db' : band } : { display: 'none' };
  // body, band, title and label of a part; a title or label on a side with terminals is drawn inside the part
  function partShape(p, k, g) {
    const [w, h] = p.size,
      body = bodyOf(p, k),
      { top, bottom } = p.ports || {};
    sel('rect', 'body', { width: w, height: h, rx: 6, 'stroke-width': 1.5, ...body }, g);
    sel('rect', 'band', bandOf(k, p.size), g);
    text(
      'title',
      p.name || '',
      {
        x: w / 2,
        y: top ? 24 : -10,
        'text-anchor': 'middle',
        'font-size': 14,
        'font-weight': 800,
        fill: '#17202a',
        ...(top && inkOn(body.fill)),
      },
      g,
    );
    text(
      'sub',
      p.sub || '',
      {
        x: w / 2,
        y: bottom ? h - 14 : h + 17,
        'text-anchor': 'middle',
        'font-size': 11.5,
        'font-weight': 600,
        fill: '#5b6672',
        ...(bottom && inkOn(body.fill)),
      },
      g,
    );
  }
  // a title or label on a side without terminals lies outside the part and belongs to its rectangle; terminal circles sit on the edge, so a side with terminals is padded
  function partBox(id, p, k, pins) {
    const margin = (side, label) => {
      if (p.ports?.[side]) return k.inset ? 0 : 14;
      return label ? 22 : 0;
    };
    return {
      id,
      x0: p.at[0] - margin('left'),
      y0: p.at[1] - margin('top', p.name),
      x1: p.at[0] + p.size[0] + margin('right'),
      y1: p.at[1] + p.size[1] + margin('bottom', p.sub),
      pins,
    };
  }
  function addPart(s, B, id) {
    const p = B.parts[id],
      k = kindOf(B, p),
      g = cell('buildguide.Part', id, p.at, s.cells),
      pins = [];
    s.partEls[id] = g;
    partShape(p, k, g);
    for (const pin of Object.values(p.ports || {}).flat()) {
      const at = portAt(B, id, pin),
        key = id + ':' + pin;
      s.portEls[key] = terminal(pin, [at.x - p.at[0], at.y - p.at[1]], paint(k.pins?.[pin]), g);
      pins.push({ key, ...at });
    }
    s.boxes.push(partBox(id, p, k, pins));
  }
  // the walls of a box with glands: connections leave it only through the gaps, tall fences between the glands outside keep each cable in its own channel
  function addWalls(boxes, key, a) {
    const [x0, y0] = a.at,
      x1 = x0 + a.size[0],
      y1 = y0 + a.size[1],
      t = 4,
      gap = 36;
    const wall = (xa, ya, xb, yb) =>
      boxes.push({ id: 'wall-' + key + boxes.length, x0: xa, y0: ya, x1: xb, y1: yb, pins: [] });
    const gx = a.glands.map((g) => g[0]).sort((p, q) => p - q);
    let x = x0 - t;
    for (const g of gx) {
      wall(x, y0 - t, g - gap, y0 + t);
      x = g + gap;
    }
    wall(x, y0 - t, x1 + t, y0 + t);
    wall(x0 - t, y1 - t, x1 + t, y1 + t);
    wall(x0 - t, y0 - t, x0 + t, y1 + t);
    wall(x1 - t, y0 - t, x1 + t, y1 + t);
    for (let i = 1; i < gx.length; i++) {
      const m = (gx[i - 1] + gx[i]) / 2;
      wall(m - 2, -5000, m + 2, y0);
    }
  }
  /** Everything but the connections. */
  function furnish(s, B) {
    const areas = Object.entries(B.areas || {});
    for (const [key, a] of areas) addArea(s, key, a);
    for (const [i, p] of (B.props || []).entries()) addProp(s, p, i);
    s.wires = svg('g', { class: 'joint-wires-layer' }, s.cells); // above the frames, titles and props, below the parts: terminal numbers stay readable
    for (const id of Object.keys(B.parts || {})) addPart(s, B, id);
    for (const [key, a] of areas) if (a.glands) addWalls(s.boxes, key, a);
  }

  // ---- the connections ------------------------------------------------------------------------------------------------
  // a diode drawn as a part across two terminals: it loops around a part whose kind says so, else it hangs above or below
  function diodeLine(B, c) {
    const [id, sourcePin] = end(c.a),
      [to, targetPin] = end(c.b),
      part = B.parts[id],
      around = kindOf(B, part).diodeLoop === 'around',
      source = portAt(B, id, sourcePin),
      target = portAt(B, id, targetPin),
      top = part.at[1] - (around ? 34 : 45);
    let bends;
    if (around) {
      const left = part.at[0] - 14,
        right = part.at[0] + part.size[0] + 14;
      bends = [
        { x: right, y: source.y },
        { x: right, y: top },
        { x: left, y: top },
        { x: left, y: target.y },
      ];
    } else {
      const y = source.side === 'bottom' ? part.at[1] + part.size[1] + 36 : top;
      bends = [
        { x: source.x, y },
        { x: target.x, y },
      ];
    }
    return [source, ...bends, portAt(B, to, targetPin)];
  }
  /** One polyline per visible connection: diodes have their own, the others come from the router. */
  function linesOf({ B, options, visible, boxes }) {
    const isDiode = (c) => colorOf(B, c).diode,
      key = options.key + ':' + visible.map((c) => c.no).join(','),
      t0 = performance.now();
    if (!cachedRoutes.has(key)) {
      const plain = visible.filter((c) => !isDiode(c)).map((c) => ({ a: c.a, b: c.b }));
      cachedRoutes.set(key, route(boxes, plain, { bounds: B.size }));
    }
    window.BuildGuideBoard.routeMs = performance.now() - t0;
    const routed = cachedRoutes.get(key).values();
    return visible.map((c) => (isDiode(c) ? diodeLine(B, c) : routed.next().value));
  }

  function highlight(s, no, hot) {
    const l = s.links[no];
    if (!l) return;
    l.outline.setAttribute('stroke-width', hot ? 11 : l.color.edgeWidth);
    l.outline.setAttribute('stroke', l.color.edge);
    l.outline.classList.toggle('ag-hot', hot); // --ag-board-outline
  }
  function spoken({ options: { label, done } }, c, diode) {
    const ring = diode ? '; ring at ' + label(c, 'a') : '';
    return c.no + ': ' + label(c, 'a') + ' to ' + label(c, 'b') + ring + (done?.(c.no) ? '; checked' : '');
  }
  function link(s, c, pts) {
    const color = colorOf(s.B, c);
    const g = svg(
      'g',
      {
        class: 'joint-cell joint-link',
        'model-id': 'c' + c.no,
        'data-type': 'standard.DoubleLink',
        'data-connection': c.no,
        role: 'button',
        tabindex: 0,
        'aria-label': spoken(s, c, color.diode),
      },
      s.wires,
    );
    const d = rounded(pts, 8);
    const path = (selector, stroke, width) =>
      sel('path', selector, { d, fill: 'none', 'stroke-linejoin': 'round', stroke, 'stroke-width': width }, g);
    path('wrapper', 'transparent', 12);
    const outline = path('outline', color.edge, color.edgeWidth);
    path('line', color.line, color.width);
    // the labels sit in their own layer above the parts, so a number is never hidden under a terminal
    const labels = svg('g', { class: 'joint-link', 'model-id': 'c' + c.no }, s.labelsLayer);
    s.links[c.no] = { g, outline, labels, color };
    listen(s, c);
    if (color.diode) diodePart(s, c, pts);
  }
  function listen(s, c) {
    const { g, labels } = s.links[c.no],
      { select } = s.options;
    g.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        select(c.no);
      }
    });
    for (const e of [g, labels]) {
      e.addEventListener('click', () => select(c.no));
      e.addEventListener('mouseenter', () => highlight(s, c.no, true));
      e.addEventListener('mouseleave', () => highlight(s, c.no, c.no === s.selected.no));
    }
  }
  const labelText = { 'font-weight': 800, fill: '#17202a', 'text-anchor': 'middle', dy: '.35em' };
  // the check mark of a done connection in front of its number
  const numbered = ({ options }, c) => (options.done?.(c.no) ? '✓ ' : '') + c.no;
  // the diode itself: dark body, ring towards the source end; the name stays upright, just beside the body
  function diodePart(s, c, pts) {
    const { labels } = s.links[c.no],
      m = along(pts, length(pts) / 2),
      turned = `translate(${m.x},${m.y}) rotate(${(m.angle * 180) / Math.PI})`,
      body = svg('g', { class: 'label', transform: turned }, labels);
    sel('rect', 'body', { x: -17, y: -8, width: 34, height: 16, rx: 4, fill: '#111827' }, body);
    sel('rect', 'ring', { x: -13, y: -8, width: 6, height: 16, fill: '#d1d5db' }, body);
    const [part, pin] = end(c.a),
      lift = s.B.parts[part].ports.bottom?.includes(pin) ? -18 : 18,
      beside = `translate(${m.x + Math.sin(m.angle) * -lift},${m.y + Math.cos(m.angle) * lift})`,
      name = svg('g', { class: 'label', transform: beside }, labels);
    text('name', numbered(s, c), { 'font-size': 13, ...labelText }, name);
  }
  // the number of a connection in its pill
  function badge(s, c, at) {
    const { labels, color } = s.links[c.no],
      g = svg('g', { class: 'label', transform: `translate(${at.x},${at.y})` }, labels),
      fill = s.options.done?.(c.no) ? '#e1f7df' : '#ffffff';
    const pill = sel('rect', 'pill', { rx: 9, ry: 9, fill, stroke: color.outline, 'stroke-width': 1.5 }, g);
    const b = text('num', numbered(s, c), { 'font-size': 12, ...labelText }, g).getBBox();
    for (const [k, v] of Object.entries({ x: b.x - 7, y: b.y - 3, width: b.width + 14, height: b.height + 6 }))
      pill.setAttribute(k, v);
  }

  const stretches = (line, grow) =>
    line.slice(1).map((q, k) => ({
      x0: Math.min(line[k].x, q.x) - grow,
      y0: Math.min(line[k].y, q.y) - grow,
      x1: Math.max(line[k].x, q.x) + grow,
      y1: Math.max(line[k].y, q.y) + grow,
    }));
  const free = (box, others) => !others.some((o) => box.x0 < o.x1 && o.x0 < box.x1 && box.y0 < o.y1 && o.y0 < box.y1);
  // the spots on a line where a number may sit, the longest stretches first, then nearer the ends
  const spotsOn = (line) =>
    line
      .slice(1)
      .flatMap((q, k) => {
        const p = line[k],
          long = Math.hypot(q.x - p.x, q.y - p.y);
        return [0.5, 0.35, 0.65, 0.2, 0.8].map((t) => ({
          x: p.x + (q.x - p.x) * t,
          y: p.y + (q.y - p.y) * t,
          long,
          room: long * Math.min(t, 1 - t),
        }));
      })
      .sort((u, v) => v.long - u.long);
  // a number goes on a straight stretch, clear of bends, parts, labels, other numbers (`fixed`) and other connections (`near`);
  // the longest stretches first, then a spot nearer the ends, then one beside another connection
  // shortcut: the box of a number is a fixed 30 x 24 px (48 wide with a check mark), enough for two digits
  function spotFor(line, hw, fixed, near) {
    const spots = spotsOn(line);
    for (const [room, others] of [
      [20, [...fixed, ...near]],
      [20, fixed],
      [10, fixed],
    ]) {
      const spot = spots.find(
        (s) => s.room >= room && free({ x0: s.x - hw, y0: s.y - 12, x1: s.x + hw, y1: s.y + 12 }, others),
      );
      if (spot) return spot;
    }
    return along(line, length(line) / 2);
  }
  function placeNumbers(s, lines) {
    const bends = lines.flatMap((line) =>
        line.slice(1, -1).map((p) => ({ x0: p.x - 1, y0: p.y - 1, x1: p.x + 1, y1: p.y + 1 })),
      ),
      taken = [...s.boxes, ...bends];
    s.visible.forEach((c, i) => {
      if (colorOf(s.B, c).diode) return;
      const hw = s.options.done?.(c.no) ? 24 : 15,
        near = lines.flatMap((line, j) => (j === i ? [] : stretches(line, 5))),
        at = spotFor(lines[i], hw, taken, near);
      badge(s, c, at);
      taken.push({ x0: at.x - hw - 2, y0: at.y - 14, x1: at.x + hw + 2, y1: at.y + 14 });
    });
  }

  function shownBy({ scope }, B, step, selected) {
    if (scope === 'all') return B.steps.flatMap((s) => s.connections);
    return scope === 'single' ? [selected] : step;
  }
  // fades the parts without a shown connection and marks the terminals of the selected one
  function showParts({ partEls, portEls, visible, selected }) {
    const used = new Set(visible.flatMap((c) => [end(c.a)[0], end(c.b)[0]]));
    for (const [id, el] of Object.entries(partEls)) el.setAttribute('opacity', used.has(id) ? 1 : 0.65);
    for (const pin of new Set([selected.a, selected.b])) {
      const [pb, pt] = portEls[pin];
      pb.setAttribute('stroke-width', 3); // colours from --ag-board-terminal, -bg and -ink (buildguide.css)
      pb.classList.add('ag-terminal');
      pt.classList.add('ag-terminal');
    }
  }
  function connect(s, view) {
    const { root, visible, selected } = s,
      lines = linesOf(s);
    for (const [i, c] of visible.entries()) link(s, c, lines[i]);
    placeNumbers(s, lines);
    s.links[s.options.focus]?.g.focus({ preventScroll: true });
    highlight(s, selected.no, true);
    // a drawing wider than the canvas opens on the selected connection
    const line = lines[visible.indexOf(selected)],
      from = line[0],
      to = line.at(-1);
    root.scrollLeft = ((from.x + to.x) / 2) * view.scale - root.clientWidth / 2;
    root.scrollTop = ((from.y + to.y) / 2) * view.scale - root.clientHeight / 2;
    root.dataset.ready = 'true';
  }
  function unrouted(root, error) {
    console.error(error);
    const note = document.createElement('p');
    note.className = 'ag-board-error';
    note.textContent = 'Router unavailable. Use the labelled connection list below.';
    root.appendChild(note);
    root.dataset.ready = 'error';
  }

  // ---- zoom, print and gestures -----------------------------------------------------------------------------------------
  /** The scale of the drawing in its canvas. */
  function viewport(s) {
    const { root, holder, canvas, layers, options } = s,
      [W, H] = s.B.size;
    let readable = 1;
    const view = {
      scale: 1,
      // 0 = below PHONE px the drawing is wide enough for its smallest text (SMALLEST) to show at the canvas font size (--ag-text-small) and pans, else it fits
      zoomFactor: options.zoom,
      shown: 1,
      setScale(scale) {
        view.scale = scale;
        holder.style.width = W * scale + 'px';
        holder.style.height = H * scale + 'px';
        canvas.setAttribute('width', W * scale);
        canvas.setAttribute('height', H * scale);
        layers.setAttribute('transform', `matrix(${scale},0,0,${scale},0,0)`);
      },
      fit() {
        if (s.disposed) return;
        const whole = Math.min(root.clientWidth / W, root.clientHeight / H);
        if (!(whole > 0)) return; // hidden: the resize on showing draws it
        readable =
          root.clientWidth < PHONE
            ? Math.max(1, Number.parseFloat(getComputedStyle(root).fontSize) / SMALLEST / whole)
            : 1;
        view.shown = view.zoomFactor || readable;
        view.setScale(whole * view.shown);
      },
      // zoom to `next` (1, the whole board, up to the maximum of the buttons), the board point under the page point `from` moves to `to`
      zoomTo(next, from, to = from) {
        const { left, top } = holder.getBoundingClientRect(),
          before = view.scale;
        view.zoomFactor = Math.min(Math.max(1, next), Math.max(3, readable * 1.5));
        view.fit();
        const r = holder.getBoundingClientRect(),
          grow = view.scale / before;
        root.scrollLeft += r.left + (from.x - left) * grow - to.x;
        root.scrollTop += r.top + (from.y - top) * grow - to.y;
        options.zoomed?.(view.zoomFactor);
        return view.zoomFactor;
      },
    };
    return view;
  }
  // the point between two fingers and their distance
  function pinchOf(touches) {
    const [a, b] = [...touches.values()];
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
    };
  }
  // mouse and pen dragging pans the zoomed canvas; one finger scrolls it natively and the page takes over at its edge; two fingers pinch and pan
  function draggable(root, view) {
    let drag, pinch;
    const touches = new Map();
    root.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch') {
        touches.set(event.pointerId, event);
        pinch = touches.size === 2 ? pinchOf(touches) : null;
        return;
      }
      if (event.target.closest('.joint-link')) return; // connections and their numbers stay clickable
      drag = { x: event.clientX, y: event.clientY, left: root.scrollLeft, top: root.scrollTop };
      root.setPointerCapture(event.pointerId);
    });
    root.addEventListener('pointermove', (event) => {
      if (touches.has(event.pointerId)) {
        touches.set(event.pointerId, event);
        if (pinch) {
          const now = pinchOf(touches);
          view.zoomTo((view.shown * now.apart) / pinch.apart, pinch, now);
          pinch = now;
        }
      }
      if (!drag) return;
      root.scrollLeft = drag.left + drag.x - event.clientX;
      root.scrollTop = drag.top + drag.y - event.clientY;
    });
    const release = (event) => {
      drag = null;
      touches.delete(event.pointerId);
      pinch = null;
    };
    root.addEventListener('pointerup', release);
    root.addEventListener('pointercancel', release);
  }
  // scrolls the nearest ancestor that can move that way, the page last; false when none can
  function scrollAround(root, dy) {
    for (let e = root.parentElement; e; e = e.parentElement) {
      const { overflowY } = getComputedStyle(e),
        body = e === document.body;
      if (body && overflowY === 'hidden') return false; // the page behind a fullscreen board stays locked
      if (!body && !/auto|scroll/.test(overflowY)) continue;
      const to = body ? document.scrollingElement : e;
      if (dy < 0 ? to.scrollTop > 0 : to.scrollTop + to.clientHeight + 1 < to.scrollHeight) {
        to.scrollBy(0, dy);
        return true;
      }
    }
    return false;
  }
  // ctrl or cmd with the wheel (and a trackpad pinch) zooms around the pointer; a plain vertical wheel scrolls around the board and keeps it still
  function wheelable(root, view) {
    root.addEventListener(
      'wheel',
      (event) => {
        const { deltaX, deltaY, deltaMode } = event;
        if (event.ctrlKey || event.metaKey)
          view.zoomTo(view.shown * wheelFactor(deltaY, deltaMode), { x: event.clientX, y: event.clientY });
        else if (Math.abs(deltaY) < Math.abs(deltaX) || root.scrollHeight <= root.clientHeight) return;
        else if (!scrollAround(root, wheelPx(deltaY, deltaMode))) return;
        event.preventDefault();
      },
      { passive: false },
    );
  }

  window.BuildGuideBoard = (root, B, options) => {
    const { connections } = B.steps[options.step],
      selected = connections[options.wire],
      visible = shownBy(options, B, connections, selected);
    const s = { root, B, options, selected, visible, links: {}, disposed: false, ...sheet(B.size) };
    furnish(s, B);
    root.appendChild(s.holder);
    root.setAttribute('aria-label', options.name + '. Select a numbered connection to inspect it.');
    showParts(s);
    const view = viewport(s),
      observer = new ResizeObserver(view.fit);
    observer.observe(root);
    view.fit();
    try {
      connect(s, view);
    } catch (error) {
      unrouted(root, error);
    }
    // printing: the whole board at page width
    const beforePrint = () => view.setScale(Math.min(700 / B.size[0], 700 / B.size[1]));
    addEventListener('beforeprint', beforePrint);
    addEventListener('afterprint', view.fit);
    draggable(root, view);
    wheelable(root, view);
    return {
      destroy() {
        s.disposed = true;
        observer.disconnect();
        removeEventListener('beforeprint', beforePrint);
        removeEventListener('afterprint', view.fit);
        s.holder.remove();
      },
      zoomBy(step) {
        const r = root.getBoundingClientRect();
        return view.zoomTo(view.shown + step, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
      },
      fit() {
        view.zoomFactor = 1;
        view.fit();
        root.scrollTo(0, 0);
      },
      highlight: (no, hot) => highlight(s, no, hot),
      // the shipped renderer updates its paper in place; this one draws again at the same zoom
      update(next) {
        this.destroy();
        Object.assign(this, window.BuildGuideBoard(root, B, { ...next, zoom: view.zoomFactor }));
      },
    };
  };
  window.BuildGuideBoard.wheelFactor = wheelFactor; // for the unit tests
  window.BuildGuideBoard.route = route;
})();
