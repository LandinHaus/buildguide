// The smoke test the docs give to host sites (site/docs/testing.mdx shows this section), run against both example hosts.
// --8<-- [start:smoke]
import { test, expect } from '@playwright/test';

// your pages, each with the number of components on it
const PAGES = { 'example/wiring/': 1, 'example/assembly/': 1, 'example/all/': 3 };
// the root of a component; the panel inside a `guide` component does not count
const COMPONENT = '.ag-guide:not(.ag-tabbed *)';
const ERROR_TEXT =
  /Guide data unavailable|Unknown guide component|Board renderer unavailable|Router unavailable|3D view unavailable|Guide tabs did not load/;

for (const [path, components] of Object.entries(PAGES)) {
  test(`${path}: components mount without error`, async ({ page }) => {
    const problems = [];
    page.on('pageerror', (error) => problems.push(`error: ${error.message}`));
    page.on('requestfailed', (request) => problems.push(`failed: ${request.url()}`));
    page.on('response', (response) => {
      if (response.status() >= 400) problems.push(`${response.status()}: ${response.url()}`);
    });

    await page.goto(path);
    // a component sets its class and draws its canvas in one step: after this line every canvas is in the page
    await expect(page.locator(COMPONENT)).toHaveCount(components);
    for (const canvas of await page.locator('.ag-board-canvas, .ag-asm-canvas').all())
      await expect(canvas).toHaveAttribute('data-ready', 'true');
    await expect(page.locator('body')).not.toContainText(ERROR_TEXT);
    expect(problems).toEqual([]);
  });
}
// --8<-- [end:smoke]
