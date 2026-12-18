# AI Playbook — Plan

Date started: 2026-12-17. Time window: 2026-06-17 onward, plus older pages that are still the vendor's current official guidance.

## Tools available
- `gh` (GitHub REST API) — works; used for repo stars / last-commit dates.
- `curl` from the container: github.com, raw.githubusercontent.com, www.anthropic.com reachable. docs.anthropic.com, platform.openai.com, ai.google.dev, x.com blocked by the network policy (access requested).
- WebSearch (web search) and a web-fetch subagent for reading pages.
- Playwright + Chromium for browser tests and screenshots.
- No X API or X MCP server is configured → X posts only via search results / articles, and only when the post text and URL were actually read.

## Sources (priority order)
1. Official docs & engineering blogs: Anthropic (docs, engineering blog), OpenAI (platform docs, cookbook, prompting guides), Google (Gemini API docs, Vertex AI prompt guides), Microsoft (Azure OpenAI / Learn), Meta (Llama docs), Mistral docs, GitHub Docs (Copilot).
2. GitHub: anthropics/anthropic-cookbook, openai/openai-cookbook, google-gemini/cookbook, anthropics/prompt-eng-interactive-tutorial, well-maintained agent/coding-agent repos. Stars + last commit recorded via API; repos with no commit in 6+ months skipped.
3. X: named practitioners and official accounts, only if text + direct URL can be read.

## Candidate categories (final set will follow the findings)
Prompt structure · Context engineering · Reasoning & output control · Agents & tool use · Coding agents · Evals & iteration · Cost & latency · Safety & reliability

Final categories (emerged from the findings): Prompt writing · Accuracy & reasoning · Context management · Agents & tools · Coding agents · Evals & iteration · Cost & latency · Safety & control.

## Data
`data/strategies.json` — schema per task brief. Validator `scripts/validate.mjs` (schema, duplicate IDs, URL resolution; 403/429 → "check manually").

## Design direction
"Field manual / reference index": off-white paper background, near-black ink, one accent (deep teal) plus evidence colours with text labels (never colour alone). Serif display face for titles via system stack (Iowan Old Style / Georgia), system sans for body, monospace for examples. Dense list of cards with left rule, sticky filter rail on desktop, drawer-like collapsible filters on mobile. No gradients, no emoji, no hero — header is a one-line title and the search box.

Build: `scripts/build.mjs` inlines JSON into `index.html` from `src/template.html` so the page works on `file://`.
