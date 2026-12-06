---
title: Claude Desktop
order: 22
group: Hosts
---

# Claude Desktop

Claude Desktop chat has no shell, so it reaches the vault through `metalmind mcp`, packaged as a Claude Desktop extension. This opens it for a one-click install:

```bash
metalmind stamp --host claude-desktop
```

The extension gives Claude Desktop recall, note reading and listing, note writes and daily items. It needs the watcher running on the same machine. claude.ai on the web and on mobile is not supported: it only takes remote MCP servers.
