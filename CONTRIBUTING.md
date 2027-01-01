# Contributing

Bugs, ideas and questions: open an issue with the matching form. A vulnerability goes privately through the [security policy](https://github.com/LandinHaus/.github/blob/main/SECURITY.md), never into an issue.

## Pull requests

1. Branch `<type>/<issue>-<slug>` from `main`, the default branch and the only long-lived one.
2. Run `pnpm run lint` and the test files your change touches ([checks](#checks)), browser tests included, because a pull request skips them ([merge queue](#merge-queue)).
3. Title the pull request in [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) form, with the component as scope: `feat(core): ...`, `fix(docusaurus): ...`. `feat` raises the minor version, `fix` the patch version, and `!`, as in `feat(core)!: ...`, marks a breaking change.
4. Fill in every section of the pull request template, with `Closes #<issue>`.
5. Sign your commits (SSH or GPG key).

Pull requests are squash-merged with their title, so history stays linear, and release-please builds the version and the changelog from it.

A data format change updates the format in `packages/core/src/buildguide-check.mts` (keys and rules), the schema file it writes (`pnpm --filter ./packages/core run schema`), the example and the tests in one pull request. `tests/schema.test.mjs` fails while the schema file differs.

A contribution is licensed under the repository's license ([MIT](LICENSE)). There is no contributor license agreement (CLA).

The repository follows the [REUSE](https://reuse.software/) specification: `REUSE.toml` gives the license of every file, and `LICENSES/` holds the texts. A new file under another license gets an entry in `REUSE.toml`. CI runs `reuse lint`.

## Checks

The commands run in the dev container (`.devcontainer/`, Playwright image), each one after `devcontainer exec`:

```sh
devcontainer up --docker-path podman --workspace-folder .
devcontainer exec --docker-path podman --workspace-folder . pnpm run lint
```

| Command                 | Runs                                                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `pnpm run lint`         | every static check; the `lint` script in [`package.json`](package.json) lists them                               |
| `pnpm test`             | unit tests of both packages and the site scripts, with a coverage report                                         |
| `pnpm run test:browser` | browser tests: docs site, core example, Docusaurus example                                                       |
| `pnpm run format`       | the formatter, rewrites the files                                                                                |
| `pnpm run docs`         | docs site into `site/build/`; fails on a broken link or anchor in the site                                       |
| `pnpm run dist`         | release archives, then both npm packages packed and checked ([`scripts/pack-check.mjs`](scripts/pack-check.mjs)) |

- Development runs on the Node.js of `.nvmrc`. The published packages support Node.js 22 and newer (`engines.node`): the oldest LTS line that is still maintained and that their users' tools support.
- `packageManager` in `package.json` pins pnpm, and `pnpm install` sets the workspace up.
- CI refuses a new dependency with a high or critical advisory. Dependabot alerts report one in an installed version.
- A fix younger than 3 days installs only when `minimumReleaseAgeExclude` of `pnpm-workspace.yaml` names its exact version.
- Optional: `git config core.hooksPath .githooks` runs `pnpm run lint` in the dev container before each push. Start the container first. CI stays the gate.

## Merge queue

`main` has a merge queue that tests the merged tree before each merge. It also runs `browsers` and `test-oldest` (the tests on Node.js 22), which a pull request skips and the weekly run repeats. Every required check must also report on `merge_group`.

## Releases and Pages

The maintainer merges the release pull request by hand; no workflow merges it. That releases core and the Docusaurus plugin together in one version ([decision 0020](https://github.com/LandinHaus/handbook/blob/main/docs/decisions/0020-release-process.md)). The comments in [`release.yml`](.github/workflows/release.yml) explain each job.

- **Version:** the `extra-files` of `release-please-config.json` raise the version of both packages and the one in the plugin's README install command, between the `x-release-please` markers. The plugin names core as `workspace:*`, which `pnpm pack` writes as core's exact version.
- **Draft first:** the archives are attached while the release is a draft, because an immutable release takes no files once published. Archives and packages are built and published only from the release tag, never from a push to `main`. `pnpm run dist` in CI publishes nothing.
- **A failed upload or publish:** "Re-run failed jobs" finishes it and publishes only what is missing. A missing or expired trusted publisher also fails the publish job.
- **The job `release-please` failed after it created the release:**
  1. Attach the missing files to the draft (`gh release upload`).
  2. Publish it (`gh release edit vX.Y.Z --draft=false --latest`).
  3. Publish the packages from a checkout of the tag: `pnpm install`, `pnpm --filter @landinhaus/docusaurus-plugin-buildguide run compile`, `npm login`, `pnpm publish -r --no-git-checks`. A version published this way has no provenance.
  4. Deploy the site (`gh workflow run pages.yml --ref main`).
- **Release guards:** `.github/scripts/release-guard.sh` fails CI while a public package is not on npm, or while `release-please-config.json` keeps a `release-as` that is already released.
- **A new npm package, once:** npm adds a trusted publisher only to a package that exists ([npm trust](https://docs.npmjs.com/cli/v11/commands/npm-trust)).
  1. Stage a `0.0.0` placeholder with `npm stage publish` from the maintainer's account ([npm stage](https://docs.npmjs.com/cli/v11/commands/npm-stage)).
  2. On `https://www.npmjs.com/package/<name>/access`, add the trusted publisher: GitHub Actions, `LandinHaus`, `buildguide`, `release.yml`, environment `npm`, allowed actions `npm publish`.
  3. Set "Require two-factor authentication and disallow tokens".
  4. Merge the release pull request within 2 days, before the trusted publisher expires.
- **Package checks:** `scripts/pack-check.mjs` checks both packed packages in `dist/tarballs/` with publint and Are The Types Wrong (`attw`). An error fails the run, a publint warning does not. Version 0.18.2 of `attw` crashes on these packages. An import that a package does not declare fails `pnpm run lint`.
- **Exports of core:** core is ESM only. Its `exports` map the package itself to `lib/buildguide-check.mjs`, its only typed module, and keep `lib/*`, `schema/*` and `package.json` reachable. Its other files are browser scripts.
- **Pages:** [`pages.yml`](.github/workflows/pages.yml) deploys both editions as one site after each run of the Release workflow, and on a manual run on `main`. The root of https://landinhaus.github.io/buildguide/ is the latest release, built from its tag. `/next/` is `main`, kept out of search.
- **Browser storage:** both editions are on one origin and share `localStorage`. The build of `/next/` runs with `BUILDGUIDE_EDITION=next`, and `site/scripts/edition.mts` then adds `-next` to every guide's `storage` key. The root keeps the keys of the guide data, so saved ticks stay. The editions share only the color mode (`theme`) and the host tab choice (`docusaurus.tab.host`). The docs site has no service worker; one for `/next/` would need the scope `/next/` and a cache name with the same suffix.
