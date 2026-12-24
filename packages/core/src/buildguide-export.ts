/* BuildGuide export: the CSV of a BOM or of a board, and the print list of a board (every connection of every step, below the step's title and note).
   buildguide.js loads this file when a board renders, since printing cannot wait for a load, or on the first Export CSV, and calls the
   function with the context of one component and the action, 'csv' or 'print'. */
window.BuildGuideModules = {
  ...window.BuildGuideModules,
  export: (c, action) => {
    type BoardStep = import('./buildguide-check.mjs').BoardStep;
    const { board, bom, esc, t } = c,
      yes = (done: boolean) => t(done ? 'yes' : 'no');
    const HEAD = [t('number'), t('from'), t('to'), t('color'), t('cable'), t('size'), t('done')];
    const rows = (step: BoardStep) =>
      step.connections.map((x) => [
        x.no,
        c.label(x, 'a') + (action === 'print' && c.diode(x) ? ' · ' + t('ringEnd') : ''),
        c.label(x, 'b'),
        x.color,
        x.cable,
        x.size,
        yes(c.checked(c.connKey(x))),
      ]);
    if (action === 'print') {
      const list = c.root.querySelector('.ag-print-list');
      if (list && board)
        list.innerHTML = `<table class="ag-table"><caption class="ag-sr">${esc(t('byStep'))}</caption><thead><tr>${HEAD.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>${board.steps
          .map(
            (s) =>
              `<tbody><tr class="ag-group"><th colspan="7" scope="rowgroup">${esc(s.title)}</th></tr>${s.note ? `<tr class="ag-group"><td colspan="7">${c.note(s.note)}</td></tr>` : ''}${rows(
                s,
              )
                .map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`)
                .join('')}</tbody>`,
          )
          .join('')}</table>`;
      return;
    }
    const table: unknown[][] = board
      ? [HEAD, ...board.steps.flatMap(rows)]
      : [
          [t('group'), t('component'), t('specification'), t('quantity'), bom.linkLabel || t('link'), t('done')],
          ...c.parts().map((p) => [p.group, p.part, p.spec, p.qty, p.link || '', yes(c.checked(c.bomKey(p)))]),
        ];
    // a leading = + - @ would run as a spreadsheet formula
    const cell = (v: unknown) =>
      '"' +
      String(v ?? '')
        .replace(/^[=+\-@\t\r]/, "'$&")
        .replace(/"/g, '""') +
      '"';
    c.download(
      new Blob(['﻿' + table.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }),
      board ? c.boardKey + '.csv' : bom.export || 'bom.csv',
    );
  },
};
