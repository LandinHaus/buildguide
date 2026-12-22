// Writes schema/buildguide.schema.json from the format in src/buildguide-check.mts, after the build (pnpm run schema).
// The file is the golden copy of format 1: tests/schema.test.mjs fails while it differs from the module's output.
import { writeFileSync } from 'node:fs';
import { schema } from '../lib/buildguide-check.mjs';

writeFileSync(new URL('../schema/buildguide.schema.json', import.meta.url), `${JSON.stringify(schema, null, 2)}\n`);
