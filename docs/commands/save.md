---
title: save
order: 11
group: Commands
---

# save

Saves an insight to the vault. metalmind proposes the title, folder and links.

```bash
metalmind save "Release tags must match the package version" --tag release --project metalmind
```

- `-t, --title` overrides the inferred title.
- `--tag` adds a front matter tag; repeat it for more.
- `-p, --project` sets the project.
