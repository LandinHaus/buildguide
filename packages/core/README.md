# BuildGuide core

<!-- --8<-- [start:about] -->
Browser components (BOM checklist, text steps, wiring and tubing boards), JSON Schema and check CLI for any static site. The release archive holds classic scripts and CSS, ready to copy: the site needs no build step.
<!-- --8<-- [end:about] -->
Docs: https://landinhaus.github.io/buildguide/

<!-- --8<-- [start:docs] -->
## Use

<!-- --8<-- [start:release] -->
1. Install. Download `buildguide-<version>.tar.gz` and `SHA256SUMS` from a `core-v*` [release](https://github.com/LandinHaus/buildguide/releases), check the archive and unpack it into the site's assets:

   ```sh
   sha256sum -c SHA256SUMS
   tar -xzf buildguide-<version>.tar.gz -C assets/
   ```
   <!-- --8<-- [end:release] -->

   Or install an earlier version of `@landinhaus/buildguide` from GitHub Packages, which asks for a token with the `read:packages` scope even for public packages. In the project's `.npmrc`:

   ```ini
   @landinhaus:registry=https://npm.pkg.github.com
   //npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
   ```

   then `npm install @landinhaus/buildguide` and copy `node_modules/@landinhaus/buildguide/lib/` into the site's assets (versions released before the TypeScript build carry `src/` instead).

2. Put the components into your own pages. The page owns its title, notices, text and navigation: a component draws only a BOM checklist, the text steps, one board (wiring or tubing) or the 3D assembly (`data-buildguide="assembly"`; its STL models are paths relative to the data file). Use as many as you like on one page, each board once:

   <!-- --8<-- [start:snippet] -->
   ```html
   <link rel="stylesheet" href="assets/buildguide-<version>/buildguide.css">
   <div data-buildguide="bom" data-src="guide.json"></div>
   <div data-buildguide="board" data-board="wiring" data-src="guide.json"><noscript>This guide needs JavaScript.</noscript></div>
   <script src="assets/buildguide-<version>/buildguide.js" defer></script>
   ```
   <!-- --8<-- [end:snippet] -->

   | Attribute | Meaning | Default |
   |---|---|---|
   | `data-buildguide` | `bom`, `steps`, `board`, or `guide` (the BOM, the steps and all boards behind tabs) | required |
   | `data-board` | key in `boards`, for `board`; for `guide` a space separated list of `bom`, `steps` and board keys to show, in that order | required for `board`, all for `guide` |
   | `data-src` | URL of the guide data. Components with the same URL share one request | the JSON in an element with the id `guide-data` |
   | `data-assets` | folder of BOM images, relative to the page | `assets/` (or the `data-assets` of `#guide-data`) |

   Colors and dark mode: [Theming](https://landinhaus.github.io/buildguide/theming/). The script, hash and storage details: [Reference](https://landinhaus.github.io/buildguide/reference/).

3. Write the guide data: [Data format](https://landinhaus.github.io/buildguide/data-format/) describes every key, `buildguide.schema.json` (JSON Schema 2020-12) is the formal definition.

4. Check the data before publishing: `node assets/buildguide-<version>/buildguide-check.mjs guide.json` prints one line per problem and exits 1 ([Reference](https://landinhaus.github.io/buildguide/reference/#check-cli)).

<!-- --8<-- [end:docs] -->

## Development

The source is strict TypeScript in `src/`. `npm run build` compiles it into `lib/`, the folder that ships: classic scripts without import or export, their type declarations, the stylesheet and the unmodified third-party files. `npm run serve` builds and serves `example/`; the other commands are in [CONTRIBUTING.md](../../CONTRIBUTING.md). `npm run dist` builds `dist/buildguide-<version>.tar.gz` and `SHA256SUMS`, reproducible: the same commit gives the same checksum.

## Licenses

MIT (`LICENSE`). Vendored unmodified in `src/vendor/` (`src/vendor/README.txt`): [JointJS](https://github.com/clientIO/joint) `@joint/core` 4.3.4 (MPL-2.0) and [libavoid-js](https://github.com/Aksem/libavoid-js) 0.5.0-beta.5 (LGPL-2.1-or-later). The build copies [three.js](https://github.com/mrdoob/three.js) `three` 0.187.0 (MIT) from npm, unmodified, into `lib/vendor/three/`.
