---
title: decide
order: 15
group: Commands
---

# decide

Decision notes are rules a review tool checks every change against. They live in `Work/Decisions/`. An agent may draft one; only you lock it. Every subcommand reads JSON on stdin and writes JSON on stdout.

## Draft a decision

Drafting reads a plumb export and writes nothing to the vault.

```bash
metalmind decide draft < export.json > draft.json
```

## Lock it yourself

Read the draft, then save it from your own terminal. A saved decision is what plumb fails a commit for, so no agent saves one for you.

```bash
metalmind decide save < draft.json
```

## Check a change

plumb runs the check on each head it reviews and records a failed claim when a change breaks a locked decision. Point plumb at it in the repository's `.plumb/rules.yaml`:

```yaml
decisions:
  cmd: [metalmind, decide, check]
  timeout: 3m
```

## List what is in force

```bash
metalmind decide list
```
