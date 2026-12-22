// Example site: the core example guide's components under /example/, as on the docs site, for the core browser tests.
module.exports = {
  title: 'BuildGuide example',
  url: 'https://landinhaus.github.io',
  baseUrl: '/',
  trailingSlash: true,
  onBrokenLinks: 'warn',
  onBrokenAnchors: 'warn',
  plugins: [
    [
      require.resolve('..'),
      { data: '../../core/example/guide.json', guides: { minimal: '../../core/example/minimal/all.json' } },
    ],
  ],
  themeConfig: { navbar: { title: 'BuildGuide example' } },
  presets: [
    [
      'classic',
      { docs: { path: 'docs', routeBasePath: 'example' }, blog: false, theme: { customCss: './src/css/custom.css' } },
    ],
  ],
};
