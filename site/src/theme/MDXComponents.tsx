// biome-ignore lint/correctness/noUndeclaredDependencies: Docusaurus alias for the theme's own component
import MDXComponents from '@theme-original/MDXComponents';
import type { ComponentProps, ReactNode } from 'react';

/** The theme's MDX components; a table takes focus, so one wider than a phone scrolls by keyboard too. */
export default {
  ...MDXComponents,
  table: (props: ComponentProps<'table'>): ReactNode => (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a table that scrolls sideways needs a tab stop to scroll by keyboard (WCAG 2.1.1)
    <table tabIndex={0} {...props} />
  ),
};
