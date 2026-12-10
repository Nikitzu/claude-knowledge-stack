---
title: routine
order: 24
group: Commands
---

# routine

Schedules metalmind to tidy your daily notes at the end of each workday. macOS only: it runs through launchd.

```bash
metalmind routine install eod
metalmind routine install eod --time 18:00
metalmind routine remove eod
```

The `eod` routine runs Monday to Friday at 17:30, or at the time you give. It moves today's unchecked items to the next workday's daily note and archives today's note. `routine remove eod` unschedules it.
