#!/usr/bin/env node
// Collects this week's most-discussed AI stories (Hacker News) and fastest-rising
// new AI repositories (GitHub), groups them into topics by keyword, and writes
// data/trends.json for the "Top topics" section of the page.
//
// Everything here is collected automatically and is NOT reviewed: titles and
// descriptions are third-party text, stored and shown as plain text only.
//
// Usage: node scripts/fetch-trends.mjs [--days 7]
// Env:   GITHUB_TOKEN (optional, raises GitHub's rate limit; set automatically in Actions)
//        NODE_USE_ENV_PROXY=1 if you are behind an HTTPS proxy.
// If every source fails, the existing data/trends.json is left untouched.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'data/trends.json');
const argDays = process.argv.indexOf('--days');
const DAYS = argDays > -1 ? Number(process.argv[argDays + 1]) : 7;
const NOW = new Date();
const since = new Date(NOW.getTime() - DAYS * 864e5);
const sinceDate = since.toISOString().slice(0, 10);
const sinceRepoDate = new Date(NOW.getTime() - Math.max(DAYS, 14) * 864e5).toISOString().slice(0, 10);
const UA = 'ai-playbook-trends';

// Topic taxonomy. Order matters only for ties. `q` is a playbook search that the
// page uses to link each topic to related strategies (shown only if it matches).
const TOPICS = [
  { id: 'coding-agents', label: 'Coding agents', q: 'coding agent', re: /\b(claude code|codex|cursor|copilot|gemini cli|coding agents?|code agents?|vibe.?cod\w*|agentic coding|aider|windsurf|devin|code review bot|swe-?bench)\b/i },
  { id: 'mcp', label: 'MCP & tool use', q: 'MCP', re: /\b(mcp|model context protocol|tool[- ]?use|tool[- ]?calling|function[- ]?calling)\b/i },
  { id: 'agents', label: 'Agents & automation', q: 'agent', re: /\b(agents?|agentic|multi-agent|autonomous|computer[- ]use|browser[- ]use|workflow automation)\b/i },
  { id: 'skills-context', label: 'Context, memory & skills', q: 'context', re: /\b(context (window|engineering|management)|long[- ]context|memory|rag|retrieval|embeddings?|vector (db|database|search)|skills?\.md|agent skills|claude\.md|agents\.md)\b/i },
  { id: 'models', label: 'New model releases', q: 'model', re: /\b(gpt-?\d[\w.]*|claude (opus|sonnet|haiku|fable)[\w. ]*|opus \d|sonnet \d|gemini \d[\w.]*|llama ?\d*|mistral|qwen\d*|deepseek[\w-]*|grok ?\d*|kimi|glm-?\d*|phi-?\d|gemma ?\d*)\b/i },
  { id: 'open-weights', label: 'Open-weight & local models', q: 'local', re: /\b(open[- ]?weights?|open[- ]source (llm|model)s?|local (llm|model|ai)s?|on-?device|ollama|llama\.cpp|gguf|vllm|mlx|quantiz\w*|self-?host\w*)\b/i },
  { id: 'reasoning', label: 'Reasoning & thinking', q: 'reasoning', re: /\b(reasoning|thinking (model|mode|budget)|chain[- ]of[- ]thought|test[- ]time compute|inference[- ]time)\b/i },
  { id: 'evals', label: 'Evals & benchmarks', q: 'eval', re: /\b(evals?|evaluations?|benchmarks?|leaderboard|arena|llm[- ]as[- ]a?[- ]?judge|hallucinat\w*)\b/i },
  { id: 'safety', label: 'Safety, security & policy', q: 'safety', re: /\b(prompt injection|jailbreak\w*|alignment|ai safety|guardrails?|red[- ]team\w*|security|vulnerabilit\w*|regulation|ai act|copyright|lawsuit|privacy)\b/i },
  { id: 'multimodal', label: 'Image, video & voice', q: 'image', re: /\b(image (gen\w*|model)|video (gen\w*|model)|text[- ]to[- ](image|video|speech)|voice (agent|mode|model)|speech|tts|diffusion|sora|veo|midjourney|multimodal|vision (model|language))\b/i },
  { id: 'cost-infra', label: 'Cost, chips & infrastructure', q: 'cost', re: /\b(gpus?|nvidia|tpus?|inference cost|pricing|data ?cent(er|re)s?|compute|tokens? per second|latency|caching)\b/i },
];

// Only HN stories whose title looks AI-related are kept (search terms alone are noisy).
const AI_RE = /\b(ai|a\.i\.|llms?|gpt[\w.-]*|chatgpt|openai|anthropic|claude|gemini|deepmind|mistral|llama|deepseek|qwen|grok|copilot|cursor|codex|agentic|(ai|llm|coding) agents?|mcp|machine learning|neural|transformer|diffusion|inference|prompt\w*|rag|embeddings?|fine-?tun\w*|hugging ?face|ollama|model context protocol|language models?|foundation models?|genai|generative)\b/i;
const HN_TERMS = ['AI', 'LLM', 'GPT', 'OpenAI', 'Anthropic', 'Claude', 'Gemini', 'agent', 'model', 'MCP', 'open source model', 'coding'];
// Repos matching this are skipped: common star-farmed or off-topic patterns.
const SPAM_RE = /\b(uncensor\w*|jailbreak\w*|nsfw|crack(ed)?|free api|airdrop|crypto|trading|casino|bypass|unlimited (free|credits))\b/i;
const clean = (t) => t.replace(/\p{Extended_Pictographic}|\uFE0F/gu, '').replace(/\s+/g, ' ').trim();
const GH_TOPICS = ['llm', 'ai-agents', 'mcp', 'generative-ai', 'large-language-models', 'agents', 'ai'];

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json', ...headers }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.json();
}

async function fromHackerNews() {
  const ts = Math.floor(since.getTime() / 1000);
  const seen = new Map();
  for (const term of HN_TERMS) {
    const url = `https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=50&query=${encodeURIComponent(term)}&numericFilters=${encodeURIComponent(`created_at_i>${ts},points>40`)}`;
    const data = await getJson(url);
    for (const h of data.hits || []) {
      if (!h.title || seen.has(h.objectID) || !AI_RE.test(h.title)) continue;
      seen.set(h.objectID, {
        title: clean(h.title),
        url: h.url && /^https:\/\//.test(h.url) ? h.url : `https://news.ycombinator.com/item?id=${h.objectID}`,
        discussion: `https://news.ycombinator.com/item?id=${h.objectID}`,
        source: 'hacker-news',
        date: (h.created_at || '').slice(0, 10) || null,
        points: h.points ?? 0,
        comments: h.num_comments ?? 0,
        text: h.title,
      });
    }
  }
  return [...seen.values()];
}

async function fromGitHub() {
  const headers = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const seen = new Map();
  for (const topic of GH_TOPICS) {
    const q = `topic:${topic} created:>=${sinceRepoDate} stars:>=200 archived:false`;
    const data = await getJson(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=30`, headers);
    for (const r of data.items || []) {
      if (seen.has(r.full_name) || r.fork) continue;
      const desc = clean(r.description || '').slice(0, 200);
      if (SPAM_RE.test(`${r.full_name} ${desc}`)) continue;
      seen.set(r.full_name, {
        title: desc ? `${r.full_name}: ${desc}` : r.full_name,
        url: r.html_url,
        discussion: null,
        source: 'github',
        date: (r.created_at || '').slice(0, 10) || null,
        stars: r.stargazers_count ?? 0,
        text: `${r.full_name.replace(/[-_/]/g, ' ')} ${desc}`,
      });
    }
  }
  return [...seen.values()];
}

// New-repo star counts are easier to inflate than HN votes, so GitHub counts for less.
const weight = (it) => (it.source === 'github' ? 0.6 * Math.log2(1 + it.stars) : Math.log2(1 + it.points + it.comments / 2));

const results = await Promise.allSettled([fromHackerNews(), fromGitHub()]);
const sources = [
  { id: 'hacker-news', label: 'Hacker News', url: 'https://news.ycombinator.com/' },
  { id: 'github', label: 'GitHub', url: 'https://github.com/' },
].map((s, i) => ({ ...s, ok: results[i].status === 'fulfilled', items: results[i].status === 'fulfilled' ? results[i].value.length : 0, error: results[i].status === 'rejected' ? String(results[i].reason.message || results[i].reason).replace(/\?.*$/, '') : null }));
for (const s of sources) console.log(`${s.label}: ${s.ok ? `${s.items} items` : `failed (${s.error})`}`);

const items = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
if (!items.length) {
  console.error(existsSync(OUT) ? 'No items collected; keeping the existing data/trends.json.' : 'No items collected; data/trends.json not written.');
  process.exit(0);
}

// Each item counts toward one topic only: the first in TOPICS order that matches.
for (const it of items) it.topic = TOPICS.find((t) => t.re.test(it.text))?.id ?? null;
const topics = TOPICS.map((t) => {
  const hits = items.filter((it) => it.topic === t.id).sort((a, b) => weight(b) - weight(a));
  const score = hits.reduce((n, it) => n + weight(it), 0);
  const strip = ({ text, topic, ...rest }) => rest;
  return { id: t.id, label: t.label, q: t.q, score: Math.round(score * 10) / 10, mentions: hits.length, hn: hits.filter((h) => h.source === 'hacker-news').length, gh: hits.filter((h) => h.source === 'github').length, items: [...hits.filter((h) => h.source === 'hacker-news').slice(0, 3), ...hits.filter((h) => h.source === 'github')].slice(0, 4).map(strip) };
})
  .filter((t) => t.mentions >= 2)
  .sort((a, b) => b.score - a.score)
  .slice(0, 8);

const out = {
  generated_at: NOW.toISOString(),
  window_days: DAYS,
  since: sinceDate,
  method: 'Stories with 40+ points on Hacker News and new GitHub repositories (created in the last ' + Math.max(DAYS, 14) + ' days, 200+ stars) with AI topics, each matched to one topic by keywords in its title or description. Topics are ranked by the sum of log2(points) of their stories and 0.6 x log2(stars) of their repositories. Collected automatically and not reviewed.',
  sources,
  topics,
};
writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
console.log(`Wrote data/trends.json: ${topics.length} topics from ${items.length} items (${topics.map((t) => t.label).join(', ')}).`);
