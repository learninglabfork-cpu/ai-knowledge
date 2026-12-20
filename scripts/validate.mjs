#!/usr/bin/env node
// Validates data/strategies.json and data/meta.json.
//   node scripts/validate.mjs            schema + duplicate checks + URL checks
//   node scripts/validate.mjs --offline  skip URL checks
// Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1 (Node >= 22.21) so fetch uses it.
// Exit code 1 if any schema error or dead link (404/410/5xx/DNS failure).
// 401/403/429 and bot-wall responses are reported as "check manually", not as dead.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const offline = process.argv.includes('--offline');
const strategies = JSON.parse(readFileSync(join(root, 'data/strategies.json'), 'utf8'));
const meta = JSON.parse(readFileSync(join(root, 'data/meta.json'), 'utf8'));

const errors = [];
const warnings = [];
const err = (id, msg) => errors.push(`${id}: ${msg}`);
const warn = (id, msg) => warnings.push(`${id}: ${msg}`);

const LEVELS = ['beginner', 'intermediate', 'advanced'];
const EVIDENCE = ['official', 'tested', 'community'];
const SOURCE_TYPES = ['official-docs', 'engineering-blog', 'github', 'x-post', 'article', 'paper', 'course'];
const ORIGINS = ['original', 'adapted'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NOT_VERBS = new Set(['the', 'a', 'an', 'how', 'why', 'what', 'when', 'your', 'this', 'that', 'on', 'for', 'with', 'to']);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

if (!Array.isArray(strategies)) {
  console.error('data/strategies.json must be an array');
  process.exit(1);
}

const ids = new Set();
const titles = new Map();
const categories = new Set();
for (const [i, s] of strategies.entries()) {
  const id = s.id ?? `#${i}`;
  if (!isStr(s.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.id)) err(id, 'id must be kebab-case');
  if (ids.has(s.id)) err(id, 'duplicate id');
  ids.add(s.id);

  if (!isStr(s.title)) err(id, 'missing title');
  else {
    const words = s.title.trim().split(/\s+/);
    if (words.length > 10) err(id, `title has ${words.length} words (max 10)`);
    if (NOT_VERBS.has(words[0].toLowerCase()) || !/^[A-Z]/.test(words[0])) err(id, `title should start with a capitalised verb: "${s.title}"`);
    const key = s.title.toLowerCase().replace(/[^a-z0-9 ]/g, '');
    if (titles.has(key)) err(id, `duplicate title with ${titles.get(key)}`);
    titles.set(key, id);
  }
  if (!isStr(s.summary)) err(id, 'missing summary');
  else if ((s.summary.match(/[.!?](\s|$)/g) || []).length > 2) warn(id, 'summary has more than 2 sentences');

  if (!Array.isArray(s.how_to) || s.how_to.length < 2 || s.how_to.length > 5 || !s.how_to.every(isStr)) err(id, 'how_to must be 2-5 non-empty strings');

  const ex = s.example;
  if (!ex || !isStr(ex.text)) err(id, 'example.text missing');
  else if (!ORIGINS.includes(ex.origin)) err(id, `example.origin must be one of ${ORIGINS.join('/')}`);
  if (ex && !['prompt', 'config', 'code'].includes(ex.kind)) err(id, 'example.kind must be prompt/config/code');

  if (!isStr(s.when_to_use)) err(id, 'missing when_to_use');
  if (!isStr(s.when_not_to_use)) err(id, 'missing when_not_to_use');
  if (!isStr(s.category)) err(id, 'missing category');
  else categories.add(s.category);
  if (!Array.isArray(s.tools) || s.tools.length === 0 || !s.tools.every(isStr)) err(id, 'tools must be a non-empty array of strings');
  if (!LEVELS.includes(s.level)) err(id, `level must be ${LEVELS.join('/')}`);
  if (!EVIDENCE.includes(s.evidence)) err(id, `evidence must be ${EVIDENCE.join('/')}`);
  if (s.disagreement !== undefined && s.disagreement !== null && !isStr(s.disagreement)) err(id, 'disagreement must be a string or null');

  if (!Array.isArray(s.sources) || s.sources.length === 0) err(id, 'needs at least one source');
  else {
    const urls = new Set();
    for (const src of s.sources) {
      if (!isStr(src.title)) err(id, 'source missing title');
      if (!isStr(src.url) || !/^https:\/\//.test(src.url)) err(id, `source url must be https: ${src.url}`);
      if (urls.has(src.url)) err(id, `duplicate source url ${src.url}`);
      urls.add(src.url);
      if (!isStr(src.publisher)) err(id, `source missing publisher: ${src.url}`);
      if (!SOURCE_TYPES.includes(src.type)) err(id, `source type must be one of ${SOURCE_TYPES.join('/')}: ${src.url}`);
      if (!(src.published === null || DATE.test(src.published))) err(id, `published must be YYYY-MM-DD or null: ${src.url}`);
      if (!DATE.test(src.accessed ?? '')) err(id, `accessed must be YYYY-MM-DD: ${src.url}`);
      if (src.type === 'github' && src.repo && !(src.repo.last_commit === null || DATE.test(src.repo.last_commit))) err(id, 'repo.last_commit must be a date or null');
      if (src.repo && !(src.repo.stars === null || Number.isInteger(src.repo.stars))) err(id, 'repo.stars must be an integer or null');
    }
    if (s.evidence === 'official' && !s.sources.some((x) => x.type === 'official-docs' || x.type === 'engineering-blog' || (x.type === 'github' && x.official))) {
      warn(id, 'evidence "official" but no official-docs/engineering-blog source');
    }
  }
}

if (categories.size < 6 || categories.size > 9) err('data', `expected 6-9 categories, found ${categories.size}: ${[...categories].join(', ')}`);

// trends.json (optional, written by scripts/fetch-trends.mjs; not part of the reviewed data)
const trendsPath = join(root, 'data/trends.json');
if (existsSync(trendsPath)) {
  const t = JSON.parse(readFileSync(trendsPath, 'utf8'));
  if (Number.isNaN(Date.parse(t.generated_at))) err('trends', 'generated_at must be an ISO timestamp');
  if (!Array.isArray(t.sources) || !Array.isArray(t.topics)) err('trends', 'sources and topics must be arrays');
  else for (const tp of t.topics) {
    if (!isStr(tp.id) || !isStr(tp.label) || !isStr(tp.q)) err('trends', `topic needs id, label and q: ${tp.id}`);
    if (!Array.isArray(tp.items) || !tp.items.length) err('trends', `topic ${tp.id} has no items`);
    else for (const it of tp.items) {
      if (!isStr(it.title) || !/^https:\/\//.test(it.url ?? '')) err('trends', `item in ${tp.id} needs a title and an https url`);
      if (!['hacker-news', 'github'].includes(it.source)) err('trends', `unknown item source in ${tp.id}: ${it.source}`);
    }
  }
}

// fundamentals.json (optional): concept explainers, e.g. machine learning basics
const fundPath = join(root, 'data/fundamentals.json');
const fundamentals = existsSync(fundPath) ? JSON.parse(readFileSync(fundPath, 'utf8')) : null;
if (fundamentals) {
  const F = fundamentals.concepts;
  if (!Array.isArray(fundamentals.areas) || !fundamentals.areas.every((a) => isStr(a.name) && isStr(a.intro))) err('fundamentals', 'areas must be [{name, intro}]');
  const areaNames = new Set((fundamentals.areas || []).map((a) => a.name));
  const fids = new Set();
  if (!Array.isArray(F) || !F.length) err('fundamentals', 'concepts must be a non-empty array');
  else for (const c of F) {
    const id = c.id || '(no id)';
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.id ?? '')) err(id, 'concept id must be kebab-case');
    if (fids.has(c.id) || ids.has(c.id)) err(id, 'duplicate id (concept ids must not repeat or match a strategy id)');
    fids.add(c.id);
    if (!isStr(c.term)) err(id, 'missing term');
    if (!areaNames.has(c.area)) err(id, `area must be one of the listed areas: ${c.area}`);
    if (!LEVELS.includes(c.level)) err(id, `level must be ${LEVELS.join('/')}`);
    if (!isStr(c.summary)) err(id, 'missing summary');
    else if ((c.summary.match(/[.!?](\s|$)/g) || []).length > 2) warn(id, 'summary is longer than 2 sentences');
    if (!Array.isArray(c.key_points) || c.key_points.length < 2 || c.key_points.length > 5 || !c.key_points.every(isStr)) err(id, 'key_points must have 2-5 items');
    if (c.in_practice !== null && c.in_practice !== undefined && !isStr(c.in_practice)) err(id, 'in_practice must be a string or null');
    if (!Array.isArray(c.related ?? [])) err(id, 'related must be an array');
    for (const r of c.related ?? []) if (!ids.has(r)) err(id, `related strategy not found: ${r}`);
    if (!Array.isArray(c.sources) || !c.sources.length) err(id, 'needs at least one source');
    else for (const src of c.sources) {
      if (!isStr(src.title) || !isStr(src.publisher)) err(id, `source needs title and publisher: ${src.url}`);
      if (!isStr(src.url) || !/^https:\/\//.test(src.url)) err(id, `source url must be https: ${src.url}`);
      if (!SOURCE_TYPES.includes(src.type)) err(id, `source type must be one of ${SOURCE_TYPES.join('/')}: ${src.url}`);
      if (!(src.published === null || DATE.test(src.published))) err(id, `published must be YYYY-MM-DD or null: ${src.url}`);
      if (!DATE.test(src.accessed ?? '')) err(id, `accessed must be YYYY-MM-DD: ${src.url}`);
    }
  }
  for (const c of F || []) for (const r of c.see_also ?? []) if (!fids.has(r)) err(c.id, `see_also concept not found: ${r}`);
}

// meta.json
if (!DATE.test(meta.last_updated ?? '')) err('meta', 'last_updated must be YYYY-MM-DD');
if (!Array.isArray(meta.start_here) || meta.start_here.length !== 7) err('meta', 'start_here must list exactly 7 entries');
else for (const e of meta.start_here) {
  if (!ids.has(e.id)) err('meta', `start_here id not found: ${e.id}`);
  if (!isStr(e.reason)) err('meta', `start_here ${e.id} needs a reason`);
}
if (!Array.isArray(meta.known_gaps) || meta.known_gaps.length === 0) err('meta', 'known_gaps must be a non-empty array');
if (Array.isArray(meta.category_order)) {
  for (const c of categories) if (!meta.category_order.includes(c)) err('meta', `category_order missing "${c}"`);
}

// URL checks
const manual = [];
const viaRaw = [];
const dead = [];
async function check(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  const headers = { 'user-agent': 'Mozilla/5.0 (compatible; ai-playbook-link-check/1.0)', accept: 'text/html,*/*' };
  try {
    let res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: ctl.signal, headers });
    if (res.status === 405 || res.status === 404 || res.status >= 500) {
      res = await fetch(url, { method: 'GET', redirect: 'follow', signal: ctl.signal, headers });
    }
    return res.status;
  } catch (e) {
    return `network error: ${e.cause?.code || e.name}`;
  } finally {
    clearTimeout(t);
  }
}

if (!offline) {
  const entries = [...strategies, ...(fundamentals?.concepts || [])];
  const all = [...new Set(entries.flatMap((s) => (s.sources || []).map((x) => x.url)))];
  const usedBy = (u) => entries.filter((s) => s.sources?.some((x) => x.url === u)).map((s) => s.id).join(', ');
  let next = 0;
  async function worker() {
    while (next < all.length) {
      const url = all[next++];
      let status = await check(url);
      // github.com file pages can be blocked for automated clients; the same file on
      // raw.githubusercontent.com proves it exists at that path.
      const gh = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
      if (gh && (status === 403 || status === 429)) {
        const raw = await check(`https://raw.githubusercontent.com/${gh[1]}/${gh[2]}/${gh[3]}`);
        if (typeof raw === 'number' && raw < 400) { viaRaw.push(url); continue; }
        if (raw === 404) status = 404;
      }
      if (status === 401 || status === 403 || status === 429 || status === 999) manual.push(`${status} ${url}  [${usedBy(url)}]`);
      else if (typeof status === 'number' && status < 400) continue;
      else dead.push(`${status} ${url}  [${usedBy(url)}]`);
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`Checked ${all.length} unique URLs (${viaRaw.length} github.com file links confirmed via raw.githubusercontent.com).`);
}

const sec = (title, list) => list.length && console.log(`\n${title} (${list.length})\n  ${list.join('\n  ')}`);
sec('Schema errors', errors);
sec('Warnings', warnings);
sec('Dead or unreachable links', dead);
sec('Check manually (blocked automated access: 401/403/429)', manual);
console.log(`\n${strategies.length} strategies, ${categories.size} categories${fundamentals ? `, ${fundamentals.concepts.length} fundamentals` : ""}. ${errors.length} errors, ${dead.length} dead links, ${manual.length} to check manually, ${warnings.length} warnings.`);
process.exit(errors.length || dead.length ? 1 : 0);
