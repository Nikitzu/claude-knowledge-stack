# Roadmap

> What's being worked on, what's next, and what isn't planned. Updated at each release.
>
> **Last updated:** 2026-12-09 · **Current release:** v0.33.0

metalmind is maintained by one person. This page exists so that's a known
quantity rather than a guess: you can see what's coming, what's stalled, and
what has been ruled out.

## Shipped since the last update (v0.25.2 to v0.33.0)

- **Decision notes for review tools (0.32.0).** `metalmind decide check | draft | save | list` keeps locked decisions in `Work/Decisions/`. A review tool such as plumb runs `decide check` on every change and fails a claim when the change breaks a locked decision. An agent may draft a decision; only you save one. 0.32.1 made `decide save` refuse any target outside `Work/Decisions/`.
- **Hosts with no shell (0.32.0).** `metalmind mcp` serves recall and vault writes over MCP stdio for Claude Desktop and the ChatGPT desktop app, with a one-click Claude Desktop extension. Claude Code, Codex and Cursor keep recall as a Bash call, with no tool schemas in every session.
- **One set of command names (0.33.0).** metalmind offers the classic names only: `recall`, `save`, `note`, `daily`, `sync`, `group`, `stamp`. `init` no longer asks for a theme.
- **The judge got more careful (0.26.0 to 0.27.0).** It now sees what a reader sees (title, kind, project, dates), and it hints when a new note replaces an older decision. See [judge](commands/judge.md).
- **Notes open typed in Tolaria (0.28.0, 0.30.0).** Notes carry `type:` beside `kind:`, and `note backfill-type` fixes older ones.
- **Upgrades apply themselves (0.29.0).** After `npm install -g metalmind@<new>` the next command re-stamps what the upgrade changed. Before, nothing changed until you ran `stamp`.
- **Removed:** the synod command and skill (0.31.0).

## Track record

99 releases since 2026-04-20. `CHANGELOG.md` carries the reasoning for each
one, not just the diff. Every performance claim traces to a harness in
`bench/` you can run yourself.

## Now

**Judge numbers on data nobody here wrote.** `bench/judge-relevance/` ran on
the maintainer vault only. LongMemEval and the adversarial set have not been
re-run under the judge, so the published third-party numbers still describe
plain hybrid retrieval.

**Drop the Python `[rerank]` extra.** 0.25.0 kept it for installs that
already had it. Nothing in the CLI ranks with it any more.

**Publish the Python engine to PyPI.** The engine installs today from a copy
bundled inside the npm package. Publishing it would let `uv` install and
upgrade it on its own. The work exists on a branch and is not merged.

## Next

- **Temporal recall.** Validity windows and `--as-of`, so a note can answer "what was true when this was written". Deferred in 0.12.0 until supersede chains exist in real use.
- **Session metrics.** An explicit `session end --summary-stdin` step; `/save` currently calls `daily add` directly.
- **Vault metrics.** Recall health over time rather than per query.
- **Scheduled ingest.** Auto-memory ingest on a timer instead of by hand.
- **Linux desktop parity.** `notify` and `routine install eod` are macOS-only; Linux needs systemd and notify-send adapters.

## Not planned

- **A hosted service.** There is no metalmind backend, and adding one would break the property that makes the tool safe to depend on: nothing to shut down.
- **Recall as an MCP tool in shell hosts.** Recall stays a Bash call in Claude Code, Codex and Cursor. `metalmind mcp` exists only for hosts that cannot run a shell.
- **Wrapping codegraph.** Within-repo code intelligence belongs to [codegraph](https://github.com/colbymchenry/codegraph). metalmind installs alongside it. See v0.15.0.
- **Re-adding a server backend.** The Qdrant + Ollama path was removed in v0.16.0 after the 50k benchmark showed in-process retrieval holds.
- **Morning routines.** The end-of-day routine covers the carry-forward case.

## If this goes unmaintained

The vault is plain markdown in your own directory. Obsidian still opens it,
`grep` still searches it, `git` still versions it. `metalmind uninstall`
removes the tool and never touches your notes. MIT licensed, and the
architecture decisions are written down in `docs/` and `CHANGELOG.md`
specifically so someone else, or a future you, can pick it up.
