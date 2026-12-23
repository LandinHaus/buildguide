/* BuildGuide image zoom: a BOM image enlarged in a modal dialog, with its alt text below it. buildguide.js loads this file on the
   first click on an image and calls the function with the component's context and the image's data-zoom key (the item id); it returns a function
   that closes the dialog. */
(() => {
  // in the body, so a render of the component keeps it; .ag-guide, the component's own token values and color scheme give it the component's look
  function dialogLike(root: HTMLElement) {
    const dialog = document.createElement('dialog'),
      style = getComputedStyle(root);
    dialog.className = 'ag-guide ag-zoom-dialog';
    for (const name of style)
      if (name.startsWith('--ag-')) dialog.style.setProperty(name, style.getPropertyValue(name));
    dialog.style.colorScheme = style.colorScheme;
    // in the body it would take the page's language: it keeps the component's, so its texts are read in that language
    const lang = root.closest<HTMLElement>('[lang]')?.lang;
    if (lang) dialog.lang = lang;
    return dialog;
  }
  function figureOf(small: HTMLImageElement) {
    const figure = document.createElement('figure'),
      image = new Image();
    image.src = small.currentSrc || small.src;
    image.alt = small.alt;
    figure.append(image);
    if (small.alt) {
      const caption = document.createElement('figcaption');
      caption.textContent = small.alt;
      caption.ariaHidden = 'true';
      figure.append(caption);
    }
    return figure;
  }
  window.BuildGuideModules = {
    ...window.BuildGuideModules,
    zoom: ({ root, t }, key) => {
      const find = () => root.querySelector<HTMLElement>(`[data-zoom="${CSS.escape(key)}"]`),
        small = find()?.querySelector('img');
      if (!small) return () => {}; // a render hid the row while this file loaded
      const dialog = dialogLike(root),
        close = document.createElement('button');
      dialog.setAttribute('aria-label', small.closest('tr')?.querySelector('strong')?.textContent || t('image'));
      close.type = 'button';
      close.textContent = t('close');
      close.onclick = () => dialog.close();
      dialog.append(close, figureOf(small));
      // a click on the backdrop closes it too; the focus returns to the image button (a render may have replaced it), or to the filter that hid its row
      dialog.onclick = (e) => {
        if (e.target === dialog) dialog.close();
      };
      dialog.onclose = () => {
        dialog.remove();
        (find() ?? root.querySelector<HTMLElement>('[data-role=filter]'))?.focus();
      };
      document.body.append(dialog);
      dialog.showModal();
      return () => dialog.open && dialog.close();
    },
  };
})();
