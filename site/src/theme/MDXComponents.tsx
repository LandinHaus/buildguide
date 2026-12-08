// biome-ignore lint/correctness/noUndeclaredDependencies: Docusaurus alias for the theme's own component
import MDXComponents from '@theme-original/MDXComponents'
import type { ComponentProps, ReactNode } from 'react'

/** The theme's MDX components; a table takes focus, so one wider than a phone scrolls by keyboard too. */
export default {
  ...MDXComponents,
  table: (props: ComponentProps<'table'>): ReactNode => <table tabIndex={0} {...props} />,
}
