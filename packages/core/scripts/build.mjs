// Builds lib/, the folder that ships, from scratch: the old lib/ and the build info go first, so no output of a renamed or
// deleted source ships. tsc -b emits the scripts and the check CLI with their declarations; the stylesheet and the unmodified
// third-party files (src/vendor/, and three.js from the three package) go next to them, since buildguide.js loads its siblings from its own URL.
import { execFileSync } from 'node:child_process';
import { cpSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { copyTree } from '../../../scripts/copy-tree.mjs';

const require = createRequire(import.meta.url);
for (const dir of ['lib', '.tsbuild']) rmSync(dir, { recursive: true, force: true });
const tsc = join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');
execFileSync(process.execPath, [tsc, '-b'], { stdio: 'inherit' });
cpSync('src/buildguide.css', 'lib/buildguide.css');
copyTree('src/vendor', 'lib/vendor');
// three.js as published: build/three.module.js imports ./three.core.js; `three` resolves to build/three.cjs
const three = dirname(dirname(require.resolve('three')));
for (const file of ['build/three.module.js', 'build/three.core.js', 'LICENSE']) cpSync(join(three, file), join('lib/vendor/three', basename(file)));
// the on-demand scripts add nothing to the global declarations: tsc writes them an empty declaration file
for (const file of readdirSync('lib')) if (file.endsWith('.d.ts') && statSync(`lib/${file}`).size === 0) rmSync(`lib/${file}`);
