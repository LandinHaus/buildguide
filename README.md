<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/LandinHaus/brand/v1.1.0/buildguide/buildguide-dark.svg"><img src="https://raw.githubusercontent.com/LandinHaus/brand/v1.1.0/buildguide/buildguide-light.svg" width="320" alt="LandinHaus BuildGuide"></picture></p>

# BuildGuide

[![Sponsor](https://img.shields.io/badge/Sponsor-eikelandin-db61a2?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/eikelandin)
[![CI](https://github.com/LandinHaus/buildguide/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/LandinHaus/buildguide/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/LandinHaus/buildguide/badge)](https://scorecard.dev/viewer/?uri=github.com/LandinHaus/buildguide)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Release](https://img.shields.io/github/v/release/LandinHaus/buildguide)](https://github.com/LandinHaus/buildguide/releases)

A parts checklist plus wiring and tubing diagrams for your build documentation, from one data file. Readers tick off each part and connection as they build, and the ticks stay in their browser.

For people who document a hardware build on a Docusaurus or plain HTML site.

Try the [live example](https://landinhaus.github.io/buildguide/example/) (a 12 V control box) or serve it with Node:

```sh
git clone https://github.com/LandinHaus/buildguide.git
cd buildguide
pnpm install
pnpm --filter ./packages/core run serve   # http://127.0.0.1:8080/example/
```

Install with [`core`](packages/core/) (plain HTML) or [`docusaurus`](packages/docusaurus/). The [docs](https://landinhaus.github.io/buildguide/) cover the data format and theming.

[Releases](https://github.com/LandinHaus/buildguide/releases). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Security: [policy](https://github.com/LandinHaus/.github/blob/main/SECURITY.md).

MIT (`LICENSE`). Core depends on JointJS (MPL-2.0), libavoid-js (LGPL-2.1-or-later) and three.js (MIT) as pinned npm packages, see its [licenses](packages/core/README.md#licenses). The site's logos and colors come from the `@landinhaus/brand` and `@rangefoundry/brand` packages, under their own licenses. `REUSE.toml` gives the license of every file.
