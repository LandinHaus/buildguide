#!/usr/bin/env node
// Checks a guide's data before it is published: BOM lines, text steps, every board connection and the assembly's references
// against its parts, terminals, colors and the board's per-terminal limit.
// The guide data format is defined here too: its schema gives the data types, schemaProblems() and schema/buildguide.schema.json.
// Use: node buildguide-check.mjs [--json] [--assets dir] guide.json [...]   (exit 1 and one line per problem; --json prints the problems of each file)
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The guide data. The schema below is the one source of the data types, of schemaProblems(data) and of
// schema/buildguide.schema.json (JSON Schema 2020-12), which `pnpm run schema` writes from it for editors and other validators.

/** The JSON Schema keywords the format uses; schemaProblems() reads each of them. */
interface Keywords {
  type?: keyof typeof IS | readonly (keyof typeof IS)[];
  enum?: readonly unknown[];
  $ref?: string;
  oneOf?: readonly Schema[];
  properties?: Readonly<Record<string, Schema>>;
  required?: readonly string[];
  additionalProperties?: Schema | false;
  propertyNames?: { enum: readonly string[] };
  items?: Schema;
  prefixItems?: readonly Schema[];
  minItems?: number;
  maxItems?: number;
  minLength?: 1;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  description?: string;
}
declare const DATA: unique symbol;
/** A schema node; `T`, the type of the data it accepts, exists for the type checker only. */
export type Schema<T = unknown> = Keywords & { readonly [DATA]?: T };
type Infer<S> = S extends Optional<infer O> ? Infer<O> : Exclude<S extends Schema<infer T> ? T : never, undefined>;
type Flat<T> = { [K in keyof T]: T[K] } & {};
type Tuple<T, N extends number, R extends T[] = []> = R['length'] extends N ? R : Tuple<T, N, [...R, T]>;
/** The keywords a builder takes: a pattern comes only through matching(), with the text of its problem line. */
type Options = Omit<Keywords, 'pattern'>;

const IS = {
  string: (v: unknown) => typeof v === 'string',
  // as ajv: NaN and Infinity are no numbers
  number: Number.isFinite,
  integer: Number.isInteger,
  boolean: (v: unknown) => typeof v === 'boolean',
  array: Array.isArray,
  object: (v: unknown) => v !== null && typeof v === 'object' && !Array.isArray(v),
};
type Scalars = { string: string; number: number; integer: number; boolean: boolean };
const t = <K extends keyof Scalars>(type: K | K[], keywords: Options = {}): Schema<Scalars[K]> => ({
  type,
  ...keywords,
});
const oneOfValues = <const V extends readonly (string | number)[]>(
  values: V,
  keywords: Options = {},
): Schema<V[number]> => ({ enum: values, ...keywords });
const tuple = <S extends Schema, const N extends number>(
  items: S,
  length: N,
  keywords: Options = {},
): Schema<Tuple<Infer<S>, N>> => ({ type: 'array', items, minItems: length, maxItems: length, ...keywords });
const prefixed = <S extends Schema[]>(...items: S): Schema<{ -readonly [I in keyof S]: Infer<S[I]> }> => ({
  type: 'array',
  prefixItems: items,
  minItems: items.length,
  maxItems: items.length,
});
const PATTERN_TEXTS = new Map<string, string>();
const matching = (pattern: string, text: string, keywords: Options = {}): Schema<string> => {
  PATTERN_TEXTS.set(pattern, text);
  return { type: 'string', pattern, ...keywords };
};
const arr = <S extends Schema>(items: S, keywords: Options = {}): Schema<Infer<S>[]> => ({
  type: 'array',
  items,
  ...keywords,
});
const record = <S extends Schema>(values: S, keywords: Options = {}): Schema<Record<string, Infer<S>>> => ({
  type: 'object',
  ...keywords,
  additionalProperties: values,
});
const keyed = <const K extends readonly string[], S extends Schema>(
  keys: K,
  values: S,
): Schema<Partial<Record<K[number], Infer<S>>>> => ({
  type: 'object',
  propertyNames: { enum: keys },
  additionalProperties: values,
});
const oneOf = <S extends Schema[]>(...choices: S): Schema<Infer<S[number]>> => ({ oneOf: choices });
// a reference to one of the $defs below: the name for the schema and the walker, the node for the type (checked below defs)
const refs: [string, Schema][] = [];
const ref = <T,>(name: string, node: Schema<T>, keywords: Options = {}): Schema<T> => {
  refs.push([name, node]);
  return { $ref: `#/$defs/${name}`, ...keywords };
};
class Optional<S extends Schema> {
  constructor(readonly schema: S) {}
}
const opt = <S extends Schema>(schema: S) => new Optional(schema);
type Fields = Record<string, Schema | Optional<Schema>>;
type ObjectOf<F extends Fields> = Flat<
  { -readonly [K in keyof F as F[K] extends Optional<Schema> ? never : K]: Infer<F[K]> } & {
    -readonly [K in keyof F as F[K] extends Optional<Schema> ? K : never]?: Infer<F[K]>;
  }
>;
/** A closed object: the keys of `fields` and no other, each required unless wrapped in opt(). */
function obj<F extends Fields>(fields: F, keywords: Options = {}): Schema<ObjectOf<F>> {
  const required = Object.keys(fields).filter((key) => !(fields[key] instanceof Optional));
  const properties = Object.fromEntries(
    Object.entries(fields).map(([key, f]) => [key, f instanceof Optional ? f.schema : f]),
  );
  return {
    type: 'object',
    ...(required.length ? { required } : {}),
    ...keywords,
    properties,
    additionalProperties: false,
  };
}

/** The format version this module reads; a reader refuses data of any other version whole. */
export const FORMAT_VERSION = 1;
/** The keys of the texts the components show or speak. `strings` in the guide, in a board or in the mount options replaces the
 *  English text of the keys it names (the table is in buildguide.ts); `noScript` and `unavailable` are also the plugins' messages. */
export const STRING_KEYS = [
  'saved',
  'notSaved',
  'exportProgress',
  'importProgress',
  'progressFile',
  'resetProgress',
  'confirmReset',
  'undo',
  'imported',
  'importedNotSaved',
  'notProgress',
  'tooLarge',
  'reset',
  'resetNotSaved',
  'restored',
  'restoredNotSaved',
  'toolsFailed',
  'checked',
  'allChecked',
  'whatChecked',
  'parts',
  'steps',
  'connections',
  'print',
  'exportCsv',
  'exportSome',
  'exportFailed',
  'bom',
  'find',
  'search',
  'showParts',
  'all',
  'missing',
  'done',
  'noMatch',
  'filter',
  'qty',
  'component',
  'specification',
  'quantity',
  'group',
  'components',
  'link',
  'enlarge',
  'image',
  'close',
  'zoomFailed',
  'stepsTitle',
  'usesParts',
  'note',
  'caution',
  'warning',
  'stepsOf',
  'fullscreen',
  'exitFullscreen',
  'zoomOut',
  'zoomIn',
  'fit',
  'show',
  'visible',
  'thisStep',
  'selectedConnection',
  'allConnections',
  'from',
  'to',
  'cable',
  'ringEnd',
  'plainEnd',
  'markChecked',
  'isChecked',
  'loading',
  'previous',
  'nextStep',
  'nextConnection',
  'lastConnection',
  'inStep',
  'allOf',
  'connection',
  'boardLabel',
  'connectionLabel',
  'ringAt',
  'checkedLabel',
  'noRenderer',
  'noRouter',
  'number',
  'color',
  'size',
  'yes',
  'no',
  'byStep',
  'stepOf',
  'playStep',
  'playAll',
  'stop',
  'views',
  'fasteners',
  'loadingView',
  'noViewer',
  'viewerLabel',
  'section',
  'downloads',
  'assemblyTitle',
  'guide',
  'tabsFailed',
  'unknown',
  'unavailable',
  'noScript',
] as const;
export type Strings = Record<(typeof STRING_KEYS)[number], string>;
const LEVELS = ['note', 'caution', 'warning'] as const;
const SIDES = ['left', 'right', 'top', 'bottom'] as const;

const string = t('string');
const strings = keyed(STRING_KEYS, string);
/** `[x, y]` or `[width, height]` in board units. */
const point = tuple(t('number'), 2);
export type Point = Infer<typeof point>;
const noteObject = obj({ level: oneOfValues(LEVELS), text: string });
const note: Schema<string | Infer<typeof noteObject>> = { ...noteObject, type: ['string', 'object'] };
// the bottom row 0 0 0 1 of a column-major matrix: items 3, 7, 11 and 15
const matrix = arr(t('number'), {
  minItems: 16,
  maxItems: 16,
  description:
    '4x4 transform, column-major, millimeters: a rotation and a translation, no scale, shear or mirror (the check tests the axes), bottom row 0 0 0 1, each within 0.001',
  prefixItems: Array.from({ length: 16 }, (_, i) => {
    if (i === 15) return t('number', { minimum: 0.999, maximum: 1.001 });
    return i % 4 === 3 ? t('number', { minimum: -0.001, maximum: 0.001 }) : t('number');
  }),
});
const STEP_NOTE = 'a string, or an object whose level word (note, caution or warning) is shown before the text';

const bomItem = obj({
  id: t('string', { minLength: 1 }),
  group: string,
  part: string,
  spec: opt(string),
  qty: t(['integer', 'string']),
  image: opt(
    t('string', {
      description:
        'relative to the assets URL; a click or Enter enlarges it in a dialog. Without imageAlt it is decorative: drawn with empty alt text, the part name beside it is the text alternative',
    }),
  ),
  imageAlt: opt(
    t('string', {
      description:
        'alt text of image, for an image that shows more than the part name says; shown below the enlarged image',
    }),
  ),
  link: opt(string),
});
const bom = obj({
  note: opt(string),
  export: opt(t('string', { description: 'CSV file name' })),
  linkLabel: opt(t('string', { description: 'text of the item links and the CSV column' })),
  items: arr(bomItem),
});
const textStep = obj({
  id: t('string', { minLength: 1, description: 'unique among the steps; the tick key is step-<id>' }),
  title: t('string', { minLength: 1 }),
  text: opt(t('string', { description: 'plain text, shown with the step' })),
  note: opt(ref('note', note, { description: `text shown with the step, below its text: ${STEP_NOTE}` })),
  parts: opt(arr(string, { description: 'ids of the bom items the step uses' })),
});
const textSteps = obj(
  {
    title: opt(t('string', { description: 'tab label in the combined guide; default: Steps' })),
    note: opt(string),
    items: arr(textStep),
  },
  { description: 'text steps, one list with a tick each: the steps component' },
);

const connection = obj({
  no: string,
  a: t('string', { description: 'PART:terminal' }),
  b: t('string', { description: 'PART:terminal' }),
  color: string,
  la: opt(t('string', { description: 'label of end a; default: part name · terminal' })),
  lb: opt(string),
  cable: opt(string),
  size: opt(string),
});
const boardStep = obj({
  id: string,
  title: string,
  note: opt(ref('note', note, { description: `text shown with the step, above its connection list: ${STEP_NOTE}` })),
  connections: arr(connection, { minItems: 1 }),
});
const colorCode = obj({
  line: string,
  outline: string,
  swatch: opt(t('string', { description: 'swatch in the connection list and the connection detail; default: line' })),
  width: opt(t('number')),
  diode: opt(t('boolean', { description: 'draw a diode body across the two ends' })),
});
const partKind = obj({
  fill: opt(string),
  stroke: opt(string),
  rx: opt(t('number')),
  round: opt(t('boolean', { description: "a round part filled with the part's color" })),
  inset: opt(t('number', { description: 'left and right terminals sit this far inside the part' })),
  offset: opt(obj({ top: opt(t('number')), bottom: opt(t('number')) })),
  pins: opt(record(string, { description: 'terminal name to color: a colored dot without text' })),
  band: opt(t(['boolean', 'string'], { description: 'a band on the right edge, true for silver' })),
  diodeLoop: opt(oneOfValues(['around'], { description: 'a diode across two terminals loops around the part' })),
});
const part = obj({
  kind: opt(string),
  name: opt(string),
  sub: opt(string),
  color: opt(string),
  at: ref('point', point),
  size: ref('point', point),
  ports: keyed(SIDES, arr(string)),
});
const area = obj({
  title: string,
  at: ref('point', point),
  size: ref('point', point),
  color: opt(string),
  frame: opt(t('boolean')),
  glands: opt(arr(prefixed(t('number'), string), { description: '[x, name] openings in the top wall' })),
});
const board = obj({
  title: t('string', {
    minLength: 1,
    description: 'name of the board: step navigation label, connection list heading and accessible name',
  }),
  label: opt(t('string', { description: 'accessible name of the board; default: title' })),
  size: ref('point', point, { description: 'drawing width and height in board units' }),
  prefix: opt(t('string', { description: 'start of the tick keys; default: the board key' })),
  scope: opt(oneOfValues(['step', 'all'], { description: 'connections shown at first' })),
  single: opt(t('boolean', { description: 'offer the Selected connection scope' })),
  listAll: opt(t('boolean', { description: "list every connection, not only the step's" })),
  listColor: opt(
    t('boolean', { description: 'show the color code in the connection list and the connection detail; default true' }),
  ),
  legend: opt(arr(oneOf(string, obj({ text: string, key: opt(oneOfValues(['diode'])) })))),
  colors: record(colorCode),
  kinds: opt(record(partKind)),
  rules: opt(
    obj({
      perTerminal: opt(t('integer', { minimum: 1 })),
      exempt: opt(obj({ kinds: opt(arr(string)), colors: opt(arr(string)) })),
    }),
  ),
  areas: opt(record(area)),
  props: opt(arr(obj({ name: string, at: ref('point', point), size: ref('point', point) }))),
  parts: record(part),
  steps: arr(boardStep, { minItems: 1 }),
  strings: opt(
    ref('strings', strings, {
      description: 'texts of this board over the strings of the guide, such as the words from, to and cable',
    }),
  ),
});

const assemblyPart = obj({
  id: t('string', { minLength: 1, description: 'unique among the parts' }),
  title: t('string', { minLength: 1 }),
  model: t('string', { description: 'key in models' }),
  color: opt(
    matching('^#[0-9a-fA-F]{6}$', 'a color written #rrggbb', { description: 'surface color; default: a neutral gray' }),
  ),
  step: t('string', { description: 'id of the step that moves the part into place' }),
  matrix: opt(ref('matrix', matrix, { description: 'placement of the model; default: as modeled' })),
  explode: opt(
    tuple(t('number'), 3, {
      description: 'where the part starts, relative to its place, in millimeters; default: 0 0 60',
    }),
  ),
});
const fastener = obj({
  model: t('string', { description: 'key in models' }),
  kind: opt(t('string', { description: "name in the step's fastener list, such as M4x12; default: the model key" })),
  host: t('string', { description: 'id of the part the fasteners go into' }),
  order: opt(
    t('integer', { minimum: 0, description: 'fasteners with a lower order move first within the step; default: 0' }),
  ),
  explode: opt(t('number', { description: "start distance along the fastener's Z axis, in millimeters; default: 30" })),
  instances: arr(ref('matrix', matrix), { minItems: 1, description: 'one placement per fastener' }),
});
const assemblyStep = obj({
  id: t('string', { minLength: 1, description: 'unique among the assembly steps; the tick key is asm-<id>' }),
  title: t('string', { minLength: 1 }),
  text: opt(t('string', { description: 'plain text, shown with the step' })),
  note: opt(ref('note', note)),
});
const assemblyView = obj({
  title: t('string', { minLength: 1 }),
  azimuth: t('number', { description: 'degrees about the Z axis, from the X axis' }),
  elevation: t('number', { minimum: -90, maximum: 90, description: 'degrees above the XY plane' }),
  zoom: opt(
    t('number', { exclusiveMinimum: 0, description: 'larger is closer; default: 1, the whole assembly in view' }),
  ),
});
// a model or download path stays below the data file's folder: no segment starts with a dot (also percent-encoded) except . itself, no leading space and no control character
const below = (extension: string) =>
  String.raw`^(?!([^/]*/)*(\.|%2[eE])[^/])[^/\\?#:\x00-\x20][^\\?#:\x00-\x1f]*\.` + `${extension}$`;
const MODEL = below('[sS][tT][lL]'),
  FILE = below('[0-9A-Za-z]+');
const download = obj({
  title: t('string', { minLength: 1, description: 'the link text, such as Housing (STEP)' }),
  file: matching(FILE, 'a relative file path below the data folder', {
    description: 'relative to the data file, below its folder, with an extension, such as cad/housing.step',
  }),
});
const assembly = obj(
  {
    note: opt(string),
    models: record(matching(MODEL, 'a relative .stl path below the data folder'), {
      description:
        'binary STL files by key, relative to the data file, below its folder: no segment that starts with a dot, also percent-encoded, except . itself, no leading space and no control character',
    }),
    parts: arr(assemblyPart),
    fasteners: opt(
      arr(fastener, {
        description:
          'screws, nuts and the like: they move in the step of their host part, after it, along their own Z axis',
      }),
    ),
    steps: arr(assemblyStep),
    views: opt(arr(assemblyView, { description: 'camera presets; the first is the view at the start' })),
    section: opt(
      oneOfValues(['x', 'y', 'z'], {
        description:
          'axis of the section cut: a slider moves a plane along it and hides what lies beyond; without it there is no slider',
      }),
    ),
    downloads: opt(
      arr(download, { description: 'CAD files to download, such as STEP or 3MF, linked below the step list' }),
    ),
  },
  {
    description:
      'the 3D assembly: parts move into place step by step, then their fasteners along their axes. Millimeters, Z up',
  },
);

const guide = obj({
  $schema: opt(string),
  formatVersion: oneOfValues([FORMAT_VERSION], {
    description: 'the version of the format; a reader refuses data of a version it does not read',
  }),
  storage: t('string', { minLength: 1, description: 'localStorage key for the ticks' }),
  bom: opt(bom),
  steps: opt(textSteps),
  boards: opt(record(ref('board', board))),
  assembly: opt(assembly),
  strings: opt(
    ref('strings', strings, {
      description: 'texts of the components in the language of the guide: each replaces the English text of its key',
    }),
  ),
});
const defs: Readonly<Record<string, Schema>> = { matrix, strings, note, point, board };
for (const [name, node] of refs)
  if (defs[name] !== node) throw new Error(`ref ${name} names another node than $defs.${name}`);

/** The schema of format 1, as schema/buildguide.schema.json holds it. */
export const schema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: `https://landinhaus.github.io/buildguide/schema/${FORMAT_VERSION}/buildguide.schema.json`,
  title: 'BuildGuide guide data',
  description:
    'One object per guide: the data of the BOM component and of the board components. Cross references (terminals, colors, limits) are checked by buildguide-check.mjs.',
  ...guide,
  $defs: defs,
};

/** The note of a step: plain text or text with a level. */
export type Note = Infer<typeof note>;
/** One line of the BOM; its tick key is `bom-<id>:<part>`. */
export type BomItem = Infer<typeof bomItem>;
export type Bom = Infer<typeof bom>;
/** One text step; its tick key is `step-<id>`. */
export type TextStep = Infer<typeof textStep>;
export type TextSteps = Infer<typeof textSteps>;
/** One wire or tube between two ends written `PART:terminal`; its tick key is `<prefix>-<no>:<a>:<b>`. */
export type Connection = Infer<typeof connection>;
export type BoardStep = Infer<typeof boardStep>;
export type ColorCode = Infer<typeof colorCode>;
export type PartKind = Infer<typeof partKind>;
export type Side = (typeof SIDES)[number];
export type Part = Infer<typeof part>;
export type Area = Infer<typeof area>;
/** One wiring or tubing board. */
export type Board = Infer<typeof board>;
/** A 4x4 transform in millimeters, column-major (16 numbers); the model's Z axis points up. */
export type Matrix = Infer<typeof matrix>;
export type AssemblyPart = Infer<typeof assemblyPart>;
export type Fastener = Infer<typeof fastener>;
export type AssemblyStep = Infer<typeof assemblyStep>;
export type AssemblyView = Infer<typeof assemblyView>;
/** The 3D assembly: binary STL models by key (paths relative to the data file), parts and fasteners placed in steps, camera presets. */
export type Assembly = Infer<typeof assembly>;
/** One guide: the data of the BOM, the text steps, the boards and the assembly. */
export type Guide = Infer<typeof guide>;

const show = (value: unknown): string => JSON.stringify(value);
const at = (path: string, key: string | number): string => (path ? `${path}.${key}` : String(key));
// what a value that is not of the node's type or not one of its values needs; '' for one that is
function mismatch(node: Schema, value: unknown): string {
  const types = node.type === undefined ? [] : [node.type].flat();
  if (types.length && !types.some((type) => IS[type](value))) return `needs ${types.join(' or ')}`;
  if (node.enum && !node.enum.includes(value)) return `${show(value)} is not ${node.enum.map(show).join(' or ')}`;
  return '';
}
function stringProblems(node: Schema, value: string): string[] {
  const found: string[] = [];
  if (node.minLength && !value) found.push('empty');
  if (node.pattern && !new RegExp(node.pattern, 'u').test(value))
    found.push(`is not ${PATTERN_TEXTS.get(node.pattern)}`);
  return found;
}
function numberProblems({ minimum, maximum, exclusiveMinimum }: Schema, value: number): string[] {
  const found: string[] = [];
  if (minimum !== undefined && value < minimum) found.push(`${value}, needs at least ${minimum}`);
  if (maximum !== undefined && value > maximum) found.push(`${value}, needs at most ${maximum}`);
  if (exclusiveMinimum !== undefined && value <= exclusiveMinimum)
    found.push(`${value}, needs more than ${exclusiveMinimum}`);
  return found;
}
function walkItems(node: Schema, items: unknown[], path: string, found: string[]): void {
  const count = `${path || 'guide'}: ${items.length} items, needs at`;
  if (node.minItems !== undefined && items.length < node.minItems) found.push(`${count} least ${node.minItems}`);
  if (node.maxItems !== undefined && items.length > node.maxItems) found.push(`${count} most ${node.maxItems}`);
  for (const [i, item] of items.entries()) {
    const itemNode = node.prefixItems?.[i] ?? node.items;
    if (itemNode) walk(itemNode, item, at(path, i), found);
  }
}
// the node a key's value is read against; false for a key the object does not take
function nodeOfKey(node: Schema, key: string): Schema | false | undefined {
  if (node.propertyNames && !node.propertyNames.enum.includes(key)) return false;
  return node.properties && Object.hasOwn(node.properties, key) ? node.properties[key] : node.additionalProperties;
}
function walkKeys(node: Schema, object: Record<string, unknown>, path: string, found: string[]): void {
  for (const key of node.required ?? []) if (!Object.hasOwn(object, key)) found.push(`${at(path, key)}: missing`);
  for (const [key, item] of Object.entries(object)) {
    const property = nodeOfKey(node, key);
    if (property === false) found.push(`${at(path, key)}: unknown key`);
    else if (property) walk(property, item, at(path, key), found);
  }
}
// adds the problems of value against node to found, in the order of the keywords; each keyword applies to values of its own type
function walk(node: Schema, value: unknown, path: string, found: string[]): void {
  if (node.$ref) walk(defs[node.$ref.slice('#/$defs/'.length)] as Schema, value, path, found);
  const add = (problem: string) => found.push(`${path || 'guide'}: ${problem}`);
  const wrong = mismatch(node, value);
  if (wrong) {
    add(wrong);
    return;
  }
  if (node.oneOf && node.oneOf.filter((choice) => !problemsOf(choice, value, path).length).length !== 1)
    add('matches not exactly one of its forms');
  if (typeof value === 'string') stringProblems(node, value).forEach(add);
  if (typeof value === 'number') numberProblems(node, value).forEach(add);
  if (Array.isArray(value)) walkItems(node, value, path, found);
  if (IS.object(value)) walkKeys(node, value as Record<string, unknown>, path, found);
}
function problemsOf(node: Schema, value: unknown, path: string): string[] {
  const found: string[] = [];
  walk(node, value, path, found);
  return found;
}
/** The problems of data against the schema, one line each, or an empty list when it matches. */
export const schemaProblems = (data: unknown): string[] => problemsOf(schema, data, '');

/** The problem with the data's format version, naming both versions, or '' when this module reads it. */
export function versionProblem(data: unknown): string {
  const version =
    data !== null && typeof data === 'object' ? (data as { formatVersion?: unknown }).formatVersion : undefined;
  if (version === FORMAT_VERSION) return '';
  return `formatVersion: ${version === undefined ? 'missing' : `${JSON.stringify(version)} is not readable`}, this check reads version ${FORMAT_VERSION}`;
}

const repeated = <T,>(values: T[]): T[] => [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];
// one line per id that `where` holds more than once
const twice = (where: string, ids: string[]): string[] => repeated(ids).map((id) => `${where} ${id} used twice`);
const has = (object: object, name: string): boolean => Object.hasOwn(object, name);
// a note object with a level the schema does not know (check() also runs on data no schema has seen)
const badLevel = (note: Note | undefined): note is Exclude<Note, string> =>
  !!note && typeof note === 'object' && !(LEVELS as readonly unknown[]).includes(note.level);
const noteProblems = (where: string, note: Note | undefined): string[] =>
  badLevel(note) ? [`${where} note level ${note.level} unknown`] : [];

// the part of a connection's end, or the problem of the end
function partAt(parts: Board['parts'], end: string): Part | string {
  const at = String(end).indexOf(':');
  if (at < 1) return `end ${end} is not PART:terminal`;
  const id = end.slice(0, at),
    pin = end.slice(at + 1),
    part = has(parts, id) ? parts[id] : undefined;
  if (!part) return `no part ${id}`;
  const pins = Object.values(part.ports || {}).flat();
  return pins.includes(pin) ? part : `${id} has no terminal ${pin}`;
}
function colorProblem(colors: Board['colors'], c: Connection): string {
  const color = has(colors, c.color) ? colors[c.color] : undefined;
  if (!color) return `unknown color ${c.color}`;
  return color.diode && String(c.a).split(':')[0] !== String(c.b).split(':')[0] ? 'diode ends on two parts' : '';
}
// the board's rules leave a connection out of the count per terminal: by the part's kind or the connection's color
function isExempt(rules: Board['rules'], part: Part, c: Connection): boolean {
  const exempt = rules?.exempt || {},
    kinds: (string | undefined)[] = exempt.kinds || [];
  return kinds.includes(part.kind) || (exempt.colors || []).includes(c.color);
}
// the terminals with more connections than the board's rule allows, by the numbers of their connections
function crowdedTerminals(key: string, ends: Record<string, string[]>, limit?: number): string[] {
  if (!limit) return [];
  return Object.entries(ends)
    .filter(([, nos]) => nos.length > limit)
    .map(([end, nos]) => `${key}: ${nos.length} connections on ${end} (${nos.join(', ')}), at most ${limit}`);
}
// the ends and the color of each connection, then the terminals with more connections than the board's rule allows
function checkConnections(key: string, board: Board, connections: Connection[]): string[] {
  const found: string[] = [];
  const parts = board.parts || {},
    colors = board.colors || {};
  const ends: Record<string, string[]> = {};
  for (const c of connections) {
    for (const end of [c.a, c.b]) {
      const part = partAt(parts, end);
      if (typeof part === 'string') found.push(`${key} ${c.no}: ${part}`);
      else if (!isExempt(board.rules, part, c)) (ends[end] ??= []).push(c.no);
    }
    const color = colorProblem(colors, c);
    if (color) found.push(`${key} ${c.no}: ${color}`);
  }
  return [...found, ...crowdedTerminals(key, ends, board.rules?.perTerminal)];
}
function checkBoard(key: string, board: Board): string[] {
  const parts = board.parts || {},
    steps = board.steps || [],
    connections = steps.flatMap((s) => s.connections || []);
  return [
    ...(board.title ? [] : [`${key}: title missing`]),
    ...twice(
      `${key}: step`,
      steps.map((s) => s.id),
    ),
    ...steps.flatMap((s) => noteProblems(`${key}: step ${s.id}`, s.note)),
    ...twice(
      `${key}: connection`,
      connections.map((c) => c.no),
    ),
    ...Object.entries(parts).flatMap(([id, part]) =>
      repeated(Object.values(part.ports || {}).flat()).map((pin) => `${key}: part ${id} repeats terminal ${pin}`),
    ),
    // the board draws connection n as cell 'c' + n, next to the parts' own ids
    ...connections
      .filter((c) => has(parts, `c${c.no}`))
      .map((c) => `${key}: part c${c.no} clashes with connection ${c.no}`),
    ...checkConnections(key, board, connections),
  ];
}
const isMatrix = (m: unknown): boolean => Array.isArray(m) && m.length === 16 && m.every(Number.isFinite);
// a placement moves and turns a model, nothing else: orthonormal axes without a mirror and the bottom row 0 0 0 1 (column-major);
// the tolerance lets hand-written decimals such as 0.7071 for 45 degrees pass
const RIGID = 1e-3;
function isRigid(m: number[]): boolean {
  const at = (i: number) => m[i] as number,
    near = (v: number, to: number) => Math.abs(v - to) <= RIGID;
  // the axes are the columns starting at 0 (x), 4 (y) and 8 (z)
  const dot = (a: number, b: number) => at(a) * at(b) + at(a + 1) * at(b + 1) + at(a + 2) * at(b + 2);
  const det =
    at(0) * (at(5) * at(10) - at(6) * at(9)) -
    at(1) * (at(4) * at(10) - at(6) * at(8)) +
    at(2) * (at(4) * at(9) - at(5) * at(8));
  return (
    [dot(0, 0), dot(4, 4), dot(8, 8)].every((v) => near(v, 1)) &&
    [dot(0, 4), dot(0, 8), dot(4, 8)].every((v) => near(v, 0)) &&
    det > 0 &&
    [3, 7, 11].every((i) => near(at(i), 0)) &&
    near(at(15), 1)
  );
}
// the problem of a placement matrix, or '' when it is one
const badMatrix = (m: unknown): string => {
  if (!isMatrix(m)) return 'needs 16 numbers';
  return isRigid(m as number[]) ? '' : 'is not a rotation and a translation (no scale, shear or mirror)';
};
// a model or download path stays below the data file's folder and on the site: no scheme, no root, no segment that starts with a dot except . itself (also percent-encoded, which URL resolves alike), no query;
// no leading space and no control character, since URL strips leading spaces and C0 characters and removes tab, CR and LF anywhere (' ../x.stl' resolves to ../x.stl)
const badPath = (path: unknown, extension = 'stl'): boolean =>
  typeof path !== 'string' ||
  path.startsWith(' ') ||
  // oxlint-disable-next-line typescript/no-misused-spread -- looks for control characters, so code points are what it needs
  [...path].some((c) => c < ' ') ||
  !new RegExp(String.raw`^[^/\\?#:][^\\?#:]*\.${extension}$`, 'i').test(path) ||
  path.split('/').some((s) => /^(\.|%2e)(?!$)/i.test(s));

function assemblyPartProblems(p: AssemblyPart, models: Assembly['models'], stepIds: string[]): string[] {
  const found: string[] = [];
  if (!has(models, p.model)) found.push(`no model ${p.model}`);
  if (!stepIds.includes(p.step)) found.push(`no step ${p.step}`);
  const matrix = p.matrix === undefined ? '' : badMatrix(p.matrix);
  if (matrix) found.push(`matrix ${matrix}`);
  const explode: unknown = p.explode;
  if (explode !== undefined && !(Array.isArray(explode) && explode.length === 3 && explode.every(Number.isFinite)))
    found.push('explode needs 3 numbers');
  return found.map((problem) => `assembly.${p.id}: ${problem}`);
}
function fastenerProblems(f: Fastener, models: Assembly['models'], partIds: string[]): string[] {
  const found: string[] = [];
  if (!has(models, f.model)) found.push(`has no model ${f.model}`);
  if (!partIds.includes(f.host)) found.push(`has no host part ${f.host}`);
  for (const [i, m] of (f.instances || []).entries()) {
    const matrix = badMatrix(m);
    if (matrix) found.push(`instance ${i + 1} ${matrix}`);
  }
  return found;
}
function checkAssembly(a: Assembly): string[] {
  const steps = a.steps || [],
    parts = a.parts || [],
    models = a.models || {};
  const stepIds = steps.map((s) => s.id),
    partIds = parts.map((p) => p.id);
  return [
    ...twice('assembly: step', stepIds),
    ...twice('assembly: part', partIds),
    ...steps.flatMap((s) => [
      ...(s.title ? [] : [`assembly.${s.id}: title missing`]),
      ...noteProblems(`assembly.${s.id}:`, s.note),
    ]),
    ...Object.entries(models)
      .filter(([, path]) => badPath(path))
      .map(([key]) => `assembly: model ${key} is not a relative .stl path`),
    ...(a.downloads || []).flatMap((d, i) =>
      badPath(d.file, '[0-9a-z]+') ? [`assembly: download ${i + 1} is not a relative file path`] : [],
    ),
    ...parts.flatMap((p) => assemblyPartProblems(p, models, stepIds)),
    ...(a.fasteners || []).flatMap((f, i) =>
      fastenerProblems(f, models, partIds).map((problem) => `assembly: fastener ${i + 1} ${problem}`),
    ),
  ];
}

function checkBom(items: BomItem[]): string[] {
  const found = twice(
    'bom: id',
    items.map((i) => i.id),
  );
  for (const i of items) {
    if (!i.part) found.push(`bom.${i.id}: part missing`);
    if (i.qty === undefined || i.qty === '') found.push(`bom.${i.id}: qty missing`);
  }
  return found;
}
function checkTextSteps(steps: TextStep[], bomIds: string[]): string[] {
  const found = twice(
    'steps: id',
    steps.map((s) => s.id),
  );
  for (const s of steps) {
    if (!s.title) found.push(`steps.${s.id}: title missing`);
    found.push(...noteProblems(`steps.${s.id}:`, s.note));
    for (const id of s.parts || []) if (!bomIds.includes(id)) found.push(`steps.${s.id}: no bom item ${id}`);
  }
  return found;
}
// tick keys start with the prefix: boards, the BOM, the text steps and the assembly must not share one
const TAKEN = { bom: 'the BOM', step: 'the steps', asm: 'the assembly' };
function checkPrefixes(boards: [key: string, board: Board][]): string[] {
  const prefixes = boards.map(([key, board]) => [key, board.prefix || key] as const);
  return [
    ...twice(
      'boards: prefix',
      prefixes.map(([, prefix]) => prefix),
    ),
    ...Object.entries(TAKEN).flatMap(([taken, owner]) =>
      prefixes.filter(([, prefix]) => prefix === taken).map(([key]) => `${key}: prefix ${taken} is taken by ${owner}`),
    ),
  ];
}
function checkBoardKeys(boards: [key: string, board: Board][], data: Guide): string[] {
  const keys = boards.map(([key]) => key);
  const found: string[] = [];
  // the combined guide's tab 'steps' is the text steps, not a board
  if (data.steps && keys.includes('steps')) found.push('boards: key steps is taken by the steps');
  // the hash pair assembly=<step> is the assembly's, with or without an assembly in this data, so the key stays free for it
  if (keys.includes('assembly')) found.push('boards: key assembly is reserved for the assembly');
  return found;
}

/** The problems of a guide that the schema cannot find, one line each, or only the version problem; an empty list when there are none. */
export function check(data: Guide): string[] {
  // data of another version is refused whole: its keys may mean something else
  const version = versionProblem(data);
  if (version) return [version];
  const items = data.bom?.items || [],
    boards = Object.entries(data.boards || {});
  return [
    ...(data.storage ? [] : ['storage: missing']),
    ...checkBom(items),
    ...checkTextSteps(
      data.steps?.items || [],
      items.map((i) => i.id),
    ),
    ...boards.flatMap(([key, board]) => checkBoard(key, board)),
    ...checkPrefixes(boards),
    ...(data.assembly ? checkAssembly(data.assembly) : []),
    ...checkBoardKeys(boards, data),
  ];
}

// true when a relative reference names no file below base: missing, a folder, or no path at all (such as an encoded slash or a
// name too long). A reference with a scheme (https:) or a root path is no file of the data's folder and is not checked
const missing = (reference: string, base: URL): boolean => {
  if (reference.startsWith('/') || /^[a-z][a-z\d+.-]*:/i.test(reference)) return false;
  try {
    return !statSync(fileURLToPath(new URL(reference, base))).isFile();
  } catch {
    return true;
  }
};

function missingAssemblyFiles(assembly: Assembly, dataFile: URL): string[] {
  const found: string[] = [];
  for (const [key, path] of Object.entries(assembly.models ?? {}))
    if (missing(path, dataFile)) found.push(`assembly: model ${key} file ${path} not found`);
  for (const [i, d] of (assembly.downloads ?? []).entries())
    if (missing(d.file, dataFile)) found.push(`assembly: download ${i + 1} file ${d.file} not found`);
  return found;
}
function missingImages(items: BomItem[], folder: URL): string[] {
  const found: string[] = [];
  for (const item of items)
    if (item.image && missing(item.image, folder)) found.push(`bom.${item.id}: image ${item.image} not found`);
  return found;
}
/** The files a guide names that are not on disk, one line each: the assembly's models and downloads, relative to the data file
 *  `file`, and with `assets` (the folder the page's assets URL points at) the BOM images. An empty list when all are there. */
export function assetProblems(data: Guide, file: string, assets?: string): string[] {
  const found = data.assembly ? missingAssemblyFiles(data.assembly, pathToFileURL(file)) : [];
  if (assets !== undefined)
    found.push(...missingImages(data.bom?.items ?? [], pathToFileURL(`${assets.replace(/\/*$/, '')}/`)));
  return found;
}

/** One file of a pinned third-party browser package (@joint/core, libavoid-js, three) resolved from node_modules. */
export interface VendorFile {
  /** Path under buildguide.js's folder, for example `vendor/joint/joint.min.js`. */
  readonly path: string;
  /** Resolved absolute path in the installed npm package. */
  readonly file: string;
  /** True for files a page fetches at run time, false for license notices. */
  readonly fetched: boolean;
}

/** Resolves the browser files of @joint/core, libavoid-js and three from this package's installed dependencies. */
export function vendorFiles(): VendorFile[] {
  const req = createRequire(import.meta.url);
  const rootOf = (pkg: string) => dirname(dirname(req.resolve(pkg)));
  const joint = rootOf('@joint/core'),
    libavoid = rootOf('libavoid-js'),
    three = rootOf('three');
  return [
    { path: 'vendor/joint/joint.min.js', file: join(joint, 'dist', 'joint.min.js'), fetched: true },
    { path: 'vendor/joint/LICENSE', file: join(joint, 'LICENSE'), fetched: false },
    { path: 'vendor/libavoid/index.js', file: join(libavoid, 'dist', 'index.js'), fetched: true },
    { path: 'vendor/libavoid/libavoid.wasm', file: join(libavoid, 'dist', 'libavoid.wasm'), fetched: true },
    { path: 'vendor/libavoid/LICENSE', file: join(libavoid, 'LICENSE'), fetched: false },
    { path: 'vendor/three/three.module.js', file: join(three, 'build', 'three.module.js'), fetched: true },
    { path: 'vendor/three/three.core.js', file: join(three, 'build', 'three.core.js'), fetched: true },
    { path: 'vendor/three/LICENSE', file: join(three, 'LICENSE'), fetched: false },
  ];
}

// the version first, then the schema; check() and the files on disk read data that matches the schema. A root that is no object keeps the schema's line
function problemsInFile(file: string, assets: string | undefined): string[] {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    return [(error as Error).message];
  }
  const version = IS.object(data) ? versionProblem(data) : '';
  if (version) return [version];
  const schema = schemaProblems(data);
  return schema.length ? schema : [...check(data as Guide), ...assetProblems(data as Guide, file, assets)];
}
// the command line's options, or undefined when it is not the documented use
function readArguments(args: string[]) {
  const at = args.indexOf('--assets'),
    assets = at < 0 ? undefined : args[at + 1];
  const files = args.filter((arg, i) => arg !== '--json' && (at < 0 || (i !== at && i !== at + 1)));
  // --assets needs its folder
  if (at >= 0 && (!assets || assets.startsWith('--'))) return undefined;
  if (!files.length || files.some((file) => file.startsWith('--'))) return undefined;
  return { json: args.includes('--json'), assets, files };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const options = readArguments(process.argv.slice(2));
  if (!options) {
    process.stderr.write('Use: buildguide-check.mjs [--json] [--assets dir] guide.json [...]\n');
    process.exit(2);
  }
  const results = options.files.map((file) => ({ file, problems: problemsInFile(file, options.assets) }));
  const lines = results.flatMap(({ file, problems }) => problems.map((problem) => `${basename(file)}: ${problem}\n`));
  if (options.json) process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
  else process.stderr.write(lines.join(''));
  // exitCode, not exit(): a pipe on macOS takes stdout asynchronously
  process.exitCode = lines.length ? 1 : 0;
}
