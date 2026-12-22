// Docusaurus plugin: validates the guide data against the schema and checks it at build time, serves core and the data (guide.json, more guides in guides/<id>.json)
// at <baseUrl>assets/buildguide/ and provides <BuildGuide view="bom"/>, <BuildGuide view="steps"/>, <BuildGuide view="board" board="KEY"/>, <BuildGuide view="assembly"/>, <BuildGuide view="guide"/> and <BuildGuide guide="ID" .../> as @theme/BuildGuide. Core comes from its npm package, @landinhaus/buildguide.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LoadContext, Plugin } from '@docusaurus/types';
import Ajv, { type ErrorObject } from 'ajv/dist/2020';
import type CopyPlugin from 'copy-webpack-plugin';

type Guide = import('@landinhaus/buildguide').Guide;
type Assembly = NonNullable<Guide['assembly']>;
type Check = typeof import('@landinhaus/buildguide');
type VendorFile = import('@landinhaus/buildguide').VendorFile;
/** The plugin options: `data` is the guide of the site, `guides` more guides by id, `assets` the folder of BOM images below baseUrl. */
interface Options {
  data: string;
  guides?: Record<string, string>;
  assets?: string;
}

// core's package folder: lib/ is what the pages load, schema/ what the build validates against
const CORE = path.dirname(require.resolve('@landinhaus/buildguide/package.json'));
const LIB = path.join(CORE, 'lib'),
  SCHEMA = path.join(CORE, 'schema', 'buildguide.schema.json');
// one line per schema error: the path of the key (a surplus, missing or unknown key named at its end), then what is wrong
const schemaProblem = (e: ErrorObject) => {
  const key: unknown = e.params.additionalProperty ?? e.params.missingProperty ?? e.propertyName;
  return `${e.instancePath}${key === undefined ? '' : `/${String(key).replaceAll('~', '~0').replaceAll('/', '~1')}`}: ${e.message}`;
};

function buildguide(context: Pick<LoadContext, 'siteDir' | 'baseUrl'>, options: Partial<Options> = {}): Plugin<Guide> {
  if (!options.data) throw new Error('buildguide: the option data (path to the guide JSON) is missing');
  const data = path.resolve(context.siteDir, options.data);
  const named = Object.entries(options.guides ?? {}).map(([id, file]) => {
    // the id is a file name and a URL segment
    if (!/^[A-Za-z0-9_-]+$/.test(id))
      throw new Error(`buildguide: the guides id ${JSON.stringify(id)} may only hold letters, digits, - and _`);
    return { id, file, path: path.resolve(context.siteDir, file) };
  });
  const core = `${context.baseUrl}assets/buildguide/`;
  let guide: Guide | undefined; // the validated data, written to guide.json by the copy below
  const guides: Record<string, Guide> = {}; // the validated data of each named guide, written to guides/<id>.json
  let vendor: VendorFile[] = []; // resolved third-party browser files from @landinhaus/buildguide's pinned dependencies
  // the folder of BOM images below baseUrl, as a URL path with one trailing slash
  const raw = options.assets ?? 'assets/';
  let from = 0,
    to = raw.length;
  while (raw[from] === '/') from++;
  while (to > from && raw[to - 1] === '/') to--;
  const below = raw.slice(from, to);
  const assets = context.baseUrl + (below && `${below}/`);
  return {
    name: 'docusaurus-plugin-buildguide',
    getThemePath: () => './theme',
    getClientModules: () => [path.join(__dirname, 'buildguide-docusaurus.css')],
    getPathsToWatch: () => [data, ...named.map((g) => g.path)],
    async loadContent() {
      const validate = new Ajv({ allErrors: true, allowUnionTypes: true }).compile<Guide>(
        JSON.parse(readFileSync(SCHEMA, 'utf8')),
      );
      const { check, vendorFiles, versionProblem } = (await import(
        pathToFileURL(path.join(LIB, 'buildguide-check.mjs')).href
      )) as Check;
      vendor = vendorFiles();
      const load = (file: string, name: string) => {
        let loaded: unknown;
        try {
          loaded = JSON.parse(readFileSync(file, 'utf8'));
        } catch (error) {
          throw new Error(`${name}: ${(error as Error).message}`, { cause: error });
        }
        // the version first: data of another version is refused whole, without the schema's problems with its keys;
        // a root that is no object keeps the schema's message
        const version = loaded && typeof loaded === 'object' && !Array.isArray(loaded) && versionProblem(loaded);
        if (version) throw new Error(`${name}:\n${String(version)}`);
        // before the check: it reads the data as the schema describes it
        // a key outside a closed set (propertyNames) gives two errors: the one of its value names the key, the other repeats it without
        if (!validate(loaded))
          throw new Error(
            `${name}:\n${(validate.errors ?? [])
              .filter((e) => e.keyword !== 'propertyNames')
              .map(schemaProblem)
              .join('\n')}`,
          );
        const problems = check(loaded);
        if (problems.length) throw new Error(`${name}:\n${problems.join('\n')}`);
        return loaded;
      };
      const loaded = load(data, options.data as string);
      guide = loaded;
      const owners = new Map([[loaded.storage, 'data']]);
      for (const g of named) {
        const other = load(g.path, g.file),
          { storage } = other;
        guides[g.id] = other;
        // localStorage is per origin: guides with the same key tick each other's connections
        if (owners.has(storage))
          throw new Error(
            `${owners.get(storage)} and guides.${g.id} have the same storage key ${JSON.stringify(storage)}: each guide on a site needs its own`,
          );
        owners.set(storage, `guides.${g.id}`);
      }
      return loaded;
    },
    // the theme component's own two messages in the language of each guide (its strings): the noscript text and the text of a failed load.
    // Only these reach the page bundle; core takes the rest of the strings from the data
    async contentLoaded({ actions }) {
      const messages = (g: Guide | undefined) => ({
        noScript: g?.strings?.noScript,
        unavailable: g?.strings?.unavailable,
      });
      actions.setGlobalData({
        ...messages(guide),
        guides: Object.fromEntries(named.map((g) => [g.id, messages(guides[g.id])])),
      });
    },
    // the theme component reads the URLs from here; the data is the file guide.json, so the pages carry none of it.
    // The name differs from core's own #guide-data, so core does not mount by itself when it loads
    injectHtmlTags() {
      return {
        headTags: [
          { tagName: 'link', attributes: { rel: 'stylesheet', href: `${core}buildguide.css` } },
          {
            tagName: 'meta',
            attributes: {
              name: 'buildguide',
              'data-core': core,
              'data-assets': assets,
              'data-src': `${core}guide.json`,
            },
          },
        ],
      };
    },
    configureWebpack(_config, isServer, { currentBundler }) {
      if (isServer) return {};
      // required here, not imported: an rspack build never loads it. Docusaurus types the instance as webpack's, rspack brings its own copy plugin
      const Copy: typeof CopyPlugin =
        currentBundler.name === 'rspack'
          ? (currentBundler.instance as unknown as { CopyRspackPlugin: typeof CopyPlugin }).CopyRspackPlugin
          : require('copy-webpack-plugin');
      // the assembly's models and downloads below the folder of the published data, as below the data file (the check keeps their paths below its folder);
      // a named guide's in guides/<id>/, so two guides in different folders with the same model path do not land on one file
      const files = (a?: Assembly) => [...Object.values(a?.models ?? {}), ...(a?.downloads ?? []).map((d) => d.file)];
      const models = [
        { file: data, at: 'assets/buildguide/', name: options.data as string, models: files(guide?.assembly) },
        ...named.map((g) => ({
          file: g.path,
          at: `assets/buildguide/guides/${g.id}/`,
          name: g.file,
          models: files(guides[g.id]?.assembly),
        })),
      ].flatMap(({ file, at, name, models }) =>
        models.map((model) => ({ from: path.resolve(path.dirname(file), model), to: at + model, name })),
      );
      // the data's model paths may still reach into guides/<id>/: the copy would keep one file of two without a word
      const targets = new Map<string, { from: string; name: string }>();
      for (const m of models) {
        const seen = targets.get(m.to);
        if (seen && seen.from !== m.from)
          throw new Error(
            `buildguide: ${seen.name} and ${m.name} both publish a model or download as ${m.to}: rename one of the paths`,
          );
        targets.set(m.to, m);
      }
      // minimized: core's scripts and third-party packages ship unmodified; the declarations and the check's source map are for Node, not the page.
      // context: webpack matches the ignore patterns from it (by default the build's working directory, which need not hold core); rspack matches them against absolute paths
      return {
        plugins: [
          new Copy({
            patterns: [
              {
                from: LIB,
                context: LIB,
                to: 'assets/buildguide',
                info: { minimized: true },
                globOptions: { ignore: ['**/*.d.ts', '**/*.d.mts', '**/*.map'] },
              },
              ...vendor.map(({ path: to, file: from }) => ({
                from,
                to: `assets/buildguide/${to}`,
                toType: 'file' as const,
                info: { minimized: true },
              })),
              { from: SCHEMA, to: 'assets/buildguide/buildguide.schema.json', info: { minimized: true } },
              // `from` makes the build watch the data file; the content is the validated data without its whitespace
              { from: data, to: 'assets/buildguide/guide.json', transform: () => JSON.stringify(guide) },
              ...named.map((g) => ({
                from: g.path,
                to: `assets/buildguide/guides/${g.id}.json`,
                transform: () => JSON.stringify(guides[g.id]),
              })),
              ...[...targets].map(([to, { from }]) => ({
                from,
                to,
                toType: 'file' as const,
                info: { minimized: true },
              })),
            ],
          }),
        ],
      };
    },
  };
}
export = buildguide;
