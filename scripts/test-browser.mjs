#!/usr/bin/env node
// End-to-end checks of index.html in headless Chromium (Playwright).
//   node scripts/test-browser.mjs [--shots]   (--shots also writes screenshots to screenshots/)
// Opens the page over file:// exactly as a visitor would.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';

// require() resolves a globally installed Playwright (NODE_PATH); ESM import would not.
const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pageUrl = pathToFileURL(join(root, 'index.html')).href;
const data = JSON.parse(readFileSync(join(root, 'data/strategies.json'), 'utf8'));
const meta = JSON.parse(readFileSync(join(root, 'data/meta.json'), 'utf8'));
const shots = process.argv.includes('--shots');

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
const page = await ctx.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(e.message));

await page.goto(pageUrl);
const countText = () => page.locator('#count').textContent();
const cardCount = () => page.locator('#cards > li').count();

ok((await cardCount()) === data.length, `renders all ${data.length} cards`);
ok((await page.locator('#start-list li').count()) === 7, 'Start here lists 7 strategies');

// Top topics (only when data/trends.json exists)
let trends = null;
try { trends = JSON.parse(readFileSync(join(root, 'data/trends.json'), 'utf8')); } catch {}
if (trends && trends.topics.length) {
  const nTopics = await page.locator('#trend-list > li').count();
  ok(await page.locator('#trends').isVisible() && nTopics === Math.min(6, trends.topics.length), `Top topics shows ${nTopics} topics above Start here`);
  const box = async (sel) => (await page.locator(sel).boundingBox()).y;
  ok((await box('#trends')) < (await box('#start')), 'Top topics comes before Start here');
  ok(/not reviewed/.test(await page.locator('#trends-note').textContent()), 'Top topics is labelled as not reviewed');
  const rel = page.locator('#trend-list button[data-q]').first();
  if (await rel.count()) {
    const q = await rel.getAttribute('data-q');
    await rel.click();
    await page.waitForTimeout(300);
    const n = await cardCount();
    ok((await page.inputValue('#q')) === q && n > 0 && n < data.length, `"related strategies" searches the playbook for "${q}" (${n})`);
    await page.fill('#q', '');
    await page.waitForTimeout(200);
  }
}

// Search
const probe = data.find((s) => s.tools.includes('Claude Code')) || data[0];
const word = probe.title.split(/\s+/).find((w) => w.length > 5).replace(/[^a-z]/gi, '');
await page.fill('#q', word);
await page.waitForTimeout(200);
const nSearch = await cardCount();
ok(nSearch > 0 && nSearch < data.length, `search "${word}" narrows results (${nSearch})`);
ok(page.url().includes('q=' + encodeURIComponent(word)) || page.url().includes('q=' + word), 'search is stored in the URL');
await page.fill('#q', 'zzqqxx-no-match');
await page.waitForTimeout(200);
ok(await page.locator('#empty').isVisible(), 'empty state appears for a nonsense query');
await page.click('#empty [data-clear-all]');
ok((await cardCount()) === data.length, 'empty-state "clear" restores everything');

// Combined filters
const cat = data[0].category;
await page.locator(`#facets input[data-facet="cat"][value="${cat}"]`).check();
const nCat = await cardCount();
await page.locator('#facets input[data-facet="ev"][value="official"]').check();
const nBoth = await cardCount();
const expected = data.filter((s) => s.category === cat && s.evidence === 'official').length;
ok(nBoth === expected && nBoth <= nCat, `category + evidence filters combine (got ${nBoth}, expected ${expected})`);
ok(page.url().includes('cat=') && page.url().includes('ev=official'), 'filters stored in the URL');
const levelCountShown = await page.locator('#facets input[data-facet="level"][value="beginner"]').locator('xpath=..').locator('.n').textContent();
const levelExpected = data.filter((s) => s.category === cat && s.evidence === 'official' && s.level === 'beginner').length;
ok(Number(levelCountShown) === levelExpected, `facet counts reflect other filters (beginner: ${levelCountShown})`);

// Reload keeps state
await page.reload();
ok((await cardCount()) === expected, 'state restored from URL after reload');
await page.click('#clear');
ok((await cardCount()) === data.length && !page.url().includes('?'), 'clear-all resets filters and URL');

// Expand + copy
const first = page.locator('#cards > li').first();
await first.locator('[data-toggle]').click();
ok(await first.locator('.detail').isVisible(), 'card expands');
ok((await first.locator('[data-toggle]').getAttribute('aria-expanded')) === 'true', 'aria-expanded updates');
await first.locator('[data-copy]').click();
const firstId = (await first.getAttribute('id')).slice(2);
const clip = await page.evaluate(() => navigator.clipboard.readText());
ok(clip === data.find((s) => s.id === firstId).example.text, 'copy button copies the example text');

// Direct link
const target = data[data.length - 1];
await page.goto(pageUrl + '?cat=' + encodeURIComponent(data[0].category === target.category ? 'none' : data[0].category) + '#s-' + target.id);
await page.waitForTimeout(200);
ok(await page.locator(`#s-${target.id} .detail`).isVisible(), 'direct link opens its strategy, even when filtered out');

// Start-here link
await page.goto(pageUrl);
await page.locator('#start-list a').first().click();
const sid = meta.start_here[0].id;
ok(await page.locator(`#s-${sid} .detail`).isVisible(), 'Start here link expands target strategy');

// AI fundamentals (only when data/fundamentals.json exists)
let fund = null;
try { fund = JSON.parse(readFileSync(join(root, 'data/fundamentals.json'), 'utf8')); } catch {}
if (fund) {
  await page.goto(pageUrl);
  const nC = () => page.locator('#fund-list details.concept').count();
  ok((await nC()) === fund.concepts.length, `Fundamentals renders all ${fund.concepts.length} concepts`);
  const area = fund.areas[2].name;
  await page.locator(`#area-btns button[data-area="${area}"]`).click();
  const inArea = fund.concepts.filter((c) => c.area === area).length;
  ok((await nC()) === inArea && (await page.locator(`#area-btns button[data-area="${area}"]`).getAttribute('aria-pressed')) === 'true', `area filter "${area}" shows ${inArea} concepts`);
  await page.locator('#area-btns button[data-area=""]').click();
  await page.fill('#fq', 'gradient');
  const ng = await nC();
  ok(ng > 0 && ng < fund.concepts.length, `concept search "gradient" narrows to ${ng}`);
  await page.fill('#fq', '');
  await page.fill('#q', 'attention');
  await page.waitForTimeout(200);
  ok(await page.locator('#fund-jump').isVisible(), 'main search offers matching fundamentals');
  await page.click('#fund-jump');
  ok((await page.inputValue('#fq')) === 'attention' && (await nC()) > 0, 'jumping to fundamentals carries the search over');
  await page.fill('#q', ''); await page.fill('#fq', ''); await page.dispatchEvent('#fq', 'input');
  const withSee = fund.concepts.find((c) => c.see_also.length);
  await page.goto(pageUrl + '#c-' + withSee.id);
  await page.waitForTimeout(200);
  ok(await page.locator(`#c-${withSee.id}`).evaluate((d) => d.open), 'a #c- link opens that concept');
  await page.locator(`#c-${withSee.id} a[data-concept="${withSee.see_also[0]}"]`).click();
  ok(await page.locator(`#c-${withSee.see_also[0]}`).evaluate((d) => d.open), '"See also" opens the linked concept');
  await page.goto(pageUrl);
}

// Keyboard
await page.goto(pageUrl);
await page.keyboard.press('/');
ok(await page.evaluate(() => document.activeElement.id === 'q'), '"/" focuses search');
await page.keyboard.type('cach');
await page.keyboard.press('Escape');
ok((await page.inputValue('#q')) === '', 'Escape clears search');
await page.focus('#facets input');
await page.keyboard.press('Space');
ok((await cardCount()) < data.length, 'filters operable with keyboard (Space toggles checkbox)');
await page.keyboard.press('Space');
let tabbedToToggle = false;
for (let i = 0; i < 200 && !tabbedToToggle; i++) {
  await page.keyboard.press('Tab');
  tabbedToToggle = await page.evaluate(() => document.activeElement?.hasAttribute('data-toggle'));
}
ok(tabbedToToggle, 'Tab reaches card toggle buttons');
await page.keyboard.press('Enter');
ok(await page.evaluate(() => document.activeElement.getAttribute('aria-expanded') === 'true'), 'Enter expands a card');
const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
ok(outline !== 'none', `focused element has a visible outline (${outline})`);

// Theme toggle
await page.click('#theme');
ok((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'theme toggle sets light');
await page.click('#theme');
ok((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'theme toggle sets dark');
await page.click('#theme');

// Narrow viewport: no horizontal overflow
await page.setViewportSize({ width: 360, height: 800 });
await page.goto(pageUrl);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
ok(overflow <= 0, `no horizontal scroll at 360px (overflow ${overflow}px)`);

ok(consoleErrors.length === 0, `no console errors${consoleErrors.length ? ': ' + consoleErrors.join(' | ') : ''}`);

if (shots) {
  mkdirSync(join(root, 'screenshots'), { recursive: true });
  for (const scheme of ['light', 'dark']) {
    for (const width of [360, 1440]) {
      const c = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, deviceScaleFactor: 2 });
      const p = await c.newPage();
      await p.goto(pageUrl + '#s-' + meta.start_here[0].id);
      await p.waitForTimeout(150);
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.screenshot({ path: join(root, 'screenshots', `${width}-${scheme}.png`), fullPage: false });
      await p.evaluate((id) => document.getElementById('s-' + id).scrollIntoView(), meta.start_here[0].id);
      await p.screenshot({ path: join(root, 'screenshots', `${width}-${scheme}-card.png`), fullPage: false });
      await c.close();
    }
  }
  console.log('Screenshots written to screenshots/');
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
