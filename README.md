# Splits docs

User-facing docs for [Splits](https://app.splits.org), built with [Vocs](https://vocs.dev). Every page serves two audiences: humans reading the HTML, and agents reading the auto-generated markdown twins (append `.md` to any URL, or fetch `/llms.txt` / `/llms-full.txt`).

## Where these are served

These pages are published at [splits.org/docs](https://splits.org/docs). The website ([0xSplits/website](https://github.com/0xSplits/website)) reverse-proxies `/docs` and everything under it to this deployment, so splits.org serves them same-origin. This project's own Vercel domains are the proxy origin, not the public URL.

The build sets `basePath: '/docs'`, so every route lives under that prefix on this deployment too, previews included. To view a pull request's changes, open `<preview-url>/docs`: the preview root is not a page and 404s.

## Local development

```bash
pnpm install
pnpm dev       # dev server, at localhost:5173/docs
pnpm build     # production build; validates every internal link
pnpm preview   # preview the build
```

For the Workspace Recovery prose pilot, put the [Vale release](https://github.com/vale-cli/vale/releases)
listed in [`.vale-version`](.vale-version) on `PATH`, then run `pnpm lint:prose --changed`.
It reports findings on changed lines relative to `origin/main`. Use `--base <ref>` for a different PR base
and `--blocking` to try the candidate gate locally. `pnpm lint:prose` without flags still checks Solutions.

## Environment

| Variable | Purpose |
|----------|---------|
| `WAKU_PUBLIC_AMPLITUDE_API_KEY` | Amplitude browser SDK key. Waku inlines it into the client bundle at build time, so it is set per Vercel environment (Production: the Splits Teams project, Preview: the Splits Dev project). Unset locally, which keeps the SDK off. |

## Rules

The full authoring ruleset lives in [CLAUDE.md](CLAUDE.md). The load-bearing ones:

- **Code is the source of truth.** Verify every behavioral claim against product source before writing it: `0xSplits/splits` (backend), `splits-teams` (web client), `splits-cli`, `splits-connect`, and `splits-contracts-monorepo`. Never extrapolate a product fact; if the code can't answer it, flag it for a human instead of guessing.
- **Every fact has exactly one canonical home.** Everywhere else links to it. Restated copies drift independently; that's how doc errors happen.
- **Definition first.** One H1 per page with a `# Title [subtitle]` summary, sections that mirror product surfaces, negative invariants stated explicitly, tables for matrix-shaped facts, numbered steps only where order matters.
- **No screenshots, no "Last updated" prose, no em dashes, no marketing jargon.** Every sentence must be falsifiable: cut anything that can be removed without losing meaning.

## Process

How these docs get updated, by humans or agents:

1. **Verify with subagents.** Fan out read-only agents per feature area against the source repos, requiring file:line evidence and an explicit "cannot verify" for anything the code doesn't answer.
2. **Act as the single final approver.** Re-check any surprising claim yourself in the primary source before writing it.
3. **Check the output.** Run `node scripts/check-prose.mjs <paths>` on touched prose, `pnpm build` for link validation, and read the `.md` twin (`curl localhost:5173/docs/<path>.md`); the twin is what agents consume. Twins, `llms.txt`, and `llms-full.txt` all live under the base path, locally and in production.
4. **Mind the URLs.** The sidebar lives in `vocs.config.ts` and URLs derive from file paths under `src/pages/`, so moving a file means grepping for inbound links first.
