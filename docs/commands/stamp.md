---
title: stamp
order: 19
group: Commands
---

# stamp

Brings an install back in line with the metalmind version you have: rewrites the managed blocks in each host's files, the rules, agents and commands, the SessionStart hook, the shell aliases, the retrieval engine and the watcher service. Content outside metalmind's markers is left alone.

```bash
metalmind stamp
metalmind stamp --host claude
```

You rarely need to run it yourself. After an upgrade, the next metalmind command re-stamps whatever the new version changed and says so in one line.

| Flag | What it does |
|---|---|
| `--host <host>` | Stamp only these hosts: `claude`, `codex`, `cursor`, `antigravity`, `claude-desktop`, `both` or `all` |
| `--no-prompt` | Reuse the hosts chosen last time, without asking |
| `--with-mcp` | Also register `metalmind mcp` in Codex (off by default) |
| `--skip-watcher` | Leave the engine and the watcher service as they are |

When a step fails, `stamp` reports it and carries on with the rest. If the retrieval engine cannot be updated, the previous one keeps serving recall and `stamp` tells you to run it again.
