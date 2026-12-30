/* BuildGuide components: a BOM checklist, a text step list, board workspaces (wiring, tubing) and a 3D assembly from one guide data object, alone or behind tabs.
   Markup: <div data-buildguide="bom"></div>, <div data-buildguide="steps"></div>, <div data-buildguide="board" data-board="wiring"></div>, <div data-buildguide="assembly"></div> or <div data-buildguide="guide"></div>, any number per page,
   plus the data in <script type="application/json" id="guide-data"> (any element with that id) or a data-src="guide.json" URL on the div.
   This file is a script, not a module: it compiles to a classic script, and the declarations below are global. */

/** The saved ticks of one guide, stored as one JSON object under its `storage` key: tick key to ticked or not. */
type BuildGuideProgress = Record<string, boolean>;
/** The options of `BuildGuide.mount`; view, board, assets and models fall back to the root's `data-buildguide`, `data-board`, `data-assets` and `data-models`.
    `models` is the URL the assembly's model paths are relative to: the data file's URL (scan passes it), else the page.
    `lang` (a language tag such as `de` or `en`) picks the shipped table of texts instead of the root's nearest `lang` attribute.
    `strings` replaces the texts of the keys it names; the guide's and the board's `strings` win over it. */
interface BuildGuideMountOptions {
  view?: 'bom' | 'steps' | 'board' | 'assembly' | 'guide' | undefined;
  board?: string | undefined;
  assets?: string | undefined;
  models?: string | undefined;
  lang?: string | undefined;
  strings?: Partial<Omit<import('./buildguide-check.mjs').Strings, 'noScript'>> | undefined;
}
/** The detail of the `buildguide-progress` event, sent on `document` when a component imports, resets or restores progress. */
interface BuildGuideProgressDetail {
  storage: string;
  saved: BuildGuideProgress;
  before: BuildGuideProgress;
}
// oxlint-disable-next-line no-unused-vars -- merges into the DOM's DocumentEventMap, so document.addEventListener types the event
interface DocumentEventMap {
  'buildguide-progress': CustomEvent<BuildGuideProgressDetail>;
}

// The contracts between this file and the files it loads on demand (buildguide-board.js and buildguide-<name>.js)
/** The text of a key in the component's language, each {name} in it replaced by vars.name (`noScript` is the plugins' own). */
type BuildGuideText = (
  key: Exclude<keyof import('./buildguide-check.mjs').Strings, 'noScript'>,
  vars?: Record<string, string | number>,
) => string;
interface BuildGuideBoardOptions {
  t: BuildGuideText;
  key: string;
  name: string;
  step: number;
  wire: number;
  scope: string;
  zoom: number;
  base: string;
  focus?: string | undefined;
  label(connection: import('./buildguide-check.mjs').Connection, end: 'a' | 'b'): string;
  pin(part: string, pin: string): string;
  zoomed?(zoom: number): void;
  done?(no: string): boolean;
  select(no: string): void;
}
/** A drawn board: update() shows other options on the same paper, so pan and zoom stay. */
interface BuildGuideDrawing {
  destroy(): void;
  zoomBy(step: number): number;
  fit(): void;
  highlight(no: string, on?: boolean): void;
  update(options: BuildGuideBoardOptions): void;
}
type BuildGuideBoardRenderer = ((
  root: HTMLElement,
  board: import('./buildguide-check.mjs').Board,
  options: BuildGuideBoardOptions,
) => BuildGuideDrawing) & { wheelFactor?(delta: number, mode?: number): number };
/** What the progress tools get from one component: its state through accessors. */
interface BuildGuideProgressContext {
  D: import('./buildguide-check.mjs').Guide;
  root: HTMLElement;
  t: BuildGuideText;
  download(blob: Blob, name: string): void;
  isProgress(value: unknown): value is BuildGuideProgress;
  alive(): boolean;
  say(message: string): void;
  share(progress: BuildGuideProgress, message: string, before?: BuildGuideProgress): void;
  saved(): BuildGuideProgress;
  ok(): boolean;
  fail(): void;
}
type BuildGuideProgressAction = ['export'] | ['reset'] | ['import', File] | ['undo', BuildGuideProgress];
/** What the CSV export and the print list get from one component. */
interface BuildGuideExportContext {
  root: HTMLElement;
  t: BuildGuideText;
  board: import('./buildguide-check.mjs').Board | null | undefined;
  boardKey: string | undefined;
  bom: Partial<import('./buildguide-check.mjs').Bom>;
  esc(value: unknown): string;
  label(connection: import('./buildguide-check.mjs').Connection, end: 'a' | 'b'): string;
  diode(connection: import('./buildguide-check.mjs').Connection): boolean | undefined;
  /** The markup of a step's note. */
  note(note: import('./buildguide-check.mjs').BoardStep['note']): string;
  download(blob: Blob, name: string): void;
  parts(): import('./buildguide-check.mjs').BomItem[];
  checked(key: string): boolean;
  connKey(connection: import('./buildguide-check.mjs').Connection): string;
  bomKey(item: import('./buildguide-check.mjs').BomItem): string;
}
/** What the tabs of the combined component get: core's hash helpers, mount for the panel and an id for the tab elements. */
interface BuildGuideTabsContext {
  t: BuildGuideText;
  esc(value: unknown): string;
  own<T>(object: Record<string, T> | undefined, key: string | undefined): T | undefined;
  decode(value: string): string;
  pairs(): string[];
  nameOf(pair: string): string | null;
  pairValue(pair: string): string;
  putPair(name: string, value: string): boolean;
  /** The ticked and all tick keys of one component, as its own count shows them: view bom, steps, assembly, or a board key. */
  tally(view: string, key?: string): [number, number];
  mount(root: HTMLElement, data: import('./buildguide-check.mjs').Guide, options: BuildGuideMountOptions): () => void;
  id: string;
}
/** The 3D view of an assembly (buildguide-assembly.js): show resolves true once a step's motion has ended, false when another call cut it short;
    cut moves the section plane from 0 (all cut away) to 1 (nothing cut). */
interface BuildGuideAssemblyStage {
  show(step: number, animate: boolean): Promise<boolean>;
  view(index: number): void;
  cut(fraction: number): void;
  destroy(): void;
}
/** The features loaded on first use: buildguide-<name>.js sets window.BuildGuideModules[name]; a language's texts are buildguide-<lang>.js. */
interface BuildGuideModuleMap {
  de: Partial<Omit<import('./buildguide-check.mjs').Strings, 'noScript'>>;
  progress: (context: BuildGuideProgressContext, ...action: BuildGuideProgressAction) => Promise<void>;
  zoom: (context: { root: HTMLElement; t: BuildGuideText }, key: string) => () => void;
  export: (context: BuildGuideExportContext, action: 'csv' | 'print') => void;
  tabs: (
    context: BuildGuideTabsContext,
    root: HTMLElement,
    data: import('./buildguide-check.mjs').Guide,
    options: BuildGuideMountOptions,
  ) => () => void;
  assembly: (
    host: HTMLElement,
    data: import('./buildguide-check.mjs').Assembly,
    options: { models: string; three: string; step: number },
  ) => Promise<BuildGuideAssemblyStage>;
}
// oxlint-disable-next-line no-unused-vars -- merges into the DOM's Window
interface Window {
  /** Set once buildguide.js has run: mount one component, or scan the page for new ones. */
  BuildGuide?: {
    mount(
      root: HTMLElement,
      data: import('./buildguide-check.mjs').Guide,
      options?: BuildGuideMountOptions,
    ): () => void;
    scan(): void;
  };
  BuildGuideModules?: Partial<BuildGuideModuleMap>;
  BuildGuideBoard?: BuildGuideBoardRenderer;
  /** Material for MkDocs instant navigation: the page changed without a reload. */
  document$?: { subscribe(next: () => void): unknown };
}

(() => {
  type Guide = import('./buildguide-check.mjs').Guide;
  type Bom = import('./buildguide-check.mjs').Bom;
  type BomItem = import('./buildguide-check.mjs').BomItem;
  type Board = import('./buildguide-check.mjs').Board;
  type BoardStep = import('./buildguide-check.mjs').BoardStep;
  type Connection = import('./buildguide-check.mjs').Connection;
  type ColorCode = import('./buildguide-check.mjs').ColorCode;
  type Note = import('./buildguide-check.mjs').Note;
  type TextStep = import('./buildguide-check.mjs').TextStep;
  type AssemblyStep = import('./buildguide-check.mjs').AssemblyStep;
  type Table = BuildGuideModuleMap['de'];
  type Progress = BuildGuideProgress;
  // a second evaluation (Material's instant navigation runs the scripts of the new page again) only mounts what is new
  if (window.BuildGuide) {
    window.BuildGuide.scan();
    return;
  }
  const HERE = new URL('.', (document.currentScript as HTMLScriptElement).src);
  const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // guide data may come from anyone: URLs from it resolve to web or file locations only, anything else becomes '#'
  const safeURL = (value: string, base: string | URL) => {
    try {
      const u = new URL(value, base);
      if (/^(https?|file):$/.test(u.protocol)) return u.href;
    } catch {}
    return '#';
  };
  const decode = (v: string) => {
    try {
      return decodeURIComponent(v);
    } catch {
      return v;
    }
  };
  // end of a fire-and-forget promise: a refused fullscreen request or unreadable import has nothing to report
  const ignore = () => {};
  const button = (text: string, action: string, extra = '') =>
    `<button type="button" data-action="${action}" ${extra}>${esc(text)}</button>`;
  // Every text the components show or speak, by key (the keys are STRING_KEYS of buildguide-check.mts). A mount takes these,
  // then the strings of the mount options, of the guide data and of the board, each replacing the keys it names.
  // {name} is filled in at use; the plugins keep the English noScript text themselves.
  // --8<-- [start:strings]
  const EN: Omit<import('./buildguide-check.mjs').Strings, 'noScript'> = {
    // the status line and the progress tools
    saved: 'Progress saved in this browser.',
    notSaved: 'Storage unavailable: progress is not saved.',
    exportProgress: 'Export progress',
    importProgress: 'Import progress',
    progressFile: 'Progress file',
    resetProgress: 'Reset progress',
    confirmReset: 'Reset the saved progress of this guide?',
    undo: 'Undo',
    imported: 'Progress imported.',
    importedNotSaved: 'Imported, but storage is unavailable: progress is not saved.',
    notProgress: 'Not imported: the file is not a progress export.',
    tooLarge: 'Not imported: the file is larger than 1 MB.',
    reset: 'Progress reset.',
    resetNotSaved: 'Reset for this visit: storage is unavailable.',
    restored: 'Progress restored.',
    restoredNotSaved: 'Restored for this visit: storage is unavailable.',
    toolsFailed: 'Progress tools did not load. Try again.',
    // the count of a component: {what} is the word for its items below
    checked: '{n} / {m} checked',
    allChecked: 'All {what} checked',
    whatChecked: '{what} checked',
    parts: 'parts',
    steps: 'steps',
    connections: 'connections',
    print: 'Print',
    exportCsv: 'Export CSV',
    exportSome: 'Export CSV ({n} / {m})',
    exportFailed: 'Export did not load. Try again.',
    // the BOM, its CSV and the enlarged image
    bom: 'Bill of materials',
    find: 'Find a component…',
    search: 'Search BOM',
    showParts: 'Show parts',
    all: 'All',
    missing: 'Missing',
    done: 'Done',
    noMatch: 'No matching components.',
    filter: 'Filter: {filter}.',
    qty: 'Qty',
    component: 'Component',
    specification: 'Specification',
    quantity: 'Quantity',
    group: 'Group',
    components: '{n} / {m} components',
    link: 'Link',
    enlarge: 'Enlarge image: {name}',
    image: 'Image',
    close: 'Close',
    zoomFailed: 'Image zoom did not load. Try again.',
    // the text steps
    stepsTitle: 'Steps',
    usesParts: 'Parts: {parts}',
    note: 'note',
    caution: 'caution',
    warning: 'warning',
    // a board: {title} is the board's title, {lower} the same in lower case
    stepsOf: '{title} steps',
    fullscreen: 'Fullscreen',
    exitFullscreen: 'Exit fullscreen',
    zoomOut: 'Zoom out',
    zoomIn: 'Zoom in',
    fit: 'Fit',
    show: 'Show',
    visible: 'Visible connections',
    thisStep: 'This step',
    selectedConnection: 'Selected connection',
    allConnections: 'All connections',
    from: 'From',
    to: 'To',
    cable: 'Cable',
    ringEnd: 'Ring end',
    plainEnd: 'Plain end',
    markChecked: 'Mark checked',
    isChecked: 'Checked',
    loading: 'Loading board…',
    previous: 'Previous',
    nextStep: 'Next step',
    nextConnection: 'Next connection',
    lastConnection: 'Last connection',
    inStep: 'Connections in this step',
    allOf: 'All {lower} connections',
    connection: 'Connection {no}',
    boardLabel: '{name}. Select a numbered connection to inspect it.',
    connectionLabel: '{no}: {a} to {b}',
    ringAt: 'ring at {a}',
    checkedLabel: 'checked',
    noRenderer: 'Board renderer unavailable. Use the connection list below.',
    noRouter: 'Router unavailable. Use the labeled connection list below.',
    // the columns of a board's CSV and print list
    number: 'No',
    color: 'Color',
    size: 'Size',
    yes: 'Yes',
    no: 'No',
    byStep: 'All connections by step',
    // the assembly
    stepOf: 'Step {n} of {m}',
    playStep: 'Play step',
    playAll: 'Play all steps',
    stop: 'Stop',
    views: 'Views',
    fasteners: 'Fasteners: {list}',
    loadingView: 'Loading 3D view…',
    noViewer: '3D view unavailable. Use the step list below.',
    viewerLabel: '3D view, step {n}: {title}. Arrow keys turn, + and - zoom, Home resets the view.',
    section: 'Section cut',
    downloads: 'CAD files',
    assemblyTitle: '3D assembly',
    // the combined guide and the errors of a component
    guide: 'Guide',
    tabsFailed: 'Guide tabs did not load.',
    unknown: 'Unknown guide component: {name}.',
    unavailable: 'Guide data unavailable.',
  };
  // --8<-- [end:strings]
  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const loaded: Record<string, Promise<unknown>> = {};
  // a failed load is not cached: the next render tries again
  const loadScript = (src: string) =>
    (loaded[src] ||= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('cannot load ' + src));
      document.head.appendChild(s);
    }).catch((error) => {
      delete loaded[src];
      throw error;
    }));
  // the renderer sets window.BuildGuideBoard; a file that does not fails at the first call, which the caller catches
  const boardRenderer = () =>
    loadScript(new URL('vendor/joint/joint.min.js', HERE).href)
      .then(() => loadScript(new URL('buildguide-board.js', HERE).href))
      .then(() => window.BuildGuideBoard as BuildGuideBoardRenderer);
  // a feature loaded on first use: buildguide-<name>.js next to this file sets window.BuildGuideModules[name]; a file that does not is not cached
  const ext = <K extends keyof BuildGuideModuleMap>(name: K, src = new URL(`buildguide-${name}.js`, HERE).href) =>
    loadScript(src).then(() => {
      const run = window.BuildGuideModules?.[name];
      if (typeof run !== ((LANGUAGES as readonly string[]).includes(name) ? 'object' : 'function')) {
        delete loaded[src];
        throw Error('no module in ' + src);
      }
      return run as BuildGuideModuleMap[K];
    });

  // the languages with a shipped table: the primary subtag of the lang option or of the root's nearest lang attribute (de-CH is de); any other is English
  const LANGUAGES = ['de'] as const;
  const language = (root: HTMLElement, options: BuildGuideMountOptions) =>
    LANGUAGES.find(
      (l) => l === (options.lang ?? root.closest<HTMLElement>('[lang]')?.lang ?? '').toLowerCase().split('-')[0],
    );

  const mounted = new WeakMap<HTMLElement, () => void>();
  let tabSeq = 0;
  // Undo of a reset or import, one per page: until the next tick, a change elsewhere or 10 s
  let undo: { before: Progress; root: HTMLElement; timer: number } | null | undefined;
  const dropUndo = () => {
    clearTimeout(undo?.timer);
    undo?.root.querySelector('.ag-message')?.replaceChildren();
    undo = null;
  };
  // data keys come from anyone: only own properties count, never Object.prototype's
  const own = <T>(object: Record<string, T> | undefined, key: string | undefined) =>
    Object.hasOwn(object ?? {}, key as string) ? object?.[key as string] : undefined;
  // the page-wide hash holds one key=value pair per board, so boards on one page keep their own position
  const pairs = () => location.hash.slice(1).split('&').filter(Boolean);
  // a fragment without = is an anchor (#wiring), never a board's position
  const nameOf = (pair: string) => (pair.includes('=') ? decode(pair.split('=')[0] as string) : null);
  const pairValue = (pair: string) => pair.slice(pair.indexOf('=') + 1);
  // the pair of name keeps its place among the others. False when pushState failed and the hash was set instead (hashchange follows)
  function putPair(name: string, value: string) {
    const mine = `${encodeURIComponent(name)}=${value}`,
      all = pairs();
    const next = (
      all.some((p) => nameOf(p) === name) ? all.map((p) => (nameOf(p) === name ? mine : p)) : [...all, mine]
    ).join('&');
    // pushState, not location.hash: no popstate, which Material's instant navigation answers by swapping the whole page
    if (location.hash.slice(1) !== next) {
      try {
        history.pushState(history.state, '', `${location.pathname}${location.search}#${next}`);
      } catch {
        location.hash = next;
        return false;
      }
    }
    return true;
  }
  // the ticks a component on this page shows last, by storage key: the counts of the tabs when the storage is blocked
  const shown: Record<string, Progress> = {};
  // the ticks stored under a guide's storage key; undefined when the storage is blocked
  const stored = (storage: string): Progress | undefined => {
    let raw: string | null,
      found: Progress = {};
    try {
      raw = localStorage.getItem(storage);
    } catch {
      return undefined;
    }
    try {
      found = JSON.parse(raw || '{}') || {};
    } catch {}
    return typeof found === 'object' && !Array.isArray(found) ? found : {};
  };
  // the tick keys: a connection's belongs to one exact connection (change either end and it is unchecked again)
  const bomKey = (p: BomItem) => `bom-${p.id}:${p.part}`,
    stepKey = (s: TextStep) => `step-${s.id}`,
    asmKey = (s: { id: string }) => `asm-${s.id}`;
  const connKeyOf = (prefix: string, c: Connection) => `${prefix}-${c.no}:${c.a}:${c.b}`;
  const boardKeys = (board: Board | undefined, key: string) =>
    (board?.steps || []).flatMap((s) => s.connections).map((c) => connKeyOf(board?.prefix || key, c));
  // the keys a component counts: view bom, steps or assembly, else the board of key
  const tickKeys = (D: Guide, view: string | undefined, key?: string): string[] => {
    if (view === 'bom') return (D.bom?.items || []).map(bomKey);
    if (view === 'steps') return (D.steps?.items || []).map(stepKey);
    if (view === 'assembly') return (D.assembly?.steps || []).map(asmKey);
    return boardKeys(own(D.boards, key), key as string);
  };

  // a board's canvas and drawing: dead once replaced, inner once the renderer has drawn it. A drawn board keeps its canvas
  // across renders, as the assembly keeps its stage: a tick or another connection updates the paper, so pan and zoom stay
  type Drawing = { canvas: HTMLElement; scroll?: [number, number]; dead?: boolean; inner?: BuildGuideDrawing };
  /** One mounted component: its data and texts, then what changes while it is on the page. */
  type Component = {
    root: HTMLElement;
    D: Guide;
    options: BuildGuideMountOptions;
    view: string | undefined;
    /** The board of a board view, with its key, title and prefix; only a board view reads them. */
    board: Board | null | undefined;
    boardKey: string | undefined;
    title: string;
    prefix: string;
    steps: BoardStep[];
    asmSteps: AssemblyStep[];
    bom: Partial<Bom>;
    items: BomItem[];
    assets: URL;
    S: Record<string, string | undefined>;
    t: BuildGuideText;
    /** The word for the items the component counts. */
    what: string;
    saved: Progress;
    persistent: boolean;
    wasDone?: boolean;
    state: {
      step: number;
      wire: number;
      scope: string;
      zoom: number;
      cut: number;
      expanded: boolean;
      search: string;
      filter: 'All' | 'Missing' | 'Done';
      message: string;
      pageY?: number;
    };
    drawing?: Drawing | null;
    stopSizing?: () => void;
    /** The assembly's 3D view and its element, which outlive a render: a tick or a step change keeps the view and its camera. */
    stage?: BuildGuideAssemblyStage;
    stageHost?: HTMLElement;
    playing: boolean;
    /** The BOM row whose tick the last single click toggled: the second click of a double-click undoes it. */
    toggled?: string | undefined;
    zooming?: Promise<unknown> | null;
    screenChange: Promise<void>;
    cleanups: (() => void)[];
    destroy(): void;
  };

  const alive = (c: Component) => mounted.get(c.root) === c.destroy;
  const checked = (c: Component, key: string) => c.saved[key] === true;
  const load = (c: Component): Progress => {
    const found = stored(c.D.storage);
    if (!found) c.persistent = false;
    return found ?? {};
  };
  // other components on the page store into the same object: merge what is stored into the copy in memory before each write,
  // so ticks survive in memory when the storage is blocked or full
  const save = (c: Component, key: string, value: boolean) => {
    dropUndo();
    c.saved = { ...c.saved, ...load(c) };
    c.saved[key] = value;
    try {
      localStorage.setItem(c.D.storage, JSON.stringify(c.saved));
    } catch {
      c.persistent = false;
    }
  };
  const tally = (c: Component): [number, number] => {
    const keys = tickKeys(c.D, c.view, c.boardKey);
    return [keys.filter((key) => checked(c, key)).length, keys.length];
  };
  const count = <T>(c: Component, list: T[], key: (item: T) => string) => list.filter((x) => checked(c, key(x))).length;
  // the board of a board view (the functions that read it run only there)
  const boardOf = (c: Component) => c.board as Board;
  const stepAt = (c: Component, i = c.state.step) => c.steps[i] as BoardStep;
  const all = (c: Component) => c.steps.flatMap((s) => s.connections);
  const connKey = (c: Component, x: Connection) => connKeyOf(c.prefix, x);
  const end = (e: string) => {
    const at = e.indexOf(':');
    return [e.slice(0, at), e.slice(at + 1)] as const;
  };
  const pinLabel = (c: Component, id: string, pin: string) => `${own(boardOf(c).parts, id)?.name ?? id} · ${pin}`;
  const label = (c: Component, x: Connection, side: 'a' | 'b') =>
    x[('l' + side) as 'la' | 'lb'] ?? pinLabel(c, ...end(x[side]));

  function navigate(c: Component, index = 0, wire = 0) {
    const s = stepAt(c, index),
      no = s.connections.length > 1 ? '/' + encodeURIComponent((s.connections[wire] as Connection).no) : '';
    if (putPair(c.boardKey as string, encodeURIComponent(s.id) + no)) {
      readHash(c);
      render(c);
    }
  }
  function goTo(c: Component, no: string | undefined) {
    const at = (s: BoardStep) => s.connections.findIndex((x) => x.no === no),
      i = c.steps.findIndex((s) => at(s) >= 0);
    navigate(c, i, at(stepAt(c, i)));
  }
  function moveWire(c: Component, dir: number) {
    let i = c.state.step,
      j = c.state.wire + dir;
    if (j < 0) {
      i--;
      if (i < 0) return;
      j = stepAt(c, i).connections.length - 1;
    }
    if (j >= stepAt(c, i).connections.length) {
      i++;
      j = 0;
    }
    if (i < c.steps.length) navigate(c, i, j);
  }
  // true when this board's position changed. A foreign fragment such as #intro stays in the hash; scan() scrolls to it,
  // because once a board pair follows it the whole fragment is the anchor name and the browser finds no element
  function readHash({ board, boardKey, view, state, steps, asmSteps }: Component) {
    // no pair of this board or assembly (a heading anchor, another tool's hash): it stays where it is
    const mine = pairs().find((p) => nameOf(p) === (board ? boardKey : view)),
      { step, wire } = state;
    if (mine === undefined || (!board && view !== 'assembly')) return false;
    // a board's pair: <step id>/<connection no>; the assembly's: <step id>. An unknown id shows the first step
    const [id, no] = board ? pairValue(mine).split('/').map(decode) : [decode(pairValue(mine))];
    state.step = Math.max(
      (board ? steps : asmSteps).findIndex((s) => s.id === id),
      0,
    );
    if (board)
      state.wire = Math.max(
        (steps[state.step] as BoardStep).connections.findIndex((x) => x.no === no),
        0,
      );
    return state.step !== step || state.wire !== wire;
  }

  // the note of a step, a string or {level, text}, in a board step and in a text step; a level the table lacks is shown as written
  const noteLine = (c: Component, note?: Note) => {
    if (!note) return '';
    const { level, text } = typeof note === 'string' ? { level: '', text: note } : note;
    return `<p class="ag-step-note" data-level="${esc(level)}">${level ? `<strong>${esc(own(c.S, level) ?? level)}</strong> ` : ''}${esc(text)}</p>`;
  };
  const messageLine = (c: Component, m: string) =>
    esc(m) + (undo?.root === c.root ? ' ' + button(c.t('undo'), 'undo-progress') : '');
  const paragraph = (text: string | undefined) => (text ? `<p>${esc(text)}</p>` : '');
  const stepText = (text: string | undefined) => (text ? `<p class="ag-step-text">${esc(text)}</p>` : '');
  const checkbox = (key: string, name: string, done: boolean) =>
    `<input type="checkbox" data-check="${esc(key)}" aria-label="${esc(name)}" ${done ? 'checked' : ''}>`;
  const PRIMARY = 'class="ag-primary"',
    QUIET = 'class="ag-quiet"';

  function stepNavigation(c: Component) {
    const item = (s: BoardStep, i: number) => {
      const total = s.connections.length,
        n = count(c, s.connections, (x) => connKey(c, x)),
        done = n === total;
      return `<button type="button" data-step="${i}" ${i === c.state.step ? 'aria-current="step"' : ''}><span class="ag-step-id ${done ? 'complete' : ''}">${done ? '✓' : esc(s.id)}</span><span><b>${esc(s.title)}</b><small>${n} / ${total}</small></span></button>`;
    };
    return `<nav class="ag-steps" aria-label="${esc(c.t('stepsOf', { title: c.title }))}">${c.steps.map(item).join('')}</nav>`;
  }
  function toolbar(c: Component) {
    const { t } = c;
    return `<div class="ag-board-toolbar"><div class="ag-board-controls">${button('⛶ ' + t('fullscreen'), 'fullscreen', 'class="ag-fullscreen-button"')}${button('−', 'zoom-out', `aria-label="${esc(t('zoomOut'))}"`)}${button(t('fit'), 'zoom-fit')}${button('+', 'zoom-in', `aria-label="${esc(t('zoomIn'))}"`)}</div><label>${esc(t('show'))} <select data-role="scope" aria-label="${esc(t('visible'))}"><option value="step">${esc(t('thisStep'))}</option>${boardOf(c).single ? `<option value="single">${esc(t('selectedConnection'))}</option>` : ''}<option value="all">${esc(t('allConnections'))}</option></select></label></div>`;
  }
  const colorOf = (c: Component, x: Connection): Partial<ColorCode> => own(boardOf(c).colors, x.color) || {};
  // the color code's swatch, null for a diode, a board with listColor false or a color the browser cannot paint
  function swatchOf(c: Component, x: Connection) {
    const code = colorOf(c, x),
      swatch = boardOf(c).listColor !== false && !code.diode ? code.swatch || code.line : null;
    return swatch && CSS.supports('color', swatch) ? swatch : null;
  }
  function connectionSummary(c: Component, x: Connection) {
    const { t } = c,
      { diode } = colorOf(c, x),
      key = connKey(c, x),
      done = checked(c, key),
      cable = diode ? '' : [x.cable, x.size].filter(Boolean).join(' · '),
      paint = swatchOf(c, x);
    const terminal = (side: 'a' | 'b', name: string, ring: string) =>
      `<div><small>${esc(name + (diode ? ' · ' + ring : ''))}</small><strong>${esc(label(c, x, side))}</strong></div>`;
    return `<div class="ag-connection-detail">${terminal('a', t('from'), t('ringEnd'))}<span class="ag-detail-arrow">→</span>${terminal('b', t('to'), t('plainEnd'))}${paint ? `<div class="ag-wire-color"><small>${esc(t('color'))}</small><strong><i style="--wire:${esc(paint)}"></i>${esc(x.color)}</strong></div>` : ''}${cable ? `<div class="ag-cable"><small>${esc(t('cable'))}</small><strong>${esc(cable)}</strong></div>` : ''}<label class="ag-verify"><input type="checkbox" data-check="${esc(key)}" ${done ? 'checked' : ''}>${esc(t(done ? 'isChecked' : 'markChecked'))}</label></div>`;
  }
  const legendItem = (l: NonNullable<Board['legend']>[number]) =>
    typeof l === 'string'
      ? `<span>${esc(l)}</span>`
      : `<span>${l.key === 'diode' ? '<i class="ag-diode-key"></i>' : ''}${esc(l.text)}</span>`;
  function progress(c: Component) {
    const { t, what } = c,
      [n, m] = tally(c);
    return `<span class="ag-progress">${esc(m > 0 && n === m ? t('allChecked', { what }) : t('checked', { n, m }))}<progress value="${n}" max="${m}" aria-label="${esc(t('whatChecked', { what }))}"></progress></span>`;
  }
  const actions = (c: Component) =>
    `<div class="ag-bom-actions">${progress(c)}${button(c.t('print'), 'print', QUIET)}${button(exportText(c), 'export', PRIMARY)}</div>`;
  function wireNavigation(c: Component) {
    const { t, state } = c,
      total = stepAt(c).connections.length,
      lastWire = state.wire === total - 1,
      atEnd = lastWire && state.step === c.steps.length - 1,
      next = atEnd ? t('lastConnection') : t(lastWire ? 'nextStep' : 'nextConnection') + ' →';
    return `<div class="ag-wire-navigation">${button('← ' + t('previous'), 'prev-wire', `${QUIET} ${state.step || state.wire ? '' : 'disabled'}`)}<span>${state.wire + 1} / ${total}</span>${button(next, 'next-wire', `${PRIMARY} ${atEnd ? 'disabled' : ''}`)}</div>`;
  }
  function connectionRow(c: Component, x: Connection) {
    const { connections } = stepAt(c),
      index = connections.indexOf(x),
      selected = x === connections[c.state.wire],
      key = connKey(c, x),
      done = checked(c, key),
      paint = swatchOf(c, x);
    const target = `data-conn="${esc(x.no)}" ` + (index >= 0 ? `data-wire="${index}"` : `data-goto="${esc(x.no)}"`);
    return `<div class="ag-wire-row ${selected ? 'selected' : ''} ${done ? 'is-done' : ''}">${checkbox(key, c.t('connection', { no: x.no }), done)}<button type="button" ${target} ${selected ? 'aria-current="true"' : ''}><span class="ag-wire-number">${esc(x.no)}</span><span>${esc(label(c, x, 'a'))}</span><span class="ag-row-arrow">→</span><span>${esc(label(c, x, 'b'))}</span>${paint ? `<span class="ag-row-color"><i style="--wire:${esc(paint)}"></i>${esc(x.color)}</span>` : ''}</button></div>`;
  }
  function renderBoard(c: Component) {
    const { t, title } = c,
      b = boardOf(c),
      s = stepAt(c),
      heading = b.listAll ? t('allOf', { title, lower: title.toLowerCase() }) : t('inStep');
    return `<section class="ag-workspace"><div class="ag-head">${actions(c)}</div>${stepNavigation(c)}<div class="ag-work"><div class="ag-work-heading"><h2>${esc(s.title)}</h2></div>
      ${toolbar(c)}
      <div class="ag-panel ag-full-board"><div class="ag-board-canvas" tabindex="0" role="region" aria-label="${esc(b.label || title)}"><span class="ag-board-loading">${esc(t('loading'))}</span></div><div class="ag-board-legend">${(b.legend || []).map(legendItem).join('')}</div></div>
      ${connectionSummary(c, s.connections[c.state.wire] as Connection)}
      ${wireNavigation(c)}
      ${noteLine(c, s.note)}
      <div class="ag-list-heading"><h3>${esc(heading)}</h3></div><div class="ag-wire-list">${(b.listAll ? all(c) : s.connections).map((x) => connectionRow(c, x)).join('')}</div>
      <div class="ag-bom-table ag-print-list"></div></div></section>`;
  }

  // the BOM's CSV holds the rows shown: while the search or the filter hides some, the button says how many
  const exportText = (c: Component) => {
    const m = c.items.length,
      n = c.board ? m : filteredParts(c).length;
    return '↓ ' + (n < m ? c.t('exportSome', { n, m }) : c.t('exportCsv'));
  };
  const filteredParts = (c: Component) =>
    c.items.filter(
      (p) =>
        `${p.part} ${p.spec ?? ''} ${p.group}`.toLowerCase().includes(c.state.search.toLowerCase()) &&
        (c.state.filter === 'All' || checked(c, bomKey(p)) === (c.state.filter === 'Done')),
    );
  const filterText = ({ t }: Component, v: Component['state']['filter']) => t(v.toLowerCase() as Lowercase<typeof v>);
  function renderBOM(c: Component) {
    const { t } = c;
    return `<section class="ag-bom"><div class="ag-head"><div>${paragraph(c.bom.note)}</div>${actions(c)}</div><div class="ag-bom-tools"><label class="ag-search"><input type="search" data-role="search" placeholder="${esc(t('find'))}" aria-label="${esc(t('search'))}" value="${esc(c.state.search)}"></label><select data-role="filter" aria-label="${esc(t('showParts'))}">${(['All', 'Missing', 'Done'] as const).map((v) => `<option value="${v}">${esc(filterText(c, v))}</option>`).join('')}</select></div><div class="ag-bom-results">${bomRows(c)}</div></section>`;
  }
  function groupHead(c: Component, group: string) {
    const of = c.items.filter((p) => p.group === group);
    return `<tr class="ag-group"><th colspan="3" scope="rowgroup">${esc(group)} · ${count(c, of, bomKey)} / ${of.length}</th></tr>`;
  }
  function bomRow(c: Component, p: BomItem) {
    const { t } = c,
      key = bomKey(p),
      done = checked(c, key);
    const link = p.link
      ? ` <a class="ag-source-link" href="${esc(safeURL(p.link, location.href))}" target="_blank" rel="noopener">${esc(c.bom.linkLabel || t('link'))} ↗</a>`
      : '';
    return `<tr class="${done ? 'is-done' : ''}"><td class="ag-qty"><label class="ag-have">${checkbox(key, p.part, done)}${esc(p.qty)}</label></td><td><div class="ag-part-cell">${p.image ? `<button type="button" class="ag-zoom" data-zoom="${esc(p.id)}" aria-label="${esc(t('enlarge', { name: p.imageAlt || p.part }))}"><img src="${esc(safeURL(p.image, c.assets))}" alt="${esc(p.imageAlt)}" loading="lazy"></button>` : ''}<div><strong>${esc(p.part)}</strong></div></div></td><td>${esc(p.spec)}${link}</td></tr>`;
  }
  function bomRows(c: Component) {
    const { t } = c,
      { filter } = c.state,
      parts = filteredParts(c);
    if (!parts.length)
      return `<div class="ag-empty">${esc(t('noMatch') + (filter === 'All' ? '' : ' ' + t('filter', { filter: filterText(c, filter) })))}</div>`;
    const rows = parts.map(
      (p, i) => (p.group === (i ? parts[i - 1]?.group : '') ? '' : groupHead(c, p.group)) + bomRow(c, p),
    );
    return `<div class="ag-bom-table"><table class="ag-table"><caption class="ag-sr">${esc(t('bom'))}</caption><thead><tr>${(['qty', 'component', 'specification'] as const).map((k) => `<th scope="col">${esc(t(k))}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div><p class="ag-result-count">${esc(t('components', { n: parts.length, m: c.items.length }))}</p>`;
  }

  function renderSteps(c: Component) {
    const { t } = c,
      { note, items } = c.D.steps as NonNullable<Guide['steps']>;
    const row = (s: TextStep, i: number) => {
      const key = stepKey(s),
        done = checked(c, key),
        parts = (s.parts || []).map((id) => c.items.find((p) => p.id === id)?.part ?? id);
      return `<li class="ag-step-item ${done ? 'is-done' : ''}"><label class="ag-have">${checkbox(key, s.title, done)}</label><span class="ag-step-id ${done ? 'complete' : ''}" aria-hidden="true">${i + 1}</span><div class="ag-step-body"><strong class="ag-step-title">${esc(s.title)}</strong>${stepText(s.text)}${noteLine(c, s.note)}${parts.length ? `<p class="ag-step-parts">${esc(t('usesParts', { parts: parts.join(', ') }))}</p>` : ''}</div></li>`;
    };
    return `<section class="ag-text-steps"><div class="ag-head"><div>${paragraph(note)}</div><div class="ag-bom-actions">${progress(c)}${button(t('print'), 'print', QUIET)}</div></div><ol class="ag-step-list">${(items || []).map(row).join('')}</ol></section>`;
  }

  // the assembly: its step with the parts and fasteners it adds, the buttons and the list of all steps
  const assemblyOf = (c: Component) => c.D.assembly as import('./buildguide-check.mjs').Assembly;
  // the base of the model and download paths
  const models = ({ options, root }: Component) =>
    new URL(options.models ?? root.dataset.models ?? location.href, location.href);
  // what a step says, shown for the current step and printed for every step
  function asmText(c: Component, s: AssemblyStep | undefined) {
    const { fasteners, parts } = assemblyOf(c),
      list = (fasteners || [])
        .filter((f) => parts.find((p) => p.id === f.host)?.step === s?.id)
        .map((f) => `${(f.instances || []).length} × ${f.kind || f.model}`);
    return `<div class="ag-asm-text">${stepText(s?.text)}${noteLine(c, s?.note)}${list.length ? `<p class="ag-step-parts">${esc(c.t('fasteners', { list: list.join(', ') }))}</p>` : ''}</div>`;
  }
  function asmDetail(c: Component) {
    const { t, asmSteps } = c,
      s = asmSteps[c.state.step];
    return `<p class="ag-result-count ag-asm-count" role="status">${esc(t('stepOf', { n: c.state.step + 1, m: asmSteps.length }))}</p><p><strong class="ag-step-title">${esc(s?.title)}</strong></p>${asmText(c, s)}`;
  }
  function asmControls(c: Component) {
    const { t, state } = c,
      { section } = assemblyOf(c),
      views = assemblyOf(c).views || [];
    return `<div class="ag-asm-controls">${button(t('previous'), 'asm-prev', state.step > 0 ? '' : 'disabled')}${button(t('nextStep'), 'asm-next', state.step + 1 < c.asmSteps.length ? '' : 'disabled')}${button(t('playStep'), 'asm-play')}${button(t(c.playing ? 'stop' : 'playAll'), 'asm-all')}</div>
        ${views.length > 1 ? `<div class="ag-asm-controls" role="group" aria-label="${esc(t('views'))}">${views.map((v, i) => `<button type="button" data-role="asm-view-${i}">${esc(v.title)}</button>`).join('')}</div>` : ''}
        ${section ? `<label class="ag-asm-cut">${esc(t('section'))} <input type="range" data-role="section" min="0" max="100" value="${state.cut}"></label>` : ''}`;
  }
  function renderAssembly(c: Component) {
    const { note, downloads } = assemblyOf(c);
    const row = (s: AssemblyStep, i: number) => {
      const key = asmKey(s),
        done = checked(c, key);
      return `<li class="ag-step-item ${done ? 'is-done' : ''}" ${i === c.state.step ? 'aria-current="step"' : ''}><label class="ag-have">${checkbox(key, s.title, done)}</label><button type="button" class="ag-asm-go" data-role="asm-${i}"><span class="ag-step-id ${done ? 'complete' : ''}" aria-hidden="true">${i + 1}</span> ${esc(s.title)}</button>${asmText(c, s)}</li>`;
    };
    const files = (downloads || []).map(
      (d) => `<a href="${esc(safeURL(d.file, models(c)))}" download>${esc(d.title)}</a>`,
    );
    return `<section class="ag-assembly"><div class="ag-head"><div>${paragraph(note)}</div><div class="ag-bom-actions">${progress(c)}</div></div>
        <div class="ag-asm-work"><div class="ag-asm-stage"></div><div class="ag-asm-side">${asmDetail(c)}
        ${asmControls(c)}
        <ol class="ag-step-list">${c.asmSteps.map(row).join('')}</ol>
        ${files.length ? `<p class="ag-asm-downloads">${esc(c.t('downloads'))}: ${files.join(', ')}</p>` : ''}</div></div></section>`;
  }

  // a render replaces the markup: the focused control is found again by its attribute
  function focusSelector(root: HTMLElement) {
    const el = document.activeElement;
    if (!el || !root.contains(el)) return null;
    for (const name of ['data-action', 'data-step', 'data-conn', 'data-role', 'data-zoom'])
      if (el.hasAttribute(name)) return `[${name}="${CSS.escape(el.getAttribute(name) as string)}"]`;
    return null;
  }
  // a connection path loses the focus with the markup around it: the drawing gives it back
  function focusedConnection(root: HTMLElement) {
    const el = document.activeElement as HTMLElement | null;
    return el && root.contains(el) ? el.dataset?.connection : undefined;
  }
  const dropDrawing = (c: Component) => {
    if (c.drawing) {
      c.drawing.dead = true;
      c.drawing.inner?.destroy();
    }
    c.drawing = null;
  };
  // the drawn board that stays for the next render; a detached element loses its scroll position
  function keepDrawing(c: Component) {
    const { drawing } = c;
    if (!drawing?.inner) {
      dropDrawing(c);
      return;
    }
    drawing.scroll = [drawing.canvas.scrollLeft, drawing.canvas.scrollTop];
  }
  // what a render announces: the message of an action, or once that the last tick arrived, not at mount and not on later renders
  function newsOf(c: Component) {
    const { state, what } = c,
      { message } = state,
      [n, m] = tally(c),
      done = m > 0 && n === m,
      last = done && c.wasDone === false && !message;
    state.message = '';
    c.wasDone = done;
    c.root.toggleAttribute('data-complete', done);
    return { last, message: last ? c.t('allChecked', { what }) : message };
  }
  // a live region announces text added to an existing element, not text that arrives with it
  const announce = (c: Component, { last, message }: ReturnType<typeof newsOf>) =>
    setTimeout(() => {
      const live = c.root.querySelector('.ag-message');
      if (live && alive(c) && (!last || c.root.hasAttribute('data-complete'))) {
        live.innerHTML = messageLine(c, message);
        bind(c);
      }
    }, 50);
  const RENDER = { board: renderBoard, bom: renderBOM, steps: renderSteps, assembly: renderAssembly };
  function markup(c: Component, message: string) {
    const { t } = c;
    return `${RENDER[c.view as keyof typeof RENDER](c)}<p class="ag-status">${esc(t(c.persistent ? 'saved' : 'notSaved'))}</p>
        <div class="ag-progress-tools">${button(t('exportProgress'), 'export-progress')}${button(t('importProgress'), 'import-progress')}<input type="file" accept=".json,application/json" data-role="import-file" aria-label="${esc(t('progressFile'))}" hidden>${button(t('resetProgress'), 'reset-progress')}<span class="ag-message" role="status">${message ? '' : messageLine(c, '')}</span></div>`;
  }
  function render(c: Component) {
    const { root, board, state } = c,
      refocus = focusSelector(root),
      connection = focusedConnection(root);
    c.stopSizing?.();
    keepDrawing(c);
    root.classList.add('ag-guide');
    if (board) root.style.setProperty('--ag-board-ratio', board.size.join(' / '));
    root.classList.toggle('ag-expanded', state.expanded);
    const news = newsOf(c);
    shown[c.D.storage] = c.saved;
    root.innerHTML = markup(c, news.message);
    if (news.message) announce(c, news);
    bind(c);
    if (board) attachBoard(c, connection);
    if (c.view === 'assembly') attachStage(c);
    updateScreenButton(c);
    if (refocus) root.querySelector<HTMLElement>(refocus)?.focus({ preventScroll: true });
    centerStep(root);
  }
  // the current step in the middle of the strip of steps
  function centerStep(root: HTMLElement) {
    const strip = root.querySelector('.ag-steps'),
      current = strip?.querySelector('[aria-current]');
    if (!strip || !current) return;
    const a = strip.getBoundingClientRect(),
      b = current.getBoundingClientRect();
    strip.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  }

  const drawingOptions = (c: Component, focus: string | undefined): BuildGuideBoardOptions => ({
    t: c.t,
    key: c.boardKey as string,
    name: boardOf(c).label || c.title,
    step: c.state.step,
    wire: c.state.wire,
    scope: c.state.scope,
    zoom: c.state.zoom,
    zoomed: (value) => {
      c.state.zoom = value;
    },
    base: new URL('vendor/libavoid/', HERE).href,
    focus,
    done: (no) => checked(c, connKey(c, all(c).find((x) => x.no === no) as Connection)),
    label: (x, side) => label(c, x, side),
    pin: (id, pin) => pinLabel(c, id, pin),
    select: (no) => goTo(c, no),
  });
  // the drawing in the canvas of the new markup, and what follows it: the rows that highlight a connection, the canvas height
  function attachBoard(c: Component, focus: string | undefined) {
    const { root, state } = c;
    void exporter(c, 'print');
    const canvas = root.querySelector('.ag-board-canvas') as HTMLElement,
      options = drawingOptions(c, focus);
    if (c.drawing) {
      // the new markup's empty canvas gives way to the drawn one
      const { canvas: drawn, scroll = [0, 0], inner } = c.drawing;
      canvas.replaceWith(drawn);
      drawn.scrollTo(...scroll);
      inner?.update(options);
    } else drawBoard(c, canvas, options);
    root.querySelectorAll<HTMLElement>('[data-wire]').forEach((row) => {
      const { no } = stepAt(c).connections[Number(row.dataset.wire)] as Connection;
      row.onmouseenter = () => c.drawing?.inner?.highlight(no, true);
      row.onmouseleave = () => c.drawing?.inner?.highlight(no, no === stepAt(c).connections[state.wire]?.no);
    });
    c.stopSizing = fitWorkspace(c);
  }
  function drawBoard(c: Component, canvas: HTMLElement, options: BuildGuideBoardOptions) {
    const drawing: Drawing = { canvas };
    c.drawing = drawing;
    boardRenderer()
      .then((mountBoard) => {
        if (!drawing.dead) drawing.inner = mountBoard(canvas, boardOf(c), options);
      })
      .catch((error) => {
        console.error(error);
        canvas.textContent = c.t('noRenderer');
        canvas.dataset.ready = 'error';
      });
  }
  const outerHeight = (el: Element) => {
    const { marginTop, marginBottom } = getComputedStyle(el);
    return el.getBoundingClientRect().height + Number.parseFloat(marginTop) + Number.parseFloat(marginBottom);
  };
  function fitWorkspace(c: Component) {
    const { root } = c,
      canvas = root.querySelector('.ag-board-canvas') as HTMLElement;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (c.state.expanded) return;
        // the same breakpoint as the stylesheet's container query
        const below = root.querySelectorAll(
          root.clientWidth >= 900 ? '.ag-board-legend' : '.ag-board-legend, .ag-connection-detail, .ag-wire-navigation',
        );
        const reserved = [...below].reduce((sum, el) => sum + outerHeight(el), 14);
        // as tall as the window leaves below the component's top, at least half the screen or the diagram's height at full width
        const top = canvas.getBoundingClientRect().top - root.getBoundingClientRect().top,
          [w, h] = boardOf(c).size;
        const floor = Math.min(Math.round(window.innerHeight * 0.5), Math.round((canvas.clientWidth * h) / w));
        canvas.style.setProperty('--ag-canvas-height', Math.max(floor, window.innerHeight - top - reserved) + 'px');
      });
    };
    const observer = new ResizeObserver(fit);
    for (const el of root.querySelectorAll(
      '.ag-steps, .ag-work-heading, .ag-board-toolbar, .ag-board-legend, .ag-connection-detail, .ag-wire-navigation',
    ))
      observer.observe(el);
    observer.observe(root);
    window.addEventListener('resize', fit);
    fit();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
      cancelAnimationFrame(frame);
    };
  }

  const nameStage = (c: Component) =>
    c.stageHost
      ?.querySelector('canvas')
      ?.setAttribute(
        'aria-label',
        c.t('viewerLabel', { n: c.state.step + 1, title: c.asmSteps[c.state.step]?.title ?? '' }),
      );
  function loadStage(c: Component) {
    const host = document.createElement('div');
    host.className = 'ag-asm-canvas';
    host.textContent = c.t('loadingView');
    ext('assembly')
      .then((create) =>
        create(host, assemblyOf(c), {
          models: models(c).href,
          three: new URL('vendor/three/three.module.js', HERE).href,
          step: c.state.step,
        }),
      )
      .then((made) => {
        if (alive(c)) {
          c.stage = made;
          made.cut(c.state.cut / 100);
          void made.show(c.state.step, false);
          host.dataset.ready = 'true';
          nameStage(c);
        } else made.destroy();
      })
      .catch((error) => {
        console.error(error);
        host.textContent = c.t('noViewer');
        host.dataset.ready = 'error';
      });
    return host;
  }
  // a step the reader picks goes into the hash; play all writes the step it ends on
  const markStep = (c: Component) => putPair('assembly', encodeURIComponent(c.asmSteps[c.state.step]?.id ?? ''));
  function showStep(c: Component, i: number, animate = true) {
    c.playing = false;
    c.state.step = i;
    markStep(c);
    render(c);
    void c.stage?.show(i, animate);
  }
  async function playAll(c: Component) {
    if (c.playing) {
      showStep(c, c.state.step, false);
      return;
    }
    c.playing = true;
    // a click handler sets playing while the loop awaits
    for (let i = 0; i < c.asmSteps.length && c.playing && alive(c); i++) {
      c.state.step = i;
      render(c);
      if (!c.stage || !(await c.stage.show(i, true))) break;
    }
    if (alive(c)) {
      c.playing = false;
      markStep(c);
      render(c);
    }
  }
  function attachStage(c: Component) {
    const { root, state } = c;
    c.stageHost ||= loadStage(c);
    root.querySelector('.ag-asm-stage')?.replaceWith(c.stageHost);
    nameStage(c);
    const section = root.querySelector<HTMLInputElement>('[data-role=section]');
    if (section)
      section.oninput = () => {
        state.cut = Number(section.value);
        c.stage?.cut(state.cut / 100);
      };
    for (const b of root.querySelectorAll<HTMLElement>('[data-role^="asm-"]')) {
      const [, kind, i] = (b.dataset.role as string).split('-');
      b.onclick = () => (kind === 'view' ? c.stage?.view(Number(i)) : showStep(c, Number(kind)));
    }
  }

  // progress files hold one object of true/false values
  const isProgress = (v: unknown): v is Progress =>
    v !== null && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'boolean');
  // every mounted component takes the new object, so a later tick does not write the old ticks back
  const shareProgress = (c: Component, progress: Progress, message: string, before?: Progress) => {
    dropUndo();
    c.state.message = message;
    if (before) undo = { before, root: c.root, timer: setTimeout(dropUndo, 1e4) };
    document.dispatchEvent(
      new CustomEvent('buildguide-progress', {
        detail: { storage: c.D.storage, saved: progress, before: before || {} },
      }),
    );
  };
  const say = (c: Component, m: string) => {
    c.state.message = m;
    render(c);
  };
  // export, import, reset and undo: buildguide-progress.js, with the state of this component through accessors
  const tools = (c: Component, ...a: BuildGuideProgressAction) =>
    ext('progress').then<unknown, unknown>(
      (run) =>
        alive(c) &&
        run(
          {
            D: c.D,
            root: c.root,
            t: c.t,
            download,
            isProgress,
            alive: () => alive(c),
            say: (m) => say(c, m),
            share: (...given) => shareProgress(c, ...given),
            saved: () => ({ ...c.saved, ...load(c) }),
            ok: () => c.persistent,
            fail() {
              c.persistent = false;
            },
          },
          ...a,
        ),
      () => alive(c) && say(c, c.t('toolsFailed')),
    );
  // a BOM image in a dialog: buildguide-zoom.js, which returns a function that closes it. A second click while the file loads does nothing
  const zoom = (c: Component, b: HTMLElement) => {
    c.zooming ||= ext('zoom')
      .then(
        (run) => alive(c) && c.cleanups.push(run({ root: c.root, t: c.t }, b.dataset.zoom as string)),
        () => alive(c) && say(c, c.t('zoomFailed')),
      )
      .finally(() => {
        c.zooming = null;
      });
  };
  // CSV of the BOM or a board and a board's print list: buildguide-export.js, loaded when a board renders (printing cannot wait for a load) or on Export CSV
  const exporter = (c: Component, action: 'csv' | 'print') =>
    ext('export').then(
      (run) =>
        alive(c) &&
        run(
          {
            root: c.root,
            t: c.t,
            board: c.board,
            boardKey: c.boardKey,
            bom: c.bom,
            esc,
            label: (x, side) => label(c, x, side),
            diode: (x) => colorOf(c, x).diode,
            note: (note) => noteLine(c, note),
            download,
            parts: () => filteredParts(c),
            checked: (key) => checked(c, key),
            connKey: (x) => connKey(c, x),
            bomKey,
          },
          action,
        ),
      () => action === 'csv' && alive(c) && say(c, c.t('exportFailed')),
    );

  function updateScreenButton({ root, state, t }: Component) {
    root.querySelectorAll('[data-action=fullscreen]').forEach((b) => {
      b.textContent = state.expanded ? '⤢ ' + t('exitFullscreen') : '⛶ ' + t('fullscreen');
      b.setAttribute('aria-pressed', String(state.expanded));
    });
  }
  function setExpanded(c: Component, value: boolean) {
    const { root, state } = c;
    if (value) state.pageY = scrollY;
    state.expanded = value;
    root.classList.toggle('ag-expanded', value);
    document.body.classList.toggle('ag-no-scroll', value);
    updateScreenButton(c);
    if (!value && state.pageY != null) scrollTo({ top: state.pageY, behavior: 'instant' }); // the page was shorter meanwhile
  }
  // a toggle waits until the browser has entered or left full screen for the one before, so a quick second click cannot leave
  // the browser in full screen while the board is not
  function toggleScreen(c: Component) {
    const { root } = c;
    c.screenChange = c.screenChange
      // oxlint-disable-next-line promise/always-return -- the chain ends here, the catch passes no value on
      .then(async () => {
        if (!alive(c)) return; // unmounted while an earlier toggle was pending
        if (c.state.expanded) {
          if (document.fullscreenElement === root) await document.exitFullscreen();
          setExpanded(c, false);
        } else {
          setExpanded(c, true);
          try {
            await root.requestFullscreen();
          } catch {}
        }
      })
      .catch(ignore);
  }

  // a BOM row toggles its tick wherever you click it (the box, its label and links keep their own click). A click while text is
  // selected, such as a dragged part number, leaves the tick alone, and so does a double-click (a word) or triple-click (a line)
  function clickRow(c: Component, box: HTMLInputElement, e: MouseEvent) {
    if ((e.target as Element).closest('input,label,a,button')) return;
    const key = box.dataset.check,
      toggle = e.detail === 2 ? c.toggled === key : e.detail < 2 && !getSelection()?.toString();
    c.toggled = e.detail < 2 && toggle ? key : undefined;
    if (toggle) box.click();
  }
  function bindChecks(c: Component, scope: ParentNode) {
    const { root } = c;
    for (const box of scope.querySelectorAll<HTMLInputElement>('.ag-bom-table [data-check]'))
      (box.closest('tr') as HTMLElement).onclick = (e) => clickRow(c, box, e);
    for (const b of scope.querySelectorAll<HTMLElement>('[data-zoom]')) b.onclick = () => zoom(c, b);
    for (const box of scope.querySelectorAll<HTMLInputElement>('[data-check]'))
      box.onchange = () => {
        const key = box.dataset.check as string,
          sel = `[data-check="${CSS.escape(key)}"]`,
          index = [...root.querySelectorAll(sel)].indexOf(box);
        save(c, key, box.checked);
        render(c);
        // a row the filter hides is gone: the filter takes the focus
        (
          root.querySelectorAll<HTMLElement>(sel)[index] ?? root.querySelector<HTMLElement>('[data-role=filter]')
        )?.focus({ preventScroll: true });
      };
  }
  const fileInput = (c: Component) => c.root.querySelector('[data-role=import-file]') as HTMLInputElement;
  const zoomBy = (c: Component, by: number) => {
    c.state.zoom = c.drawing?.inner?.zoomBy(by) ?? c.state.zoom;
  };
  const ACTIONS: Record<string, (c: Component) => void> = {
    fullscreen: toggleScreen,
    'zoom-in': (c) => zoomBy(c, 0.25),
    'zoom-out': (c) => zoomBy(c, -0.25),
    'zoom-fit': (c) => {
      c.state.zoom = 1;
      c.drawing?.inner?.fit();
    },
    'next-wire': (c) => moveWire(c, 1),
    'prev-wire': (c) => moveWire(c, -1),
    'asm-prev': (c) => showStep(c, c.state.step - 1),
    'asm-next': (c) => showStep(c, c.state.step + 1),
    'asm-play': (c) => showStep(c, c.state.step),
    'asm-all': (c) => void playAll(c),
    export: (c) => void exporter(c, 'csv'),
    print: () => window.print(),
    'export-progress': (c) => void tools(c, 'export'),
    'import-progress': (c) => fileInput(c).click(),
    'reset-progress': (c) => {
      if (confirm(c.t('confirmReset'))) void tools(c, 'reset');
    },
    'undo-progress': (c) => {
      if (undo) void tools(c, 'undo', undo.before);
    },
  };
  function bind(c: Component) {
    const { root, state } = c;
    for (const select of root.querySelectorAll('select')) {
      const role = select.dataset.role as 'scope' | 'filter';
      select.value = state[role];
      select.onchange = () => {
        if (role === 'scope') state.scope = select.value;
        else state.filter = select.value as typeof state.filter;
        render(c);
      };
    }
    const onEach = (name: string, run: (value: string) => void) => {
      for (const b of root.querySelectorAll<HTMLElement>(`[data-${name}]`))
        b.onclick = () => run(b.dataset[name] as string);
    };
    onEach('step', (i) => navigate(c, Number(i)));
    onEach('wire', (i) => navigate(c, state.step, Number(i)));
    onEach('goto', (no) => goTo(c, no));
    bindChecks(c, root);
    const file = fileInput(c);
    file.onchange = () => {
      const f = file.files?.[0];
      if (f) void tools(c, 'import', f);
    };
    bindSearch(c);
    onEach('action', (action) => ACTIONS[action]?.(c));
  }
  function bindSearch(c: Component) {
    const { root } = c,
      search = root.querySelector<HTMLInputElement>('[data-role=search]');
    if (search)
      search.oninput = () => {
        c.state.search = search.value;
        const results = root.querySelector('.ag-bom-results') as HTMLElement;
        results.innerHTML = bomRows(c);
        bindChecks(c, results);
        (root.querySelector('[data-action=export]') as HTMLElement).textContent = exportText(c);
      };
  }

  const area = () => {
    try {
      return localStorage;
    } catch {
      return undefined;
    }
  };
  /** The events from outside the component: other components, other browser tabs, full screen and the hash. */
  function subscribe(c: Component) {
    const { root, state, D } = c;
    // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the caller names the event its handler takes
    const listen = <E extends Event>(target: EventTarget, type: string, handler: (e: E) => void) => {
      target.addEventListener(type, handler as EventListener);
      c.cleanups.push(() => target.removeEventListener(type, handler as EventListener));
    };
    listen(document, 'buildguide-progress', ({ detail: d }: CustomEvent<BuildGuideProgressDetail | undefined>) => {
      if (d?.storage === D.storage && isProgress(d.saved)) {
        if (d.before !== undo?.before) dropUndo();
        Object.assign(d.before || {}, { ...c.saved, ...d.before });
        c.saved = { ...d.saved };
        render(c);
      }
    });
    // another tab ticked, imported or reset: show what it stored (key null: storage cleared); sessionStorage events do not count
    listen(window, 'storage', (e: StorageEvent) => {
      if (e.storageArea === area() && (e.key === D.storage || e.key === null)) {
        dropUndo();
        c.saved = load(c);
        render(c);
      }
    });
    listen(document, 'fullscreenchange', () => {
      if (state.expanded && document.fullscreenElement !== root) setExpanded(c, false);
    });
    listen(document, 'keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape' && state.expanded && document.fullscreenElement !== root) toggleScreen(c);
    });
    // pushState fires neither event: a host that pushes a hash dispatches popstate or hashchange itself
    const follow = () => {
      if (readHash(c)) {
        c.playing = false;
        render(c);
        void c.stage?.show(state.step, false);
      }
    };
    listen(window, 'hashchange', follow);
    listen(window, 'popstate', follow);
  }
  function unmount(c: Component) {
    const { root } = c;
    if (!alive(c)) return;
    for (const stop of c.cleanups) stop();
    c.stopSizing?.();
    dropDrawing(c);
    c.playing = false;
    c.stage?.destroy();
    if (c.state.expanded) {
      document.body.classList.remove('ag-no-scroll');
      if (document.fullscreenElement === root) document.exitFullscreen().catch(ignore);
    }
    root.replaceChildren();
    root.classList.remove('ag-guide', 'ag-expanded');
    root.removeAttribute('data-complete');
    root.style.removeProperty('--ag-board-ratio');
    mounted.delete(root);
  }

  // an unmount that works while a file loads: `stop` is what the mount it waits for returned
  function pendingMount(root: HTMLElement) {
    const pending = { stop: () => {}, alive: () => mounted.get(root) === destroy, destroy };
    function destroy() {
      if (pending.alive()) mounted.delete(root);
      pending.stop();
      pending.stop = () => {};
    }
    mounted.set(root, destroy);
    return pending;
  }
  // table: the language's texts once loaded, {} after a failed load (English, no new request); not part of the public call
  function mount(root: HTMLElement, D: Guide, options: BuildGuideMountOptions = {}, table?: Table): () => void {
    mounted.get(root)?.();
    const lang = language(root, options),
      texts = table ?? (lang && window.BuildGuideModules?.[lang]);
    // the option is the element's language too: screen readers, the panels of a guide and the zoom dialog follow it
    if (options.lang) root.lang = options.lang;
    if (!lang || texts) return mountWith(root, D, options, texts);
    // the language's file loads before the component draws, so it never shows English in between
    // a file that fails leaves the English texts and the element's lang: the guide's own content is still in that language
    const pending = pendingMount(root);
    ext(lang)
      .catch((error) => {
        console.error(error);
        return {};
      })
      .then((next) => {
        if (pending.alive()) pending.stop = mount(root, D, options, next);
      })
      .catch(ignore);
    return pending.destroy;
  }
  const refuse = (root: HTMLElement, message: string) => {
    root.textContent = message;
    return () => {};
  };
  // the component the options or the element's attributes name, with its data; none for an unknown name
  function placeOf(root: HTMLElement, D: Guide, options: BuildGuideMountOptions) {
    const view = options.view ?? root.dataset.buildguide,
      boardKey = options.board ?? root.dataset.board,
      board = view === 'board' ? own(D.boards, boardKey) : null;
    return { data: view === 'bom' || view === 'steps' || view === 'assembly' ? D[view] : board, view, boardKey, board };
  }
  function mountWith(root: HTMLElement, D: Guide, options: BuildGuideMountOptions, texts: Table | undefined) {
    // data of another format version is refused whole, data without the key is format 1 (FORMAT_VERSION of buildguide-check)
    if (D.formatVersion !== undefined && D.formatVersion !== 1)
      return refuse(root, (texts || EN).unavailable || EN.unavailable);
    const { data, ...place } = placeOf(root, D, options),
      { view, boardKey, board } = place;
    // guide data comes from anyone: a key without a text keeps the English one, String() keeps any other value from breaking the component
    const S: Component['S'] = { ...EN, ...texts, ...options.strings, ...D.strings, ...board?.strings };
    const t: BuildGuideText = (key, vars = {}) =>
      String(S[key] ?? EN[key]).replace(/\{(\w+)\}/g, (m, name: string) => String(vars[name] ?? m));
    if (view === 'guide') return mountTabs(root, D, options, { t, texts });
    if (!data) return refuse(root, t('unknown', { name: `${view}${boardKey ? ' ' + boardKey : ''}` }));
    return start(componentOf({ root, D, options, S, t, ...place }));
  }
  // buildguide-tabs.js: scan() mounts once it is here, so the tabs draw at once; a mount before it loads returns an unmount that works meanwhile
  function mountTabs(
    root: HTMLElement,
    D: Guide,
    options: BuildGuideMountOptions,
    { t, texts }: { t: BuildGuideText; texts: Table | undefined },
  ) {
    const pending = pendingMount(root);
    const count = (view: string, key?: string): [number, number] => {
      const keys = tickKeys(D, view, key),
        ticks = stored(D.storage) ?? shown[D.storage] ?? {};
      return [keys.filter((x) => ticks[x] === true).length, keys.length];
    };
    const run = (tabs: BuildGuideModuleMap['tabs']) => {
      if (!pending.alive()) return;
      const helpers = { t, esc, own, decode, pairs, nameOf, pairValue, putPair, tally: count };
      pending.stop = tabs(
        { ...helpers, mount: (r, d, o) => mount(r, d, o, texts), id: `ag-tabs-${++tabSeq}` },
        root,
        D,
        options,
      );
    };
    const tabs = window.BuildGuideModules?.tabs;
    if (tabs) run(tabs);
    else
      ext('tabs')
        .then(run)
        .catch((error) => {
          console.error(error);
          if (pending.alive()) root.textContent = t('tabsFailed');
        });
    return pending.destroy;
  }
  const assetsOf = (root: HTMLElement, options: BuildGuideMountOptions) =>
    new URL(options.assets ?? root.dataset.assets ?? 'assets/', location.href);
  type Given = Pick<Component, 'root' | 'D' | 'options' | 'S' | 't' | 'view' | 'boardKey' | 'board'>;
  function componentOf(given: Given): Component {
    const { root, D, options, boardKey } = given,
      board: Partial<Board> = given.board || {},
      bom: Partial<Bom> = D.bom || {};
    const c: Component = {
      ...given,
      assets: assetsOf(root, options),
      title: board.title || (boardKey as string),
      prefix: board.prefix || (boardKey as string),
      steps: board.steps || [],
      asmSteps: D.assembly?.steps || [],
      bom,
      items: bom.items || [],
      what: given.t(WORDS[given.view as keyof typeof WORDS]),
      saved: {},
      persistent: true,
      state: {
        step: 0,
        wire: 0,
        scope: board.scope || 'step',
        zoom: 0,
        cut: 100,
        expanded: false,
        search: '',
        filter: 'All',
        message: '',
      },
      playing: false,
      screenChange: Promise.resolve(),
      cleanups: [() => undo?.root === root && dropUndo()],
      destroy: () => unmount(c),
    };
    return c;
  }
  const WORDS = { board: 'connections', bom: 'parts', steps: 'steps', assembly: 'steps' } as const;
  function start(c: Component) {
    c.saved = load(c);
    subscribe(c);
    readHash(c);
    render(c);
    mounted.set(c.root, c.destroy);
    return c.destroy;
  }

  // elements that name the same data-src share one request
  type Entry = { dead: boolean; stop?: () => void };
  const auto = new Map<HTMLElement, Entry>(),
    requests: Record<string, Promise<Guide>> = {};
  const fetchData = (src: string) => {
    const url = new URL(src, location.href).href;
    requests[url] ||= fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return r.json();
      })
      .catch((error) => {
        delete requests[url];
        throw error;
      });
    return requests[url];
  };
  // the options of a component from its own attributes, else from those of the page's data element
  const attributesOf = (root: HTMLElement, inline: HTMLElement | null): BuildGuideMountOptions => ({
    assets: root.dataset.assets ?? inline?.dataset.assets,
    models:
      root.dataset.models ??
      (root.dataset.src ? new URL(root.dataset.src, location.href).href : inline?.dataset.models),
  });
  function autoMount(root: HTMLElement, inline: HTMLElement | null, read: () => Promise<Guide | null | undefined>) {
    const entry: Entry = { dead: false };
    auto.set(root, entry);
    // a guide's tabs file loads while the data does, and the guide mounts once both are here: the scroll in scan() then finds it drawn
    // and the language's texts load while the data does
    const tabs = root.dataset.buildguide === 'guide' && ext('tabs').catch(ignore),
      lang = language(root, {}),
      texts = lang && ext(lang).catch(ignore),
      data = root.dataset.src ? fetchData(root.dataset.src) : read();
    // data that fails to load waits for the language's texts too, so its message is in the component's language
    // a language file that did not load leaves the English texts and the element's lang, without a second request
    return (
      Promise.all([data.catch(ignore), tabs, texts])
        // oxlint-disable-next-line promise/always-return -- the chain ends here, the catch passes no value on
        .then(([D, , table]) => {
          if (!D) throw new Error('no guide data');
          if (!entry.dead) entry.stop = mount(root, D, attributesOf(root, inline), table || {});
        })
        .catch(() => {
          if (!entry.dead) root.textContent = (lang && window.BuildGuideModules?.[lang])?.unavailable || EN.unavailable;
        })
    );
  }
  // a fragment such as #top&wiring=B/1 names no element, so the browser does not scroll: done once the components have their height
  function scrollToAnchor() {
    const anchor = location.hash
      .slice(1)
      .split('&')
      .find((pair) => pair && !pair.includes('='));
    if (anchor) document.getElementById(decode(anchor))?.scrollIntoView();
  }
  // Runs at load and when the page changes without a reload (Material's document$): mounts new components inside the body, unmounts those that left
  function scan() {
    for (const [root, entry] of auto)
      if (!root.isConnected) {
        auto.delete(root);
        entry.dead = true;
        entry.stop?.();
      }
    const inline = document.getElementById('guide-data');
    let inlineData: Guide | null | undefined;
    const read = () => Promise.resolve().then(() => (inlineData ||= inline && JSON.parse(inline.textContent)));
    const pending = [...document.querySelectorAll<HTMLElement>('body [data-buildguide]')]
      .filter((root) => !auto.has(root))
      .map((root) => autoMount(root, inline, read));
    if (pending.length) Promise.allSettled(pending).then(scrollToAnchor).catch(ignore);
  }
  window.BuildGuide = { mount, scan };
  scan();
  window.document$?.subscribe(scan);
})();
