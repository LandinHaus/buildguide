/* BuildGuide assembly: the 3D view of the assembly component, drawn with three.js from vendor/three (an ES module, imported from here).
   buildguide.js loads this file when a page has a data-buildguide="assembly" block; the steps, ticks and buttons stay in buildguide.js. */
(() => {
  type Three = typeof import('three');
  type Geometry = import('three').BufferGeometry;
  type Assembly = import('./buildguide-check.mjs').Assembly;
  type Item = {
    mesh: import('three').Mesh;
    place: import('three').Matrix4;
    from: import('three').Vector3;
    step: number;
    slot: number;
  };
  // binary STL: an 80-byte header, the triangle count, then 50 bytes per triangle (normal, three corners, attribute)
  function parse(T: Three, key: string, buffer: ArrayBuffer) {
    const v = new DataView(buffer),
      n = buffer.byteLength >= 84 ? v.getUint32(80, true) : -1;
    if (n < 0 || 84 + n * 50 !== buffer.byteLength) throw new Error(`model ${key} is not a binary STL`);
    const corners = new Float32Array(n * 9);
    for (let i = 0; i < n * 9; i++) corners[i] = v.getFloat32(96 + Math.floor(i / 9) * 50 + (i % 9) * 4, true);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(corners, 3));
    g.computeVertexNormals();
    return g;
  }
  // a model path is relative to the data file; guide data comes from anyone, so a model never loads from another site
  async function load(T: Three, key: string, url: URL) {
    if (url.origin !== location.origin) throw new Error(`model ${key} is not on this site`);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`model ${key}: ${r.status}`);
    return parse(T, key, await r.arrayBuffer());
  }

  // each part moves in its step from place + explode to place; then the step's fasteners, one order after the other, along their Z axis
  const PART = 900,
    FASTENER = 600;
  const material = (T: Three, color: string) =>
    new T.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, side: T.DoubleSide });
  const placed = (T: Three, m?: number[]) => (m ? new T.Matrix4().fromArray(m) : new T.Matrix4());
  async function itemsOf(T: Three, data: Assembly, geometry: (key: string) => Promise<Geometry>) {
    const items: Item[] = [],
      fasteners = data.fasteners || [],
      stepOf = (id: string | undefined) => data.steps.findIndex((s) => s.id === id),
      stepAt = (host: string) => stepOf(data.parts.find((p) => p.id === host)?.step);
    for (const p of data.parts)
      items.push({
        mesh: new T.Mesh(await geometry(p.model), material(T, p.color || '#9aa3ad')),
        place: placed(T, p.matrix),
        from: new T.Vector3().fromArray(p.explode || [0, 0, 60]),
        step: stepOf(p.step),
        slot: 0,
      });
    for (const f of fasteners) {
      const step = stepAt(f.host),
        together = fasteners.filter((g) => stepAt(g.host) === step),
        orders = [...new Set(together.map((g) => g.order || 0))].sort((a, b) => a - b);
      for (const m of f.instances) {
        const place = placed(T, m),
          axis = new T.Vector3().setFromMatrixColumn(place, 2).normalize();
        items.push({
          mesh: new T.Mesh(await geometry(f.model), material(T, '#b8bcc2')),
          place,
          from: axis.multiplyScalar(f.explode ?? 30),
          step,
          slot: 1 + orders.indexOf(f.order || 0),
        });
      }
    }
    return items;
  }

  // the renderer with the items in a lit scene, and the box around the finished assembly
  function stageOf(T: Three, items: Item[]) {
    // throws without WebGL: buildguide.js shows the step list with a line instead. The kept buffer lets the page print the view
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(35, 1, 1, 1e5),
      sun = new T.DirectionalLight(0xffffff, 2.2),
      box = new T.Box3();
    camera.up.set(0, 0, 1);
    sun.position.set(0.5, 1, 1);
    camera.add(sun);
    scene.add(camera, new T.HemisphereLight(0xffffff, 0x556070, 1.6));
    for (const { mesh, place } of items) {
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      mesh.geometry.computeBoundingBox();
      box.union((mesh.geometry.boundingBox as import('three').Box3).clone().applyMatrix4(place));
    }
    return { renderer, scene, camera, box };
  }
  type Stage = ReturnType<typeof stageOf>;

  // the camera orbits the finished assembly's bounding sphere
  function orbit(T: Three, { renderer, scene, camera, box }: Stage, given: Assembly['views']) {
    const views = given?.length ? given : [{ title: '', azimuth: -60, elevation: 30 }],
      sphere = box.getBoundingSphere(new T.Sphere()),
      at = { az: 0, el: 0, zoom: 1 };
    // the canvas may have a new size
    const fit = () => {
      const { clientWidth: w, clientHeight: h, width } = renderer.domElement;
      if (w && h && (camera.aspect !== w / h || width !== Math.round(w * renderer.getPixelRatio()))) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
      }
    };
    const draw = () => {
      fit();
      at.el = Math.max(-89, Math.min(89, at.el));
      const a = T.MathUtils.degToRad(at.az),
        e = T.MathUtils.degToRad(at.el),
        d = sphere.radius / Math.sin(T.MathUtils.degToRad(camera.fov) / 2) / at.zoom;
      camera.position
        .set(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e))
        .multiplyScalar(d)
        .add(sphere.center);
      camera.near = Math.max(d / 100, 0.1);
      camera.far = d * 10;
      camera.lookAt(sphere.center);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    const view = (i: number) => {
      const v = views[i] ?? views[0];
      if (v) Object.assign(at, { az: v.azimuth, el: v.elevation, zoom: v.zoom ?? 1 });
      draw();
    };
    return { at, draw, view };
  }
  type Orbit = ReturnType<typeof orbit>;
  // the section cut: a plane across the axis of data.section that keeps what lies below it
  function sectionOf(T: Three, { renderer, box }: Stage, section: Assembly['section'], draw: () => void) {
    const axis = Math.max(['x', 'y', 'z'].indexOf(section as string), 0),
      plane = new T.Plane(new T.Vector3().setComponent(axis, -1));
    return (f: number) => {
      plane.constant = T.MathUtils.lerp(box.min.getComponent(axis), box.max.getComponent(axis), f);
      renderer.clippingPlanes = section && f < 1 ? [plane] : [];
      draw();
    };
  }

  const ease = (x: number) => {
    const u = Math.max(0, Math.min(1, x));
    return u * u * (3 - 2 * u);
  };
  const startOf = (slot: number) => (slot ? PART + (slot - 1) * FASTENER : 0),
    lengthOf = (slot: number) => (slot ? FASTENER : PART);
  /** The motion of the steps. */
  function player(T: Three, items: Item[], draw: () => void) {
    const shift = new T.Matrix4();
    // the pose of every item at `ms` into a step: earlier steps in place, later ones hidden
    function pose(s: number, ms: number) {
      for (const { mesh, place, from, step, slot } of items) {
        mesh.visible = step <= s;
        const u = step < s ? 1 : ease((ms - startOf(slot)) / lengthOf(slot));
        mesh.matrix.multiplyMatrices(shift.makeTranslation(from.clone().multiplyScalar(1 - u)), place);
      }
    }
    let frame = 0,
      halt: ((done: boolean) => void) | undefined;
    const stop = () => {
      halt?.(false);
      halt = undefined;
      cancelAnimationFrame(frame);
    };
    // read at each show, so a change of the setting applies without a reload
    const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    function show(s: number, animate: boolean) {
      stop();
      if (!animate || still()) {
        pose(s, Infinity);
        draw();
        return Promise.resolve(true);
      }
      return new Promise<boolean>((done) => {
        halt = done;
        const begin = performance.now(),
          end = Math.max(0, ...items.filter((i) => i.step === s).map((i) => startOf(i.slot) + lengthOf(i.slot)));
        const tick = (now: number) => {
          pose(s, now - begin);
          draw();
          if (now - begin < end) frame = requestAnimationFrame(tick);
          else {
            halt = undefined;
            done(true);
          }
        };
        frame = requestAnimationFrame(tick);
      });
    }
    return { pose, show, stop };
  }

  // one pointer dragging and arrow keys turn, two touch points pinching, ctrl or cmd with the wheel (and a trackpad pinch) and + or - zoom,
  // Home goes back to the first view; a plain wheel scrolls the page, as over a board
  function steerable(canvas: HTMLCanvasElement, { at, draw, view }: Orbit) {
    const zoomBy = (factor: number) => {
      at.zoom = Math.max(0.3, Math.min(8, at.zoom * factor));
    };
    pointable(canvas, { at, draw, zoomBy });
    canvas.onwheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * 0.001));
      draw();
    };
    const turn = (az: number, el: number) => () => {
      at.az += az;
      at.el += el;
    };
    const KEYS: Record<string, () => void> = {
      ArrowLeft: turn(-10, 0),
      ArrowRight: turn(10, 0),
      ArrowUp: turn(0, 10),
      ArrowDown: turn(0, -10),
      '+': () => zoomBy(1.25),
      '=': () => zoomBy(1.25),
      '-': () => zoomBy(1 / 1.25),
      Home: () => view(0),
    };
    canvas.onkeydown = (e) => {
      const run = KEYS[e.key];
      if (run && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        run();
        draw();
      }
    };
  }
  function pointable(
    canvas: HTMLCanvasElement,
    { at, draw, zoomBy }: Pick<Orbit, 'at' | 'draw'> & { zoomBy(factor: number): void },
  ) {
    const points = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [a, b] = [...points.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    // a primary pointer starts a new gesture: a point whose up went elsewhere (a render took the canvas out meanwhile) does not stay
    canvas.onpointerdown = (e) => {
      if (e.isPrimary) points.clear();
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      const was = points.get(e.pointerId);
      if (!was) return;
      const before = spread();
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (points.size === 1) {
        at.az -= (e.clientX - was.x) * 0.4;
        at.el += (e.clientY - was.y) * 0.4;
      } else if (before) zoomBy(spread() / before);
      draw();
    };
    canvas.onpointerup = (e) => {
      points.delete(e.pointerId);
    };
    canvas.onpointercancel = canvas.onpointerup;
  }

  const run: BuildGuideModuleMap['assembly'] = async (host, data, { models, three, step }) => {
    const T = (await import(three)) as Three;
    // without a prototype: a model key such as constructor names no inherited member
    const files: Record<string, Promise<Geometry>> = Object.create(null);
    const items = await itemsOf(
      T,
      data,
      (key) => (files[key] ||= load(T, key, new URL(data.models[key] as string, models))),
    );
    const stage = stageOf(T, items),
      { renderer } = stage,
      canvas = renderer.domElement,
      view = orbit(T, stage, data.views),
      { pose, show, stop } = player(T, items, view.draw);
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    steerable(canvas, view);
    const observer = new ResizeObserver(() => view.draw());
    host.replaceChildren(canvas);
    observer.observe(host);
    pose(step, Infinity);
    view.view(0);
    return {
      show,
      view: view.view,
      cut: sectionOf(T, stage, data.section, view.draw),
      destroy() {
        stop();
        observer.disconnect();
        for (const item of items) (item.mesh.material as import('three').Material).dispose();
        for (const g of Object.values(files))
          g.then(
            (x) => x.dispose(),
            () => {},
          );
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
      },
    };
  };
  window.BuildGuideModules = { ...window.BuildGuideModules, assembly: run };
})();
