# Supabase and PostgreSQL setup

[Conduit](../README.md) · [Migration](../supabase/migrations/202612210001_conduit.sql) · [Isolation test](../tests/db.test.mjs)

The repo ships a migration for **a new, disposable project**. The public demo uses temporary memory. CI applies the migration to a disposable PostgreSQL 17 service. The server connects directly to PostgreSQL. Do not expose the conduit schema through the Data API.

1. In the intended fresh project, review and apply [the migration](../supabase/migrations/202612210001_conduit.sql) using the SQL editor as a migration owner with CREATEROLE. It creates the conduit schema and a NOLOGIN runtime role. Naming collisions should stop the migration.
2. In a trusted Postgres administrative session, create a dedicated login, then supply its password interactively in psql with the command below. Keep the credential outside Git and avoid the postgres owner for app traffic.

```sql
create role conduit_app login noinherit nobypassrls;
grant conduit_runtime to conduit_app;
\password conduit_app
```

3. Use the project's [Connect dialog](https://supabase.com/docs/guides/database/connecting-to-postgres) for the direct connection or session pooler, substituting the dedicated username. For a shared pooler, retain the project suffix on the username. URL-encode the password. Set DATABASE_URL on the server. Provide PG_CA_FILE with the project's CA certificate path if necessary. Remove sslmode and options query parameters. The runtime enables certificate validation on remote connections.
4. Generate a unique random workspace secret, for example with `openssl rand -hex 32`. Set WORKSPACE_KEYS to a JSON object mapping each workspace name to its own secret. The local server will prompt for a key. Only bind externally by setting PUBLIC_ORIGIN to an exact HTTPS origin behind a trusted reverse proxy that preserves Host. Configure rate limits at the proxy.
5. Import fictional data first. Repeat the upload, confirm the same dataset ID, restart the service and verify the history remains. Use a different key and check that the previous run is absent.

## Isolation and limits

The server authenticates the key and chooses the workspace. Inside a transaction it assumes `conduit_runtime` and sets a transaction-local tenant identifier. RLS guards access to both tables. The database login is a trusted backend credential and can set the identifier, so never issue it to clients. The runtime can insert audit events but cannot update or delete them. The JSON snapshot also caches the event history for display.

A row lock and revision check serialize each workspace. External delivery runs outside that lock. The request claims a 90-second lease, sends an immutable packet, then checks its lease token before completing. Retry a stale delivery with the original run ID. The operator initiates retries with delays of 2, 4, 8 and 16 seconds. Five failed attempts block a run. Inspect the receiver before any manual repair. No autonomous worker or exactly-once network guarantee is assumed.

This pilot rewrites a bounded JSON snapshot per transaction. For larger deployments, normalize the datasets and runs, add retention and a worker queue, and require separate reviewer accounts. A workspace key grants full access to its workspace. The demo does not enforce a separate approving user.
