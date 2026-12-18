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
| `scripts/build.mjs` | Embeds the JSON into the template and writes `index.html` |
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

## Deploy

It is a single self-contained file, so any static host works:

- **GitHub Pages:** push to a branch, then Settings → Pages → deploy from that branch, root folder. `index.html` is served as the home page.
- **Netlify / Cloudflare Pages / S3:** upload the repository root (or just `index.html`); no build command.

Rebuild (`node scripts/build.mjs`) and commit `index.html` whenever the data changes.
