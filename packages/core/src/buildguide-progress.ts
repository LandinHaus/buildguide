/* BuildGuide progress tools: export, import, reset and undo of the saved ticks. buildguide.js loads this file on the first click
   and calls the function with the context of one component (its state through accessors), the action and its argument. */
(() => {
  type Context = BuildGuideProgressContext;
  function store(c: Context, progress: BuildGuideProgress) {
    try {
      localStorage.setItem(c.D.storage, JSON.stringify(progress));
    } catch {
      c.fail();
    }
  }
  // an export is the ticks with formatVersion 1 beside them (no tick key is formatVersion); a file without the key is an export from before it
  const exported = (c: Context) =>
    c.download(
      new Blob([JSON.stringify({ formatVersion: 1, ...c.saved() }, null, 2)], { type: 'application/json' }),
      `${c.D.storage}.json`,
    );
  const small = (file: File) => file.size < 1e6;
  // the ticks in a file; a file of another version is refused, as any file that is no export
  async function read(file: File): Promise<unknown> {
    let progress: unknown;
    try {
      progress = small(file) && JSON.parse(await file.text());
    } catch {}
    if (!progress || typeof progress !== 'object' || !('formatVersion' in progress)) return progress;
    const { formatVersion, ...ticks } = progress;
    return formatVersion === 1 && ticks;
  }
  async function imported(c: Context, file: File) {
    const progress = await read(file);
    if (!c.alive()) return;
    if (!c.isProgress(progress)) {
      c.say(c.t(small(file) ? 'notProgress' : 'tooLarge'));
      return;
    }
    // what is stored now, read after the file: a tick made meanwhile is part of what Undo restores
    const now = c.saved();
    store(c, progress);
    c.share(progress, c.t(c.ok() ? 'imported' : 'importedNotSaved'), now);
  }
  function reset(c: Context) {
    const before = c.saved();
    try {
      localStorage.removeItem(c.D.storage);
    } catch {
      c.fail();
    }
    c.share({}, c.t(c.ok() ? 'reset' : 'resetNotSaved'), before);
  }
  function restore(c: Context, progress: BuildGuideProgress) {
    store(c, progress);
    c.root.querySelector<HTMLElement>('[data-action=reset-progress]')?.focus();
    c.share(progress, c.t(c.ok() ? 'restored' : 'restoredNotSaved'));
  }
  window.BuildGuideModules = {
    ...window.BuildGuideModules,
    progress: async (c, ...[action, arg]) => {
      if (action === 'export') exported(c);
      else if (action === 'import') await imported(c, arg);
      else if (action === 'reset') reset(c);
      else restore(c, arg);
    },
  };
})();
