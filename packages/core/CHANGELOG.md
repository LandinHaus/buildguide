# Changelog

## [0.4.1](https://github.com/LandinHaus/buildguide/compare/core-v0.4.0...core-v0.4.1) (2026-12-14)


### Features

* **core:** fix BOM text-selection clicks, ship coarse-pointer targets, version progress JSON and add ESM exports plus asset checks ([#74](https://github.com/LandinHaus/buildguide/issues/74)) ([4e1eba1](https://github.com/LandinHaus/buildguide/commit/4e1eba12a44dc31b2636935dc714b1f4768eef6e))
* **core:** include the 3D assembly tab in view="guide" with hash sync, section cut, pinch zoom and print buffer ([#72](https://github.com/LandinHaus/buildguide/issues/72)) ([349d35a](https://github.com/LandinHaus/buildguide/commit/349d35a6d9435fd9be7502a9c689874d90f02f05))


### Bug fixes

* **core:** bring buildguide.js back under its 13000 byte gzip budget ([#75](https://github.com/LandinHaus/buildguide/issues/75)) ([c3122d6](https://github.com/LandinHaus/buildguide/commit/c3122d6080934a1a6e254b615d386646f935a5a9))
* **core:** preserve physical wire colors in dark mode and render wire color swatch and label on mobile and fullscreen ([#67](https://github.com/LandinHaus/buildguide/issues/67)) ([7409a93](https://github.com/LandinHaus/buildguide/commit/7409a93839e150aa937c6382ac1ece037b931ffa))
* **core:** update board wire states in place, size wide wire pills and fit the printed board to A4 ([#71](https://github.com/LandinHaus/buildguide/issues/71)) ([5f7acbe](https://github.com/LandinHaus/buildguide/commit/5f7acbef7ad1e825e9359589faae38a12756777c))

## [0.4.0](https://github.com/LandinHaus/buildguide/compare/core-v0.3.0...core-v0.4.0) (2026-12-09)


### ⚠ BREAKING CHANGES

* **core:** version the guide format ([#48](https://github.com/LandinHaus/buildguide/issues/48))
* boards may no longer use the tick prefix asm or the key assembly, which the assembly takes for its tick keys and its hash pair; the check, and with it the Docusaurus build, now fails on such a board. Rename the board's prefix or key.

### Features

* 3D assembly component ([81b004f](https://github.com/LandinHaus/buildguide/commit/81b004f82098548bbd89ce84f84c56236ace0bd1))
* **core:** define the format in the check module and validate the schema in the check ([#54](https://github.com/LandinHaus/buildguide/issues/54)) ([65fa018](https://github.com/LandinHaus/buildguide/commit/65fa018ea988cb62c98342df7e569ef0bf03aaaa))
* **core:** version the guide format ([#48](https://github.com/LandinHaus/buildguide/issues/48)) ([2002f26](https://github.com/LandinHaus/buildguide/commit/2002f2695fc4206e0ee809004058e9712087f8e9))


### Bug fixes

* **core:** serve the schema at its $id ([#52](https://github.com/LandinHaus/buildguide/issues/52)) ([1f09f1c](https://github.com/LandinHaus/buildguide/commit/1f09f1c0ebe1ab6e1c16a1be75d9d3123cce4cfb))
* **site:** pass axe on every docs page and component at 390 and 1440 px ([#53](https://github.com/LandinHaus/buildguide/issues/53)) ([eb820ce](https://github.com/LandinHaus/buildguide/commit/eb820ce13a36407301755b83ac2cbc1e93241a4e))

## [0.3.0](https://github.com/LandinHaus/buildguide/compare/core-v0.2.7...core-v0.3.0) (2026-12-02)


### Documentation

* note the releases from before the move in the changelogs ([#19](https://github.com/LandinHaus/buildguide/issues/19)) ([eff956a](https://github.com/LandinHaus/buildguide/commit/eff956a7b560e640c99623a4597b76f78d907c1a))

## 0.2.7 and earlier

Released as `@openreloading/buildguide` from [OpenReloading/BuildGuide](https://github.com/OpenReloading/BuildGuide/releases?q=core-v) (tags `core-v*`). 0.3.0 is the first release from this repository, as `@landinhaus/buildguide`. Besides the changes listed for it, it holds the [changes merged there after core-v0.2.7](https://github.com/OpenReloading/BuildGuide/compare/core-v0.2.7...7dd9273219db2bdc83a613326dedc3e2ce4ba19b): German texts picked by the nearest `lang` attribute or the `lang` mount option, the MIT license, and fixes to wires at inset terminals, gland openings, full screen on quick toggles and the build of the vendored files.
