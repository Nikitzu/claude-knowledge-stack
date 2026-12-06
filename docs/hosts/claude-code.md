---
title: Claude Code
order: 20
group: Hosts
---

# Claude Code

`metalmind init --host claude` adds a session-start hook and a short block at the top of `~/.claude/CLAUDE.md`, so every new session knows the vault is there without being told.

After an upgrade the next metalmind command refreshes that block once. Refresh it any time with:

```bash
metalmind stamp --host claude
```
