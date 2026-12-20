# AI Playbook

A static, searchable reference of sourced strategies for getting better results from AI tools: prompting, context engineering, agents and tool use, coding agents, evals, cost and safety. Every strategy has steps, a copyable example, an evidence label and dated links to the sources it came from.

## View it

Open `index.html` in a browser. No server, build step or network connection is needed: the data is embedded in the page.

Useful URL forms:

- `index.html?q=caching` — search
- `index.html?cat=Coding%20agents&level=beginner` — filters (comma-separate several values: `ev=official,tested`)
- `index.html#s-<id>` — link straight to one strategy (it opens expanded)

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The built page (generated — do not edit by hand) |
| `src/template.html` | Page markup, styles and script |
| `data/strategies.json` | One object per strategy (schema below) |
| `data/meta.json` | Last-updated date, Start-here picks with reasons, method text, known gaps, category order |
| `data/fundamentals.json` | AI fundamentals: concept explainers (areas, concepts, full courses) |
| `data/trends.json` | Top topics of the week, collected automatically (not reviewed) |
| `scripts/build.mjs` | Embeds the JSON into the template and writes `index.html` |
| `scripts/fetch-trends.mjs` | Collects top AI stories (Hacker News) and new AI repos (GitHub) into `data/trends.json` |
| `scripts/refresh-repos.mjs` | Updates star counts and last-commit dates of cited GitHub repos |
| `.github/workflows/refresh.yml` | The weekly refresh (see below) |
| `scripts/validate.mjs` | Schema, duplicate and link checks |
| `scripts/test-browser.mjs` | Playwright end-to-end checks; `--shots` writes screenshots |
| `PLAN.md` | The research and design plan |

## Update the content

1. Edit `data/strategies.json` (and `data/meta.json` if Start here, gaps or the date change).
2. `node scripts/validate.mjs` — fix every error.
3. `node scripts/build.mjs` — regenerates `index.html`.
4. `node scripts/test-browser.mjs` — optional browser checks (needs Playwright + Chromium).

Strategy fields:

```jsonc
{
  "id": "kebab-case-unique",
  "title": "Starts with a verb, ten words or fewer",
  "summary": "One or two plain sentences.",
  "how_to": ["2 to 5 concrete steps"],
  "example": { "text": "copyable text", "kind": "prompt|config|code", "origin": "original|adapted" },
  "when_to_use": "…", "when_not_to_use": "…",
  "category": "one of the categories in meta.category_order",
  "tools": ["Claude Code", "Any LLM"],
  "level": "beginner|intermediate|advanced",
  "evidence": "official|tested|community",
  "disagreement": null,            // or a sentence describing where sources conflict
  "sources": [{
    "title": "…", "url": "https://…", "publisher": "…",
    "type": "official-docs|engineering-blog|github|x-post|article|paper",
    "published": "YYYY-MM-DD or null", "accessed": "YYYY-MM-DD",
    "repo": { "full_name": "owner/name", "stars": 12345, "last_commit": "YYYY-MM-DD" }  // GitHub sources only
  }]
}
```

Rules the content follows: open the actual source before citing it; never invent URLs, quotes, dates or numbers (use `null`); paraphrase, with any quote under 15 words and attributed; record disagreements instead of choosing silently.

## Validate

```bash
node scripts/validate.mjs
```

```bash
node scripts/validate.mjs --offline
```

The first form also requests every source URL (behind an HTTPS proxy, prefix it with `NODE_USE_ENV_PROXY=1` on Node 22.21 or later so `fetch` uses the proxy). github.com file links that answer 403 are confirmed through the same path on raw.githubusercontent.com. 404/410/5xx and DNS failures count as dead links and fail the run; 401/403/429 are listed under "check manually" because many sites block automated requests. The offline form checks only the schema.

## AI fundamentals

`data/fundamentals.json` holds the concept explainers shown in the "AI fundamentals" section. Areas include machine learning basics, how models learn, classic algorithms, neural networks, large language models, and evaluation & fairness.

Each concept has these fields:

- `id`, `term`, `area` (one of `areas[].name`) and `level`
- a `summary` of at most two sentences
- 2–5 `key_points`
- optional `in_practice` and `disagreement`
- `related` (playbook strategy ids) and `see_also` (other concept ids)
- `sources`, which use the same fields as strategy sources plus `updated`, the page's own last-updated date

Sources are course pages such as MIT OpenCourseWare and Google's ML courses, or vendor documentation. The same source rules apply: open the page, paraphrase, and invent nothing. The validator checks the schema, ids and cross-links, and includes these URLs in the link check.

## Weekly refresh (GitHub Actions)

`.github/workflows/refresh.yml` runs every Monday at 05:17 UTC, and on demand from the Actions tab (**Weekly refresh → Run workflow**).

**Job 1: refresh (free, always runs).** It:

1. collects the week's top AI topics (`scripts/fetch-trends.mjs`);
2. updates repo stats of cited sources (`scripts/refresh-repos.mjs`);
3. validates the data (a dead link is reported in the log but does not block);
4. rebuilds `index.html`, then commits and pushes to the branch it ran on.

It uses only the built-in `GITHUB_TOKEN`.

How Top topics works:

- **Sources:** Hacker News stories from the last 7 days with 40+ points and AI terms in the title, plus GitHub repos created in the last 14 days with 200+ stars and AI topics.
- **Grouping:** each item goes into one topic by keyword, such as Coding agents, MCP or New model releases.
- **Ranking:** topics rank by summed log2(points), plus 0.6 × log2(stars) for repos. Repos count for less because new-repo stars are easy to inflate.
- **Display:** the page shows the top 6 topics. Each links to the playbook strategies its search term matches.
- **Not reviewed:** these links are only a signal of what is being discussed, and the page labels them that way.
- **Tuning:** edit `TOPICS`, `AI_RE` and `SPAM_RE` in `scripts/fetch-trends.mjs`.
- **Failures:** if both sources fail, the previous `trends.json` is kept.

**Job 2: research (optional, costs API credits).** Claude ([claude-code-action](https://github.com/anthropics/claude-code-action)) reads official sources for guidance from the last 30 days. It follows the same source rules as the original build: read the actual page, invent nothing, record disagreements. It adds or fixes up to 5 strategies, runs the validator, and opens a pull request for you to review. It never merges.

- The job runs on the weekly schedule, or when you tick "research" on a manual run.
- It does nothing, and costs nothing, unless you add the secret.

To turn it on:

1. Settings → Secrets and variables → Actions → New repository secret: `ANTHROPIC_API_KEY`.
2. Settings → Actions → General → Workflow permissions: enable "Allow GitHub Actions to create and approve pull requests". The job needs this to open its PR.

## Deploy

It is a single self-contained file, so any static host works:

- **GitHub Pages:** push to a branch, then Settings → Pages → deploy from that branch, root folder. `index.html` is served as the home page.
- **Netlify / Cloudflare Pages / S3:** upload the repository root (or just `index.html`); no build command.

Rebuild (`node scripts/build.mjs`) and commit `index.html` whenever the data changes.
