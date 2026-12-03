// The German string table as it ships: lib/buildguide-de.js (built from src/buildguide-de.ts), run against a stand-in window.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const window = {};
runInNewContext(readFileSync(new URL('../lib/buildguide-de.js', import.meta.url), 'utf8'), { window });
export const DE = window.BuildGuideModules.de;
