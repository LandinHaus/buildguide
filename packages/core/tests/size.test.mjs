import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

// gzip budgets in bytes of the shipped files (lib/: the emitted scripts without their comments, and the stylesheet);
// raise one only on purpose
const BUDGET = {
  'buildguide.js': 14200, // split into small functions that pass the component's state (the simplicity limits): 14127 at the time (13419 before); formatted sources keep their line breaks in the emitted files: 13419 at the time; the filtered count on Export CSV, the reset confirmation and the text selection check on BOM rows: 13124 emitted at the time (12856 before); scan, pushState navigation, the loader of buildguide-<name>.js, text steps, zoom and full screen, the English string table, the pick of a shipped language, the assembly's hash pair, section slider and downloads: 12856 emitted at the time
  'buildguide-progress.js': 850, // export, import, reset and undo of progress: 576 emitted at the time, its messages in the string table (632 before)
  'buildguide-zoom.js': 1000, // the dialog of an enlarged BOM image: 674 emitted at the time (906 as the hand-written script)
  'buildguide-export.js': 1090, // CSV of the BOM and of boards, the print list of a board: 816 emitted at the time (988 as the hand-written script)
  'buildguide-tabs.js': 1950, // split into small functions: 1918 at the time (1718 before); the combined guide: tabs over one panel, the guide pair in the hash, the assembly tab and the tick counts: 1657 emitted at the time (1440 before the assembly tab and the counts)
  'buildguide-de.js': 1600, // the German texts of every key, loaded for a component in German: 1353 emitted at the time
  'buildguide-board.js': 9900, // routing retries, number placement, pinch and wheel zoom: 7504 emitted at the time (8989 as the hand-written script)
  'buildguide-assembly.js': 3600, // split into small functions: 3558 at the time (3242 before); formatted sources: 3242 at the time; the 3D view of the assembly: STL loading, step motion, orbit camera by pointer and keys, pinch zoom, section cut: 3115 emitted at the time (2816 before the pinch and the cut)
  'buildguide.css': 6950, // the text of every assembly step in print: 6925 at the time (6878 before); formatted: 6857 at the time; 44 px targets and 16 px form fields on a coarse pointer: 6550 at the time (6308 before); tab counts and the section slider: 6308 at the time; text steps: 5757 (5567 before), progress bar in three engines and forced colors before that
};
const byName = (a, b) => a.localeCompare(b);
const SRC = new URL('../lib/', import.meta.url);
// the own files a page fetches: buildguide.js, buildguide.css, buildguide-<name>.js;
// the declarations (.d.ts) and the check CLI are not loaded by a page
const shipped = readdirSync(SRC)
  .filter((f) => /^buildguide(-[a-z]+)?\.(js|css)$/.test(f))
  .sort(byName);

test('every own file has a budget', () => assert.deepEqual(shipped, Object.keys(BUDGET).sort(byName)));

for (const [file, max] of Object.entries(BUDGET)) {
  test(`${file} stays within ${max} bytes gzipped`, () => {
    const size = gzipSync(readFileSync(new URL(file, SRC))).length;
    assert.ok(size <= max, `${file}: ${size} bytes gzipped, budget ${max}`);
  });
}
