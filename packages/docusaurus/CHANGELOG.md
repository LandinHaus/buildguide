# Changelog

## [3.1.0](https://github.com/LandinHaus/buildguide/compare/docusaurus-v3.0.0...docusaurus-v3.1.0) (2026-12-14)


### Features

* **core:** fix BOM text-selection clicks, ship coarse-pointer targets, version progress JSON and add ESM exports plus asset checks ([#74](https://github.com/LandinHaus/buildguide/issues/74)) ([4e1eba1](https://github.com/LandinHaus/buildguide/commit/4e1eba12a44dc31b2636935dc714b1f4768eef6e))
* **core:** include the 3D assembly tab in view="guide" with hash sync, section cut, pinch zoom and print buffer ([#72](https://github.com/LandinHaus/buildguide/issues/72)) ([349d35a](https://github.com/LandinHaus/buildguide/commit/349d35a6d9435fd9be7502a9c689874d90f02f05))


### Bug fixes

* **core:** preserve physical wire colors in dark mode and render wire color swatch and label on mobile and fullscreen ([#67](https://github.com/LandinHaus/buildguide/issues/67)) ([7409a93](https://github.com/LandinHaus/buildguide/commit/7409a93839e150aa937c6382ac1ece037b931ffa))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @landinhaus/buildguide bumped from 0.4.0 to 0.4.1

## [3.0.0](https://github.com/LandinHaus/buildguide/compare/docusaurus-v2.0.0...docusaurus-v3.0.0) (2026-12-09)


### ⚠ BREAKING CHANGES

* **core:** version the guide format ([#48](https://github.com/LandinHaus/buildguide/issues/48))
* boards may no longer use the tick prefix asm or the key assembly, which the assembly takes for its tick keys and its hash pair; the check, and with it the Docusaurus build, now fails on such a board. Rename the board's prefix or key.

### Features

* 3D assembly component ([81b004f](https://github.com/LandinHaus/buildguide/commit/81b004f82098548bbd89ce84f84c56236ace0bd1))
* **core:** version the guide format ([#48](https://github.com/LandinHaus/buildguide/issues/48)) ([2002f26](https://github.com/LandinHaus/buildguide/commit/2002f2695fc4206e0ee809004058e9712087f8e9))
* **docusaurus:** install core as a dependency from npm ([#55](https://github.com/LandinHaus/buildguide/issues/55)) ([141960d](https://github.com/LandinHaus/buildguide/commit/141960d94aa5ede8585d2660b02732cbad8d8444))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @landinhaus/buildguide bumped from 0.3.0 to 0.4.0

## [2.0.0](https://github.com/LandinHaus/buildguide/compare/docusaurus-v1.6.0...docusaurus-v2.0.0) (2026-12-02)


### Documentation

* note the releases from before the move in the changelogs ([#19](https://github.com/LandinHaus/buildguide/issues/19)) ([eff956a](https://github.com/LandinHaus/buildguide/commit/eff956a7b560e640c99623a4597b76f78d907c1a))

## 1.6.0 and earlier

Released as `@openreloading/docusaurus-plugin-buildguide` from [OpenReloading/BuildGuide](https://github.com/OpenReloading/BuildGuide/releases?q=docusaurus-v) (tags `docusaurus-v*`). 2.0.0 is the first release from this repository, as `@landinhaus/docusaurus-plugin-buildguide`: replace the old name in `plugins` of `docusaurus.config.js`. Besides the changes listed for it, it holds the [changes merged there after docusaurus-v1.6.0](https://github.com/OpenReloading/BuildGuide/compare/docusaurus-v1.6.0...7dd9273219db2bdc83a613326dedc3e2ce4ba19b): German texts from core when the page's `lang` is German, the MIT license, and fixes to full screen on quick toggles, the plugin theme marked as ESM and the copy of core's files in the compile.
