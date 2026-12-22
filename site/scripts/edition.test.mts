import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'vitest';
import { editionGuides } from './edition.mts';

const site = () => {
  const dir = mkdtempSync(join(tmpdir(), 'edition-'));
  writeFileSync(join(dir, 'guide.json'), JSON.stringify({ storage: 'demo', bom: { items: [] } }));
  writeFileSync(join(dir, 'second.json'), JSON.stringify({ storage: 'second-demo' }));
  return { dir, files: { data: 'guide.json', second: 'second.json' } };
};

test('the next edition suffixes every storage key and keeps the rest of the data', () => {
  const { dir, files } = site();
  const out = editionGuides(files, dir, 'next');
  assert.deepEqual(JSON.parse(readFileSync(out.data, 'utf8')), { storage: 'demo-next', bom: { items: [] } });
  assert.equal(JSON.parse(readFileSync(out.second, 'utf8')).storage, 'second-demo-next');
  // the site's own files stay as they are
  assert.equal(JSON.parse(readFileSync(join(dir, 'guide.json'), 'utf8')).storage, 'demo');
});

test('the next edition copies each guide its own assembly models, at their relative paths', () => {
  const dir = mkdtempSync(join(tmpdir(), 'edition-'));
  for (const name of ['a', 'b']) {
    mkdirSync(join(dir, name, 'models'), { recursive: true });
    writeFileSync(join(dir, name, 'models', 'm.stl'), `solid ${name}`);
    writeFileSync(
      join(dir, name, 'guide.json'),
      JSON.stringify({ storage: name, assembly: { models: { m: 'models/m.stl' } } }),
    );
  }
  const out = editionGuides({ a: 'a/guide.json', b: 'b/guide.json' }, dir, 'next');
  assert.equal(readFileSync(join(dirname(out.a), 'models', 'm.stl'), 'utf8'), 'solid a');
  assert.equal(readFileSync(join(dirname(out.b), 'models', 'm.stl'), 'utf8'), 'solid b');
});

test('the next edition copies no model from outside the guide folder', () => {
  const dir = mkdtempSync(join(tmpdir(), 'edition-'));
  mkdirSync(join(dir, 'g'));
  writeFileSync(join(dir, 'x.stl'), 'solid x');
  writeFileSync(join(dir, '..foo.stl'), 'solid foo');
  writeFileSync(join(dir, 'g', '..foo.stl'), 'solid dots');
  writeFileSync(
    join(dir, 'g', 'guide.json'),
    JSON.stringify({
      storage: 'g',
      assembly: { models: { x: '../x.stl', abs: join(dir, 'x.stl'), n: 1, foo: '../..foo.stl', dots: '..foo.stl' } },
    }),
  );
  const out = editionGuides({ g: 'g/guide.json' }, dir, 'next');
  assert.equal(existsSync(join(dirname(out.g), '..', 'x.stl')), false);
  // a name that starts with two dots is no parent segment
  assert.deepEqual(new Set(readdirSync(dirname(out.g))), new Set([basename(out.g), '..foo.stl']));
});

test('any other edition builds from the given files', () => {
  const { dir, files } = site();
  for (const edition of [undefined, 'stable', '']) assert.equal(editionGuides(files, dir, edition), files);
});
