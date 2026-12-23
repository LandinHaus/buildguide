import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { check, vendorFiles } from '../lib/buildguide-check.mjs';

// each fixture is a guide and the problem lines it must give
const fixtures = new URL('./fixtures/', import.meta.url);
for (const name of readdirSync(fixtures).filter((f) => f.endsWith('.json'))) {
  test(`fixture ${name}`, () => {
    const { guide, problems } = JSON.parse(readFileSync(new URL(name, fixtures)));
    assert.deepEqual(check(guide), problems);
  });
}

test('the example guide has no problems', () => {
  const data = JSON.parse(readFileSync(new URL('../example/guide.json', import.meta.url)));
  assert.deepEqual(check(data), []);
});

test('command line: exit 1 and one line per problem, exit 0 when clean', () => {
  const cli = new URL('../lib/buildguide-check.mjs', import.meta.url).pathname;
  const example = new URL('../example/guide.json', import.meta.url).pathname;
  assert.equal(execFileSync('node', [cli, example], { encoding: 'utf8' }), '');
  const bad = new URL('./bad-guide.json', import.meta.url).pathname;
  let failed;
  try {
    execFileSync('node', [cli, bad], { encoding: 'utf8', stdio: 'pipe' });
  } catch (e) {
    failed = e;
  }
  assert.equal(failed.status, 1);
  assert.equal(failed.stderr, 'bad-guide.json: storage: missing\n');
});

test('command line: runs through a symlink, exit 2 without files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bg-')),
    link = join(dir, 'check.mjs');
  symlinkSync(new URL('../lib/buildguide-check.mjs', import.meta.url).pathname, link);
  let failed;
  try {
    execFileSync('node', [link, new URL('./bad-guide.json', import.meta.url).pathname], { stdio: 'pipe' });
  } catch (e) {
    failed = e;
  }
  assert.equal(failed?.status, 1);
  failed = null;
  try {
    execFileSync('node', [link], { stdio: 'pipe' });
  } catch (e) {
    failed = e;
  }
  assert.equal(failed?.status, 2);
  failed = null;
  try {
    execFileSync('node', [link, '--help'], { stdio: 'pipe' });
  } catch (e) {
    failed = e;
  }
  assert.equal(failed?.status, 2);
});

test('command line: the schema before the rules, --json prints the problems of each file', () => {
  const cli = new URL('../lib/buildguide-check.mjs', import.meta.url).pathname;
  const example = new URL('../example/guide.json', import.meta.url).pathname;
  const dir = mkdtempSync(join(tmpdir(), 'bg-')),
    unknown = join(dir, 'unknown.json'),
    broken = join(dir, 'broken.json'),
    clash = join(dir, 'clash.json'),
    list = join(dir, 'list.json');
  const guide = JSON.parse(readFileSync(example));
  writeFileSync(unknown, JSON.stringify({ ...guide, colour: 'red' }));
  writeFileSync(broken, '{');
  writeFileSync(list, '[]');
  // a rule problem: shown only when the data matches the schema
  writeFileSync(clash, JSON.stringify({ ...guide, boards: { ...guide.boards, assembly: guide.boards.tubing } }));
  let failed;
  try {
    execFileSync('node', [cli, '--json', example, unknown, broken, clash, list], { encoding: 'utf8', stdio: 'pipe' });
  } catch (e) {
    failed = e;
  }
  assert.equal(failed.status, 1);
  const results = JSON.parse(failed.stdout);
  assert.deepEqual(
    results.map((r) => r.file),
    [example, unknown, broken, clash, list],
  );
  assert.deepEqual(results[0].problems, []);
  assert.deepEqual(results[1].problems, ['colour: unknown key']);
  assert.equal(results[2].problems.length, 1);
  assert.ok(results[3].problems.includes('boards: key assembly is reserved for the assembly'), results[3].problems);
  assert.deepEqual(results[4].problems, ['guide: needs object']);
  assert.equal(failed.stderr, '');
  assert.equal(
    execFileSync('node', [cli, example, '--json'], { encoding: 'utf8' }),
    `${JSON.stringify([{ file: example, problems: [] }], null, 2)}\n`,
  );
});

// a guide whose models, downloads and images are partly on disk
const guideOnDisk = () => {
  const dir = mkdtempSync(join(tmpdir(), 'bg-')),
    file = join(dir, 'guide.json');
  mkdirSync(join(dir, 'models'));
  mkdirSync(join(dir, 'img'));
  mkdirSync(join(dir, 'models', 'folder.stl'));
  for (const name of ['models/here.stl', 'models/two words.stl', 'img/here.png']) writeFileSync(join(dir, name), '');
  const step = { id: 's', title: 'S' },
    part = (id, model) => ({ id, title: id, model, step: 's' });
  // an encoded slash and a name too long for the file system are no file either, and stop nothing
  const models = {
    here: 'models/here.stl',
    encoded: 'models/two%20words.stl',
    gone: 'models/gone.stl',
    folder: 'models/folder.stl',
    slash: 'models%2Fhere.stl',
    long: `${'a'.repeat(300)}.stl`,
  };
  writeFileSync(
    file,
    JSON.stringify({
      formatVersion: 1,
      storage: 'assets-test',
      bom: {
        items: [
          { id: 'a', group: 'G', part: 'A', qty: 1, image: 'here.png' },
          { id: 'b', group: 'G', part: 'B', qty: 1, image: 'gone.png' },
          { id: 'c', group: 'G', part: 'C', qty: 1, image: 'https://example.com/c.png' },
        ],
      },
      assembly: {
        models,
        parts: Object.keys(models).map((key) => part(key, key)),
        steps: [step],
        downloads: [
          { title: 'Here', file: 'models/here.stl' },
          { title: 'Gone', file: 'cad/gone.step' },
        ],
      },
    }),
  );
  return { dir, file, long: models.long };
};
test('command line: the files the guide names are on disk, BOM images with --assets', () => {
  const cli = new URL('../lib/buildguide-check.mjs', import.meta.url).pathname;
  const { dir, file, long } = guideOnDisk();
  const run = (...args) => {
    try {
      execFileSync('node', [cli, ...args], { encoding: 'utf8', stdio: 'pipe' });
      return { status: 0, stderr: '' };
    } catch (e) {
      return e;
    }
  };
  const disk = [
    'assembly: model gone file models/gone.stl not found',
    'assembly: model folder file models/folder.stl not found',
    'assembly: model slash file models%2Fhere.stl not found',
    `assembly: model long file ${long} not found`,
    'assembly: download 2 file cad/gone.step not found',
  ];
  const without = run(file);
  assert.equal(without.status, 1);
  assert.equal(without.stderr, disk.map((line) => `guide.json: ${line}\n`).join(''));
  const assets = run('--assets', join(dir, 'img'), file);
  assert.equal(assets.status, 1);
  assert.equal(
    assets.stderr,
    [...disk, 'bom.b: image gone.png not found'].map((line) => `guide.json: ${line}\n`).join(''),
  );
  assert.equal(run(file, '--assets').status, 2);
  assert.equal(run('--assets', '--json', file).status, 2);
});

test('vendorFiles resolves every pinned third-party browser asset and license from node_modules', () => {
  const files = vendorFiles();
  assert.deepEqual(
    files.map((v) => v.path),
    [
      'vendor/joint/joint.min.js',
      'vendor/joint/LICENSE',
      'vendor/libavoid/index.js',
      'vendor/libavoid/libavoid.wasm',
      'vendor/libavoid/LICENSE',
      'vendor/three/three.module.js',
      'vendor/three/three.core.js',
      'vendor/three/LICENSE',
    ],
  );
  for (const { file } of files) assert.ok(statSync(file).isFile(), file);
});
