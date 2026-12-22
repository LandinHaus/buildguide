// Packs both npm packages and checks each tarball with publint and Are The Types Wrong, and the imports of each built lib/
// against the dependencies its package.json declares; any error fails.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const out = 'dist/tarballs';
// tarball prefix -> attw arguments; core is ESM only, and its typed imports are the package itself and lib/buildguide-check.mjs, the same module
const PACKAGES = {
  'landinhaus-buildguide-': ['--profile', 'esm-only', '--entrypoints', '.', './lib/buildguide-check.mjs'],
  'landinhaus-docusaurus-plugin-buildguide-': [],
};
// shortcut: paths relative to the repo root and Unix .bin links, as pnpm run dist runs it; add .cmd shims when CI needs Windows
const run = (cmd, args) => {
  const { status, error } = spawnSync(cmd, args, { stdio: 'inherit' });
  if (error) console.error(`${cmd}: ${error.message}`);
  return status === 0;
};
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
if (!run('pnpm', ['--workspace-concurrency=1', '--filter', './packages/*', 'pack', '--pack-destination', resolve(out)]))
  process.exit(1);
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
  ok = run('node_modules/.bin/publint', ['run', '--pack', 'false', tgz]) && ok;
  // attw exits 0 on a tarball with no types at all, so core's declaration must be in it
  if (prefix === 'landinhaus-buildguide-') ok = run('tar', ['-tzf', tgz, 'package/lib/buildguide-check.d.mts']) && ok;
  ok = run('node_modules/.bin/attw', [tgz, ...attwArgs]) && ok;
}
// an import the workspace resolves but package.json does not declare would fail only where the package is installed
const IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire(?:\.resolve)?\(\s*)['"]((?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(?::[\w./-]+)?)(?:\/[\w./-]*)?['"]/g;
for (const dir of ['packages/core', 'packages/docusaurus']) {
  const { dependencies, peerDependencies } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const declared = new Set(Object.keys({ ...dependencies, ...peerDependencies }));
  // a module of the Docusaurus client, which @docusaurus/core aliases
  if (declared.has('@docusaurus/core')) declared.add('@docusaurus/useGlobalData');
  for (const file of readdirSync(join(dir, 'lib'), { recursive: true })) {
    if (!/\.[cm]?js$/.test(file) || file.startsWith('vendor')) continue;
    for (const [, name] of readFileSync(join(dir, 'lib', file), 'utf8').matchAll(IMPORT))
      if (!name.startsWith('node:') && !declared.has(name)) {
        console.error(`${dir}/lib/${file}: ${name} is not a dependency of the package`);
        ok = false;
      }
  }
}
process.exit(ok ? 0 : 1);
