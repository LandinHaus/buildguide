# Changelog

## [0.4.0](https://github.com/LandinHaus/buildguide/compare/core-v0.3.0...core-v0.4.0) (2026-12-04)


### ⚠ BREAKING CHANGES

* boards may no longer use the tick prefix asm or the key assembly, which the assembly takes for its tick keys and its hash pair; the check, and with it the Docusaurus build, now fails on such a board. Rename the board's prefix or key.

### Features

* 3D assembly component ([81b004f](https://github.com/LandinHaus/buildguide/commit/81b004f82098548bbd89ce84f84c56236ace0bd1))

## [0.3.0](https://github.com/LandinHaus/buildguide/compare/core-v0.2.7...core-v0.3.0) (2026-12-02)


### Documentation

* note the releases from before the move in the changelogs ([#19](https://github.com/LandinHaus/buildguide/issues/19)) ([eff956a](https://github.com/LandinHaus/buildguide/commit/eff956a7b560e640c99623a4597b76f78d907c1a))

## 0.2.7 and earlier

Released as `@openreloading/buildguide` from [OpenReloading/BuildGuide](https://github.com/OpenReloading/BuildGuide/releases?q=core-v) (tags `core-v*`). 0.3.0 is the first release from this repository, as `@landinhaus/buildguide`. Besides the changes listed for it, it holds the [changes merged there after core-v0.2.7](https://github.com/OpenReloading/BuildGuide/compare/core-v0.2.7...7dd9273219db2bdc83a613326dedc3e2ce4ba19b): German texts picked by the nearest `lang` attribute or the `lang` mount option, the MIT license, and fixes to wires at inset terminals, gland openings, full screen on quick toggles and the build of the vendored files.
