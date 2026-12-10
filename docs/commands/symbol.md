---
title: symbol
order: 22
group: Commands
---

# symbol

Finds where a symbol is declared and prints the file and line of each declaration.

```bash
metalmind symbol OrderService
metalmind symbol OrderService --exact
metalmind symbol OrderService --group payments --json
```

It searches the current repository, or every repository in a [group](group.md) with `--group`. Names match as substrings unless you pass `--exact`. `--json` prints the matches for scripts and agents. There is no index to build: it reads the source each time.
