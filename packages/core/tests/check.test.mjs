import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { check } from '../lib/buildguide-check.mjs';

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
  try { execFileSync('node', [cli, bad], { encoding: 'utf8', stdio: 'pipe' }); } catch (e) { failed = e; }
  assert.equal(failed.status, 1);
  assert.equal(failed.stderr, 'bad-guide.json: storage: missing\n');
});

test('command line: runs through a symlink, exit 2 without files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bg-')), link = join(dir, 'check.mjs');
  symlinkSync(new URL('../lib/buildguide-check.mjs', import.meta.url).pathname, link);
  let failed;
  try { execFileSync('node', [link, new URL('./bad-guide.json', import.meta.url).pathname], { stdio: 'pipe' }); } catch (e) { failed = e; }
  assert.equal(failed?.status, 1);
  failed = null;
  try { execFileSync('node', [link], { stdio: 'pipe' }); } catch (e) { failed = e; }
  assert.equal(failed?.status, 2);
  failed = null;
  try { execFileSync('node', [link, '--help'], { stdio: 'pipe' }); } catch (e) { failed = e; }
  assert.equal(failed?.status, 2);
});

test('command line: the schema before the rules, --json prints the problems of each file', () => {
  const cli = new URL('../lib/buildguide-check.mjs', import.meta.url).pathname;
  const example = new URL('../example/guide.json', import.meta.url).pathname;
  const dir = mkdtempSync(join(tmpdir(), 'bg-')), unknown = join(dir, 'unknown.json'), broken = join(dir, 'broken.json'), clash = join(dir, 'clash.json'), list = join(dir, 'list.json');
  const guide = JSON.parse(readFileSync(example));
  writeFileSync(unknown, JSON.stringify({ ...guide, colour: 'red' }));
  writeFileSync(broken, '{');
  writeFileSync(list, '[]');
  // a rule problem: shown only when the data matches the schema
  writeFileSync(clash, JSON.stringify({ ...guide, boards: { ...guide.boards, assembly: guide.boards.tubing } }));
  let failed;
  try { execFileSync('node', [cli, '--json', example, unknown, broken, clash, list], { encoding: 'utf8', stdio: 'pipe' }); } catch (e) { failed = e; }
  assert.equal(failed.status, 1);
  const results = JSON.parse(failed.stdout);
  assert.deepEqual(results.map((r) => r.file), [example, unknown, broken, clash, list]);
  assert.deepEqual(results[0].problems, []);
  assert.deepEqual(results[1].problems, ['colour: unknown key']);
  assert.equal(results[2].problems.length, 1);
  assert.ok(results[3].problems.includes('boards: key assembly is reserved for the assembly'), results[3].problems);
  assert.deepEqual(results[4].problems, ['guide: needs object']);
  assert.equal(failed.stderr, '');
  assert.equal(execFileSync('node', [cli, example, '--json'], { encoding: 'utf8' }), `${JSON.stringify([{ file: example, problems: [] }], null, 2)}\n`);
});
