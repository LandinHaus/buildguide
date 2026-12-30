import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv/dist/2020.js';
import { STRING_KEYS, check, schema, schemaProblems } from '../lib/buildguide-check.mjs';
import { DE } from './german-strings.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const ajv = new Ajv({ allErrors: true }).compile(read('../schema/buildguide.schema.json'));
// every case below also asserts that schemaProblems(), the check's own validator, agrees with ajv on the schema file
const validate = (data) => {
  const valid = ajv(data),
    problems = schemaProblems(data);
  assert.equal(problems.length === 0, valid, JSON.stringify(problems));
  validate.errors = ajv.errors;
  return valid;
};

test("the schema file is the golden copy of the module's schema (pnpm run schema writes it)", () => {
  assert.equal(
    readFileSync(new URL('../schema/buildguide.schema.json', import.meta.url), 'utf8'),
    `${JSON.stringify(schema, null, 2)}\n`,
  );
});

test('schemaProblems names each problem by its path, one line each', () => {
  const guide = read('../example/guide.json');
  guide.storage = '';
  guide.bom.items[0].qty = 1.5;
  guide.bom.items[0].quantity = 1;
  delete guide.boards.tubing.title;
  guide.boards.wiring.size = [1];
  guide.boards.wiring.legend = [1];
  guide.boards.wiring.strings = { Color: 'Farbe', cable: 2 };
  guide.boards.wiring.steps[0].note = { level: 'danger', text: 'x' };
  guide.assembly.models.x = '../plate.stl';
  guide.assembly.parts[0].color = 'red';
  guide.assembly.views = [{ title: 'v', azimuth: 0, elevation: 100, zoom: 0 }];
  guide.assembly.section = 'w';
  guide.assembly.downloads[0].file = '../cad/housing.step';
  assert.deepEqual(schemaProblems(guide), [
    'storage: empty',
    'bom.items.0.qty: needs integer or string',
    'bom.items.0.quantity: unknown key',
    'boards.wiring.size: 1 items, needs at least 2',
    'boards.wiring.legend.0: matches not exactly one of its forms',
    'boards.wiring.steps.0.note.level: "danger" is not "note" or "caution" or "warning"',
    'boards.wiring.strings.Color: unknown key',
    'boards.wiring.strings.cable: needs string',
    'boards.tubing.title: missing',
    'assembly.models.x: is not a relative .stl path below the data folder',
    'assembly.parts.0.color: is not a color written #rrggbb',
    'assembly.views.0.elevation: 100, needs at most 90',
    'assembly.views.0.zoom: 0, needs more than 0',
    'assembly.section: "w" is not "x" or "y" or "z"',
    'assembly.downloads.0.file: is not a relative file path below the data folder',
  ]);
  assert.deepEqual(schemaProblems([]), ['guide: needs object']);
  // data built in code: ajv and schemaProblems refuse NaN and Infinity as numbers
  const view = read('../example/guide.json');
  for (const zoom of [Number.NaN, Number.POSITIVE_INFINITY]) {
    view.assembly.views = [{ title: 'v', azimuth: 0, elevation: 0, zoom }];
    assert.equal(validate(view), false, String(zoom));
  }
});

test('the example guide matches the schema', () => {
  assert.equal(validate(read('../example/guide.json')), true, JSON.stringify(validate.errors));
});

test('the schema rejects a board without title and a misspelt key', () => {
  const guide = read('../example/guide.json');
  delete guide.boards.tubing.title;
  guide.bom.items[0].quantity = 1;
  assert.equal(validate(guide), false);
  assert.deepEqual(
    validate.errors.map((e) => e.instancePath).sort((x, y) => x.localeCompare(y)),
    ['/boards/tubing', '/bom/items/0'],
  );
});

test('the schema accepts a step note and rejects one that is not text', () => {
  const guide = read('../example/guide.json');
  guide.boards.wiring.steps[0].note = 'Unplug the supply';
  assert.equal(validate(guide), true);
  guide.boards.wiring.steps[0].note = 1;
  assert.equal(validate(guide), false);
  assert.deepEqual(
    validate.errors.map((e) => e.instancePath),
    ['/boards/wiring/steps/0/note'],
  );
});

test('the schema accepts a leveled note and rejects an unknown level, a missing text and a stray key', () => {
  const guide = read('../example/guide.json');
  const step = guide.boards.wiring.steps[0];
  assert.deepEqual(Object.keys(step.note), ['level', 'text']);
  assert.equal(validate(guide), true);
  for (const [note, path] of [
    [{ level: 'danger', text: 'x' }, '/note/level'],
    [{ level: 'note' }, '/note'],
    [{ level: 'note', text: 'x', icon: 1 }, '/note'],
  ]) {
    step.note = note;
    assert.equal(validate(guide), false);
    assert.deepEqual(
      validate.errors.map((e) => e.instancePath),
      ['/boards/wiring/steps/0' + path],
    );
  }
});

test('the schema accepts the steps and rejects a step without title, a stray key and a note that is not text', () => {
  const guide = read('../example/guide.json');
  assert.equal(validate(guide), true);
  const [first] = guide.steps.items;
  for (const [change, path] of [
    [
      (s) => {
        delete s.title;
      },
      '',
    ],
    [
      (s) => {
        s.image = 'x.png';
      },
      '',
    ],
    [
      (s) => {
        s.note = 1;
      },
      '/note',
    ],
    [
      (s) => {
        s.note = { level: 'danger', text: 'x' };
      },
      '/note/level',
    ],
    [
      (s) => {
        s.parts = 'psu';
      },
      '/parts',
    ],
  ]) {
    const copy = structuredClone(guide),
      step = copy.steps.items[0];
    change(step);
    assert.equal(validate(copy), false);
    assert.deepEqual(
      validate.errors.map((e) => e.instancePath),
      ['/steps/items/0' + path],
    );
  }
  assert.deepEqual(
    Object.keys(first).sort((x, y) => x.localeCompare(y)),
    ['id', 'parts', 'text', 'title'],
  );
});

test('the schema knows the keys of the string table, accepts strings in the guide and in a board, rejects an unknown key and a value that is not text', () => {
  const schema = read('../schema/buildguide.schema.json'),
    guide = read('../example/guide.json');
  assert.deepEqual(schema.$defs.strings.propertyNames.enum, [...STRING_KEYS]);
  guide.strings = { ...DE };
  guide.boards.tubing.strings = { cable: 'Schlauch' };
  assert.equal(validate(guide), true, JSON.stringify(validate.errors));
  for (const [change, path] of [
    [
      (g) => {
        g.strings.Color = 'Farbe';
      },
      '/strings',
    ],
    [
      (g) => {
        g.boards.tubing.strings.cable = 1;
      },
      '/boards/tubing/strings/cable',
    ],
  ]) {
    const copy = structuredClone(guide);
    change(copy);
    assert.equal(validate(copy), false);
    assert.deepEqual([...new Set(validate.errors.map((e) => e.instancePath))], [path]);
  }
});

test('the schema keeps an assembly model below the data folder, also against a percent-encoded .. segment and characters URL strips', () => {
  const guide = read('../example/guide.json');
  for (const path of [
    'models/plate.stl',
    './plate.stl',
    'models/%2e/plate.STL',
    'models/plate.v2.stl',
    'models/top plate.stl',
  ]) {
    guide.assembly.models.x = path;
    assert.equal(validate(guide), true, path);
  }
  for (const path of [
    '../plate.stl',
    'models/../../plate.stl',
    'models/%2e%2e/plate.stl',
    '%2E./plate.stl',
    'models/.%2E/plate.stl',
    'models/..plate.stl',
    '/plate.stl',
    'https://example.org/plate.stl',
    'plate.obj',
    ' ../plate.stl',
    '\n../plate.stl',
    '\u0001../plate.stl',
    'models/.\t./plate.stl',
    'models/.\r./plate.stl',
    'models/.\n./plate.stl',
  ]) {
    guide.assembly.models.x = path;
    assert.equal(validate(guide), false, path);
    assert.deepEqual(
      validate.errors.map((e) => e.instancePath),
      ['/assembly/models/x'],
      path,
    );
  }
});

test('the schema keeps an assembly download below the data folder and wants an extension', () => {
  const guide = read('../example/guide.json'),
    [first] = guide.assembly.downloads;
  for (const file of ['cad/housing.step', 'housing.3MF', 'cad/top plate.stp']) {
    first.file = file;
    assert.equal(validate(guide), true, file);
  }
  for (const file of [
    '../housing.step',
    'cad/%2e%2e/housing.step',
    '/housing.step',
    'https://example.org/housing.step',
    'cad/housing',
    ' ../housing.step',
    'cad/.\t./housing.step',
  ]) {
    first.file = file;
    assert.equal(validate(guide), false, file);
    assert.deepEqual(
      validate.errors.map((e) => e.instancePath),
      ['/assembly/downloads/0/file'],
      file,
    );
  }
});

test('the schema and the check refuse a model or download path with a dot folder or a dot file', () => {
  const guide = read('../example/guide.json'),
    { models, downloads } = guide.assembly;
  for (const [path, valid] of [
    ['./cad/plate.stl', true],
    ['cad/./plate.v2.stl', true],
    ['.cad/plate.stl', false],
    ['cad/.old/plate.stl', false],
    ['cad/%2Eold/plate.stl', false],
    ['./.plate.stl', false],
  ]) {
    models.x = downloads[0].file = path;
    assert.equal(validate(guide), valid, path);
    assert.deepEqual(
      check(guide),
      valid
        ? []
        : ['assembly: model x is not a relative .stl path', 'assembly: download 1 is not a relative file path'],
      path,
    );
  }
});

test('the schema takes a placement with the bottom row 0 0 0 1 and rejects another row or a value that is not a number', () => {
  const guide = read('../example/guide.json'),
    part = guide.assembly.parts[1];
  part.matrix = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1.0004];
  assert.equal(validate(guide), true, JSON.stringify(validate.errors));
  for (const [i, value] of [
    [3, 0.1],
    [11, -0.01],
    [15, 2],
    [0, '1'],
  ]) {
    const copy = structuredClone(guide);
    copy.assembly.parts[1].matrix[i] = value;
    assert.equal(validate(copy), false, `${i}: ${value}`);
    assert.deepEqual([...new Set(validate.errors.map((e) => e.instancePath))], [`/assembly/parts/1/matrix/${i}`]);
  }
});
