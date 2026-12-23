// Edition of the docs site. The stable site (the latest release) is at the root, the next site (main) under /next/,
// both on one origin, so they share localStorage. BUILDGUIDE_EDITION=next gives the guides of the next site their own
// storage keys: copies of the guide files with `-next` after each key, which the plugin then checks and serves. Each copy
// gets a folder of its own with its assembly models beside it, since the plugin resolves model paths against the data file.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

// the assembly models of a guide, copied from its folder to the same paths below `to`
const copyModels = (models: Record<string, unknown>, from: string, to: string) => {
  for (const model of Object.values(models)) {
    const rel = typeof model === 'string' ? relative(to, resolve(to, model)) : '..';
    // a path outside the guide's folder stays uncopied: the plugin's check reports it
    if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) continue;
    mkdirSync(dirname(join(to, rel)), { recursive: true });
    copyFileSync(join(from, rel), join(to, rel));
  }
};

/** The guide files to build from, relative to `siteDir` or absolute: the given ones, or for the next edition copies with suffixed storage keys and their models. */
export function editionGuides<T extends Record<string, string>>(
  files: T,
  siteDir: string,
  edition = process.env.BUILDGUIDE_EDITION,
): T {
  if (edition !== 'next') return files;
  const dir = mkdtempSync(join(tmpdir(), 'buildguide-next-'));
  const out: Record<string, string> = {};
  for (const [id, file] of Object.entries(files)) {
    const to = join(dir, id);
    const data = JSON.parse(readFileSync(resolve(siteDir, file), 'utf8'));
    data.storage += '-next';
    mkdirSync(to);
    out[id] = join(to, basename(file));
    writeFileSync(out[id], JSON.stringify(data));
    copyModels(data.assembly?.models ?? {}, dirname(resolve(siteDir, file)), to);
  }
  return out as T;
}
