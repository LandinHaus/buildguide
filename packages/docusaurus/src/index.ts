// Docusaurus plugin: validates the guide data against the schema and checks it at build time, serves core and the data (guide.json, more guides in guides/<id>.json)
// at <baseUrl>assets/buildguide/ and provides <BuildGuide view="bom"/>, <BuildGuide view="steps"/>, <BuildGuide view="board" board="KEY"/>, <BuildGuide view="assembly"/>, <BuildGuide view="guide"/> and <BuildGuide guide="ID" .../> as @theme/BuildGuide. Core comes from its npm package, @landinhaus/buildguide.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LoadContext, Plugin } from '@docusaurus/types';
import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020';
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

/** A guide file of the site: how the options and the messages name it, and where its data and its files are published. */
interface Source {
  /** the id of a named guide, none for the guide of the site */
  id?: string;
  key: string;
  file: string;
  path: string;
  json: string;
  folder: string;
}
type Checks = Pick<Check, 'check' | 'versionProblem'> & { validate: ValidateFunction<Guide> };

// core's check module and the schema as a function
const loadCore = async () => {
  const validate = new Ajv({ allErrors: true, allowUnionTypes: true }).compile<Guide>(
    JSON.parse(readFileSync(SCHEMA, 'utf8')),
  );
  const { check, vendorFiles, versionProblem } = (await import(
    pathToFileURL(path.join(LIB, 'buildguide-check.mjs')).href
  )) as Check;
  return { validate, check, vendorFiles, versionProblem };
};

const OUT = 'assets/buildguide/';
const namedSource = (siteDir: string, id: string, file: string): Source => {
  // the id is a file name and a URL segment
  if (!/^[A-Za-z0-9_-]+$/.test(id))
    throw new Error(`buildguide: the guides id ${JSON.stringify(id)} may only hold letters, digits, - and _`);
  const at = `${OUT}guides/${id}`;
  return { id, key: `guides.${id}`, file, path: path.resolve(siteDir, file), json: `${at}.json`, folder: `${at}/` };
};
// the folder of BOM images below baseUrl, as a URL path with one trailing slash
const folderBelow = (raw: string) => {
  let from = 0,
    to = raw.length;
  while (raw[from] === '/') from++;
  while (to > from && raw[to - 1] === '/') to--;
  const below = raw.slice(from, to);
  return below && `${below}/`;
};

const readData = ({ file, path: from }: Source): unknown => {
  try {
    return JSON.parse(readFileSync(from, 'utf8'));
  } catch (error) {
    throw new Error(`${file}: ${(error as Error).message}`, { cause: error });
  }
};
/** The guide of a source; data that the schema or core's check finds a problem in is refused with its problems. */
const readGuide = (source: Source, { validate, check, versionProblem }: Checks): Guide => {
  const refusal = (problems: string[]) => new Error(`${source.file}:\n${problems.join('\n')}`);
  const loaded = readData(source);
  // the version first: data of another version is refused whole, without the schema's problems with its keys;
  // a root that is no object keeps the schema's message
  const version = loaded && typeof loaded === 'object' && !Array.isArray(loaded) && versionProblem(loaded);
  if (version) throw refusal([String(version)]);
  // before the check: it reads the data as the schema describes it
  // a key outside a closed set (propertyNames) gives two errors: the one of its value names the key, the other repeats it without
  if (!validate(loaded))
    throw refusal((validate.errors ?? []).filter((e) => e.keyword !== 'propertyNames').map(schemaProblem));
  const problems = check(loaded);
  if (problems.length) throw refusal(problems);
  return loaded;
};

/** Reads the guide of each source into `guides`, in the same order. */
const readGuides = (sources: Source[], checks: Checks, guides: Guide[]) => {
  const owners = new Map<string, string>();
  for (const [i, source] of sources.entries()) {
    const guide = readGuide(source, checks);
    guides[i] = guide;
    // localStorage is per origin: guides with the same key tick each other's connections
    if (owners.has(guide.storage))
      throw new Error(
        `${owners.get(guide.storage)} and ${source.key} have the same storage key ${JSON.stringify(guide.storage)}: each guide on a site needs its own`,
      );
    owners.set(guide.storage, source.key);
  }
};

/** The assembly models and downloads of all guides, by the path each is published at. */
const modelCopies = (sources: Source[], guides: Guide[]) => {
  // below the folder of the published data, as below the data file (the check keeps their paths below its folder);
  // a named guide's in guides/<id>/, so two guides in different folders with the same model path do not land on one file
  const files = (a?: Assembly) => [...Object.values(a?.models ?? {}), ...(a?.downloads ?? []).map((d) => d.file)];
  const models = sources.flatMap(({ path: data, folder, file }, i) =>
    files(guides[i]?.assembly).map((model) => ({
      from: path.resolve(path.dirname(data), model),
      to: folder + model,
      name: file,
    })),
  );
  // a path is the exact name of one file
  for (const { from, name } of models)
    if (!statSync(from, { throwIfNoEntry: false })?.isFile())
      throw new Error(`buildguide: ${name} names a model or download that is not a file: ${from}`);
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
  return targets;
};

/** What the site serves below assets/buildguide/: core, its third-party files, the schema, the data and its models. */
const copyPatterns = (sources: Source[], guides: Guide[], vendor: VendorFile[]) => {
  // minimized: core's scripts and third-party packages ship unmodified
  const info = { minimized: true };
  const oneFile = (from: string, to: string) => ({ from, to, toType: 'file' as const, info });
  return [
    // the declarations and the check's source map are for Node, not the page.
    // context: webpack matches the ignore patterns from it (by default the build's working directory, which need not hold core); rspack matches them against absolute paths
    {
      from: LIB,
      context: LIB,
      to: 'assets/buildguide',
      info,
      globOptions: { ignore: ['**/*.d.ts', '**/*.d.mts', '**/*.map'] },
    },
    ...vendor.map(({ path: to, file }) => oneFile(file, OUT + to)),
    { from: SCHEMA, to: `${OUT}buildguide.schema.json`, info },
    // `from` makes the build watch the data file; the content is the validated data without its whitespace
    ...sources.map(({ path: from, json }, i) => ({ from, to: json, transform: () => JSON.stringify(guides[i]) })),
    ...[...modelCopies(sources, guides)].map(([to, { from }]) => oneFile(from, to)),
  ];
};

function buildguide(context: Pick<LoadContext, 'siteDir' | 'baseUrl'>, options: Partial<Options> = {}): Plugin<Guide> {
  const { data } = options;
  if (!data) throw new Error('buildguide: the option data (path to the guide JSON) is missing');
  const named = Object.entries(options.guides ?? {}).map(([id, file]) => namedSource(context.siteDir, id, file));
  const sources: Source[] = [
    { key: 'data', file: data, path: path.resolve(context.siteDir, data), json: `${OUT}guide.json`, folder: OUT },
    ...named,
  ];
  const core = context.baseUrl + OUT;
  const assets = context.baseUrl + folderBelow(options.assets ?? 'assets/');
  const guides: Guide[] = []; // the validated data of each source, written to its json by the copy below
  let vendor: VendorFile[] = []; // resolved third-party browser files from @landinhaus/buildguide's pinned dependencies
  return {
    name: 'docusaurus-plugin-buildguide',
    getThemePath: () => './theme',
    getClientModules: () => [path.join(__dirname, 'buildguide-docusaurus.css')],
    getPathsToWatch: () => sources.map((s) => s.path),
    async loadContent() {
      const { vendorFiles, ...checks } = await loadCore();
      vendor = vendorFiles();
      readGuides(sources, checks, guides);
      return guides[0] as Guide;
    },
    // the theme component's own two messages in the language of each guide (its strings): the noscript text and the text of a failed load.
    // Only these reach the page bundle; core takes the rest of the strings from the data
    async contentLoaded({ actions }) {
      const messages = (g?: Guide) => ({ noScript: g?.strings?.noScript, unavailable: g?.strings?.unavailable });
      actions.setGlobalData({
        ...messages(guides[0]),
        guides: Object.fromEntries(named.map((g, i) => [g.id, messages(guides[i + 1])])),
      });
    },
    // the theme component reads the URLs from here; the data is the file guide.json, so the pages carry none of it.
    // The name differs from core's own #guide-data, so core does not mount by itself when it loads
    injectHtmlTags() {
      const urls = { 'data-core': core, 'data-assets': assets, 'data-src': `${core}guide.json` };
      return {
        headTags: [
          { tagName: 'link', attributes: { rel: 'stylesheet', href: `${core}buildguide.css` } },
          { tagName: 'meta', attributes: { name: 'buildguide', ...urls } },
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
      return { plugins: [new Copy({ patterns: copyPatterns(sources, guides, vendor) })] };
    },
  };
}
export = buildguide;
