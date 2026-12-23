import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXT, GRAPHICS, contrast } from './contrast-pairs.mjs';

// every --ag-* color is light-dark(light, dark) in buildguide.css; contrast-pairs.mjs lists the ones the stylesheet puts on each other
const css = readFileSync(new URL('../src/buildguide.css', import.meta.url), 'utf8');
const tokens = { light: {}, dark: {} };
for (const [, name, light, dark] of css.matchAll(/--ag-([\w-]+):\s*light-dark\((#[0-9a-f]+), (#[0-9a-f]+)\)/g)) {
  tokens.light[name] = light;
  tokens.dark[name] = dark;
}

const rgb = (hex) => {
  const full = hex.length === 4 ? Array.from(hex.slice(1), (c) => c + c).join('') : hex.slice(1);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
};
const ratio = (a, b) => contrast(rgb(a), rgb(b));

test('the dark tokens are the same set as the light ones', () => {
  assert.ok(Object.keys(tokens.light).length > 25);
  assert.deepEqual(Object.keys(tokens.dark), Object.keys(tokens.light));
});

for (const scheme of ['dark', 'light']) {
  test(`${scheme} tokens: text pairs reach 4.5, control borders, focus rings and drawn parts 3`, () => {
    const t = tokens[scheme],
      low = [];
    for (const [a, b] of TEXT) if (ratio(t[a], t[b]) < 4.5) low.push(`${a} on ${b}: ${ratio(t[a], t[b]).toFixed(2)}`);
    for (const [a, b] of GRAPHICS) if (ratio(t[a], t[b]) < 3) low.push(`${a} on ${b}: ${ratio(t[a], t[b]).toFixed(2)}`);
    assert.deepEqual(low, []);
  });
}
