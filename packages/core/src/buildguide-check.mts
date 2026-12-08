#!/usr/bin/env node
// Checks a guide's data before it is published: BOM lines, text steps, every board connection and the assembly's references
// against its parts, terminals, colors and the board's per-terminal limit.
// Use: node buildguide-check.mjs guide.json [...]   (exit 1 and one line per problem)
import { readFileSync, realpathSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

// The guide data, as schema/buildguide.schema.json describes it

/** The keys of the texts the components show or speak. `strings` in the guide, in a board or in the mount options replaces the
 *  English text of the keys it names (the table is in buildguide.ts); `noScript` and `unavailable` are also the plugins' messages. */
export const STRING_KEYS = [
  'saved', 'notSaved', 'exportProgress', 'importProgress', 'progressFile', 'resetProgress', 'undo', 'imported', 'importedNotSaved', 'notProgress',
  'tooLarge', 'reset', 'resetNotSaved', 'restored', 'restoredNotSaved', 'toolsFailed', 'checked', 'allChecked', 'whatChecked', 'parts', 'steps',
  'connections', 'print', 'exportCsv', 'exportFailed', 'bom', 'find', 'search', 'showParts', 'all', 'missing', 'done', 'noMatch', 'filter', 'qty',
  'component', 'specification', 'quantity', 'group', 'components', 'link', 'enlarge', 'image', 'close', 'zoomFailed', 'stepsTitle', 'usesParts',
  'note', 'caution', 'warning', 'stepsOf', 'fullscreen', 'exitFullscreen', 'zoomOut', 'zoomIn', 'fit', 'show', 'visible', 'thisStep',
  'selectedConnection', 'allConnections', 'from', 'to', 'cable', 'ringEnd', 'plainEnd', 'markChecked', 'isChecked', 'loading', 'previous',
  'nextStep', 'nextConnection', 'lastConnection', 'inStep', 'allOf', 'connection', 'boardLabel', 'connectionLabel', 'ringAt', 'checkedLabel',
  'noRenderer', 'noRouter', 'number', 'color', 'size', 'yes', 'no', 'byStep', 'stepOf', 'playStep', 'playAll', 'stop', 'views',
  'fasteners', 'loadingView', 'noViewer', 'viewerLabel', 'guide', 'tabsFailed', 'unknown', 'unavailable', 'noScript',
] as const;
export type Strings = Record<(typeof STRING_KEYS)[number], string>;
/** `[x, y]` or `[width, height]` in board units. */
export type Point = [number, number];
/** The note of a step: plain text or text with a level. */
export type Note = string | { level: 'note' | 'caution' | 'warning'; text: string };
/** One line of the BOM; its tick key is `bom-<id>:<part>`. */
export interface BomItem { id: string; group: string; part: string; spec?: string; qty: number | string; image?: string; imageAlt?: string; link?: string }
export interface Bom { note?: string; export?: string; linkLabel?: string; items: BomItem[] }
/** One text step; its tick key is `step-<id>`. */
export interface TextStep { id: string; title: string; text?: string; note?: Note; parts?: string[] }
export interface TextSteps { title?: string; note?: string; items: TextStep[] }
/** One wire or tube between two ends written `PART:terminal`; its tick key is `<prefix>-<no>:<a>:<b>`. */
export interface Connection { no: string; a: string; b: string; color: string; la?: string; lb?: string; cable?: string; size?: string }
export interface BoardStep { id: string; title: string; note?: Note; connections: Connection[] }
export interface ColorCode { line: string; outline: string; swatch?: string; width?: number; diode?: boolean }
export interface PartKind {
  fill?: string; stroke?: string; rx?: number; round?: boolean; inset?: number; offset?: { top?: number; bottom?: number };
  pins?: Record<string, string>; band?: boolean | string; diodeLoop?: 'around';
}
export type Side = 'left' | 'right' | 'top' | 'bottom';
export interface Part { kind?: string; name?: string; sub?: string; color?: string; at: Point; size: Point; ports: Partial<Record<Side, string[]>> }
export interface Area { title: string; at: Point; size: Point; color?: string; frame?: boolean; glands?: [number, string][] }
/** One wiring or tubing board. */
export interface Board {
  title: string;
  label?: string;
  size: Point;
  prefix?: string;
  scope?: 'step' | 'all';
  single?: boolean;
  listAll?: boolean;
  listColor?: boolean;
  legend?: (string | { text: string; key?: 'diode' })[];
  colors: Record<string, ColorCode>;
  kinds?: Record<string, PartKind>;
  rules?: { perTerminal?: number; exempt?: { kinds?: string[]; colors?: string[] } };
  areas?: Record<string, Area>;
  props?: { name: string; at: Point; size: Point }[];
  parts: Record<string, Part>;
  steps: BoardStep[];
  /** Texts of this board, over the guide's own: words such as from, to and cable can differ between boards. */
  strings?: Partial<Strings>;
}
/** A 4x4 transform in millimeters, column-major (16 numbers); the model's Z axis points up. */
export type Matrix = number[];
export interface AssemblyPart { id: string; title: string; model: string; color?: string; step: string; matrix?: Matrix; explode?: [number, number, number] }
export interface Fastener { model: string; kind?: string; host: string; order?: number; explode?: number; instances: Matrix[] }
export interface AssemblyStep { id: string; title: string; text?: string; note?: Note }
export interface AssemblyView { title: string; azimuth: number; elevation: number; zoom?: number }
/** The 3D assembly: binary STL models by key (paths relative to the data file), parts and fasteners placed in steps, camera presets. */
export interface Assembly { note?: string; models: Record<string, string>; parts: AssemblyPart[]; fasteners?: Fastener[]; steps: AssemblyStep[]; views?: AssemblyView[] }

/** One guide: the data of the BOM, the text steps, the boards and the assembly. */
export interface Guide {
  $schema?: string;
  /** The version of the format the data is written in. */
  formatVersion: typeof FORMAT_VERSION;
  storage: string;
  bom?: Bom;
  steps?: TextSteps;
  boards?: Record<string, Board>;
  assembly?: Assembly;
  /** Texts of the guide's components by key, for a guide in another language. */
  strings?: Partial<Strings>;
}

/** The format version this module reads; a reader refuses data of any other version whole. */
export const FORMAT_VERSION = 1;
/** The problem with the data's format version, naming both versions, or '' when this module reads it. */
export function versionProblem(data: unknown): string {
  const version = data !== null && typeof data === 'object' ? (data as { formatVersion?: unknown }).formatVersion : undefined;
  if (version === FORMAT_VERSION) return '';
  return `formatVersion: ${version === undefined ? 'missing' : `${JSON.stringify(version)} is not readable`}, this check reads version ${FORMAT_VERSION}`;
}

const repeated = <T,>(values: T[]): T[] => [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];
const has = (object: object, name: string): boolean => Object.hasOwn(object, name);
const LEVELS: unknown[] = ['note', 'caution', 'warning'];
// a note object with a level the schema does not know (the check also runs on data no schema has seen)
const badLevel = (note: Note | undefined): note is Exclude<Note, string> => !!note && typeof note === 'object' && !LEVELS.includes(note.level);

function checkBoard(key: string, board: Board): string[] {
  const found: string[] = [];
  if (!board.title) found.push(`${key}: title missing`);
  const parts = board.parts || {}, colors = board.colors || {};
  const steps = board.steps || [];
  const connections = steps.flatMap((s) => s.connections || []);
  for (const id of repeated(steps.map((s) => s.id))) found.push(`${key}: step ${id} used twice`);
  for (const s of steps) if (badLevel(s.note)) found.push(`${key}: step ${s.id} note level ${s.note.level} unknown`);
  for (const no of repeated(connections.map((c) => c.no))) found.push(`${key}: connection ${no} used twice`);
  for (const [id, part] of Object.entries(parts)) {
    for (const pin of repeated(Object.values(part.ports || {}).flat())) found.push(`${key}: part ${id} repeats terminal ${pin}`);
  }
  // the board draws connection n as cell 'c' + n, next to the parts' own ids
  for (const c of connections) if (has(parts, `c${c.no}`)) found.push(`${key}: part c${c.no} clashes with connection ${c.no}`);
  const ends: Record<string, string[]> = {};
  const exempt = board.rules?.exempt || {}, exemptKinds: (string | undefined)[] = exempt.kinds || [];
  for (const c of connections) {
    for (const end of [c.a, c.b]) {
      const at = String(end).indexOf(':');
      if (at < 1) { found.push(`${key} ${c.no}: end ${end} is not PART:terminal`); continue; }
      const id = end.slice(0, at), pin = end.slice(at + 1), part = has(parts, id) ? parts[id] : undefined;
      if (!part) { found.push(`${key} ${c.no}: no part ${id}`); continue; }
      if (!Object.values(part.ports || {}).flat().includes(pin)) { found.push(`${key} ${c.no}: ${id} has no terminal ${pin}`); continue; }
      if (!exemptKinds.includes(part.kind) && !(exempt.colors || []).includes(c.color)) { const nos = ends[end] ?? []; nos.push(c.no); ends[end] = nos; }
    }
    const color = has(colors, c.color) ? colors[c.color] : undefined;
    if (!color) found.push(`${key} ${c.no}: unknown color ${c.color}`);
    else if (color.diode && String(c.a).split(':')[0] !== String(c.b).split(':')[0]) found.push(`${key} ${c.no}: diode ends on two parts`);
  }
  const limit = board.rules?.perTerminal;
  if (limit) for (const [end, nos] of Object.entries(ends)) {
    if (nos.length > limit) found.push(`${key}: ${nos.length} connections on ${end} (${nos.join(', ')}), at most ${limit}`);
  }
  return found;
}
const isMatrix = (m: unknown): boolean => Array.isArray(m) && m.length === 16 && m.every(Number.isFinite);
// a placement moves and turns a model, nothing else: orthonormal axes without a mirror and the bottom row 0 0 0 1 (column-major);
// the tolerance lets hand-written decimals such as 0.7071 for 45 degrees pass
const RIGID = 1e-3;
function isRigid(m: number[]): boolean {
  const at = (i: number) => m[i] as number, near = (v: number, to: number) => Math.abs(v - to) <= RIGID;
  // the axes are the columns starting at 0 (x), 4 (y) and 8 (z)
  const dot = (a: number, b: number) => at(a) * at(b) + at(a + 1) * at(b + 1) + at(a + 2) * at(b + 2);
  const det = at(0) * (at(5) * at(10) - at(6) * at(9)) - at(1) * (at(4) * at(10) - at(6) * at(8)) + at(2) * (at(4) * at(9) - at(5) * at(8));
  return [dot(0, 0), dot(4, 4), dot(8, 8)].every((v) => near(v, 1)) && [dot(0, 4), dot(0, 8), dot(4, 8)].every((v) => near(v, 0)) && det > 0
    && [3, 7, 11].every((i) => near(at(i), 0)) && near(at(15), 1);
}
// the problem of a placement matrix, or '' when it is one
const badMatrix = (m: unknown): string => !isMatrix(m) ? 'needs 16 numbers' : isRigid(m as number[]) ? '' : 'is not a rotation and a translation (no scale, shear or mirror)';
// a model path stays below the data file's folder and on the site: no scheme, no root, no .. segment (also percent-encoded, which URL resolves alike), no query;
// no leading space and no control character, since URL strips leading spaces and C0 characters and removes tab, CR and LF anywhere (' ../x.stl' resolves to ../x.stl)
const badModel = (path: unknown): boolean => typeof path !== 'string' || path.startsWith(' ') || [...path].some((c) => c < ' ') || !/^[^/\\?#:][^\\?#:]*\.stl$/i.test(path) || path.split('/').some((s) => /^(\.|%2e){2}$/i.test(s));

function checkAssembly(a: Assembly): string[] {
  const found: string[] = [];
  const steps = a.steps || [], parts = a.parts || [], models = a.models || {};
  const stepIds = steps.map((s) => s.id), partIds = parts.map((p) => p.id);
  for (const id of repeated(stepIds)) found.push(`assembly: step ${id} used twice`);
  for (const id of repeated(partIds)) found.push(`assembly: part ${id} used twice`);
  for (const s of steps) {
    if (!s.title) found.push(`assembly.${s.id}: title missing`);
    if (badLevel(s.note)) found.push(`assembly.${s.id}: note level ${s.note.level} unknown`);
  }
  for (const [key, path] of Object.entries(models)) if (badModel(path)) found.push(`assembly: model ${key} is not a relative .stl path`);
  for (const p of parts) {
    if (!has(models, p.model)) found.push(`assembly.${p.id}: no model ${p.model}`);
    if (!stepIds.includes(p.step)) found.push(`assembly.${p.id}: no step ${p.step}`);
    const matrix = p.matrix === undefined ? '' : badMatrix(p.matrix);
    if (matrix) found.push(`assembly.${p.id}: matrix ${matrix}`);
    if (p.explode !== undefined && !(Array.isArray(p.explode) && p.explode.length === 3 && p.explode.every(Number.isFinite))) found.push(`assembly.${p.id}: explode needs 3 numbers`);
  }
  for (const [i, f] of (a.fasteners || []).entries()) {
    if (!has(models, f.model)) found.push(`assembly: fastener ${i + 1} has no model ${f.model}`);
    if (!partIds.includes(f.host)) found.push(`assembly: fastener ${i + 1} has no host part ${f.host}`);
    for (const [j, m] of (f.instances || []).entries()) { const matrix = badMatrix(m); if (matrix) found.push(`assembly: fastener ${i + 1} instance ${j + 1} ${matrix}`); }
  }
  return found;
}

/** The problems of a guide that the schema cannot find, one line each, or only the version problem; an empty list when there are none. */
export function check(data: Guide): string[] {
  // data of another version is refused whole: its keys may mean something else
  const version = versionProblem(data);
  if (version) return [version];
  const found: string[] = [];
  if (!data.storage) found.push('storage: missing');
  const items = data.bom?.items || [];
  for (const id of repeated(items.map((i) => i.id))) found.push(`bom: id ${id} used twice`);
  for (const i of items) {
    if (!i.part) found.push(`bom.${i.id}: part missing`);
    if (i.qty === undefined || i.qty === '') found.push(`bom.${i.id}: qty missing`);
  }
  const steps = data.steps?.items || [], bomIds = items.map((i) => i.id);
  for (const id of repeated(steps.map((s) => s.id))) found.push(`steps: id ${id} used twice`);
  for (const s of steps) {
    if (!s.title) found.push(`steps.${s.id}: title missing`);
    if (badLevel(s.note)) found.push(`steps.${s.id}: note level ${s.note.level} unknown`);
    for (const id of s.parts || []) if (!bomIds.includes(id)) found.push(`steps.${s.id}: no bom item ${id}`);
  }
  const boards = Object.entries(data.boards || {});
  for (const [key, board] of boards) found.push(...checkBoard(key, board));
  // tick keys start with the prefix: boards, the BOM ('bom'), the text steps ('step') and the assembly ('asm') must not share one
  const prefixes = boards.map(([key, board]) => [key, board.prefix || key] as const);
  for (const prefix of repeated(prefixes.map(([, p]) => p))) found.push(`boards: prefix ${prefix} used twice`);
  for (const [key, prefix] of prefixes) if (prefix === 'bom') found.push(`${key}: prefix bom is taken by the BOM`);
  for (const [key, prefix] of prefixes) if (prefix === 'step') found.push(`${key}: prefix step is taken by the steps`);
  for (const [key, prefix] of prefixes) if (prefix === 'asm') found.push(`${key}: prefix asm is taken by the assembly`);
  if (data.assembly) found.push(...checkAssembly(data.assembly));
  // the combined guide's tab 'steps' is the text steps, not a board
  if (data.steps && boards.some(([key]) => key === 'steps')) found.push('boards: key steps is taken by the steps');
  // the hash pair assembly=<step> is the assembly's, with or without an assembly in this data, so the key stays free for it
  if (boards.some(([key]) => key === 'assembly')) found.push('boards: key assembly is reserved for the assembly');
  return found;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  if (process.argv.length < 3) { process.stderr.write('Use: buildguide-check.mjs guide.json [...]\n'); process.exit(2); }
  let failed = false;
  for (const file of process.argv.slice(2)) {
    // the data is not validated against the schema here: check() reads it as the schema describes it
    for (const problem of check(JSON.parse(readFileSync(file, 'utf8')) as Guide)) {
      process.stderr.write(`${basename(file)}: ${problem}\n`);
      failed = true;
    }
  }
  process.exit(failed ? 1 : 0);
}
