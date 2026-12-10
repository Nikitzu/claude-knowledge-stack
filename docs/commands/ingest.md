---
title: ingest
order: 23
group: Commands
---

# ingest

Copies Claude Code's own auto-memory into the vault, so what it remembered on its own becomes searchable notes next to yours.

```bash
metalmind ingest auto-memory --dry-run
metalmind ingest auto-memory
```

It reads the topic files under `~/.claude/projects/*/memory/` and writes each one as a note in `Memory/`, named after its project and topic. `--dry-run` lists what it would write.

Running it again is safe. Unchanged files are skipped, and a note whose source changed is updated. If you edited a note in the vault and its source also changed, metalmind leaves both alone and names the note, so you can merge them by hand.
