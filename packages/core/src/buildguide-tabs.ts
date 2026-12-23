/* BuildGuide tabs: the combined component, tabs over one panel. buildguide.js loads this file for a data-buildguide="guide" component
   (scan requests it together with the data) and calls the function with its helpers, the root, the data and the mount options; it
   returns a function that unmounts the tabs. Only the shown tab is mounted, so a board is never drawn in a hidden box.
   Each tab shows its {done}/{total} ticks. Hash: one guide=<key> pair next to the boards' and the assembly's own pairs; 'bom' names the BOM. */
(() => {
  type Guide = import('./buildguide-check.mjs').Guide;
  /** One combined component: its tabs, the shown one, and the hash it acted on last. */
  type Tabs = {
    c: BuildGuideTabsContext;
    D: Guide;
    keys: string[];
    shared: Pick<BuildGuideMountOptions, 'assets' | 'models' | 'strings'>;
    tabs: HTMLElement[];
    panel: HTMLElement;
    active: number;
    seen: Map<string | null, string>;
    handled: string | null;
    unmount(): void;
  };
  // 'bom' and, with their data, 'steps' and 'assembly' name the components; any other key is a board
  const viewOf = (D: Guide, k: string) =>
    k === 'bom' || (k === 'steps' && D.steps) || (k === 'assembly' && D.assembly) ? k : 'board';
  // the boards and the assembly keep their position in a hash pair of their key
  const paired = (D: Guide, k: string) => ['board', 'assembly'].includes(viewOf(D, k));
  const keysOf = (D: Guide) => [
    ...(D.bom ? ['bom'] : []),
    ...(D.steps ? ['steps'] : []),
    ...Object.keys(D.boards ?? {}),
    ...(D.assembly ? ['assembly'] : []),
  ];
  const known = ({ own }: BuildGuideTabsContext, D: Guide, k: string) =>
    k === 'bom' ? D.bom : viewOf(D, k) !== 'board' || own(D.boards, k);
  function titleOf({ t, own }: BuildGuideTabsContext, D: Guide, k: string) {
    const view = viewOf(D, k);
    if (view === 'bom') return t('bom');
    if (view === 'steps') return D.steps?.title || t('stepsTitle');
    return view === 'assembly' ? t('assemblyTitle') : own(D.boards, k)?.title || k;
  }

  const count = ({ c, D, keys, tabs }: Tabs) =>
    tabs.forEach((tab, i) => {
      const k = keys[i] as string,
        [n, m] = c.tally(viewOf(D, k), k);
      (tab.lastElementChild as HTMLElement).textContent = `${n}/${m}`;
    });
  function show(s: Tabs, i: number) {
    const { c, D, shared, panel } = s,
      key = s.keys[i] as string,
      view = viewOf(D, key),
      { assets, strings } = shared;
    s.active = i;
    s.tabs.forEach((tab, j) => {
      tab.setAttribute('aria-selected', String(j === i));
      tab.tabIndex = j === i ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', `${c.id}-${i}-title`);
    s.unmount = c.mount(panel, D, view === 'board' ? { view, board: key, assets, strings } : { view, ...shared });
  }
  const read = ({ pairs, nameOf, pairValue }: BuildGuideTabsContext) =>
    new Map(
      pairs()
        .filter((p) => nameOf(p))
        .map((p) => [nameOf(p), pairValue(p)] as const),
    );
  // seen: the pairs and handled: the hash this component acted on last
  function sync(s: Tabs) {
    s.seen = read(s.c);
    s.handled = location.hash;
  }
  function select(s: Tabs, i: number) {
    if (s.c.putPair('guide', encodeURIComponent(s.keys[i] as string))) {
      sync(s);
      if (i !== s.active) show(s, i);
    }
  }
  function press(s: Tabs, e: KeyboardEvent) {
    const { active, keys } = s,
      moves: Record<string, number | undefined> = {
        ArrowRight: active + 1,
        ArrowLeft: active - 1,
        Home: 0,
        End: keys.length - 1,
      },
      i = moves[e.key];
    // Alt+Arrow is the browser's history shortcut
    if (typeof i !== 'number' || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const to = (i + keys.length) % keys.length;
    select(s, to);
    s.tabs[to]?.focus();
  }
  // Which tab the hash asks for: the one the guide pair names, else the board whose pair changed since the last look (on load: the first pair).
  // Else an anchor or the shown board's own pair leaves the tab as it is, else the first board pair opens its tab, else the first tab shows (-1).
  function wanted({ c, D, keys, active, seen }: Tabs) {
    const now = read(c),
      has = (k: string) => paired(D, k) && now.has(k),
      named = keys.indexOf(c.decode(now.get('guide') ?? ''));
    if (named >= 0) return named;
    const moved = keys.findIndex((k, i) => i !== active && has(k) && now.get(k) !== seen.get(k));
    if (moved >= 0) return moved;
    const stay = c.pairs().some((p) => !c.nameOf(p)) || now.has(keys[active] as string);
    return stay ? active : keys.findIndex(has);
  }
  function follow(s: Tabs) {
    // a hash set from outside fires popstate and hashchange: the second finds it handled
    if (location.hash === s.handled) return;
    const target = Math.max(wanted(s), 0);
    sync(s);
    if (target !== s.active) show(s, target);
  }
  /** Listens for the hash and for changed ticks; returns the function that stops it. */
  function listen(s: Tabs) {
    // the shown component's listeners come after these, so a changed tab is replaced before the old board hears the event
    const onHash = () => follow(s);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    // the counts follow a tick in the panel, an import, reset or undo, and another browser tab: after the component has taken the change
    const later = () => setTimeout(() => count(s));
    s.panel.addEventListener('change', later);
    document.addEventListener('buildguide-progress', later);
    window.addEventListener('storage', later);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
      document.removeEventListener('buildguide-progress', later);
      window.removeEventListener('storage', later);
    };
  }
  const run: BuildGuideModuleMap['tabs'] = (c, root, D, options) => {
    const { t, esc, id } = c,
      asked = (options.board ?? root.dataset.board ?? '').split(/\s+/).filter(Boolean),
      keys = asked.length ? asked : keysOf(D);
    if (!keys.length || !keys.every((k) => known(c, D, k))) {
      root.textContent = t('unknown', { name: ['guide', ...asked].join(' ') });
      return () => {};
    }
    const { assets = root.dataset.assets, models = root.dataset.models, strings } = options;
    // the panel is named by the title alone, without the count
    root.classList.add('ag-guide', 'ag-tabbed');
    root.innerHTML = `<div class="ag-tabs" role="tablist" aria-label="${esc(t('guide'))}">${keys.map((k, i) => `<button type="button" role="tab" id="${id}-${i}" aria-controls="${id}"><span id="${id}-${i}-title">${esc(titleOf(c, D, k))}</span> <span class="ag-tab-count"></span></button>`).join('')}</div><div id="${id}" role="tabpanel"></div>`;
    const s: Tabs = {
      c,
      D,
      keys,
      shared: { assets, models, strings },
      tabs: [...root.querySelectorAll<HTMLElement>('[role=tab]')],
      panel: root.lastElementChild as HTMLElement,
      active: -1,
      seen: new Map(),
      handled: null,
      unmount() {},
    };
    s.tabs.forEach((tab, i) => {
      tab.onclick = () => select(s, i);
    });
    (root.firstElementChild as HTMLElement).onkeydown = (e) => press(s, e);
    const stop = listen(s);
    follow(s);
    count(s);
    return () => {
      stop();
      s.unmount();
      root.replaceChildren();
      root.classList.remove('ag-guide', 'ag-tabbed');
    };
  };
  window.BuildGuideModules = { ...window.BuildGuideModules, tabs: run };
})();
