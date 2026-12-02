// Before tsc -b (npm run compile, after core's build): the old core/, lib/ and build info go, so nothing stale ships. Then the files
// tsc does not emit: core's lib/ (scripts, stylesheet, third-party files, declarations) and the schema into core/ (git-ignored),
// the folder the plugin serves and packs (#7), the plugin's stylesheet into lib/ and a package.json that makes Node read the
// theme component in lib/theme/ as the ES module it is (the package itself is CommonJS). That package.json is written here, not
// kept in src/theme/, where Biome would take it for the theme's dependency manifest.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { copyTree } from '../../../scripts/copy-tree.mjs';

for (const dir of ['core', 'lib', '.tsbuild']) rmSync(dir, { recursive: true, force: true });
copyTree('../core/lib', 'core');
cpSync('../core/schema/buildguide.schema.json', 'core/buildguide.schema.json');
cpSync('src/buildguide-docusaurus.css', 'lib/buildguide-docusaurus.css');
mkdirSync('lib/theme');
writeFileSync('lib/theme/package.json', '{ "type": "module" }\n');
