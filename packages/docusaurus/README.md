# BuildGuide for Docusaurus

<!-- --8<-- [start:about] -->
Docusaurus 3 plugin: validates and checks the guide data at build time, serves the core browser files and provides the `<BuildGuide />` component for a BOM checklist, text steps or a wiring or tubing board. Your pages, notices and navigation stay your own.
<!-- --8<-- [end:about] -->

<!-- --8<-- [start:docs] -->
## Use

<!-- --8<-- [start:release] x-release-please-start-version -->
1. Install the package from npm at an exact version, on Node.js 22 or later. It brings core (`@landinhaus/buildguide`) as a dependency:

   ```sh
   npm install --save-exact @landinhaus/docusaurus-plugin-buildguide@5.0.2
   ```

   <!-- --8<-- [end:release] x-release-please-end -->

   Or install it from a release file: download `landinhaus-docusaurus-plugin-buildguide-<version>.tgz` from a [release](https://github.com/LandinHaus/buildguide/releases) and run `npm install ./landinhaus-docusaurus-plugin-buildguide-<version>.tgz`.

<!-- --8<-- [start:snippet] -->
2. Add the plugin to `docusaurus.config.js`:

   ```js
   plugins: [['@landinhaus/docusaurus-plugin-buildguide', { data: 'guide.json' }]],
   ```

   <!-- --8<-- [end:snippet] -->

   | Option   | Meaning                                                                                               | Default   |
   | -------- | ----------------------------------------------------------------------------------------------------- | --------- |
   | `data`   | guide data (JSON, core data format), relative to the site folder                                      | required  |
   | `guides` | more guides on the same site, `id: path` (letters, digits, `-` and `_`), each in the core data format | none      |
   | `assets` | folder of BOM images below `baseUrl`                                                                  | `assets/` |

3. Save the guide data as `guide.json` in the site folder, next to `docusaurus.config.js`. This small guide has a BOM and a board `wiring`:

   ```json
   {
     "formatVersion": 1,
     "storage": "my-guide",
     "bom": {
       "items": [
         { "id": "psu", "group": "Electrical", "part": "Power supply", "spec": "12 V DC", "qty": 1 },
         { "id": "lamp", "group": "Electrical", "part": "Lamp", "spec": "12 V", "qty": 1 }
       ]
     },
     "boards": {
       "wiring": {
         "title": "Wiring",
         "size": [520, 260],
         "colors": {
           "RD": { "line": "#dc2626", "outline": "#7f1d1d" },
           "BK": { "line": "#1f2937", "outline": "#000000" }
         },
         "parts": {
           "PSU": { "name": "Power supply", "at": [40, 40], "size": [150, 80], "ports": { "bottom": ["+", "-"] } },
           "LAMP": { "name": "Lamp", "at": [330, 40], "size": [150, 80], "ports": { "bottom": ["1", "2"] } }
         },
         "steps": [
           {
             "id": "A",
             "title": "Supply",
             "connections": [
               { "no": "1", "a": "PSU:+", "b": "LAMP:1", "color": "RD" },
               { "no": "2", "a": "PSU:-", "b": "LAMP:2", "color": "BK" }
             ]
           }
         ]
       }
     }
   }
   ```

   [Data format](https://landinhaus.github.io/buildguide/data-format/) describes every key.

4. Use the component in any page, as often as you like on one page. The page has its own title (Docusaurus prints it) and notices (admonitions):

   ```mdx
   ---
   title: Wiring
   ---

   import BuildGuide from '@theme/BuildGuide';

   :::warning[Safety]
   Work with the supply unplugged.
   :::

   <BuildGuide view="board" board="wiring" />
   <BuildGuide view="bom" />
   ```

   | Prop    | Meaning                                                                                                                              |
   | ------- | ------------------------------------------------------------------------------------------------------------------------------------ |
   | `view`  | `bom`, `steps`, `board`, `assembly` (the 3D assembly), or `guide` (the BOM, the steps, all boards and the assembly behind tabs)      |
   | `board` | key in `boards`, for `board`; for `guide` a space separated list of `bom`, `steps`, `assembly` and board keys to show, in that order |
   | `guide` | an id from `guides`; without it the component shows the guide of `data`                                                              |

   One site can hold several guides: `<BuildGuide guide="second" view="board" board="wiring" />`. A page can use several guides.

## Build checks

The build validates the data of every guide against the JSON schema, then runs the core cross-reference check, and stops on a problem. The message names the data file and, one line per problem, the key (`/bom/items/0/quantity: must NOT have additional properties`).

The build also stops when two guides (`data` included) have the same `storage` key: `localStorage` is per origin, so guides with the same key tick each other's connections.

A wrong prop does not stop the build. The page shows it:

| Prop                          | Shown in the page                                                                |
| ----------------------------- | -------------------------------------------------------------------------------- |
| an unknown view or board key  | `Unknown guide component`                                                        |
| an id that is not in `guides` | `Guide data unavailable.` (the file is not found; the build does not see the id) |

## What a page loads

The build writes the validated data to `<baseUrl>assets/buildguide/guide.json` (without whitespace) and each named guide to `<baseUrl>assets/buildguide/guides/<id>.json`. The models and downloads of an assembly go below the folder of the published data as they sit below the data file, those of a named guide below `guides/<id>/`; a build where two different files would land on one path fails with both data files named. No page holds any data: a page with a component makes one extra request for each file it uses, shared by its components.

## Texts and theme

- A component takes German texts from core when the page's `lang` (the site's locale) is German. A guide in another language sets `strings` in its data ([Texts and language](https://landinhaus.github.io/buildguide/reference/#texts-and-language)).
- The component takes its own two texts from `strings` too: `noScript` (shown without JavaScript, default `This guide needs JavaScript.`) and `unavailable` (shown when the data does not load).
- The theme follows Docusaurus's color mode ([Theming](https://landinhaus.github.io/buildguide/theming/)).

<!-- --8<-- [end:docs] -->

## Development

From the repository root, in the dev container: `pnpm test` (plugin tests), `pnpm --filter ./packages/docusaurus run build` (example site in `example/build/`, the example pages under `/example/`), `pnpm --filter ./packages/docusaurus run start` (dev server on port 8080) and `pnpm run test:browser` (the core browser tests, also against the example build). `pnpm --filter ./packages/docusaurus run dist` writes the .tgz to `dist/`. Builds, tests and `pnpm pack` first run `pnpm run compile`: it builds core, which the plugin takes from its `@landinhaus/buildguide` dependency (in the repository, the workspace's `packages/core`), and compiles the plugin's TypeScript into `lib/`. The dependency is `workspace:*`, which `pnpm pack` writes as the exact version of core.

## Licenses

MIT (`LICENSE`). The build serves core from its dependency `@landinhaus/buildguide` together with core's pinned npm dependencies: JointJS (MPL-2.0), libavoid-js (LGPL-2.1-or-later) and three.js (MIT).
