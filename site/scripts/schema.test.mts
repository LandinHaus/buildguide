import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import site from '../site.json' with { type: 'json' };
import { SCHEMA } from './markdown.mts';
import { serveSchema } from './schema.mts';

test('the built site serves the schema of its format version at the path its $id names', () => {
  const schema = JSON.parse(readFileSync(SCHEMA, 'utf8'));
  const out = mkdtempSync(join(tmpdir(), 'schema-'));
  const served = serveSchema(out);
  assert.equal(served, join(out, 'schema', String(schema.properties.formatVersion.enum[0]), 'buildguide.schema.json'));
  assert.deepEqual(JSON.parse(readFileSync(served, 'utf8')), schema);
  // the stable edition is at the root of the site
  assert.equal(
    schema.$id,
    new URL(
      served
        .slice(out.length + 1)
        .split('\\')
        .join('/'),
      site.url + site.baseUrl,
    ).href,
  );
});
