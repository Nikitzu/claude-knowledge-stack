---
title: Your first recall
order: 3
group: Start
---

# Your first recall

Save something, then ask for it back.

```bash
metalmind save "Host integrations never spawn a shell: desktop hosts have none."
metalmind recall "spawn a shell from a host integration"
```

Recall is a plain shell call, not an MCP tool, so it adds nothing to an agent's context until it runs. metalmind stamps a short instruction into each host so agents recall on their own before architecture, design, debugging or planning work.

## When a recall misses

The vault may use different words. Rephrase two or three times, or widen the search:

```bash
metalmind recall "shell in desktop hosts" --deep
metalmind recall "shell in desktop hosts" --expand
```
