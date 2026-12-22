// BuildGuide board renderer: JointJS parts with terminals and libavoid orthogonal routes, for wiring and tubing alike.
// The component around it owns navigation and saved progress; this renderer owns only its drawing.
(() => {
  type Board = import('./buildguide-check.mjs').Board;
  type Connection = import('./buildguide-check.mjs').Connection;
  type Part = import('./buildguide-check.mjs').Part;
  type PartKind = import('./buildguide-check.mjs').PartKind;
  type Side = import('./buildguide-check.mjs').Side;
  type Joint = typeof import('@joint/core');
  type JointElement = import('@joint/core').dia.Element;
  type LinkView = import('@joint/core').dia.LinkView;
  type XY = { x: number; y: number };
  type Box = { x0: number; y0: number; x1: number; y1: number };
  type Avoid = import('libavoid-js').Avoid;
  type ShapeRef = import('libavoid-js').ShapeRef;
  let library: Promise<Avoid> | null = null;
  const cachedRoutes = new Map<string, XY[][]>();
  function ready(base: string) {
    if (!library)
      library = (import(base + 'index.js') as Promise<typeof import('libavoid-js')>)
        .then(async ({ AvoidLib }) => {
          await AvoidLib.load(base + 'libavoid.wasm');
          return AvoidLib.getInstance();
        })
        .catch((error) => {
          library = null;
          throw error;
        });
    return library;
  }
  const FONT = 'inherit'; // the drawing's text follows --ag-font through the canvas
  const PIN_TEXT: Record<string, string> = { '-': '−' };
  const DEFAULT_KIND = { fill: '#f1f5f9', stroke: '#17202a' };
  const SMALLEST = 8.5,
    PHONE = 560; // px: smallest font size drawn below, canvas width of a phone
  const DIR = { top: 1, bottom: 2, left: 4, right: 8 }; // libavoid ConnDirFlags
  const GLAND = 36; // px: half the width of a gland's opening in the top wall of its area
  // text on a dark part: light ink (hex fills only, anything else keeps the dark ink)
  const inkOn = (fill: string | undefined) => {
    const n = fill && /^#[0-9a-f]{6}$/i.test(fill) ? Number.parseInt(fill.slice(1), 16) : 0xffffff;
    return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 128 ? { fill: '#e2e8f0' } : {};
  };
  const end = (e: string) => {
    const at = e.indexOf(':');
    return [e.slice(0, at), e.slice(at + 1)] as const;
  };
  // a wheel delta in pixels, a notch or a trackpad pinch (ctrl + wheel) as a zoom factor of 35 % at most
  const wheelPx = (delta: number, mode?: number) => delta * ([1, 16, 400][mode || 0] as number);
  const wheelFactor = (delta: number, mode?: number) =>
    Math.exp(-Math.max(-30, Math.min(30, wheelPx(delta, mode))) * 0.01);

  const draw = (root: HTMLElement, B: Board, initial: BuildGuideBoardOptions): BuildGuideDrawing => {
    const joint = (window as Window & { joint?: Joint }).joint;
    let options = initial; // update() replaces them
    const { t } = options;
    if (!joint) {
      root.textContent = t('noRenderer');
      return {
        destroy() {},
        zoomBy() {
          return 1;
        },
        fit() {},
        highlight() {},
        update() {},
      };
    }
    let disposed = false;
    const { dia, shapes } = joint;
    const [W, H] = B.size;
    const kinds = B.kinds || {},
      colors = B.colors || {},
      parts = B.parts || {},
      areas = B.areas || {};
    const kindOf = (p: { kind?: string | undefined }): PartKind => ({ ...DEFAULT_KIND, ...kinds[p.kind as string] });
    const colorOf = (c: Connection) => ({ line: '#64748b', outline: '#1f2937', ...colors[c.color] });
    // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- the graph holds only the elements made below
    const cell = (id: string) => graph.getCell(id) as JointElement;

    const Area = dia.Element.define(
      'buildguide.Area',
      {
        attrs: {
          body: {
            width: 'calc(w)',
            height: 'calc(h)',
            rx: 12,
            fill: '#f8fafc',
            strokeWidth: 1.5,
            strokeDasharray: '6 5',
          },
        },
      },
      { markup: [{ tagName: 'rect', selector: 'body' }] },
    );
    // area titles are their own elements, so the router keeps connections off them
    const Caption = dia.Element.define(
      'buildguide.Caption',
      {
        attrs: {
          label: {
            x: 0,
            y: 14,
            fontSize: 14,
            fontWeight: 700,
            fontFamily: FONT,
            stroke: '#ffffff',
            strokeWidth: 4,
            paintOrder: 'stroke',
          },
        },
      },
      { markup: [{ tagName: 'text', selector: 'label' }] },
    );
    const PartShape = dia.Element.define(
      'buildguide.Part',
      {
        attrs: {
          body: { width: 'calc(w)', height: 'calc(h)', rx: 6, strokeWidth: 1.5 },
          title: {
            x: 'calc(0.5*w)',
            y: -10,
            textAnchor: 'middle',
            fontSize: 14,
            fontWeight: 800,
            fill: '#17202a',
            fontFamily: FONT,
          },
          sub: {
            x: 'calc(0.5*w)',
            y: 'calc(h+17)',
            textAnchor: 'middle',
            fontSize: 11.5,
            fontWeight: 600,
            fill: '#5b6672',
            fontFamily: FONT,
          },
        },
      },
      {
        markup: [
          { tagName: 'rect', selector: 'body' },
          { tagName: 'rect', selector: 'band' },
          { tagName: 'text', selector: 'title' },
          { tagName: 'text', selector: 'sub' },
        ],
      },
    );

    const ns = { ...shapes, buildguide: { Area, Part: PartShape, Caption } };
    const graph = new dia.Graph({}, { cellNamespace: ns });
    const holder = document.createElement('div');
    const paper = new dia.Paper({
      el: holder,
      model: graph,
      width: W,
      height: H,
      cellViewNamespace: ns,
      interactive: false,
      background: { color: 'transparent' },
      async: false, // the canvas behind it carries the surface color
      labelsLayer: true, // connection numbers above the parts, never hidden under a terminal
      preventDefaultViewAction: false,
      preventDefaultBlankAction: false, // by default the paper cancels the touch that starts on it, so the board would trap the page scroll
    });

    // areas (frame: false = a zone title inside another area), decorative props, parts with their terminals
    for (const [key, a] of Object.entries(areas)) {
      const frame = a.frame !== false;
      // z below the connections (5.5): frames and titles never cover them
      if (frame)
        graph.addCell(
          new Area({
            id: 'area-' + key,
            z: 1,
            position: { x: a.at[0], y: a.at[1] },
            size: { width: a.size[0], height: a.size[1] },
            attrs: { body: { stroke: a.color } },
          }),
        );
      graph.addCell(
        new Caption({
          id: 'caption-' + key,
          z: 2,
          position: { x: a.at[0] + (frame ? 14 : 0), y: a.at[1] + (frame ? 10 : 0) },
          size: { width: a.title.length * 8, height: 18 },
          attrs: { label: { text: a.title, fill: a.color } },
        }),
      );
      for (const [x, name] of a.glands || [])
        graph.addCell(
          new Caption({
            id: 'gland-' + name,
            z: 2,
            position: { x: x + 26, y: a.at[1] - 9 },
            size: { width: 22, height: 18 },
            attrs: { label: { text: name, fill: a.color, fontSize: 12 } },
          }),
        );
    }
    // props and parts get z 3 below the connections (5.5): without one, JointJS stacks each new cell on top, so a connection
    // would cover the first parts and hide under the later ones, short of a terminal set into its part (kind inset)
    for (const [i, p] of (B.props || []).entries())
      graph.addCell(
        new shapes.standard.Rectangle({
          id: 'prop-' + i,
          z: 3,
          position: { x: p.at[0], y: p.at[1] },
          size: { width: p.size[0], height: p.size[1] },
          attrs: {
            body: { fill: '#e5e7eb', stroke: '#475569', rx: 4 },
            label: { text: p.name, fontSize: 12, fontWeight: 600, fill: '#475569', fontFamily: FONT },
          },
        }),
      );

    for (const [id, p] of Object.entries(parts)) {
      const k = kindOf(p),
        inset = k.inset || 0,
        offset = k.offset || {};
      const groups: Record<string, object> = {},
        items = [];
      for (const [side, pins] of Object.entries(p.ports || {})) {
        const args = {
          left: { dx: inset },
          right: { dx: -inset },
          top: { dy: offset.top || 0 },
          bottom: { dy: offset.bottom || 0 },
        }[side as Side];
        groups[side] = { position: { name: side, args } };
        for (const pin of pins) {
          const core = k.pins?.[pin];
          items.push({
            id: pin,
            group: side,
            markup: [
              { tagName: 'circle', selector: 'pb' },
              { tagName: 'text', selector: 'pt' },
            ],
            attrs: {
              // title: the terminal's name as the tooltip on hover
              pb: {
                ...(core
                  ? { r: 6, fill: core, stroke: core }
                  : { r: 9.5, fill: '#e5e7eb', stroke: '#9ca3af', strokeWidth: 1 }),
                title: options.pin(id, pin),
              },
              pt: {
                text: core ? '' : PIN_TEXT[pin] || pin,
                textAnchor: 'middle',
                y: 3.6,
                fontSize: pin.length > 2 ? 8.5 : 10,
                fontWeight: 700,
                fill: '#475569',
                fontFamily: FONT,
                pointerEvents: 'none',
              },
            },
          });
        }
      }
      const body = k.round
        ? { fill: p.color || k.fill, stroke: k.stroke, rx: p.size[0] / 2 }
        : { fill: k.fill, stroke: k.stroke, ...(k.rx != null && { rx: k.rx }) };
      graph.addCell(
        new PartShape({
          id,
          z: 3,
          position: { x: p.at[0], y: p.at[1] },
          size: { width: p.size[0], height: p.size[1] },
          ports: { groups, items },
          // a title or label on a side with terminals is drawn inside the part, so no connection has to cross it
          attrs: {
            body,
            title: { text: p.name || '', y: p.ports?.top ? 24 : -10, ...(p.ports?.top && inkOn(body.fill)) },
            sub: {
              text: p.sub || '',
              y: p.ports?.bottom ? 'calc(h-14)' : 'calc(h+17)',
              ...(p.ports?.bottom && inkOn(body.fill)),
            },
            // a band on the right edge, e.g. the silver ring of a diode
            band: k.band
              ? { x: 'calc(w-14)', y: 0, width: 7, height: 'calc(h)', fill: k.band === true ? '#d1d5db' : k.band }
              : { display: 'none' },
          },
        }),
      );
    }

    // routing with libavoid: orthogonal connections around the parts, parallel ones nudged apart.
    // Every part is a rectangle with its terminals as pins. A title or label on a side without terminals lies outside the part
    // and is part of the rectangle; terminal circles sit on the part edge, so a side with terminals is padded instead.
    type Obstacle = Box & { id: string; pins: { key: string; ox: number; oy: number; dir: number }[] };
    const obstacles: Obstacle[] = graph
      .getElements()
      .filter((el) => el.get('type') !== 'buildguide.Area')
      .map((el) => {
        const id = el.id as string,
          b = el.getBBox(),
          part: Partial<Part> = parts[id] || {},
          k: PartKind = part.kind ? kindOf(part) : {};
        const pad = (side: Side) => (part.ports?.[side] && !k.inset ? 14 : 0);
        const y0 = b.y - Math.max(part.name && !part.ports?.top ? 22 : 0, pad('top')),
          y1 = b.y + b.height + Math.max(part.sub && !part.ports?.bottom ? 22 : 0, pad('bottom'));
        const x0 = b.x - pad('left'),
          x1 = b.x + b.width + pad('right');
        const pins = []; // at the terminals themselves: the last leg of a connection runs straight into its terminal
        for (const [side, names] of Object.entries(part.ports || {})) {
          const pos = el.getPortsPositions(side);
          for (const pin of names)
            pins.push({
              key: id + ':' + pin,
              ox: b.x - x0 + (pos[pin]?.x ?? 0),
              oy: b.y + (pos[pin]?.y ?? 0) - y0,
              dir: DIR[side as Side],
            });
        }
        return { id, x0, y0, x1, y1, pins };
      });
    // the walls of a box with glands: connections leave it only through the gaps, and
    // tall fences between the glands outside keep each cable in its own gland's channel.
    // The router keeps `buffer` off every wall, so the wall ends step back by it: the opening stays GLAND wide on each side.
    const walls = (buffer: number) =>
      Object.entries(areas).flatMap(([key, a]) => {
        if (!a.glands) return [];
        const [x0, y0] = a.at,
          x1 = x0 + a.size[0],
          y1 = y0 + a.size[1],
          t = 4,
          gap = GLAND + buffer,
          list: Obstacle[] = [];
        const wall = (xa: number, ya: number, xb: number, yb: number) =>
          list.push({ id: 'wall-' + key + list.length, x0: xa, y0: ya, x1: xb, y1: yb, pins: [] });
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
          const m = ((gx[i - 1] as number) + (gx[i] as number)) / 2;
          wall(m - 2, -5000, m + 2, y0);
        }
        return list;
      });

    // libavoid returns a straight line between the terminals when it finds no way round: such a route is not orthogonal
    const orthogonal = (pts: XY[]) =>
      pts.every((p, i) => {
        const q = pts[i - 1];
        return !q || Math.abs(p.x - q.x) < 0.5 || Math.abs(p.y - q.y) < 0.5;
      });
    // the room between parts shrinks with the buffer around them: the widest that finds a route for every connection wins
    function route(Avoid: Avoid, list: Connection[]) {
      let routes: XY[][] = [];
      for (const buffer of [14, 8, 4, 0]) {
        routes = attempt(Avoid, list, buffer);
        if (routes.every((pts, i) => colorOf(list[i] as Connection).diode || orthogonal(pts))) break;
      }
      return routes.map((pts) => pts.slice(1, -1)); // the terminals are the connection's ends: the vertices are the bends between
    }
    function attempt(Avoid: Avoid, list: Connection[], buffer: number) {
      const { RoutingParameter: param, RoutingOption: option } = Avoid;
      const r = new Avoid.Router(Avoid.RouterFlag.OrthogonalRouting);
      r.setRoutingParameter(param.shapeBufferDistance, buffer);
      r.setRoutingParameter(param.idealNudgingDistance, 14);
      r.setRoutingParameter(param.segmentPenalty, 40);
      r.setRoutingParameter(param.crossingPenalty, 200);
      r.setRoutingOption(option.nudgeOrthogonalSegmentsConnectedToShapes, false); // the leg into a terminal stays on it
      r.setRoutingOption(option.nudgeSharedPathsWithCommonEndPoint, true);
      r.setRoutingOption(option.performUnifyingNudgingPreprocessingStep, true);
      const shapeOf: Record<string, ShapeRef> = {},
        pinOf: Record<string, number> = {};
      let cls = 1;
      for (const o of [...obstacles, ...walls(buffer)]) {
        const shape = r.addShape({ x: o.x0, y: o.y0, width: o.x1 - o.x0, height: o.y1 - o.y0 });
        shapeOf[o.id] = shape;
        for (const p of o.pins) {
          const pin = shape.addPin({
            classId: cls,
            x: p.ox / (o.x1 - o.x0),
            y: p.oy / (o.y1 - o.y0),
            directions: p.dir,
          });
          pin.setExclusive(false); // a terminal may take two connections
          pinOf[p.key] = cls++;
        }
      }
      const ref = (e: string) => ({ shape: shapeOf[end(e)[0]] as ShapeRef, pin: pinOf[e] as number });
      const conns = list.map((c) => r.addConnector(ref(c.a), ref(c.b)));
      r.processTransaction();
      const routes: XY[][] = conns.map((c) => c.displayRoute().map(({ x, y }) => ({ x, y })));
      r.delete();
      return routes;
    }

    // a diode drawn as a part across two terminals: it loops around a part whose kind says so, else it hangs above or below
    function diodeVertices(id: string, sourcePin: string, targetPin: string) {
      const part = parts[id] as Part,
        el = cell(id),
        k = kindOf(part);
      const sideOf = (pin: string) =>
        (Object.keys(part.ports) as Side[]).find((side) => part.ports[side]?.includes(pin)) as Side;
      const pos = (pin: string) => {
        const p = el.getPortsPositions(sideOf(pin))[pin] as XY;
        return { x: part.at[0] + p.x, y: part.at[1] + p.y };
      };
      const source = pos(sourcePin),
        target = pos(targetPin);
      const top = part.at[1] - (k.diodeLoop === 'around' ? 34 : 45);
      if (k.diodeLoop === 'around')
        return [
          { x: part.at[0] + part.size[0] + 14, y: source.y },
          { x: part.at[0] + part.size[0] + 14, y: top },
          { x: part.at[0] - 14, y: top },
          { x: part.at[0] - 14, y: target.y },
        ];
      // pins facing down: the diode hangs just below the part, across its two pins
      const y = sideOf(sourcePin) === 'bottom' ? part.at[1] + part.size[1] + 36 : top;
      return [
        { x: source.x, y },
        { x: target.x, y },
      ];
    }
    // a connection without its done state, which mark() draws
    function link(c: Connection, i: number, vertices: XY[]) {
      const [pa, a] = end(c.a),
        [pb, b] = end(c.b),
        col = colorOf(c),
        diode = col.diode;
      const l = new shapes.standard.DoubleLink({
        id: 'c' + c.no,
        source: { id: pa, port: a },
        target: { id: pb, port: b },
        z: 5.5, // above the area frames and the parts; it ends at the ring of its terminal, so the terminal number stays readable
        vertices: diode ? diodeVertices(pa, a, b) : vertices,
        connector: { name: 'rounded', args: { radius: 8 } },
        attrs: {
          line: { stroke: col.line, strokeWidth: col.width || 4, targetMarker: { type: 'path', d: '' } },
          outline: { stroke: col.outline, strokeWidth: (col.width || 4) + 3 },
        },
        labels: [
          {
            position: [0.5, 0.35, 0.65][i % 3] as number,
            markup: [
              { tagName: 'rect', selector: 'pill' },
              { tagName: 'text', selector: 'num' },
            ],
            attrs: {
              num: {
                text: c.no,
                fontSize: 12,
                fontWeight: 800,
                fill: '#17202a',
                fontFamily: FONT,
                textAnchor: 'middle',
                textVerticalAnchor: 'middle',
              },
              pill: {
                ref: 'num',
                x: 'calc(x-7)',
                y: 'calc(y-3)',
                width: 'calc(w+14)',
                height: 'calc(h+6)',
                rx: 9,
                ry: 9,
                fill: '#ffffff',
                stroke: col.outline,
                strokeWidth: 1.5,
              },
            },
          },
        ],
      });
      if (diode) {
        // draw the part itself: dark body, ring towards the source end
        l.attr({ line: { stroke: '#9ca3af', strokeWidth: 3 }, outline: { stroke: '#4b5563', strokeWidth: 5 } });
        l.labels([
          {
            position: { distance: 0.5, args: { keepGradient: true, ensureLegibility: false } },
            markup: [
              { tagName: 'rect', selector: 'body' },
              { tagName: 'rect', selector: 'ring' },
            ],
            attrs: {
              body: { x: -17, y: -8, width: 34, height: 16, rx: 4, fill: '#111827' },
              ring: { x: -13, y: -8, width: 6, height: 16, fill: '#d1d5db' },
            },
          },
          {
            // the name stays upright, just beside the body (above it when the diode hangs below a part)
            position: { distance: 0.5, offset: parts[pa]?.ports.bottom?.includes(a) ? -18 : 18 },
            markup: [{ tagName: 'text', selector: 'name' }],
            attrs: {
              name: {
                text: c.no,
                fontSize: 13,
                fontWeight: 800,
                fill: '#17202a',
                fontFamily: FONT,
                textAnchor: 'middle',
                textVerticalAnchor: 'middle',
              },
            },
          },
        ]);
      }
      l.set({ outlineColor: col.outline, outlineWidth: diode ? 5 : (col.width || 4) + 3 });
      return l;
    }

    root.appendChild(holder);
    root.setAttribute('aria-label', t('boardLabel', { name: options.name }));
    const steps = B.steps,
      all = steps.flatMap((s) => s.connections);
    // what the drawing shows: show() sets it from the options; the links and their views of `drawn` stay until its connections change
    let selected = all[0] as Connection,
      terms = new Set<string>(),
      visible: Connection[] = [],
      drawn = '',
      generation = 0,
      opening = true;
    let links: Record<string, ReturnType<typeof link>> = {},
      views: LinkView[] = [];
    const viewOf = (no: string) => links[no] && paper.findViewByModel<LinkView>(links[no]);
    function highlight(no: string, hot?: boolean) {
      const l = links[no];
      if (!l) return;
      l.attr('outline/strokeWidth', hot ? 11 : l.get('outlineWidth'));
      l.attr('outline/class', hot ? 'ag-hot' : ''); // --ag-board-outline
    }
    // the done state of a drawn connection: check mark, pill tint and accessible name
    function mark(c: Connection) {
      const l = links[c.no],
        el = viewOf(c.no)?.el,
        done = options.done?.(c.no),
        diode = colorOf(c).diode,
        text = (done ? '✓ ' : '') + c.no;
      if (!l || !el) return;
      if (diode) l.label(1, { attrs: { name: { text } } });
      else l.label(0, { attrs: { num: { text }, pill: { fill: done ? '#e1f7df' : '#ffffff' } } });
      el.setAttribute(
        'aria-label',
        [
          t('connectionLabel', { no: c.no, a: options.label(c, 'a'), b: options.label(c, 'b') }),
          diode && t('ringAt', { a: options.label(c, 'a') }),
          done && t('checkedLabel'),
        ]
          .filter(Boolean)
          .join('; '),
      );
    }
    // a number goes on a straight stretch, clear of bends, parts, labels, other numbers and other connections;
    // the longest stretches first, then a spot nearer the ends, then one beside another connection
    function place() {
      const lines: XY[][] = views.map((v) => [v.sourcePoint, ...v.route, v.targetPoint]);
      const stretches = (line: XY[], grow: number) =>
        line.slice(1).map((q, k) => {
          const p = line[k] as XY;
          return {
            x0: Math.min(p.x, q.x) - grow,
            y0: Math.min(p.y, q.y) - grow,
            x1: Math.max(p.x, q.x) + grow,
            y1: Math.max(p.y, q.y) + grow,
          };
        });
      const free = (box: Box, others: Box[]) =>
        !others.some((o) => box.x0 < o.x1 && o.x0 < box.x1 && box.y0 < o.y1 && o.y0 < box.y1);
      const placed: Box[] = [];
      visible.forEach((c, i) => {
        if (colorOf(c).diode) return;
        const view = views[i] as LinkView,
          own = lines[i] as XY[],
          fixed = [...obstacles, ...walls(0), ...placed],
          near = lines.flatMap((line, j) => (j === i ? [] : stretches(line, 5)));
        // half the pill: its text as drawn and 7 px on each side; a hidden board measures 0, so 7.5 px per character stands in
        const num = view.findLabelNode(0, 'num') as SVGGraphicsElement | null,
          hw = (num?.getBBox().width || (num?.textContent?.length ?? c.no.length) * 7.5) / 2 + 7;
        const spots = own
          .slice(1)
          .flatMap((q, k) => {
            const p = own[k] as XY,
              long = Math.hypot(q.x - p.x, q.y - p.y);
            // a pill wider than two digits needs that much more room to the ends of a horizontal stretch
            const over = Math.abs(q.y - p.y) < 0.5 ? Math.max(0, hw - 15) : 0;
            return [0.5, 0.35, 0.65, 0.2, 0.8].map((t) => ({
              x: p.x + (q.x - p.x) * t,
              y: p.y + (q.y - p.y) * t,
              long,
              room: long * Math.min(t, 1 - t) - over,
            }));
          })
          .sort((u, v) => v.long - u.long);
        const spot = (
          [
            [20, [...fixed, ...near]],
            [20, fixed],
            [10, fixed],
          ] as [number, Box[]][]
        ).reduce<XY | undefined>(
          (found, [room, others]) =>
            found ??
            spots.find(
              (s) => s.room >= room && free({ x0: s.x - hw, y0: s.y - 12, x1: s.x + hw, y1: s.y + 12 }, others),
            ),
          undefined,
        );
        const at = spot ?? view.getPointAtRatio(0.5);
        links[c.no]?.label(0, { position: spot ? view.getClosestPointLength(at) / view.getConnectionLength() : 0.5 });
        placed.push({ x0: at.x - hw - 2, y0: at.y - 14, x1: at.x + hw + 2, y1: at.y + 14 });
      });
    }
    // the selected connection on screen: centered when the drawing opens, later only when it lies outside the canvas, so pan and zoom stay
    function reveal(always: boolean) {
      const view = views[visible.indexOf(selected)];
      if (!view) return;
      const { sourcePoint: from, targetPoint: to } = view,
        { sx } = paper.scale(),
        x = ((from.x + to.x) / 2) * sx,
        y = ((from.y + to.y) / 2) * sx;
      if (
        always ||
        x < root.scrollLeft ||
        x > root.scrollLeft + root.clientWidth ||
        y < root.scrollTop ||
        y > root.scrollTop + root.clientHeight
      ) {
        root.scrollLeft = x - root.clientWidth / 2;
        root.scrollTop = y - root.clientHeight / 2;
      }
    }
    const focus = () => {
      if (options.focus) viewOf(options.focus)?.el.focus({ preventScroll: true });
    };
    // the state of the options on the drawing: parts and terminals at once, the connections in place while they stay the same, else routed and drawn anew
    function show() {
      const step = steps[options.step] as Board['steps'][number],
        before = selected;
      selected = step.connections[options.wire] as Connection;
      const list = options.scope === 'all' ? all : options.scope === 'single' ? [selected] : step.connections;
      const used = new Set(list.flatMap((c) => [end(c.a)[0], end(c.b)[0]])),
        next = new Set([selected.a, selected.b]);
      for (const id of Object.keys(parts)) cell(id).attr('root/opacity', used.has(id) ? 1 : 0.65);
      // only the terminals that change: each port change draws all ports of its part again
      for (const pin of new Set([...terms, ...next])) {
        if (terms.has(pin) === next.has(pin)) continue;
        const [id, port] = end(pin),
          on = next.has(pin);
        // colors from --ag-board-terminal, -bg and -ink (buildguide.css): a rule outranks the attribute
        cell(id).portProp(port, 'attrs/pb', { class: on ? 'ag-terminal' : '', strokeWidth: on ? 3 : 1 });
        cell(id).portProp(port, 'attrs/pt/class', on ? 'ag-terminal' : '');
      }
      terms = next;
      const key = options.key + ':' + list.map((c) => c.no).join(',');
      if (key === drawn) {
        if (!views.length) return; // still being routed: the drawing takes the state then
        visible.forEach(mark);
        place();
        if (before !== selected) {
          highlight(before.no, false);
          highlight(selected.no, true);
          reveal(false);
        }
        focus();
        return;
      }
      drawn = key;
      visible = list;
      views = [];
      delete root.dataset.ready; // a loaded router draws before the next frame, so the loading note does not flash
      const run = ++generation;
      ready(options.base)
        .then((Avoid) => {
          if (disposed || run !== generation) return;
          if (!cachedRoutes.has(key)) cachedRoutes.set(key, route(Avoid, visible));
          const routes = cachedRoutes.get(key) as XY[][];
          graph.removeCells(Object.values(links));
          links = {};
          views = visible.map((c, i) => {
            const l = link(c, i, routes[i] as XY[]);
            links[c.no] = l;
            graph.addCell(l);
            const view = paper.findViewByModel<LinkView>(l),
              el = view.el;
            el.dataset.connection = c.no;
            el.setAttribute('role', 'button');
            el.setAttribute('tabindex', '0');
            el.addEventListener('keydown', (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                options.select(c.no);
              }
            });
            return view;
          });
          visible.forEach(mark);
          place();
          highlight(selected.no, true);
          reveal(opening);
          opening = false;
          focus();
          root.querySelector('.ag-board-error')?.remove();
          root.dataset.ready = 'true';
        })
        .catch(() => {
          if (disposed || run !== generation) return;
          drawn = ''; // the next show tries again
          graph.removeCells(Object.values(links));
          links = {}; // no connections of the set shown before
          if (!root.querySelector('.ag-board-error')) {
            const note = document.createElement('p');
            note.className = 'ag-board-error';
            note.textContent = t('noRouter');
            root.appendChild(note);
          }
          root.dataset.ready = 'error';
        });
    }
    show();
    const connectionOf = (view: LinkView) => (view.model.id as string).slice(1);
    paper.on('link:mouseenter', (view: LinkView) => highlight(connectionOf(view), true));
    paper.on('link:mouseleave', (view: LinkView) => highlight(connectionOf(view), connectionOf(view) === selected.no));
    // a terminal under the pointer highlights the connections at it
    const pinOf = (event: Event) => {
      const target = event.target as Element,
        port = target.closest('[port]'),
        part = port?.closest('[model-id]');
      return port && part ? part.getAttribute('model-id') + ':' + port.getAttribute('port') : null;
    };
    const hover = (hot: boolean) => (event: Event) => {
      const pin = pinOf(event);
      if (pin) for (const c of visible) if (c.a === pin || c.b === pin) highlight(c.no, hot || c === selected);
    };
    holder.addEventListener('mouseover', hover(true));
    holder.addEventListener('mouseout', hover(false));
    paper.on('link:pointerclick', (view: LinkView) => options.select(connectionOf(view)));
    // zoomFactor 0: below PHONE px the drawing is wide enough for its smallest text (SMALLEST) to show at the canvas font size (--ag-text-small) and pans, else it fits
    let zoomFactor = options.zoom,
      shown = 1,
      readable = 1,
      printing = false;
    function fit() {
      if (disposed || printing) return; // a resize while printing would scale the drawing in its viewBox again
      const whole = Math.min(root.clientWidth / W, root.clientHeight / H);
      if (!(whole > 0)) return; // hidden: the resize on showing draws it
      readable =
        root.clientWidth < PHONE
          ? Math.max(1, Number.parseFloat(getComputedStyle(root).fontSize) / SMALLEST / whole)
          : 1;
      shown = zoomFactor || readable;
      const scale = whole * shown;
      paper.setDimensions(W * scale, H * scale);
      paper.scale(scale);
    }
    // zoom to `next` (1, the whole board, up to the maximum of the buttons), the board point under the page point (x, y) moves to (toX, toY)
    function zoomTo(next: number, x: number, y: number, toX = x, toY = y) {
      const { left, top } = holder.getBoundingClientRect(),
        before = paper.scale().sx;
      zoomFactor = Math.min(Math.max(1, next), Math.max(3, readable * 1.5));
      fit();
      const r = holder.getBoundingClientRect(),
        grow = paper.scale().sx / before;
      root.scrollLeft += r.left + (x - left) * grow - toX;
      root.scrollTop += r.top + (y - top) * grow - toY;
      options.zoomed?.(zoomFactor);
      return zoomFactor;
    }
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    fit();
    // printing: the whole board at its own size in a viewBox, which the print stylesheet fits to the column and the A4 page
    // the paper's own size gives way to the stylesheet's and comes back after: setDimensions skips a size it already has
    let size: [string, string] = ['', ''];
    const beforePrint = () => {
      printing = true;
      paper.scale(1);
      paper.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      size = [holder.style.width, holder.style.height];
      holder.style.width = holder.style.height = '';
    };
    const afterPrint = () => {
      printing = false;
      paper.svg.removeAttribute('viewBox');
      [holder.style.width, holder.style.height] = size;
      fit();
    };
    addEventListener('beforeprint', beforePrint);
    addEventListener('afterprint', afterPrint);
    // mouse and pen dragging pans the zoomed canvas; one finger scrolls it natively and the page takes over at its edge; two fingers pinch and pan
    let drag: { x: number; y: number; left: number; top: number } | null = null,
      pinch: [number, number, number] | null = null;
    const touches = new Map<number, PointerEvent>(),
      mid = (): [number, number, number] => {
        const [a, b] = [...touches.values()] as [PointerEvent, PointerEvent];
        return [
          (a.clientX + b.clientX) / 2,
          (a.clientY + b.clientY) / 2,
          Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
        ];
      };
    root.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch') {
        touches.set(event.pointerId, event);
        pinch = touches.size === 2 ? mid() : null;
        return;
      }
      if ((event.target as Element).closest('.joint-link')) return; // connections and their numbers stay clickable
      drag = { x: event.clientX, y: event.clientY, left: root.scrollLeft, top: root.scrollTop };
      root.setPointerCapture(event.pointerId);
    });
    root.addEventListener('pointermove', (event) => {
      if (touches.has(event.pointerId)) {
        touches.set(event.pointerId, event);
        if (pinch) {
          const now = mid();
          zoomTo((shown * now[2]) / pinch[2], pinch[0], pinch[1], now[0], now[1]);
          pinch = now;
        }
      }
      if (!drag) return;
      root.scrollLeft = drag.left + drag.x - event.clientX;
      root.scrollTop = drag.top + drag.y - event.clientY;
    });
    const release = (event: PointerEvent) => {
      drag = null;
      touches.delete(event.pointerId);
      pinch = null;
    };
    root.addEventListener('pointerup', release);
    root.addEventListener('pointercancel', release);
    // ctrl or cmd with the wheel (and a trackpad pinch) zooms around the pointer; a plain vertical wheel scrolls the nearest ancestor that can move that way, the page last, and keeps the board still
    root.addEventListener(
      'wheel',
      (event) => {
        const { deltaX, deltaY, clientX, clientY } = event,
          dy = wheelPx(deltaY, event.deltaMode);
        if (event.ctrlKey || event.metaKey) zoomTo(shown * wheelFactor(deltaY, event.deltaMode), clientX, clientY);
        else if (Math.abs(deltaY) < Math.abs(deltaX) || root.scrollHeight <= root.clientHeight) return;
        else
          for (let e = root.parentElement; e; e = e.parentElement) {
            const { overflowY } = getComputedStyle(e),
              body = e === document.body;
            if (body && overflowY === 'hidden') return; // the page behind a fullscreen board stays locked
            const to = body ? (document.scrollingElement as Element) : e;
            if (
              (body || /auto|scroll/.test(overflowY)) &&
              (dy < 0 ? to.scrollTop > 0 : to.scrollTop + to.clientHeight + 1 < to.scrollHeight)
            ) {
              to.scrollBy(0, dy);
              break;
            }
            if (!e.parentElement) return;
          }
        event.preventDefault();
      },
      { passive: false },
    );
    return {
      destroy() {
        disposed = true;
        observer.disconnect();
        removeEventListener('beforeprint', beforePrint);
        removeEventListener('afterprint', afterPrint);
        paper.remove();
        graph.clear();
      },
      zoomBy(step) {
        const r = root.getBoundingClientRect();
        return zoomTo(shown + step, r.left + r.width / 2, r.top + r.height / 2);
      },
      fit() {
        zoomFactor = 1;
        fit();
        root.scrollTo(0, 0);
      },
      highlight,
      update(next) {
        options = next;
        show();
      },
    };
  };
  draw.wheelFactor = wheelFactor; // for the unit tests
  window.BuildGuideBoard = draw;
})();
