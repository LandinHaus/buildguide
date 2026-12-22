# three.js from npm for the assembly view

Status: accepted. Supersedes decisions 1 (no third-party code) and 4 (do not bundle three.js) of [0002](0002-3d-assembly-component.md); its other decisions stay.

## Context

[0002](0002-3d-assembly-component.md) proposed an own WebGL renderer and ruled three.js out by convention rather than by size: third-party code sits unmodified in the third-party folder of `src/`, and a tree-shaken bundle would be a generated file with a build step of its own. It named lit, physically based materials as the reason to revisit.

The assembly view as built draws with three.js: `WebGLRenderer`, `MeshStandardMaterial`, a hemisphere and a directional light. The STL parser, the orbit camera, the step motion and the keys are this repository's code in `buildguide-assembly.js`.

## Decision

1. three.js comes from the npm package `three`, pinned to an exact version (0.187.0) as a dev dependency of core. Nothing resolves it through Node at run time: it is an input of the build.
2. `pnpm run build` copies `build/three.module.js`, `build/three.core.js` and `LICENSE` of the package, unmodified, into `lib/vendor/three/`. The repository keeps no copy; the lockfile's integrity hash pins the bytes. `src/vendor/README.txt` names the version and the license and ships in `lib/vendor/`.
3. The files are the published ES module build, not a tree-shaken bundle: `buildguide-assembly.js` imports `vendor/three/three.module.js` from the URL of `buildguide.js`, and that file imports `three.core.js` next to it. No bundler and no generated file.
4. They load only on a page with an assembly, and offline as before: no request outside the site.
5. Each file has its own gzip budget in `packages/core/tests/size.test.mjs` (131000 and 293000 bytes).

## Size

Gzip level 6 as in `size.test.mjs`, three 0.187.0:

| File                                 | Raw     | Gzipped |
| ------------------------------------ | ------- | ------- |
| `vendor/three/three.module.js`       | 658900  | 130025  |
| `vendor/three/three.core.js`         | 1474799 | 291787  |
| `buildguide-assembly.js`             | 8070    | 2831    |
| an assembly page, without the models |         | 424643  |

The 142591 bytes that 0002 lists for three.js are a tree-shaken bundle of 0.186.1, which this decision does not build. The row that matches is 0002's whole namespace (131382 plus 288150 for 0.186.1). An assembly page downloads about 420 kB more than with 0002's own renderer (4187 bytes). For scale, a board page loads 350699 bytes for its renderer: `joint.min.js` 144326, `libavoid.wasm` 181568, `libavoid/index.js` 17285, `buildguide-board.js` 7520. A page without an assembly loads none of the three.js files.

## Consequences

- An update of three.js is a version change in `packages/core/package.json` and the lockfile. Dependabot's grouped npm update makes only that change: the version in `src/vendor/README.txt`, `@types/three` and, when the files grow, the budgets move with it by hand.
- Code scanning sees the repository only, not `node_modules/` or `lib/`, so three.js is not analyzed as this project's code.
- A tree-shaken bundle (about 140 kB gzipped by 0002's measure) needs a bundler and a generated file: not decided here.
