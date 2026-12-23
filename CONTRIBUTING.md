# Contributing

Bugs, ideas and questions: open an issue with the matching form. A vulnerability goes privately through the [security policy](https://github.com/LandinHaus/.github/blob/main/SECURITY.md), never into an issue.

## Pull requests

1. Branch `<type>/<issue>-<slug>` from `main`, the default branch and the only long-lived one.
2. Run the [checks](#checks): at least `pnpm run lint`, `pnpm test` and `pnpm run test:browser`.
3. Title the pull request in [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) form, with the component as scope: `feat(core): ...`, `fix(docusaurus): ...`. `feat` raises the minor version, `fix` the patch version, `!` after the type and optional scope, as in `feat(core)!: ...`, marks a breaking change.
4. Fill in every section of the pull request template, with `Closes #<issue>`.
5. Sign your commits (SSH or GPG key).

Pull requests are squash-merged with their title, so history stays linear, and release-please builds the repository's version and changelog from it.

A data format change updates the format in `packages/core/src/buildguide-check.mts` (keys and rules), the schema file it writes (`pnpm --filter ./packages/core run schema`), the example and the tests in one pull request. `tests/schema.test.mjs` fails while the schema file differs from the module.

A contribution is licensed under the repository's license ([MIT](LICENSE)). There is no contributor license agreement (CLA).

The repository follows the [REUSE](https://reuse.software/) specification: `REUSE.toml` gives the license of every file and `LICENSES/` holds the texts. A new file under another license gets an entry in `REUSE.toml`. CI runs `reuse lint`.

## Checks

The commands run in the dev container (`.devcontainer/`, Playwright image):

```sh
devcontainer up --docker-path podman --workspace-folder .
devcontainer exec --docker-path podman --workspace-folder . pnpm run lint
```

Every command of the table runs the same way, after `devcontainer exec`:

| Command                 | Runs                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm run lint`         | Biome (format of every file, lint of CSS and JSON), no em dash or emoji, the same image in CI and the dev container, the strict flags in every tsconfig, strict TypeScript build of core and the Docusaurus plugin, tsc type check of the site, Oxlint with type-aware rules, stylelint (each color named once, no undefined token), jscpd (no duplicated code), knip (no dead code, no undeclared or unused dependency) |
| `pnpm test`             | Vitest unit tests of both packages and the site scripts, with coverage floors (each `vitest.config.mjs`)                                                                                                                                                                                                                                                                                                                 |
| `pnpm run test:browser` | browser tests: docs site, core example, Docusaurus example                                                                                                                                                                                                                                                                                                                                                               |
| `pnpm run format`       | Biome formatter, rewrites the files                                                                                                                                                                                                                                                                                                                                                                                      |
| `pnpm run docs`         | docs site (Docusaurus) into `site/build/`                                                                                                                                                                                                                                                                                                                                                                                |
| `pnpm run dist`         | release archives, then both npm packages packed and checked (`scripts/pack-check.mjs`)                                                                                                                                                                                                                                                                                                                                   |

Development runs on the Node.js of `.nvmrc`. The published packages state `engines.node` `>=22`, the oldest Node.js LTS line that is still maintained and that their users' tools support, and CI also runs their tests on it in the merge queue and weekly (job `test-oldest`). pnpm is pinned in `packageManager` of `package.json`, and `pnpm install` sets the workspace up. CI refuses a new dependency with a high or critical advisory (dependency review), and Dependabot alerts report one in an installed version. A fix younger than 3 days installs only when `minimumReleaseAgeExclude` of `pnpm-workspace.yaml` names its exact version.

Optional: a pre-push hook runs `pnpm run lint` in the dev container (start it first) before each push. Enable it with `git config core.hooksPath .githooks`. CI stays the gate.

## Merge queue

`main` has a merge queue: it tests the merged tree before each merge, and it runs `browsers` and `test-oldest`, which a pull request skips. Every required check must also report on `merge_group`.

## Releases and Pages

Every merge to `main` deploys the `next` edition, after the run of `release.yml`. A release happens when the maintainer merges the release pull request by hand; no workflow merges it.

- **Release pull request:** `release.yml` runs release-please (the shared `release-please.yml` of LandinHaus/workflows, one job for the release and one for the release pull request) on every push to `main` with the org's release GitHub App token, so its pull request starts the required checks without anyone approving the runs. release-please keeps one release pull request open and updates it.
- **One version:** core and the Docusaurus plugin share one version and release together, as every repository does ([LandinHaus/handbook decision 0020](https://github.com/LandinHaus/handbook/blob/main/docs/decisions/0020-release-process.md)). release-please has one package at the root; its `extra-files` raise the version of both packages and the pinned version in the plugin's README install command (between the `x-release-please` markers). The plugin names core as `workspace:*`, which `pnpm pack` writes as core's exact version.
- **Release:** merging the release pull request tags `vX.Y.Z` and creates the GitHub Release as a draft. The archives are attached while it is a draft, because an immutable release takes no files once published; the job `publish-release` then publishes it and the job `finish` names it `buildguide vX.Y.Z` with one flat list of notes. A failed upload leaves the draft, and "Re-run failed jobs" finishes it; when the job `release-please` itself failed after it created the release, attach the missing files to the draft by hand (`gh release upload`), publish it (`gh release edit vX.Y.Z --draft=false --latest`), publish the npm packages from a checkout of the tag (`pnpm install`, `pnpm --filter @landinhaus/docusaurus-plugin-buildguide run compile`, `pnpm publish -r --no-git-checks` after `npm login`; a version published this way has no provenance) and deploy the site (`gh workflow run pages.yml --ref main`). The archives and packages are built and published from that tag by `release.yml`, never from a push to `main`. `pnpm run dist` in `ci.yml` builds without publishing.
- **npm:** the `publish` job puts `@landinhaus/buildguide` and `@landinhaus/docusaurus-plugin-buildguide` on npm through trusted publishing (OIDC, environment `npm`, no npm token) with provenance, through the shared `publish-npm.yml`, which builds the release tag and runs `pnpm publish -r`. A missing or expired trusted publisher fails the job; "Re-run failed jobs" publishes what is missing. The release guards in `ci.yml` (`.github/scripts/release-guard.sh`) fail while a public package is not on npm, or while `release-please-config.json` keeps a `release-as` that is already released (release-please would propose it again).
- **New npm package, once:** npm adds a trusted publisher only to a package that exists ([npm trust](https://docs.npmjs.com/cli/v11/commands/npm-trust)). Stage a `0.0.0` placeholder with `npm stage publish` from the maintainer's account ([npm stage](https://docs.npmjs.com/cli/v11/commands/npm-stage)), then on `https://www.npmjs.com/package/<name>/access` add the trusted publisher (GitHub Actions, `LandinHaus`, `buildguide`, `release.yml`, environment `npm`, allowed actions `npm publish`) and set "Require two-factor authentication and disallow tokens". Merge the release pull request within 2 days, before the trusted publisher expires.
- **Package checks:** `pnpm run dist`, and with it CI, packs both npm packages into `dist/tarballs/` and checks each tarball with publint and Are The Types Wrong (`scripts/pack-check.mjs`, versions pinned in `package.json`; attw 0.18.2 crashes on them). An import that a package does not declare fails `pnpm run lint` (knip, `knip.js`). An error of any check fails the run. Core is ESM only: its `exports` map the package itself to `lib/buildguide-check.mjs`, its only typed module, and keep `lib/*`, `schema/*` and `package.json` reachable; its other files are browser scripts. A publint warning does not fail the run.

- **Pages:** `pages.yml` calls the shared `pages.yml` of LandinHaus/workflows. After each run of the Release workflow, and on manual dispatch on `main`, it builds one site and deploys it in one deployment. The root of https://landinhaus.github.io/buildguide/ is the latest release, built from its tag; `/next/` is `main`, kept out of search; `site/scripts/edition.mts` handles the editions.
- **Browser storage:** both editions are on one origin and share `localStorage`. The build of `/next/` runs with `BUILDGUIDE_EDITION=next`, which `site/scripts/edition.mts` turns into the suffix `-next` on every guide's `storage` key. The root keeps the keys of the guide data, so saved ticks stay. The docs site has no service worker and no other browser data, apart from Docusaurus' color mode choice (`theme`) and the host tab choice on the examples page (`docusaurus.tab.host`), both in `localStorage` and shared by both editions. A service worker for `/next/` would need the scope `/next/` and a cache name with the same suffix.
