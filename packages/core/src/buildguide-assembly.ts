/* BuildGuide assembly: the 3D view of the assembly component, drawn with three.js from vendor/three (an ES module, imported from here).
   buildguide.js loads this file when a page has a data-buildguide="assembly" block; the steps, ticks and buttons stay in buildguide.js. */
window.BuildGuideModules = {
  ...window.BuildGuideModules,
  assembly: async (host, data, { models, three, step }) => {
    const T = (await import(three)) as typeof import('three');
    // a model path is relative to the data file; guide data comes from anyone, so a model never loads from another site
    // without a prototype: a model key such as constructor names no inherited member
    const files: Record<string, Promise<import('three').BufferGeometry>> = Object.create(null);
    const geometry = (key: string) =>
      (files[key] ||= (async () => {
        const url = new URL(data.models[key] as string, models);
        if (url.origin !== location.origin) throw new Error(`model ${key} is not on this site`);
        const r = await fetch(url);
        if (!r.ok) throw new Error(`model ${key}: ${r.status}`);
        // binary STL: an 80-byte header, the triangle count, then 50 bytes per triangle (normal, three corners, attribute)
        const buffer = await r.arrayBuffer(),
          v = new DataView(buffer),
          n = buffer.byteLength >= 84 ? v.getUint32(80, true) : -1;
        if (n < 0 || 84 + n * 50 !== buffer.byteLength) throw new Error(`model ${key} is not a binary STL`);
        const corners = new Float32Array(n * 9);
        for (let i = 0; i < n * 9; i++) corners[i] = v.getFloat32(96 + Math.floor(i / 9) * 50 + (i % 9) * 4, true);
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(corners, 3));
        g.computeVertexNormals();
        return g;
      })());

    // each part moves in its step from place + explode to place; then the step's fasteners, one order after the other, along their Z axis
    const PART = 900,
      FASTENER = 600;
    const stepOf = (id: string) => data.steps.findIndex((s) => s.id === id);
    const items: {
      mesh: import('three').Mesh;
      place: import('three').Matrix4;
      from: import('three').Vector3;
      step: number;
      slot: number;
    }[] = [];
    const material = (color: string) =>
      new T.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, side: T.DoubleSide });
    const placed = (m?: number[]) => (m ? new T.Matrix4().fromArray(m) : new T.Matrix4());
    for (const p of data.parts) {
      const mesh = new T.Mesh(await geometry(p.model), material(p.color || '#9aa3ad'));
      items.push({
        mesh,
        place: placed(p.matrix),
        from: new T.Vector3().fromArray(p.explode || [0, 0, 60]),
        step: stepOf(p.step),
        slot: 0,
      });
    }
    for (const f of data.fasteners || []) {
      const step = stepOf(data.parts.find((p) => p.id === f.host)?.step as string);
      const orders = [
        ...new Set(
          (data.fasteners || [])
            .filter((g) => stepOf(data.parts.find((p) => p.id === g.host)?.step as string) === step)
            .map((g) => g.order || 0),
        ),
      ].sort((a, b) => a - b);
      for (const m of f.instances) {
        const place = placed(m),
          axis = new T.Vector3()
            .setFromMatrixColumn(place, 2)
            .normalize()
            .multiplyScalar(f.explode ?? 30);
        items.push({
          mesh: new T.Mesh(await geometry(f.model), material('#b8bcc2')),
          place,
          from: axis,
          step,
          slot: 1 + orders.indexOf(f.order || 0),
        });
      }
    }

    // throws without WebGL: buildguide.js shows the step list with a line instead. The kept buffer lets the page print the view
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(35, 1, 1, 1e5),
      sun = new T.DirectionalLight(0xffffff, 2.2);
    camera.up.set(0, 0, 1);
    sun.position.set(0.5, 1, 1);
    camera.add(sun);
    scene.add(camera, new T.HemisphereLight(0xffffff, 0x556070, 1.6));
    for (const item of items) {
      item.mesh.matrixAutoUpdate = false;
      scene.add(item.mesh);
    }

    // the camera orbits the finished assembly's bounding sphere
    const box = new T.Box3();
    for (const item of items) {
      const g = item.mesh.geometry;
      g.computeBoundingBox();
      box.union((g.boundingBox as import('three').Box3).clone().applyMatrix4(item.place));
    }
    const sphere = box.getBoundingSphere(new T.Sphere());
    // the section cut: a plane across the axis of data.section that keeps what lies below it
    const axis = Math.max(['x', 'y', 'z'].indexOf(data.section as string), 0),
      plane = new T.Plane(new T.Vector3().setComponent(axis, -1));
    const section = (f: number) => {
      plane.constant = T.MathUtils.lerp(box.min.getComponent(axis), box.max.getComponent(axis), f);
      renderer.clippingPlanes = data.section && f < 1 ? [plane] : [];
      draw();
    };
    const views: import('./buildguide-check.mjs').AssemblyView[] = data.views?.length
      ? data.views
      : [{ title: '', azimuth: -60, elevation: 30 }];
    let az = 0,
      el = 0,
      zoom = 1;
    const view = (i: number) => {
      const v = views[i] ?? views[0];
      if (v) {
        az = v.azimuth;
        el = v.elevation;
        zoom = v.zoom ?? 1;
      }
      draw();
    };
    function draw() {
      const { clientWidth: w, clientHeight: h } = renderer.domElement;
      if (
        w &&
        h &&
        (camera.aspect !== w / h || renderer.domElement.width !== Math.round(w * renderer.getPixelRatio()))
      ) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
      }
      el = Math.max(-89, Math.min(89, el));
      const a = T.MathUtils.degToRad(az),
        e = T.MathUtils.degToRad(el),
        d = sphere.radius / Math.sin(T.MathUtils.degToRad(camera.fov) / 2) / zoom;
      camera.position
        .set(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e))
        .multiplyScalar(d)
        .add(sphere.center);
      camera.near = Math.max(d / 100, 0.1);
      camera.far = d * 10;
      camera.lookAt(sphere.center);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    }

    // the pose of every item at `ms` into a step: earlier steps in place, later ones hidden
    const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
    const shift = new T.Matrix4();
    function pose(s: number, ms: number) {
      for (const item of items) {
        item.mesh.visible = item.step <= s;
        const start = item.slot ? PART + (item.slot - 1) * FASTENER : 0,
          u = item.step < s ? 1 : ease((ms - start) / (item.slot ? FASTENER : PART));
        item.mesh.matrix.multiplyMatrices(shift.makeTranslation(item.from.clone().multiplyScalar(1 - u)), item.place);
      }
    }
    const length = (s: number) =>
      Math.max(0, ...items.filter((i) => i.step === s).map((i) => (i.slot ? PART + i.slot * FASTENER : PART)));
    let frame = 0,
      halt: ((done: boolean) => void) | undefined;
    // read at each show, so a change of the setting applies without a reload
    const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    function show(s: number, animate: boolean) {
      halt?.(false);
      halt = undefined;
      cancelAnimationFrame(frame);
      if (!animate || still()) {
        pose(s, Infinity);
        draw();
        return Promise.resolve(true);
      }
      return new Promise<boolean>((done) => {
        halt = done;
        const begin = performance.now(),
          end = length(s);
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

    // one pointer dragging and arrow keys turn, two touch points pinching, ctrl or cmd with the wheel (and a trackpad pinch) and + or - zoom,
    // Home goes back to the first view; a plain wheel scrolls the page, as over a board
    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    const zoomTo = (z: number) => {
      zoom = Math.max(0.3, Math.min(8, z));
    };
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
        az -= (e.clientX - was.x) * 0.4;
        el += (e.clientY - was.y) * 0.4;
      } else if (before) zoomTo((zoom * spread()) / before);
      draw();
    };
    canvas.onpointerup = (e) => {
      points.delete(e.pointerId);
    };
    canvas.onpointercancel = canvas.onpointerup;
    canvas.onwheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(zoom * Math.exp(-e.deltaY * 0.001));
      draw();
    };
    const KEYS: Record<string, () => void> = {
      ArrowLeft: () => {
        az -= 10;
      },
      ArrowRight: () => {
        az += 10;
      },
      ArrowUp: () => {
        el += 10;
      },
      ArrowDown: () => {
        el -= 10;
      },
      '+': () => zoomTo(zoom * 1.25),
      '=': () => zoomTo(zoom * 1.25),
      '-': () => zoomTo(zoom / 1.25),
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
    const observer = new ResizeObserver(() => draw());
    host.replaceChildren(canvas);
    observer.observe(host);
    pose(step, Infinity);
    view(0);
    return {
      show,
      view,
      cut: section,
      destroy() {
        halt?.(false);
        cancelAnimationFrame(frame);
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
  },
};
