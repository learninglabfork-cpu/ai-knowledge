#!/usr/bin/env node
// Refreshes star counts and last-commit dates for GitHub sources in
// data/strategies.json via the GitHub REST API. It changes only repo.stars and
// repo.last_commit; it does not touch "accessed", because nothing is re-read.
//
// Env: GITHUB_TOKEN (recommended; set automatically in Actions), NODE_USE_ENV_PROXY=1 behind a proxy.
// A repo that cannot be fetched keeps its previous values.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(root, 'data/strategies.json');
const strategies = JSON.parse(readFileSync(FILE, 'utf8'));
const headers = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'ai-playbook-refresh' };
if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

const api = async (path) => {
  const res = await fetch(`https://api.github.com/${path}`, { headers, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${res.status} for ${path}`);
  return res.json();
};

const names = [...new Set(strategies.flatMap((s) => s.sources.filter((x) => x.repo?.full_name).map((x) => x.repo.full_name)))];
const info = new Map();
for (const name of names) {
  try {
    const repo = await api(`repos/${name}`);
    const [commit] = await api(`repos/${name}/commits?per_page=1&sha=${encodeURIComponent(repo.default_branch)}`);
    info.set(name, { stars: repo.stargazers_count, last_commit: (commit?.commit?.committer?.date || repo.pushed_at || '').slice(0, 10) || null });
  } catch (e) {
    console.warn(`Skipped ${name}: ${e.message}`);
  }
}

let changed = 0;
for (const s of strategies) for (const src of s.sources) {
  const i = src.repo && info.get(src.repo.full_name);
  if (!i) continue;
  if (src.repo.stars !== i.stars || src.repo.last_commit !== i.last_commit) changed++;
  src.repo.stars = i.stars;
  if (i.last_commit) src.repo.last_commit = i.last_commit;
}
if (changed) writeFileSync(FILE, JSON.stringify(strategies, null, 2) + '\n');
console.log(`Refreshed ${info.size}/${names.length} repos; ${changed} source entries changed.`);
