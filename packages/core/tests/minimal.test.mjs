import { test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import Ajv from 'ajv/dist/2020.js';
import { check, schemaProblems } from '../lib/buildguide-check.mjs';

// the small examples of the docs (one component each): they must stay valid
const validate = new Ajv({ allErrors: true }).compile(
  JSON.parse(readFileSync(new URL('../schema/buildguide.schema.json', import.meta.url))),
);
const folder = new URL('../example/minimal/', import.meta.url);
const names = readdirSync(folder).filter((f) => f.endsWith('.json'));

for (const name of names) {
  test(`minimal/${name} matches the schema and the check`, () => {
    const data = JSON.parse(readFileSync(new URL(name, folder)));
    assert.equal(validate(data), true, JSON.stringify(validate.errors));
    assert.deepEqual(schemaProblems(data), []);
    assert.deepEqual(check(data), []);
    // the docs point to the files of the full example, one folder up
    const { models = {}, downloads = [] } = data.assembly ?? {},
      files = [...Object.values(models), ...downloads.map((d) => d.file)];
    assert.deepEqual(
      files.filter((file) => !existsSync(new URL(`../${file}`, folder))),
      [],
    );
  });
}
