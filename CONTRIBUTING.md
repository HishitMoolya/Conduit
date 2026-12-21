# Contributing to Conduit

Start with a small export and the decision you expect for each row. Use invented identifiers, addresses and numbers. Keep access keys, real customer exports and service account files out of commits and screenshots.

## Run the checks

Use Node.js 22.16 or newer and npm. Run from the repository root with live database and spreadsheet credentials unset.

```sh
npm ci
npm test
node examples/replay.mjs --send
npm run test:ui
```

The replay uses a temporary inbox. The browser suite requires Google Chrome. The database test skips when `TEST_DATABASE_URL` is absent. [CI](.github/workflows/verify.yml) shows how to apply the migration and run the test on an empty, disposable PostgreSQL 17 instance. Never target an existing customer database.

## Where to make a change

| Change | Implementation | Check |
| --- | --- | --- |
| Column alias or business rule | [Rules](src/rules.mjs) | [Classification and boundary cases](tests/core.test.mjs) |
| Dataset import or MCP tool | [HTTP server](src/http.mjs) | [Transport test](tests/transport.test.mjs) |
| Confirmation, retry or receipt | [Service](src/service.mjs) and [adapters](src/delivery.mjs) | [Recovery and Sheets tests](tests/core.test.mjs) |
| Persistent state | [PostgreSQL store](src/postgres.mjs) and [migrations](supabase/migrations/) | [Workspace isolation](tests/db.test.mjs) |
| Demo session or workbench | [Demo store](src/demo.mjs) and [browser client](web/app.js) | [Session tests](tests/demo.test.mjs) and [browser tests](tests/browser.spec.mjs) |

## Before opening a pull request

1. Describe the operator's problem and the behavior before and after the change.
2. Include the smallest fictional input that reproduces it. For rule changes, check a routed row, a clear row and invalid or missing data.
3. For delivery changes, repeat the request and inspect both the receipt and destination. Check which fields leave the workspace.
4. Update the [examples](examples/README.md) and [integration guide](docs/integration.md) if inputs or outputs change. Include the checks you ran and any services you simulated.
