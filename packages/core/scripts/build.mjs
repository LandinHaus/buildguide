// Builds lib/, the folder that ships, from scratch: the old lib/ and the build info go first, so no output of a renamed or
// deleted source ships. tsc -b emits the scripts and the check CLI with their declarations; the stylesheet goes next to them.
// Third-party browser libraries (@joint/core, libavoid-js, three) stay in node_modules and are resolved from there by vendorFiles().
import { execFileSync } from 'node:child_process';
import { copyFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
for (const dir of ['lib', '.tsbuild']) rmSync(dir, { recursive: true, force: true });
const tsc = join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');
execFileSync(process.execPath, [tsc, '-b'], { stdio: 'inherit' });
copyFileSync('src/buildguide.css', 'lib/buildguide.css');
// the on-demand scripts add nothing to the global declarations: tsc writes them an empty declaration file
for (const file of readdirSync('lib'))
  if (file.endsWith('.d.ts') && statSync(`lib/${file}`).size === 0) rmSync(`lib/${file}`);
