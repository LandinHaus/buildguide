// Packs both npm packages and checks each tarball with publint and Are The Types Wrong; any error fails. pnpm run dist runs
// it and puts both tools on the PATH. knip checks the imports against the declared dependencies (knip.js).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const out = 'dist/tarballs';
// tarball prefix -> attw arguments; core is ESM only, and its typed imports are the package itself and lib/buildguide-check.mjs, the same module
const PACKAGES = {
  'landinhaus-buildguide-': ['--profile', 'esm-only', '--entrypoints', '.', './lib/buildguide-check.mjs'],
  'landinhaus-docusaurus-plugin-buildguide-': [],
};
// shortcut: paths relative to the repo root and commands without the .cmd of Windows; add it when CI needs Windows
const SHOW = { stdio: 'inherit' };
const passed = ({ status, error }) => {
  if (error) console.error(error.message);
  return status === 0;
};
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const pack = ['--workspace-concurrency=1', '--filter', './packages/*', 'pack', '--pack-destination', resolve(out)];
if (!passed(spawnSync('pnpm', pack, SHOW))) process.exit(1);
const files = readdirSync(out);
let ok = true;
for (const [prefix, attwArgs] of Object.entries(PACKAGES)) {
  const found = files.filter((f) => f.startsWith(prefix) && f.endsWith('.tgz'));
  if (found.length !== 1) {
    console.error(`expected one ${prefix}*.tgz in ${out}, found ${found.length}`);
    ok = false;
    continue;
  }
  const tgz = join(out, found[0]);
  // publint exits non-zero on errors only; its warnings pass
  ok = passed(spawnSync('publint', ['run', '--pack', 'false', tgz], SHOW)) && ok;
  // attw exits 0 on a tarball with no types at all, so core's declaration must be in it
  if (prefix === 'landinhaus-buildguide-')
    ok = passed(spawnSync('tar', ['-tzf', tgz, 'package/lib/buildguide-check.d.mts'], SHOW)) && ok;
  ok = passed(spawnSync('attw', [tgz, ...attwArgs], SHOW)) && ok;
}
process.exit(ok ? 0 : 1);
