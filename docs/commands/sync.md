---
title: sync
order: 14
group: Commands
---

# sync

Commits and pushes the vault to its remote, and refuses change sets that look like lost notes.

```bash
metalmind sync -m "Add the vector store decision"
metalmind sync --dry-run
```

When it refuses, it names the guard that fired. Read it before anything else: `--force` is for when you have checked the change yourself.
