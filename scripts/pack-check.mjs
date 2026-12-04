// Packs both npm packages and checks each tarball with publint and Are The Types Wrong; any error fails.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

const out = 'dist/tarballs';
// tarball prefix -> attw arguments; core is ESM only and lib/buildguide-check.mjs is its only typed import
const PACKAGES = {
  'landinhaus-buildguide-': ['--profile', 'esm-only', '--entrypoints', './lib/buildguide-check.mjs'],
  'landinhaus-docusaurus-plugin-buildguide-': [],
};
// shortcut: paths relative to the repo root and Unix .bin links, as npm run dist runs it; add .cmd shims when CI needs Windows
const run = (cmd, args) => {
  const { status, error } = spawnSync(cmd, args, { stdio: 'inherit' });
  if (error) console.error(`${cmd}: ${error.message}`);
  return status === 0;
};
// npm runs from the folder of this node binary, as in scripts/audit.mjs
const npm = join(dirname(process.execPath), 'npm');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
if (!run(process.execPath, [npm, 'pack', '-w', 'packages/core', '-w', 'packages/docusaurus', '--pack-destination', out])) process.exit(1);
const files = readdirSync(out);
let ok = true;
for (const [prefix, attwArgs] of Object.entries(PACKAGES)) {
  const found = files.filter((f) => f.startsWith(prefix) && f.endsWith('.tgz'));
  if (found.length !== 1) { console.error(`expected one ${prefix}*.tgz in ${out}, found ${found.length}`); ok = false; continue; }
  const tgz = join(out, found[0]);
  // publint exits non-zero on errors only; its known warnings on the ESM files under the plugin's core/vendor/ pass
  ok = run('node_modules/.bin/publint', ['run', '--pack', 'false', tgz]) && ok;
  // attw exits 0 on a tarball with no types at all, so core's declaration must be in it
  if (prefix === 'landinhaus-buildguide-') ok = run('tar', ['-tzf', tgz, 'package/lib/buildguide-check.d.mts']) && ok;
  ok = run('node_modules/.bin/attw', [tgz, ...attwArgs]) && ok;
}
process.exit(ok ? 0 : 1);
