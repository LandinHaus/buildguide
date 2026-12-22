// the luminance and the contrast of colors, each as red, green and blue from 0 to 1 (WCAG 2.2, relative luminance)
export const luminance = (rgb) => {
  const [r, g, b] = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// the pairs of --ag-* colors the stylesheet puts on each other, shared by the unit test of the defaults and the browser test of the host recipes
// text pairs need 4.5, controls, focus rings and drawn parts 3 (WCAG 2.2 AA, 1.4.3 and 1.4.11)
export const TEXT = [
  ['ink', 'surface'],
  ['ink', 'page'],
  ['muted', 'surface'],
  ['muted', 'page'],
  ['muted', 'surface-head'],
  ['muted', 'surface-soft'],
  ['muted', 'step-current-bg'],
  ['text', 'surface'],
  ['text', 'bom-hover'],
  ['accent', 'surface'],
  ['accent', 'page'],
  ['surface', 'primary'],
  ['surface', 'primary-hover'],
  ['surface', 'done'],
  ['control-ink', 'surface'],
  ['control-ink', 'control-hover'],
  ['ink', 'step-current-bg'],
  ['ink', 'row-selected'],
  ['ink', 'row-hover'],
  ['ink', 'error-bg'],
  ['muted', 'row-hover'],
  ['muted', 'done-bg'],
  ['ink', 'done-bg'],
  ['done', 'done-bg'],
  ['muted', 'row-selected'],
  ['muted', 'bom-hover'],
  ['ink', 'caution-bg'],
  ['ink', 'warning-bg'],
  ['accent', 'done-bg'],
];
export const GRAPHICS = [
  ['control-line', 'surface'],
  ['control-line', 'page'],
  ['control-line', 'control-hover'],
  ['control-line', 'surface-soft'],
  ['focus', 'surface'],
  ['focus', 'page'],
  ['glow', 'surface'],
  ['swatch-line', 'surface'],
  ['swatch-line', 'surface-soft'],
  ['swatch-line', 'row-selected'],
  ['swatch-line', 'row-hover'],
  ['swatch-line', 'bom-hover'],
  ['step-current-line', 'surface'],
  ['caution-line', 'surface'],
  ['caution-line', 'caution-bg'],
  ['warning-line', 'surface'],
  ['warning-line', 'warning-bg'],
];
