import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DE as de } from './german-strings.mjs';

// the {name} placeholders the components fill in, by key (buildguide*.ts); every other key gets none
const VARS = {
  checked: ['n', 'm'],
  allChecked: ['what'],
  whatChecked: ['what'],
  filter: ['filter'],
  components: ['n', 'm'],
  enlarge: ['name'],
  usesParts: ['parts'],
  stepsOf: ['title'],
  allOf: ['title', 'lower'],
  connection: ['no'],
  boardLabel: ['name'],
  connectionLabel: ['no', 'a', 'b'],
  ringAt: ['a'],
  unknown: ['name'],
  stepOf: ['n', 'm'],
  exportSome: ['n', 'm'],
  fasteners: ['list'],
  viewerLabel: ['n', 'title'],
};

test('the German texts use only the placeholders the components fill in', () => {
  for (const [key, text] of Object.entries(de)) {
    const used = [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    assert.deepEqual(
      used.filter((name) => !(VARS[key] ?? []).includes(name)),
      [],
      key,
    );
  }
});
