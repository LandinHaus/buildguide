// Copies a folder file by file for the package builds: cpSync's native recursive copy fails with EACCES on a bind-mounted
// worktree (Podman, virtiofs). An entry that is neither a file nor a folder (a symlink) stops the copy, so nothing goes missing
// from the output unnoticed.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

export function copyTree(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { recursive: true, withFileTypes: true })) {
    const source = join(entry.parentPath, entry.name);
    const target = join(to, relative(from, source));
    if (entry.isDirectory()) {
      mkdirSync(target, { recursive: true });
    } else if (entry.isFile()) {
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(source, target);
    } else {
      throw new Error(`${source}: neither a file nor a folder, not copied`);
    }
  }
}
