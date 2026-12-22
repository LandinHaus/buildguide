import MDXComponents from '@theme-original/MDXComponents';
import type { ComponentProps, ReactNode } from 'react';

/** The theme's MDX components; a table takes focus, so one wider than a phone scrolls by keyboard too. */
export default {
  ...MDXComponents,
  table: (props: ComponentProps<'table'>): ReactNode => (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a table that scrolls sideways needs a tab stop to scroll by keyboard (WCAG 2.1.1)
    <table tabIndex={0} {...props} />
  ),
};
