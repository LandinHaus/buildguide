// Fails on an em dash or an emoji in tracked text files (vendored code is left out) and when a CI job's container image
// differs from the dev container's, or the dev container's pnpm from packageManager.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

const SKIP = /\/vendor\/|\.(png|jpg|wasm|ico|woff2?|stl)$|pnpm-lock\.yaml$/;
const BAD = /\u2014|\p{Emoji_Presentation}|\uFE0F/u;
// Paths git ignores (.gitignore and the local agent config), left out when there is no git to ask (a worktree opened in the dev container).
const IGNORED =
  /^(\.agents|\.claude|\.codex)\/|(^|\/)(\.git|node_modules|dist|test-results|playwright-report|coverage|\.playwright-mcp|\.venv|__pycache__|\.docusaurus)\/|(^|\/)(\.coverage|coverage\.xml)$|^site\/build\/|^packages\/docusaurus\/example\/build\/|^packages\/[^/]+\/(lib|\.tsbuild)\//;

function listFiles() {
  try {
    return execFileSync('/usr/bin/git', ['ls-files'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(
      '\n',
    );
  } catch {
    return readdirSync('.', { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => `${e.parentPath}/${e.name}`.replace(/^\.\//, ''))
      .filter((f) => !IGNORED.test(f));
  }
}

const files = listFiles().filter((f) => f && !SKIP.test(f));
let failed = false;
for (const file of files) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (BAD.test(line)) {
        console.error(`${file}:${i + 1}: em dash or emoji`);
        failed = true;
      }
    });
}
const ciImages = [...readFileSync('.github/workflows/ci.yml', 'utf8').matchAll(/^\s+container:\s*(\S+)/gm)].map(
  (m) => m[1],
);
const devImage = readFileSync('.devcontainer/Dockerfile', 'utf8').match(/^FROM\s+(\S+)/m)?.[1];
for (const ciImage of ciImages.length ? ciImages : ['(none)']) {
  if (ciImage === devImage) continue;
  console.error(
    `.github/workflows/ci.yml: container ${ciImage} differs from .devcontainer/Dockerfile: FROM ${devImage ?? '(none)'}`,
  );
  failed = true;
}
const pnpm = JSON.parse(readFileSync('package.json', 'utf8')).packageManager;
if (!readFileSync('.devcontainer/Dockerfile', 'utf8').includes(` ${pnpm}\n`)) {
  console.error(`.devcontainer/Dockerfile: does not install ${pnpm}, the packageManager of package.json`);
  failed = true;
}
process.exit(failed ? 1 : 0);
