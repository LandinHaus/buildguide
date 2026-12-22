# BuildGuide core

<!-- --8<-- [start:about] -->
Browser components (BOM checklist, text steps, wiring and tubing boards, 3D assembly), JSON Schema and check CLI for any static site. The release archive holds core's own classic scripts and CSS (BOM and text steps need no build step); boards and 3D assemblies load JointJS, libavoid-js and three.js from `@landinhaus/buildguide`'s pinned npm packages.
<!-- --8<-- [end:about] -->
Docs: https://landinhaus.github.io/buildguide/

<!-- --8<-- [start:docs] -->
## Use

<!-- --8<-- [start:release] -->
1. Install. For BOM and text steps alone, download `buildguide-<version>.tar.gz` and `SHA256SUMS` from a [release](https://github.com/LandinHaus/buildguide/releases), check the archive and unpack it into the site's assets:

   ```sh
   sha256sum -c SHA256SUMS
   tar -xzf buildguide-<version>.tar.gz -C assets/
   ```

   The package and its check CLI need Node.js 22 or later. For boards and 3D assemblies, install `@landinhaus/buildguide` from npm (`npm install @landinhaus/buildguide`) and serve `node_modules/@landinhaus/buildguide/lib/` along with the sibling files returned by `vendorFiles()` (`vendor/joint/joint.min.js`, `vendor/libavoid/index.js`, `vendor/libavoid/libavoid.wasm`, `vendor/three/three.module.js`, `vendor/three/three.core.js`) under the same folder.
   <!-- --8<-- [end:release] -->

2. Put the components into your own pages. The page owns its title, notices, text and navigation: a component draws only a BOM checklist, the text steps, one board (wiring or tubing) or the 3D assembly (`data-buildguide="assembly"`; its STL models are paths relative to the data file). Use as many as you like on one page, each board once:

   <!-- --8<-- [start:snippet] -->
   ```html
   <link rel="stylesheet" href="assets/buildguide-<version>/buildguide.css">
   <div data-buildguide="bom" data-src="guide.json"></div>
   <div data-buildguide="board" data-board="wiring" data-src="guide.json"><noscript>This guide needs JavaScript.</noscript></div>
   <script src="assets/buildguide-<version>/buildguide.js" defer></script>
   ```

   <!-- --8<-- [end:snippet] -->

   | Attribute         | Meaning                                                                                                                              | Default                                           |
   | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
   | `data-buildguide` | `bom`, `steps`, `board`, `assembly`, or `guide` (the BOM, the steps, all boards and the assembly behind tabs)                        | required                                          |
   | `data-board`      | key in `boards`, for `board`; for `guide` a space separated list of `bom`, `steps`, `assembly` and board keys to show, in that order | required for `board`, all for `guide`             |
   | `data-src`        | URL of the guide data. Components with the same URL share one request                                                                | the JSON in an element with the id `guide-data`   |
   | `data-assets`     | folder of BOM images, relative to the page                                                                                           | `assets/` (or the `data-assets` of `#guide-data`) |

   Colors and dark mode: [Theming](https://landinhaus.github.io/buildguide/theming/). The script, hash and storage details: [Reference](https://landinhaus.github.io/buildguide/reference/).

3. Write the guide data: [Data format](https://landinhaus.github.io/buildguide/data-format/) describes every key, `buildguide.schema.json` (JSON Schema 2020-12) is the formal definition.

4. Check the data before publishing: `node assets/buildguide-<version>/buildguide-check.mjs guide.json` prints one line per problem and exits 1 ([Reference](https://landinhaus.github.io/buildguide/reference/#check-cli)).

<!-- --8<-- [end:docs] -->

## Development

The source is strict TypeScript in `src/`. `pnpm run build` compiles it into `lib/`, the folder that ships: classic scripts without import or export, their type declarations and the stylesheet. `vendorFiles()` in `lib/buildguide-check.mjs` resolves the pinned third-party packages (`@joint/core`, `libavoid-js`, `three`) from `node_modules`. `pnpm run serve` builds and serves `example/`; the other commands are in [CONTRIBUTING.md](../../CONTRIBUTING.md). `pnpm run dist` builds `dist/buildguide-<version>.tar.gz` and `SHA256SUMS`, reproducible: the same commit gives the same checksum.

## Licenses

MIT (`LICENSE`). Boards and 3D assemblies load [JointJS](https://github.com/clientIO/joint) (`@joint/core`, MPL-2.0), [libavoid-js](https://github.com/Aksem/libavoid-js) (LGPL-2.1-or-later) and [three.js](https://github.com/mrdoob/three.js) (`three`, MIT) from the pinned npm dependencies in `package.json`.
