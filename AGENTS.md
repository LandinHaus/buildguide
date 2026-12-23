# AGENTS.md

Follow the [LandinHaus handbook](https://github.com/LandinHaus/handbook/blob/main/docs/README.md). This file holds only what differs here or what the code does not show.

## Commands

- `pnpm install`, then `pnpm run lint` for every static check.
- One unit test file: `pnpm --filter @landinhaus/buildguide run build`, then `pnpm --filter @landinhaus/buildguide exec vitest run check`.
- One browser test file: the same build, then `pnpm --filter @landinhaus/buildguide exec playwright test strings.spec.mjs`. It serves on port 8080.
- The full suites (`pnpm test`, `pnpm run test:browser`) belong to CI. [CONTRIBUTING.md](CONTRIBUTING.md#checks) lists every command.

## Before you push

- Run `pnpm run lint` and the test files your change touches.
- Pull request CI runs neither the browser tests nor the oldest Node.js line; the merge queue does. Run the browser test file of what you changed yourself.
- Never use `--no-verify`. Wait with `gh pr checks --watch --interval 30`.
- `docs` commits appear in the changelog and so propose a release. Use `chore`, `ci` or `test` when nothing shipped changes.

## Code

- `packages/core`: the browser library, the data format and its check CLI. No framework and no bundler.
- `packages/docusaurus`: the Docusaurus plugin around core.
- `site`: the docs site. It also builds the `/next/` edition.

Departures from the handbook:

- Own format builders in place of zod, because core's check runs from a release archive with plain Node.js ([record 0006](docs/adr/0006-format-defined-in-the-check-module.md)).
- Classic browser scripts in place of ES modules, because guides also open from `file:` ([record 0003](docs/adr/0003-typescript-source-emitted-as-classic-scripts.md)).
- An own string table in place of Lingui: `buildguide.ts` holds English, `buildguide-de.ts` German.
- The published packages support Node.js 22, not only the newest LTS line.

Traps:

- `lib/` is build output, and the tests read it. Without a build they test the old code.
- An `import` or `export` in a browser source of core turns the script into a module and breaks it. Use `import()` types. `buildguide-check.mts` is the one module.
- A format change starts in `buildguide-check.mts`; `pnpm --filter @landinhaus/buildguide run schema` writes the schema file.
- Ids, numbers and ends in guide data build the keys of saved ticks. A change to how the keys are built loses users' progress ([record 0005](docs/adr/0005-format-version.md)).
- Guide data comes from third parties. Escape every value that reaches HTML, an attribute, a URL or a style.

## Tests

The [test policy](https://github.com/LandinHaus/handbook/blob/main/docs/testing.md) holds. Here also:

- `size.test.mjs` limits the gzip size of core's own files. Raise a budget only on purpose.
- Each case of `schema.test.mjs` compares the own checker with ajv. Keep both sides.
- Most fixed waits in `guide.spec.mjs` prove that nothing happens. Do not replace them with a wait for a state.

## Pointers

- [Contributing](CONTRIBUTING.md): checks, merge queue, releases and Pages.
- [Decision records](docs/adr/).
