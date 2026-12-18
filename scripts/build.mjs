#!/usr/bin/env node
// Builds index.html from src/template.html by embedding data/*.json inline,
// so the page works when opened directly from disk (file://), where fetch() fails.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const strategies = JSON.parse(read('data/strategies.json'));
const meta = JSON.parse(read('data/meta.json'));

// Escape "<" so no string in the data can close the <script> element.
const payload = JSON.stringify({ strategies, meta }).replace(/</g, '\\u003c');

const template = read('src/template.html');
if (!template.includes('/*__DATA__*/null')) {
  console.error('Template is missing the /*__DATA__*/null placeholder.');
  process.exit(1);
}
const html = template
  .replace('/*__DATA__*/null', () => payload)
  .replaceAll('__UPDATED__', meta.last_updated)
  .replaceAll('__COUNT__', String(strategies.length));

writeFileSync(join(root, 'index.html'), html);
console.log(`Built index.html with ${strategies.length} strategies (updated ${meta.last_updated}).`);
