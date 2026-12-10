---
title: Prerequisites
order: 0
group: Start
---

# Prerequisites

The installer fails fast if anything is missing. Install these first.

## Platforms

| Platform | Status |
|---|---|
| macOS 14+ on Apple Silicon | Supported, tested in CI |
| Linux (Ubuntu 22.04+, Debian 12+) | Supported, tested in CI |
| Windows through WSL2 | Works through the Linux path; not tested in CI |
| Intel Macs | Not supported: the engine needs onnxruntime, which no longer ships for Intel Macs on current Python versions. `init` stops with this message. |
| Native Windows | Not supported |

Two commands are macOS-only: `notify` (macOS notifications) and `routine` (the end-of-day routine, scheduled through launchd). Everything else works the same on Linux.

## A markdown editor (optional but recommended)

[obsidian.md](https://obsidian.md/) or [Tolaria](https://tolaria.md/). Open or create a vault at your chosen path (default `~/Knowledge/`). The installer adds the expected folder structure and a managed block in the vault `CLAUDE.md` and `AGENTS.md`. Notes carry both `kind:` and `type:`, so either editor shows them typed, and `metalmind doctor` reports which of the two it finds.

## uv

Fast Python package manager from Astral. The wizard uses it to install `metamind-vault-rag` (and its embedded sqlite-vec + fastembed deps) into metalmind's own environment at `~/.metalmind/engine`, on Python 3.11 to 3.14; uv downloads a matching Python if none is installed.

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

Or `brew install uv`.

## Claude Code CLI

Install via the [official instructions](https://docs.claude.com/en/docs/claude-code/overview). Log in - `claude` on the command line should work. v2.1+ recommended.

## Python 3.11+

Usually present on macOS and modern Linux. `metalmind init` probes `python3`, `python3.13`, `python3.12`, and `python3.11` in that order.

## Everything else

`git`, `zsh` or `bash`, `curl`.

## Quick check

```bash
git --version && uv --version && python3 --version && claude --version
```

If all four print versions, you're ready. metalmind runs the entire retrieval stack in-process - no Docker, no daemon, no server.

To evaluate recall without installing the workflow layer, use `metalmind init --core`: memory surface only (recall, scribe, the stamped block, uninstall), skipping Serena, subagents, and team commands. Re-run `init` without the flag to add the rest later.

