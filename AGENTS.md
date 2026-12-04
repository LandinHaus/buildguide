## Commands

Run each command below in the dev container: start it with `devcontainer up --docker-path podman --workspace-folder .`, then prefix `devcontainer exec --docker-path podman --workspace-folder .` (drop `--docker-path podman` where the host has Docker).

- Install: `npm ci --ignore-scripts` (the container's `postCreateCommand` runs `npm ci`).
- Lint and types: `npm run lint` (Biome, the em dash and emoji check of `scripts/text-check.mjs`, the strict TypeScript builds).
- Tests: `npm test` (unit tests with coverage floors), `npm run test:browser` (Playwright: docs site, core example, Docusaurus example).
- Build: `npm run docs` (docs site into `site/build/`), `npm run dist` (release archives and both npm packages, packed and checked).
- Changed-files check, before every push: `npm run lint && npm test && npm run test:browser`, the `check` job of `.github/workflows/ci.yml` without `npm run dist` and the audit.
- A merge to `main` deploys the `next` edition of https://landinhaus.github.io/buildguide/ (`.github/workflows/pages.yml` runs on every push to `main`): that deploy is part of a normal reviewed merge.
- Never merge the release pull request, create a release or push a `*-v*` tag: a release publishes both npm packages and the site root (`.github/workflows/release.yml`).

<!-- cedarloom start -->
- Before changing this repository, working on its issues or pull requests, or researching two or more items: load `cl-workflow:workflow` when the cl-workflow plugin is installed, except `/cl-workflow:lite`, whose gate loads it.
- The risk class of a change sets the workflow depth, the review loop and the model; the workflow skill holds the mapping. Repo rules in `AGENTS.md` names what is critical or elevated here beyond the generic classes.
- Open questions go, with your recommendations, where the task brief sends them, else into one issue per task in the issue tracker the project names, else the report. Only while the user allows terminal questions, ask with the question tool (Claude Code: `AskUserQuestion`) instead: one decision per question, related ones in one call.
- Before every push, after your last edit: run the changed-files check that Commands names. Never use `--no-verify`.
- main stays releasable. A red main is fixed before anything else merges.
- Name in one line of the report what you left out as speculative.
- A new dependency needs recent releases and a size that fits, and the pull request names it and why; a few own lines beat one.
- Code your change writes keeps the repository's layers (imports point down, never up), clear module boundaries and interfaces, one source of truth, and names and structure a reader follows without the history. Code that gets a test takes the time, randomness and I/O it uses as parameters.
- Dead code or a structural problem found outside the task becomes, only where the task brief allows issues, an issue whose text holds "maintenance pass", in the tracker the project names unless an open issue there already names it; otherwise a line in the report.
- Tests follow the Tests section of `AGENTS.md`.
- UI code follows the styleguide and tokens that Pointers links: use a token wherever one covers the role.
- Every change considers the targets under Every change considers. Before changing an area with a footgun doc, read that doc.
- The agent, Git and file edits run on the host. Installs, builds, lint, tests and local MCP or browser tools run in the dev container: prefix `devcontainer exec --workspace-folder .`, compound commands as `devcontainer exec --workspace-folder . sh -lc '...'`. If the container cannot start, report it and stop that command.
<!-- cedarloom end -->

## Repo rules

- Guide data comes from third-party site authors: escape every data value that reaches `innerHTML`, an attribute, a URL or a style, and check URL schemes.
- A data format change updates the schema, the check, the example and the tests in one pull request.

## Every change considers

- The two npm packages, `@landinhaus/buildguide` (`packages/core`, ESM, browser scripts plus `lib/buildguide-check.mjs`) and `@landinhaus/docusaurus-plugin-buildguide` (`packages/docusaurus`), and the docs site (`site/`).
- Both site editions on one origin: the latest release at the root and `main` under `/next/`, which share `localStorage` (CONTRIBUTING.md, Releases and Pages).
- Current browsers: the browser tests of `npm run test:browser`.

## Pointers

- [CONTRIBUTING.md](CONTRIBUTING.md): checks, pull requests, releases and Pages.
- [docs/agents/](docs/agents/): the bots ([bots.md](docs/agents/bots.md)), the issue tracker, the triage labels and the domain docs. Decisions: [docs/adr/](docs/adr/).
- Commit subjects and pull request titles follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) with the component as scope, as CONTRIBUTING.md says.
