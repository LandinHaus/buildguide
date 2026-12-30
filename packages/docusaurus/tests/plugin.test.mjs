import { test } from 'vitest';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import buildguide from '../lib/index.js';

const example = new URL('../../core/example/guide.json', import.meta.url).pathname;
const site = (data, options = {}) => buildguide({ siteDir: '/', baseUrl: '/docs/' }, { data, ...options });

const meta = (options) => site(example, options).injectHtmlTags().headTags[1].attributes;

// what the build copies: the patterns the plugin gives webpack's copy plugin, once its content is loaded
const copied = (plugin) =>
  plugin.configureWebpack({}, false, { currentBundler: { name: 'webpack' } }).plugins[0].patterns;
const patternsOf = async (plugin) => {
  await plugin.loadContent();
  return copied(plugin);
};

test('every package the published declarations import is installed with the plugin', () => {
  const root = new URL('../', import.meta.url),
    { dependencies, peerDependencies } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const imported = readdirSync(new URL('lib/', root), { recursive: true })
    .filter((f) => f.endsWith('.d.ts'))
    .flatMap((f) => [
      ...readFileSync(new URL(`lib/${f}`, root), 'utf8').matchAll(
        /(?:from |import\()['"]((?:@[^/'"]+\/)?[^./'"][^/'"]*)/g,
      ),
    ])
    .map(([, name]) => name);
  assert.ok(imported.includes('@docusaurus/types'));
  assert.deepEqual(
    imported.filter((name) => !(name in { ...dependencies, ...peerDependencies })),
    [],
  );
});

test('loads and checks the data', async () => {
  const guide = await site(example).loadContent();
  assert.deepEqual(guide, JSON.parse(readFileSync(example, 'utf8')));
});

test('the pages carry the stylesheet link and the URLs, none of the data', () => {
  assert.deepEqual(site(example, { assets: '/media' }).injectHtmlTags().headTags, [
    { tagName: 'link', attributes: { rel: 'stylesheet', href: '/docs/assets/buildguide/buildguide.css' } },
    {
      tagName: 'meta',
      attributes: {
        name: 'buildguide',
        'data-core': '/docs/assets/buildguide/',
        'data-assets': '/docs/media/',
        'data-src': '/docs/assets/buildguide/guide.json',
      },
    },
  ]);
});

test('guide.json is the validated data, minified, written next to core', async () => {
  const plugin = site(example);
  const guide = await plugin.loadContent();
  const patterns = copied(plugin);
  const data = patterns.find((p) => p.to === 'assets/buildguide/guide.json');
  assert.ok(data);
  assert.equal(data.from, example);
  assert.equal(data.transform(), JSON.stringify(guide));
  assert.deepEqual(plugin.configureWebpack({}, true, {}), {});
});

test('assets is a folder below baseUrl', () => {
  const url = (assets) => meta(assets === undefined ? {} : { assets })['data-assets'];
  assert.deepEqual([undefined, '/', '', '/media', 'media/', 'a/b'].map(url), [
    '/docs/assets/',
    '/docs/',
    '/docs/',
    '/docs/media/',
    '/docs/media/',
    '/docs/a/b/',
  ]);
});

test('assets with very many slashes is trimmed in linear time', () => {
  // quadratic time over this many exceeds the runner's timeout
  const inner = '/'.repeat(300000);
  assert.equal(meta({ assets: `//a${inner}x//` })['data-assets'], `/docs/a${inner}x/`);
});

test('problems in the data stop the build, one line each', async () => {
  const fixture = JSON.parse(readFileSync(new URL('../../core/tests/fixtures/board-ids.json', import.meta.url)));
  const file = join(mkdtempSync(join(tmpdir(), 'bg-')), 'guide.json');
  writeFileSync(file, JSON.stringify(fixture.guide));
  await assert.rejects(site(file).loadContent(), { message: `${file}:\n${fixture.problems.join('\n')}` });
});

// a guide in a folder of its own, with the example's models beside it and the named files
const guideFile = (guide, files = []) => {
  const file = join(mkdtempSync(join(tmpdir(), 'bg-')), 'guide.json');
  cpSync(join(example, '../models'), join(file, '../models'), { recursive: true });
  for (const name of files) {
    mkdirSync(dirname(join(file, '..', name)), { recursive: true });
    writeFileSync(join(file, '..', name), '');
  }
  writeFileSync(file, typeof guide === 'string' ? guide : JSON.stringify(guide));
  return file;
};

test('a misspelt key or a wrong type fails the build with the file and the key', async () => {
  const guide = JSON.parse(readFileSync(example, 'utf8'));
  guide.bom.items[0].quantity = 1;
  guide.boards.wiring.steps[0].note = 1;
  guide.strings = { Color: 'Farbe' };
  const file = guideFile(guide);
  await assert.rejects(site(file).loadContent(), (error) => {
    assert.ok(error.message.startsWith(`${file}:\n`), error.message);
    assert.match(error.message, /^\/bom\/items\/0\/quantity: /m);
    assert.match(error.message, /^\/boards\/wiring\/steps\/0\/note: must be string,object$/m);
    assert.match(error.message, /^\/strings\/Color: must be equal to one of the allowed values$/m);
    assert.doesNotMatch(error.message, /^\/strings: /m);
    return true;
  });
});

test('a surplus key with a slash is escaped as in a JSON pointer', async () => {
  const guide = JSON.parse(readFileSync(example, 'utf8'));
  guide['a/b~c'] = 1;
  await assert.rejects(site(guideFile(guide)).loadContent(), /^\/a~1b~0c: must NOT have additional properties$/m);
});

test('a missing key is named with its path', async () => {
  const guide = JSON.parse(readFileSync(example, 'utf8'));
  delete guide.storage;
  delete guide.boards.tubing.title;
  await assert.rejects(site(guideFile(guide)).loadContent(), (error) => {
    assert.match(error.message, /^\/storage: must have required property 'storage'$/m);
    assert.match(error.message, /^\/boards\/tubing\/title: must have required property 'title'$/m);
    return true;
  });
});

test('a missing or newer format version fails the build with that line alone', async () => {
  const guide = JSON.parse(readFileSync(example, 'utf8'));
  delete guide.formatVersion;
  let file = guideFile(guide);
  await assert.rejects(site(file).loadContent(), {
    message: `${file}:\nformatVersion: missing, this check reads version 1`,
  });
  file = guideFile({ ...guide, formatVersion: 2, added: 'in version 2' });
  await assert.rejects(site(file).loadContent(), {
    message: `${file}:\nformatVersion: 2 is not readable, this check reads version 1`,
  });
  file = guideFile([guide]);
  await assert.rejects(site(file).loadContent(), { message: `${file}:\n: must be object` });
});

test('data of the wrong shape is a schema problem, not a TypeError', async () => {
  const guide = JSON.parse(readFileSync(example, 'utf8'));
  guide.boards.wiring.steps = { not: 'a list' };
  await assert.rejects(
    site(guideFile(guide)).loadContent(),
    /^Error: .*guide\.json:\n\/boards\/wiring\/steps: must be array$/m,
  );
});

test('a file that is not JSON fails the build with the file name', async () => {
  const file = guideFile('{"storage": ');
  await assert.rejects(site(file).loadContent(), (error) => error.message.startsWith(`${file}: `));
});

test('the data option is required', () => {
  assert.throws(() => site(undefined), /option data/);
});

const minimal = new URL('../../core/example/minimal/all.json', import.meta.url).pathname;
const bom = new URL('../../core/example/minimal/bom.json', import.meta.url).pathname;
const withStorage = (storage) => guideFile({ ...JSON.parse(readFileSync(minimal, 'utf8')), storage });

test('guides: every guide is loaded, watched and written to guides/<id>.json, minified, next to guide.json', async () => {
  const plugin = site(example, { guides: { minimal, other_2: bom } });
  const guide = await plugin.loadContent();
  assert.deepEqual(guide, JSON.parse(readFileSync(example, 'utf8')));
  assert.deepEqual(plugin.getPathsToWatch(), [example, minimal, bom]);
  const patterns = copied(plugin);
  const data = patterns.find((p) => p.to === 'assets/buildguide/guide.json');
  const guides = patterns.filter((p) => p.to.startsWith('assets/buildguide/guides/') && p.to.endsWith('.json'));
  assert.ok(data);
  assert.deepEqual(
    guides.map((g) => [g.from, g.to]),
    [
      [minimal, 'assets/buildguide/guides/minimal.json'],
      [bom, 'assets/buildguide/guides/other_2.json'],
    ],
  );
  assert.equal(guides[0].transform(), JSON.stringify(JSON.parse(readFileSync(minimal, 'utf8'))));
});

test('guides: the head tags are the same, a component builds the URL of a guide from data-core', () => {
  assert.deepEqual(site(example, { guides: { minimal } }).injectHtmlTags(), site(example).injectHtmlTags());
});

test('the assembly models are copied next to guide.json, as they are next to the data file', async () => {
  const plugin = site(example);
  const patterns = await patternsOf(plugin);
  const at = new URL('../../core/example/models/', import.meta.url).pathname;
  assert.deepEqual(
    patterns.filter((p) => p.to.endsWith('.stl')).map((p) => [p.from, p.to]),
    [
      [`${at}base.stl`, 'assets/buildguide/models/base.stl'],
      [`${at}block.stl`, 'assets/buildguide/models/block.stl'],
      [`${at}lid.stl`, 'assets/buildguide/models/lid.stl'],
      [`${at}bolt.stl`, 'assets/buildguide/models/bolt.stl'],
    ],
  );
});

// the example's assembly with one more download, in a folder that holds cad/housing.step
const withDownload = (file) => {
  const { assembly } = JSON.parse(readFileSync(example, 'utf8'));
  const downloads = [...assembly.downloads, { title: 'Housing (STEP)', file }];
  return guideFile({ formatVersion: 1, storage: 'downloads', assembly: { ...assembly, downloads } }, [
    'cad/housing.step',
  ]);
};

test('a model or download path that is not the exact name of a file stops the build with the path and the guide', async () => {
  for (const name of ['cad/gone.step', 'cad/*.step']) {
    const data = withDownload(name);
    await assert.rejects(patternsOf(site(data)), {
      message: `buildguide: ${data} names a model or download that is not a file: ${join(data, '..', name)}`,
    });
  }
});

test('the assembly downloads are copied next to guide.json like the models, a file that is also a model once', async () => {
  const data = withDownload('cad/housing.step');
  const plugin = site(data);
  const patterns = await patternsOf(plugin);
  const tos = patterns.map((p) => p.to);
  assert.deepEqual(
    patterns.filter((p) => p.to.endsWith('.step')).map((p) => [p.from, p.to]),
    [[join(data, '../cad/housing.step'), 'assets/buildguide/cad/housing.step']],
  );
  assert.equal(tos.filter((to) => to === 'assets/buildguide/models/lid.stl').length, 1);
});

// the example's assembly in a guide file of its own folder, under its own storage key
const assemblyGuide = (storage, models) => {
  const { assembly } = JSON.parse(readFileSync(example, 'utf8'));
  return guideFile(
    { formatVersion: 1, storage, assembly: { ...assembly, models: { ...assembly.models, ...models } } },
    Object.values(models ?? {}),
  );
};

test('guides: each named guide publishes its models in guides/<id>/, so the same model path in two folders gives two files', async () => {
  const [a, b] = [assemblyGuide('a'), assemblyGuide('b')];
  const plugin = site(example, { guides: { a, b } });
  const patterns = await patternsOf(plugin);
  const base = patterns.filter((p) => p.to.endsWith('/models/base.stl')).map((p) => [p.from, p.to]);
  assert.deepEqual(base, [
    [new URL('../../core/example/models/base.stl', import.meta.url).pathname, 'assets/buildguide/models/base.stl'],
    [join(a, '../models/base.stl'), 'assets/buildguide/guides/a/models/base.stl'],
    [join(b, '../models/base.stl'), 'assets/buildguide/guides/b/models/base.stl'],
  ]);
});

test("guides: a model of the data that lands on a named guide's model fails the build with both files", async () => {
  const data = assemblyGuide('data', { base: 'guides/a/models/base.stl' }),
    a = assemblyGuide('a');
  const plugin = site(data, { guides: { a } });
  await assert.rejects(patternsOf(plugin), {
    message: `buildguide: ${data} and ${a} both publish a model or download as assets/buildguide/guides/a/models/base.stl: rename one of the paths`,
  });
});

test('without guides the build writes core, its resolved vendor packages, the schema and guide.json only', async () => {
  const plugin = site(bom);
  const patterns = await patternsOf(plugin);
  const tos = patterns.map((p) => p.to);
  assert.deepEqual(tos, [
    'assets/buildguide',
    'assets/buildguide/vendor/joint/joint.min.js',
    'assets/buildguide/vendor/joint/LICENSE',
    'assets/buildguide/vendor/libavoid/index.js',
    'assets/buildguide/vendor/libavoid/libavoid.wasm',
    'assets/buildguide/vendor/libavoid/LICENSE',
    'assets/buildguide/vendor/three/three.module.js',
    'assets/buildguide/vendor/three/three.core.js',
    'assets/buildguide/vendor/three/LICENSE',
    'assets/buildguide/buildguide.schema.json',
    'assets/buildguide/guide.json',
  ]);
});

test('guides: a problem in a named guide stops the build and names its file', async () => {
  const file = guideFile({ ...JSON.parse(readFileSync(minimal, 'utf8')), extra: 1 });
  await assert.rejects(site(example, { guides: { bad: file } }).loadContent(), {
    message: `${file}:\n/extra: must NOT have additional properties`,
  });
  const broken = guideFile('{"storage": ');
  await assert.rejects(site(example, { guides: { bad: broken } }).loadContent(), (error) =>
    error.message.startsWith(`${broken}: `),
  );
});

test('guides: the cross-reference check runs on a named guide', async () => {
  const fixture = JSON.parse(readFileSync(new URL('../../core/tests/fixtures/board-ids.json', import.meta.url)));
  const file = guideFile(fixture.guide);
  await assert.rejects(site(example, { guides: { bad: file } }).loadContent(), {
    message: `${file}:\n${fixture.problems.join('\n')}`,
  });
});

test('guides: the same storage key as data, or as another guide, fails the build', async () => {
  const storage = JSON.parse(readFileSync(example, 'utf8')).storage;
  await assert.rejects(site(example, { guides: { second: withStorage(storage) } }).loadContent(), {
    message: `data and guides.second have the same storage key "${storage}": each guide on a site needs its own`,
  });
  const [a, b] = [withStorage('same'), withStorage('same')];
  await assert.rejects(
    site(example, { guides: { a, b } }).loadContent(),
    /^Error: guides\.a and guides\.b have the same storage key "same"/,
  );
  await site(example, { guides: { a, b: withStorage('other') } }).loadContent();
});

test('guides: an id is a file name and a URL segment', () => {
  for (const id of ['../x', 'a/b', 'a b', '', 'a.json'])
    assert.throws(
      () => site(example, { guides: { [id]: minimal } }),
      /guides id .* may only hold letters, digits, - and _/,
    );
  site(example, { guides: { 'a-B_9': minimal } });
});

test('the theme component gets the noscript text and the failure text of each guide from its strings, and nothing else of them', async () => {
  const guide = JSON.parse(readFileSync(example, 'utf8'));
  const german = {
    ...guide,
    strings: {
      noScript: 'Diese Anleitung braucht JavaScript.',
      unavailable: 'Anleitungsdaten nicht verfügbar.',
      print: 'Drucken',
    },
  };
  const plugin = site(guideFile(german), {
    guides: {
      english: guideFile({ ...guide, storage: 'english' }),
      short: guideFile({ ...guide, storage: 'short', strings: { unavailable: 'Keine Daten.' } }),
    },
  });
  await plugin.loadContent();
  let data;
  await plugin.contentLoaded({
    actions: {
      setGlobalData: (value) => {
        data = value;
      },
    },
  });
  // Docusaurus writes the global data as JSON: keys without a value drop out
  assert.deepEqual(JSON.parse(JSON.stringify(data)), {
    noScript: 'Diese Anleitung braucht JavaScript.',
    unavailable: 'Anleitungsdaten nicht verfügbar.',
    guides: { english: {}, short: { unavailable: 'Keine Daten.' } },
  });
});
