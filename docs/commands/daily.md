---
title: daily
order: 13
group: Commands
---

# daily

Daily notes hold the day's action items.

```bash
metalmind daily new --date tomorrow
metalmind daily add "Review the plumb verdict on 87b3ec2" --date next-workday
```

`--date` takes `tomorrow`, `next-workday` or `YYYY-MM-DD`. A date other than today must be given explicitly.
