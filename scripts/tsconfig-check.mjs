// Fails when a tsconfig, after extends, lacks the strict standard: every *tsconfig*.json and every config one references.
import { execFileSync } from 'node:child_process';
import { globSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const ON = ['strict', 'noUncheckedIndexedAccess', 'noImplicitOverride', 'noFallthroughCasesInSwitch'];
// the strict family: unset follows `strict`, false turns it off again
const NOT_OFF = [
  'alwaysStrict',
  'noImplicitAny',
  'noImplicitThis',
  'strictBindCallApply',
  'strictBuiltinIteratorReturn',
  'strictFunctionTypes',
  'strictNullChecks',
  'strictPropertyInitialization',
  'useUnknownInCatchVariables',
];
const tsc = join(dirname(createRequire(import.meta.url).resolve('typescript/package.json')), 'bin', 'tsc');

const configs = new Set(
  globSync(['**/*tsconfig*.json', '.{devcontainer,github}/**/*tsconfig*.json'], { exclude: ['**/node_modules/**'] }),
);
let failed = false;
// a Set also visits what the loop adds
for (const config of configs) {
  const {
    compilerOptions = {},
    files = [],
    include,
    references = [],
  } = JSON.parse(execFileSync(process.execPath, [tsc, '--showConfig', '-p', config], { encoding: 'utf8' }));
  for (const { path } of references) {
    const target = join(dirname(config), path);
    const stat = statSync(target, { throwIfNoEntry: false });
    if (stat) configs.add(stat.isDirectory() ? join(target, 'tsconfig.json') : target);
    else {
      console.error(`${config}: missing reference: ${path}`);
      failed = true;
    }
  }
  // a solution file compiles nothing itself
  if (!files.length && !include && references.length) continue;
  const bad = [
    ...ON.filter((f) => compilerOptions[f] !== true),
    ...NOT_OFF.filter((f) => compilerOptions[f] === false),
  ];
  if (bad.length) {
    console.error(`${config}: not strict enough: ${bad.join(', ')}`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
