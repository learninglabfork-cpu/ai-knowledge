#!/usr/bin/env node
// Builds index.html from src/template.html by embedding data/*.json inline,
// so the page works when opened directly from disk (file://), where fetch() fails.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const strategies = JSON.parse(read('data/strategies.json'));
const meta = JSON.parse(read('data/meta.json'));
// Optional: automatically collected trend topics (scripts/fetch-trends.mjs).
// Optional: AI fundamentals (concept explainers).
const fundamentals = existsSync(join(root, 'data/fundamentals.json')) ? JSON.parse(read('data/fundamentals.json')) : null;
const trends = existsSync(join(root, 'data/trends.json')) ? JSON.parse(read('data/trends.json')) : null;

// Escape "<" so no string in the data can close the <script> element.
const payload = JSON.stringify({ strategies, meta, trends, fundamentals }).replace(/</g, '\\u003c');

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
console.log(`Built index.html with ${strategies.length} strategies (updated ${meta.last_updated})${fundamentals ? `, ${fundamentals.concepts.length} fundamentals` : ''}${trends ? `, ${trends.topics.length} trend topics (${trends.generated_at.slice(0, 10)})` : ''}.`);
