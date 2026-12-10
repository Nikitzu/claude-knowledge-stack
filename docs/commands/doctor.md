---
title: doctor
order: 18
group: Commands
---

# doctor

Checks that metalmind can run here: the platform, Claude Code, Python, uv and git, and the config it was installed with. It prints one line per check, says what to run when one fails, and exits non-zero.

```bash
metalmind doctor
metalmind doctor --deep
```

`--deep` also checks the running install: that the watcher service is up, that the recall endpoint answers, the managed blocks stamped into each host, and the vault's supersede chains and code references.

## Is recall failing you?

```bash
metalmind doctor --recall-audit
metalmind doctor --recall-audit --recall-audit-days 30
```

Replays the recall log for the last 7 days (or the days you give) and lists the queries that found nothing or only weak hits. Those are the notes worth writing next.

The recall log is off by default, because it keeps your queries word for word, like shell history. It never leaves your machine. Turn it on or off with:

```bash
metalmind doctor --recall-log on
metalmind doctor --recall-log off
```

The setting survives `stamp` and upgrades.
