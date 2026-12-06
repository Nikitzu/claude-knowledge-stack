---
title: Codex
order: 21
group: Hosts
---

# Codex

`metalmind init --host codex` stamps the instructions into `~/.codex/AGENTS.md`. Codex CLI recalls with the same shell call as Claude Code.

`--with-mcp` also registers `metalmind mcp` in `~/.codex/config.toml`. The ChatGPT desktop app reads that file too, so this is how it reaches the vault. It stays opt-in because it gives Codex CLI the tool schemas as well.

```bash
metalmind init --host codex --with-mcp
```
