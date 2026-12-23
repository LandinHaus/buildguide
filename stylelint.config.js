// stylelint: a color is named once, in a custom property, and every custom property a rule reads is defined. Biome checks
// the rest of the CSS.
import { createRequire } from 'node:module';

const site = createRequire(new URL('./site/package.json', import.meta.url));
// Docusaurus' own stylesheet, which defines the --ifm-* tokens
const infima = createRequire(site.resolve('@docusaurus/theme-classic')).resolve('infima/dist/css/default/default.css');

export default {
  rules: {
    'no-unknown-custom-properties': true,
    'color-named': 'never',
    'declaration-property-value-disallowed-list': [
      { '/^(?!--)/': ['/#[0-9a-f]{3,8}\\b/i', '/\\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\\(/i'] },
      { message: 'A color belongs in a custom property' },
    ],
  },
  overrides: [
    { files: ['packages/docusaurus/example/**/*.css'], referenceFiles: [infima] },
    {
      files: ['site/**/*.css'],
      referenceFiles: [
        infima,
        ...['tokens', 'docusaurus', 'buildguide'].map((name) => site.resolve(`@rangefoundry/brand/${name}.css`)),
      ],
    },
  ],
};
