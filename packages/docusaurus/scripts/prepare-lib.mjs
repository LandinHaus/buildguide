// Before tsc -b (pnpm run compile): the old lib/ and build info go, so nothing stale ships. Then the files tsc does not emit:
// the plugin's stylesheet into lib/ and a package.json that makes Node read the theme component in lib/theme/ as the ES module
// it is (the package itself is CommonJS). That package.json is written here, so that src/theme/ holds no second manifest.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

for (const dir of ['lib', '.tsbuild']) rmSync(dir, { recursive: true, force: true });
cpSync('src/buildguide-docusaurus.css', 'lib/buildguide-docusaurus.css');
mkdirSync('lib/theme');
writeFileSync('lib/theme/package.json', '{ "type": "module" }\n');
