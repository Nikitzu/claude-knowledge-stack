---
title: group
order: 21
group: Commands
---

# group

Groups several repositories so metalmind can answer questions across them: which service calls this endpoint, and where else does this type show up. It reads your source directly, with no index to build.

```bash
metalmind group create payments
metalmind group add payments ~/code/checkout-api
metalmind group add payments ~/code/web-shop
metalmind group query payments "/orders/{id}"
```

`query` returns the matching symbols and the edges between repositories. Each edge says how it was found, so you can judge how far to trust it:

| Edge | Found from |
|---|---|
| `INFERRED_ROUTE` | An HTTP call in one repo matched to a route in another, through an OpenAPI spec or a known Java client (RestTemplate, WebClient, Feign) |
| `INFERRED_NAME` | The same type or function name declared in two repos |
| `INFERRED_URL_LITERAL` | A URL string in the code. Off unless you pass `--include-literals`, since it is the least reliable |

## OpenAPI specs

Route matching is best with a spec. metalmind keeps specs on its own shelf and never writes into your repositories.

```bash
metalmind group capture-spec ~/code/checkout-api https://checkout.example.com/v3/api-docs
metalmind group spec-list
metalmind group spec-remove checkout-api
```

## Managing groups

`group list` shows every group and its repos; `group remove <name> <repo>` and `group delete <name>` undo the rest. For questions inside a single repository, use [codegraph](https://github.com/colbymchenry/codegraph).
