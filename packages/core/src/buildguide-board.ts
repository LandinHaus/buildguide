// BuildGuide board renderer: JointJS parts with terminals and libavoid orthogonal routes, for wiring and tubing alike.
// The component around it owns navigation and saved progress; this renderer owns only its drawing.
(() => {
  type Board = import('./buildguide-check.mjs').Board;
  type Connection = import('./buildguide-check.mjs').Connection;
  type Part = import('./buildguide-check.mjs').Part;
  type PartKind = import('./buildguide-check.mjs').PartKind;
  type Side = import('./buildguide-check.mjs').Side;
  type Area = import('./buildguide-check.mjs').Area;
  type Joint = typeof import('@joint/core');
  type JointElement = import('@joint/core').dia.Element;
  type LinkView = import('@joint/core').dia.LinkView;
  type XY = { x: number; y: number };
  type Box = { x0: number; y0: number; x1: number; y1: number };
  type Avoid = import('libavoid-js').Avoid;
  type ShapeRef = import('libavoid-js').ShapeRef;
  let library: Promise<Avoid> | null = null;
  // by board data, since two guides on one page may share a board key and connection numbers
  const cachedRoutes = new WeakMap<Board, Map<string, XY[][]>>();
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

  type Graph = import('@joint/core').dia.Graph;
  type Paper = import('@joint/core').dia.Paper;
  type Link = import('@joint/core').shapes.standard.DoubleLink;
  type Port = import('@joint/core').dia.Element.Port;
  type Obstacle = Box & { id: string; pins: { key: string; ox: number; oy: number; dir: number }[] };
  type Look = 'kinds' | 'colors' | 'parts' | 'areas';
  type Model = Omit<Board, Look> & { [K in Look]: NonNullable<Board[K]> };
  /** One board on the page: its data, its JointJS drawing and what the drawing shows. */
  type Scene = {
    root: HTMLElement;
    model: Model;
    shapes: Joint['shapes'];
    graph: Graph;
    paper: Paper;
    holder: HTMLElement;
    obstacles: Obstacle[];
    routes: Map<string, XY[][]>;
    options: BuildGuideBoardOptions; // update() replaces them
    // show() sets these from the options; the links and their views of `drawn` stay until its connections change
    selected: Connection;
    terms: Set<string>;
    visible: Connection[];
    drawn: string;
    generation: number;
    opening: boolean;
    links: Record<string, Link>;
    views: LinkView[];
    printing: boolean;
    disposed: boolean;
  };
  type Viewport = ReturnType<typeof viewport>;

  const kindOf = (model: Model, p: Partial<Part>): PartKind => ({ ...DEFAULT_KIND, ...model.kinds[p.kind as string] });
  const colorOf = (model: Model, c: Connection) => ({ line: '#64748b', outline: '#1f2937', ...model.colors[c.color] });
  // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- the graph holds only the elements made below
  const cell = (s: Scene, id: string) => s.graph.getCell(id) as JointElement;

  const AREA = {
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
  };
  const CAPTION = {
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
  };
  const PART = {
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
  };
  /** An empty paper of the board's size, with the shapes of areas, titles and parts. */
  function sheet({ dia, shapes }: Joint, [width, height]: Board['size']) {
    const Area = dia.Element.define('buildguide.Area', AREA, { markup: [{ tagName: 'rect', selector: 'body' }] });
    // area titles are their own elements, so the router keeps connections off them
    const Caption = dia.Element.define('buildguide.Caption', CAPTION, {
      markup: [{ tagName: 'text', selector: 'label' }],
    });
    const PartShape = dia.Element.define('buildguide.Part', PART, {
      markup: [
        { tagName: 'rect', selector: 'body' },
        { tagName: 'rect', selector: 'band' },
        { tagName: 'text', selector: 'title' },
        { tagName: 'text', selector: 'sub' },
      ],
    });
    const ns = { ...shapes, buildguide: { Area, Part: PartShape, Caption } };
    const graph: Graph = new dia.Graph({}, { cellNamespace: ns });
    const holder = document.createElement('div');
    const paper: Paper = new dia.Paper({
      el: holder,
      model: graph,
      width,
      height,
      cellViewNamespace: ns,
      interactive: false,
      background: { color: 'transparent' },
      async: false, // the canvas behind it carries the surface color
      labelsLayer: true, // connection numbers above the parts, never hidden under a terminal
      preventDefaultViewAction: false,
      preventDefaultBlankAction: false, // by default the paper cancels the touch that starts on it, so the board would trap the page scroll
    });
    // a guide's colors are plain text, so a board draws no patterns or gradients
    paper.definePattern = paper.defineGradient = () => '';
    return { graph, holder, paper, Area, Caption, PartShape };
  }
  type Sheet = ReturnType<typeof sheet>;

  // areas (frame: false = a zone title inside another area)
  function addArea({ graph, Area, Caption }: Sheet, key: string, a: Area) {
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
  const propShape = (shapes: Joint['shapes'], p: NonNullable<Board['props']>[number], i: number) =>
    new shapes.standard.Rectangle({
      id: 'prop-' + i,
      z: 3,
      position: { x: p.at[0], y: p.at[1] },
      size: { width: p.size[0], height: p.size[1] },
      attrs: {
        body: { fill: '#e5e7eb', stroke: '#475569', rx: 4 },
        label: { text: p.name, fontSize: 12, fontWeight: 600, fill: '#475569', fontFamily: FONT },
      },
    });
  // a terminal: its name in a ring, or a dot in the color of its core; title: the terminal's name as the tooltip on hover
  const terminal = (group: string, id: string, title: string, core: string | undefined): Port => ({
    id,
    group,
    markup: [
      { tagName: 'circle', selector: 'pb' },
      { tagName: 'text', selector: 'pt' },
    ],
    attrs: {
      pb: {
        ...(core ? { r: 6, fill: core, stroke: core } : { r: 9.5, fill: '#e5e7eb', stroke: '#9ca3af', strokeWidth: 1 }),
        title,
      },
      pt: {
        text: core ? '' : PIN_TEXT[id] || id,
        textAnchor: 'middle',
        y: 3.6,
        fontSize: id.length > 2 ? 8.5 : 10,
        fontWeight: 700,
        fill: '#475569',
        fontFamily: FONT,
        pointerEvents: 'none',
      },
    },
  });
  // the terminals of a part, spread along its sides; the kind may move them in
  function portsOf(p: Part, k: PartKind, title: (pin: string) => string) {
    const inset = k.inset || 0,
      args: Record<Side, object> = {
        left: { dx: inset },
        right: { dx: -inset },
        top: { dy: k.offset?.top || 0 },
        bottom: { dy: k.offset?.bottom || 0 },
      };
    const groups: Record<string, object> = {},
      items: Port[] = [];
    for (const [side, pins] of Object.entries(p.ports || {})) {
      groups[side] = { position: { name: side, args: args[side as Side] } };
      for (const pin of pins) items.push(terminal(side, pin, title(pin), k.pins?.[pin]));
    }
    return { groups, items };
  }
  const bodyOf = (p: Part, k: PartKind) =>
    k.round
      ? { fill: p.color || k.fill, stroke: k.stroke, rx: p.size[0] / 2 }
      : { fill: k.fill, stroke: k.stroke, ...(k.rx != null && { rx: k.rx }) };
  // a title or label on a side with terminals is drawn inside the part, so no connection has to cross it
  function partAttrs(p: Part, k: PartKind) {
    const body = bodyOf(p, k),
      { top, bottom } = p.ports || {};
    return {
      body,
      title: { text: p.name || '', y: top ? 24 : -10, ...(top && inkOn(body.fill)) },
      sub: { text: p.sub || '', y: bottom ? 'calc(h-14)' : 'calc(h+17)', ...(bottom && inkOn(body.fill)) },
      // a band on the right edge, e.g. the silver ring of a diode
      band: k.band
        ? { x: 'calc(w-14)', y: 0, width: 7, height: 'calc(h)', fill: k.band === true ? '#d1d5db' : k.band }
        : { display: 'none' },
    };
  }
  /** Draws everything but the connections: areas, decorative props, parts with their terminals. */
  function furnish(on: Sheet, shapes: Joint['shapes'], model: Model, pinName: BuildGuideBoardOptions['pin']) {
    for (const [key, a] of Object.entries(model.areas)) addArea(on, key, a);
    for (const [i, p] of (model.props || []).entries()) on.graph.addCell(propShape(shapes, p, i));
    for (const [id, p] of Object.entries(model.parts)) {
      const k = kindOf(model, p);
      on.graph.addCell(
        new on.PartShape({
          id,
          z: 3,
          position: { x: p.at[0], y: p.at[1] },
          size: { width: p.size[0], height: p.size[1] },
          ports: portsOf(p, k, (pin) => pinName(id, pin)),
          attrs: partAttrs(p, k),
        }),
      );
    }
  }

  // routing with libavoid: orthogonal connections around the parts, parallel ones nudged apart.
  // Every part is a rectangle with its terminals as pins. A title or label on a side without terminals lies outside the part
  // and is part of the rectangle; terminal circles sit on the part edge, so a side with terminals is padded instead.
  function obstacleOf(el: JointElement, part: Partial<Part>, k: PartKind): Obstacle {
    const id = el.id as string,
      b = el.getBBox();
    const margin = (side: Side, text?: string) => {
      if (part.ports?.[side]) return k.inset ? 0 : 14;
      return text ? 22 : 0;
    };
    const x0 = b.x - margin('left'),
      y0 = b.y - margin('top', part.name);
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
    return {
      id,
      x0,
      y0,
      x1: b.x + b.width + margin('right'),
      y1: b.y + b.height + margin('bottom', part.sub),
      pins,
    };
  }
  const obstaclesOf = (graph: Graph, model: Model) =>
    graph
      .getElements()
      .filter((el) => el.get('type') !== 'buildguide.Area')
      .map((el) => {
        const part: Partial<Part> = model.parts[el.id] || {};
        return obstacleOf(el, part, kindOf(model, part));
      });
  // the walls of a box with glands: connections leave it only through the gaps, and
  // tall fences between the glands outside keep each cable in its own gland's channel.
  // The router keeps `buffer` off every wall, so the wall ends step back by it: the opening stays GLAND wide on each side.
  const walls = (areas: Model['areas'], buffer: number) =>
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
  function route(Avoid: Avoid, { model, obstacles }: Scene, list: Connection[]) {
    let routes: XY[][] = [];
    for (const buffer of [14, 8, 4, 0]) {
      routes = attempt(Avoid, [...obstacles, ...walls(model.areas, buffer)], list, buffer);
      if (routes.every((pts, i) => colorOf(model, list[i] as Connection).diode || orthogonal(pts))) break;
    }
    return routes.map((pts) => pts.slice(1, -1)); // the terminals are the connection's ends: the vertices are the bends between
  }
  function attempt(Avoid: Avoid, obstacles: Obstacle[], list: Connection[], buffer: number) {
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
    for (const o of obstacles) {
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
  function diodeVertices(s: Scene, id: string, sourcePin: string, targetPin: string) {
    const part = s.model.parts[id] as Part,
      el = cell(s, id),
      around = kindOf(s.model, part).diodeLoop === 'around';
    const sideOf = (pin: string) =>
      (Object.keys(part.ports) as Side[]).find((side) => part.ports[side]?.includes(pin)) as Side;
    const pos = (pin: string) => {
      const p = el.getPortsPositions(sideOf(pin))[pin] as XY;
      return { x: part.at[0] + p.x, y: part.at[1] + p.y };
    };
    const source = pos(sourcePin),
      target = pos(targetPin);
    const top = part.at[1] - (around ? 34 : 45);
    if (around)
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
  const labelText = (text: string, fontSize: number) => ({
    text,
    fontSize,
    fontWeight: 800,
    fill: '#17202a',
    fontFamily: FONT,
    textAnchor: 'middle' as const,
    textVerticalAnchor: 'middle' as const,
  });
  // the number of a connection in its pill
  const numberLabel = (no: string, stroke: string, position: number) => ({
    position,
    markup: [
      { tagName: 'rect', selector: 'pill' },
      { tagName: 'text', selector: 'num' },
    ],
    attrs: {
      num: labelText(no, 12),
      pill: {
        ref: 'num',
        x: 'calc(x-7)',
        y: 'calc(y-3)',
        width: 'calc(w+14)',
        height: 'calc(h+6)',
        rx: 9,
        ry: 9,
        fill: '#ffffff',
        stroke,
        strokeWidth: 1.5,
      },
    },
  });
  // the diode itself: dark body, ring towards the source end; the name stays upright, just beside the body (above it when the diode hangs below a part)
  const diodeLabels = (no: string, below: boolean | undefined) => [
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
      position: { distance: 0.5, offset: below ? -18 : 18 },
      markup: [{ tagName: 'text', selector: 'name' }],
      attrs: { name: labelText(no, 13) },
    },
  ];
  // a connection without its done state, which mark() draws
  function link(s: Scene, c: Connection, i: number, vertices: XY[]) {
    const [pa, a] = end(c.a),
      [pb, b] = end(c.b),
      col = colorOf(s.model, c),
      { diode } = col,
      width = diode ? 3 : col.width || 4,
      outlineWidth = diode ? 5 : width + 3;
    return new s.shapes.standard.DoubleLink({
      id: 'c' + c.no,
      source: { id: pa, port: a },
      target: { id: pb, port: b },
      z: 5.5, // above the area frames and the parts; it ends at the ring of its terminal, so the terminal number stays readable
      vertices: diode ? diodeVertices(s, pa, a, b) : vertices,
      connector: { name: 'rounded', args: { radius: 8 } },
      attrs: {
        line: { stroke: diode ? '#9ca3af' : col.line, strokeWidth: width, targetMarker: { type: 'path', d: '' } },
        outline: { stroke: diode ? '#4b5563' : col.outline, strokeWidth: outlineWidth },
      },
      labels: diode
        ? diodeLabels(c.no, s.model.parts[pa]?.ports.bottom?.includes(a))
        : [numberLabel(c.no, col.outline, [0.5, 0.35, 0.65][i % 3] as number)],
      outlineWidth,
    });
  }

  const viewOf = (s: Scene, no: string) => s.links[no] && s.paper.findViewByModel<LinkView>(s.links[no]);
  function highlight(s: Scene, no: string, hot?: boolean) {
    const l = s.links[no];
    if (!l) return;
    l.attr('outline/strokeWidth', hot ? 11 : l.get('outlineWidth'));
    l.attr('outline/class', hot ? 'ag-hot' : ''); // --ag-board-outline
  }
  // the done state of a drawn connection: check mark, pill tint and accessible name
  function mark(s: Scene, c: Connection) {
    const { options } = s,
      l = s.links[c.no],
      el = viewOf(s, c.no)?.el,
      done = options.done?.(c.no),
      { diode } = colorOf(s.model, c),
      text = (done ? '✓ ' : '') + c.no;
    if (!l || !el) return;
    if (diode) l.label(1, { attrs: { name: { text } } });
    else l.label(0, { attrs: { num: { text }, pill: { fill: done ? '#e1f7df' : '#ffffff' } } });
    const a = options.label(c, 'a');
    el.setAttribute(
      'aria-label',
      [
        options.t('connectionLabel', { no: c.no, a, b: options.label(c, 'b') }),
        diode && options.t('ringAt', { a }),
        done && options.t('checkedLabel'),
      ]
        .filter(Boolean)
        .join('; '),
    );
  }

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
  // the spots on a line where a number of half the width `hw` may sit, the longest stretches first, then nearer the ends
  const spotsOn = (line: XY[], hw: number) =>
    line
      .slice(1)
      .flatMap((q, k) => {
        const p = line[k] as XY,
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
  // a number goes on a straight stretch, clear of bends, parts, labels, other numbers (`fixed`) and other connections (`near`);
  // the longest stretches first, then a spot nearer the ends, then one beside another connection
  function spotFor(line: XY[], hw: number, fixed: Box[], near: Box[]): XY | undefined {
    const spots = spotsOn(line, hw),
      tries: [number, Box[]][] = [
        [20, [...fixed, ...near]],
        [20, fixed],
        [10, fixed],
      ];
    for (const [room, others] of tries) {
      const spot = spots.find(
        (s) => s.room >= room && free({ x0: s.x - hw, y0: s.y - 12, x1: s.x + hw, y1: s.y + 12 }, others),
      );
      if (spot) return spot;
    }
    return undefined;
  }
  // half the pill: its text as drawn and 7 px on each side; a hidden board measures 0, so 7.5 px per character stands in
  function halfPill(view: LinkView, no: string) {
    const num = view.findLabelNode(0, 'num') as SVGGraphicsElement | null;
    return (num?.getBBox().width || (num?.textContent?.length ?? no.length) * 7.5) / 2 + 7;
  }
  // puts the numbers of the drawn connections on their lines
  function place({ model, obstacles, views, visible, links }: Scene) {
    const lines: XY[][] = views.map((v) => [v.sourcePoint, ...v.route, v.targetPoint]),
      taken: Box[] = [...obstacles, ...walls(model.areas, 0)];
    visible.forEach((c, i) => {
      if (colorOf(model, c).diode) return;
      const view = views[i] as LinkView,
        hw = halfPill(view, c.no),
        near = lines.flatMap((line, j) => (j === i ? [] : stretches(line, 5))),
        spot = spotFor(lines[i] as XY[], hw, taken, near),
        at = spot ?? view.getPointAtRatio(0.5);
      links[c.no]?.label(0, { position: spot ? view.getClosestPointLength(at) / view.getConnectionLength() : 0.5 });
      taken.push({ x0: at.x - hw - 2, y0: at.y - 14, x1: at.x + hw + 2, y1: at.y + 14 });
    });
  }

  // the selected connection on screen: centered when the drawing opens, later only when it lies outside the canvas, so pan and zoom stay
  function reveal({ root, paper, views, visible, selected }: Scene, always: boolean) {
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
  function focus(s: Scene) {
    if (s.options.focus) viewOf(s, s.options.focus)?.el.focus({ preventScroll: true });
  }
  function shownBy({ scope }: BuildGuideBoardOptions, model: Model, step: Connection[], selected: Connection) {
    if (scope === 'all') return model.steps.flatMap((s) => s.connections);
    return scope === 'single' ? [selected] : step;
  }
  // marks the terminals of the selected connection
  function showTerminals(s: Scene) {
    const next = new Set([s.selected.a, s.selected.b]);
    // only the terminals that change: each port change draws all ports of its part again
    for (const pin of new Set([...s.terms, ...next])) {
      if (s.terms.has(pin) === next.has(pin)) continue;
      const [id, port] = end(pin),
        on = next.has(pin);
      // colors from --ag-board-terminal, -bg and -ink (buildguide.css): a rule outranks the attribute
      cell(s, id).portProp(port, 'attrs/pb', { class: on ? 'ag-terminal' : '', strokeWidth: on ? 3 : 1 });
      cell(s, id).portProp(port, 'attrs/pt/class', on ? 'ag-terminal' : '');
    }
    s.terms = next;
  }
  // the state of the options on the drawing: parts and terminals at once, the connections in place while they stay the same, else routed and drawn anew
  function show(s: Scene) {
    const { options, model } = s,
      { connections } = model.steps[options.step] as Board['steps'][number],
      before = s.selected;
    s.selected = connections[options.wire] as Connection;
    const list = shownBy(options, model, connections, s.selected),
      used = new Set(list.flatMap((c) => [end(c.a)[0], end(c.b)[0]]));
    for (const id of Object.keys(model.parts)) cell(s, id).attr('root/opacity', used.has(id) ? 1 : 0.65);
    showTerminals(s);
    const key = options.key + ':' + list.map((c) => c.no).join(',');
    if (key === s.drawn) refresh(s, before);
    else redraw(s, key, list);
  }
  function refresh(s: Scene, before: Connection) {
    if (!s.views.length) return; // still being routed: the drawing takes the state then
    for (const c of s.visible) mark(s, c);
    place(s);
    if (before !== s.selected) {
      highlight(s, before.no, false);
      highlight(s, s.selected.no, true);
      reveal(s, false);
    }
    focus(s);
  }
  function redraw(s: Scene, key: string, list: Connection[]) {
    s.drawn = key;
    s.visible = list;
    s.views = [];
    delete s.root.dataset.ready; // a loaded router draws before the next frame, so the loading note does not flash
    const run = ++s.generation,
      stale = () => s.disposed || run !== s.generation;
    ready(s.options.base)
      .then((Avoid) => {
        if (stale()) return;
        const routes = s.routes.get(key) ?? route(Avoid, s, list);
        s.routes.set(key, routes);
        connect(s, routes);
      })
      .catch(() => {
        if (!stale()) unrouted(s);
      });
  }
  // draws the visible connections along their routes
  function connect(s: Scene, routes: XY[][]) {
    const { root, graph } = s;
    graph.removeCells(Object.values(s.links));
    s.links = {};
    s.views = s.visible.map((c, i) => {
      const l = link(s, c, i, routes[i] as XY[]);
      s.links[c.no] = l;
      graph.addCell(l);
      const view = s.paper.findViewByModel<LinkView>(l),
        { el } = view;
      el.dataset.connection = c.no;
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          s.options.select(c.no);
        }
      });
      return view;
    });
    for (const c of s.visible) mark(s, c);
    place(s);
    highlight(s, s.selected.no, true);
    reveal(s, s.opening);
    s.opening = false;
    focus(s);
    root.querySelector('.ag-board-error')?.remove();
    root.dataset.ready = 'true';
  }
  function unrouted(s: Scene) {
    const { root } = s;
    s.drawn = ''; // the next show tries again
    s.graph.removeCells(Object.values(s.links));
    s.links = {}; // no connections of the set shown before
    if (!root.querySelector('.ag-board-error')) {
      const note = document.createElement('p');
      note.className = 'ag-board-error';
      note.textContent = s.options.t('noRouter');
      root.appendChild(note);
    }
    root.dataset.ready = 'error';
  }

  // a connection reacts to the pointer; a terminal under it highlights the connections at it
  function hovering(s: Scene) {
    const { paper, holder } = s,
      connectionOf = (view: LinkView) => (view.model.id as string).slice(1);
    paper.on('link:mouseenter', (view: LinkView) => highlight(s, connectionOf(view), true));
    paper.on('link:mouseleave', (view: LinkView) =>
      highlight(s, connectionOf(view), connectionOf(view) === s.selected.no),
    );
    const pinOf = (event: Event) => {
      const target = event.target as Element,
        port = target.closest('[port]'),
        part = port?.closest('[model-id]');
      return port && part ? part.getAttribute('model-id') + ':' + port.getAttribute('port') : null;
    };
    const hover = (hot: boolean) => (event: Event) => {
      const pin = pinOf(event);
      if (pin) for (const c of s.visible) if (c.a === pin || c.b === pin) highlight(s, c.no, hot || c === s.selected);
    };
    holder.addEventListener('mouseover', hover(true));
    holder.addEventListener('mouseout', hover(false));
    paper.on('link:pointerclick', (view: LinkView) => s.options.select(connectionOf(view)));
  }

  /** The scale of the drawing in its canvas. */
  function viewport(s: Scene) {
    const { root, holder, paper } = s,
      [W, H] = s.model.size;
    // zoomFactor 0: below PHONE px the drawing is wide enough for its smallest text (SMALLEST) to show at the canvas font size (--ag-text-small) and pans, else it fits
    let zoomFactor = s.options.zoom,
      shown = 1,
      readable = 1;
    function fit() {
      if (s.disposed || s.printing) return; // a resize while printing would scale the drawing in its viewBox again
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
    // zoom to `next` (1, the whole board, up to the maximum of the buttons), the board point under the page point `from` moves to `to`
    function zoomTo(next: number, from: XY, to = from) {
      const { left, top } = holder.getBoundingClientRect(),
        before = paper.scale().sx;
      zoomFactor = Math.min(Math.max(1, next), Math.max(3, readable * 1.5));
      fit();
      const r = holder.getBoundingClientRect(),
        grow = paper.scale().sx / before;
      root.scrollLeft += r.left + (from.x - left) * grow - to.x;
      root.scrollTop += r.top + (from.y - top) * grow - to.y;
      s.options.zoomed?.(zoomFactor);
      return zoomFactor;
    }
    return {
      fit,
      zoomTo,
      shown: () => shown,
      whole() {
        zoomFactor = 1;
        fit();
        root.scrollTo(0, 0);
      },
    };
  }
  // printing: the whole board at its own size in a viewBox, which the print stylesheet fits to the column and the A4 page
  // the paper's own size gives way to the stylesheet's and comes back after: setDimensions skips a size it already has
  function printable(s: Scene, fit: () => void) {
    const { paper, holder } = s,
      [W, H] = s.model.size;
    let size: [string, string] = ['', ''];
    const beforePrint = () => {
      s.printing = true;
      paper.scale(1);
      paper.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      size = [holder.style.width, holder.style.height];
      holder.style.width = holder.style.height = '';
    };
    const afterPrint = () => {
      s.printing = false;
      paper.svg.removeAttribute('viewBox');
      [holder.style.width, holder.style.height] = size;
      fit();
    };
    addEventListener('beforeprint', beforePrint);
    addEventListener('afterprint', afterPrint);
    return () => {
      removeEventListener('beforeprint', beforePrint);
      removeEventListener('afterprint', afterPrint);
    };
  }

  // the point between two fingers and their distance
  function pinchOf(touches: Map<number, PointerEvent>) {
    const [a, b] = [...touches.values()] as [PointerEvent, PointerEvent];
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
    };
  }
  // mouse and pen dragging pans the zoomed canvas; one finger scrolls it natively and the page takes over at its edge; two fingers pinch and pan
  function draggable(root: HTMLElement, view: Viewport) {
    let drag: { x: number; y: number; left: number; top: number } | null = null,
      pinch: ReturnType<typeof pinchOf> | null = null;
    const touches = new Map<number, PointerEvent>();
    root.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch') {
        touches.set(event.pointerId, event);
        pinch = touches.size === 2 ? pinchOf(touches) : null;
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
          const now = pinchOf(touches);
          view.zoomTo((view.shown() * now.apart) / pinch.apart, pinch, now);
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
  }
  // scrolls the nearest ancestor that can move that way, the page last; false when none can
  function scrollAround(root: HTMLElement, dy: number) {
    for (let e = root.parentElement; e; e = e.parentElement) {
      const { overflowY } = getComputedStyle(e),
        body = e === document.body;
      if (body && overflowY === 'hidden') return false; // the page behind a fullscreen board stays locked
      if (!body && !/auto|scroll/.test(overflowY)) continue;
      const to = body ? (document.scrollingElement as Element) : e;
      if (dy < 0 ? to.scrollTop > 0 : to.scrollTop + to.clientHeight + 1 < to.scrollHeight) {
        to.scrollBy(0, dy);
        return true;
      }
    }
    return false;
  }
  // ctrl or cmd with the wheel (and a trackpad pinch) zooms around the pointer; a plain vertical wheel scrolls around the board and keeps it still
  function wheelable(root: HTMLElement, view: Viewport) {
    root.addEventListener(
      'wheel',
      (event) => {
        const { deltaX, deltaY, deltaMode } = event;
        if (event.ctrlKey || event.metaKey)
          view.zoomTo(view.shown() * wheelFactor(deltaY, deltaMode), { x: event.clientX, y: event.clientY });
        else if (Math.abs(deltaY) < Math.abs(deltaX) || root.scrollHeight <= root.clientHeight) return;
        else if (!scrollAround(root, wheelPx(deltaY, deltaMode))) return;
        event.preventDefault();
      },
      { passive: false },
    );
  }

  /** The drawing where JointJS did not load: a note in place of the board. */
  const noDrawing: BuildGuideDrawing = {
    destroy() {},
    zoomBy() {
      return 1;
    },
    fit() {},
    highlight() {},
    update() {},
  };
  function sceneOf(joint: Joint, root: HTMLElement, B: Board, options: BuildGuideBoardOptions): Scene {
    const model = {
      ...B,
      kinds: B.kinds || {},
      colors: B.colors || {},
      parts: B.parts || {},
      areas: B.areas || {},
    };
    const on = sheet(joint, B.size),
      { graph, paper, holder } = on;
    furnish(on, joint.shapes, model, options.pin);
    const routes = cachedRoutes.get(B) ?? new Map<string, XY[][]>();
    cachedRoutes.set(B, routes);
    return {
      root,
      model,
      shapes: joint.shapes,
      graph,
      paper,
      holder,
      obstacles: obstaclesOf(graph, model),
      routes,
      options,
      selected: B.steps.flatMap((s) => s.connections)[0] as Connection,
      terms: new Set(),
      visible: [],
      drawn: '',
      generation: 0,
      opening: true,
      links: {},
      views: [],
      printing: false,
      disposed: false,
    };
  }
  const draw = (root: HTMLElement, B: Board, options: BuildGuideBoardOptions): BuildGuideDrawing => {
    const joint = (window as Window & { joint?: Joint }).joint;
    if (!joint) {
      root.textContent = options.t('noRenderer');
      return noDrawing;
    }
    const s = sceneOf(joint, root, B, options);
    root.appendChild(s.holder);
    root.setAttribute('aria-label', options.t('boardLabel', { name: options.name }));
    show(s);
    hovering(s);
    const view = viewport(s),
      observer = new ResizeObserver(view.fit);
    observer.observe(root);
    view.fit();
    const stopPrinting = printable(s, view.fit);
    draggable(root, view);
    wheelable(root, view);
    return {
      destroy() {
        s.disposed = true;
        observer.disconnect();
        stopPrinting();
        s.paper.remove();
        s.graph.clear();
      },
      zoomBy(step) {
        const r = root.getBoundingClientRect();
        return view.zoomTo(view.shown() + step, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
      },
      fit: view.whole,
      highlight: (no, on) => highlight(s, no, on),
      update(next) {
        s.options = next;
        show(s);
      },
    };
  };
  draw.wheelFactor = wheelFactor; // for the unit tests
  window.BuildGuideBoard = draw;
})();
