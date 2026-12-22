// pnpm-workspace.yaml forces domutils 4 on Docusaurus and patches it. These consumers then run in no build of this
// repository: cheerio selectors (the blog feed) and pretty-error (webpack's HTML error page). Goes with the override.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

// the require function of the last package in a chain of dependencies, resolved the way each package resolves it
const from = (...chain) =>
  chain.reduce((parent, name) => createRequire(parent.resolve(name)), createRequire(import.meta.url));
const blog = ['@docusaurus/preset-classic', '@docusaurus/plugin-content-blog', 'cheerio'];
// by its package.json: the package has no main module
const errorPage = ['@docusaurus/core/package.json', 'html-webpack-plugin', 'pretty-error'];

test('css-select gets the fixed domutils', () => {
  for (const chain of [
    [...blog, 'cheerio-select', 'css-select'],
    [...errorPage, 'renderkid', 'css-select'],
  ]) {
    const entry = from(...chain).resolve('domutils');
    const { version } = JSON.parse(readFileSync(new URL('../package.json', pathToFileURL(entry)), 'utf8'));
    // 4.1.0 is the first version without the high advisories
    assert.match(version, /^4\.[1-9]/, `${chain.join(' > ')} > domutils ${version}`);
  }
});

test('cheerio selects', () => {
  const $ = from(...blog.slice(0, -1))('cheerio').load('<div><p class="a">one</p><p>two</p></div>');
  assert.equal($('p').text(), 'onetwo');
  // cheerio-select runs these itself
  assert.equal($('p:first').text(), 'one');
  assert.equal($('div:has(.a) > p:not(.a)').text(), 'two');
});

test('pretty-error renders an error with its stack', () => {
  const PrettyError = from(...errorPage.slice(0, -1))('pretty-error');
  const text = new PrettyError().render(new Error('boom'));
  assert.match(text, /boom/);
  assert.match(text, /domutils\.test\.mjs/);
});
