// knip: unused files, exports and dependencies, and imports a package does not declare. By itself it finds the tests, the
// scripts of package.json and, from the exports, the sources of lib/.
// Its production run (second half of pnpm run knip) reads what the packages ship: an import that only a development
// dependency covers would fail where the package is installed.
export default ({ production }) => ({
  // the packages a stylesheet imports
  compilers: {
    css: (text) => [...text.matchAll(/@import "([^"]+)"/g)].map(([, from]) => `import '${from}';`).join('\n'),
  },
  workspaces: {
    '.': {},
    'packages/core': { entry: ['example/*.css'] },
    'packages/docusaurus': {
      entry: ['src/*.css!', 'example/src/css/*.css'],
      // the example site does not ship; its config also tells knip that @docusaurus/core aliases useGlobalData
      ...(production
        ? { ignoreDependencies: ['@docusaurus/useGlobalData'], ignore: ['lib/**'] } // lib/ is built from src/
        : { docusaurus: { config: ['example/docusaurus.config.js'] } }),
    },
    // docusaurus.config.ts runs search.mts by its path
    site: { entry: ['sidebars.ts', 'scripts/search.mts', 'src/css/*.css'] },
  },
});
