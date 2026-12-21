-- Fresh pilot database. Intentionally fail on an existing schema/role.
create schema conduit;
revoke all on schema conduit from public;
create role conduit_runtime nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema conduit to conduit_runtime;

create table conduit.workspaces (
  name text primary key check (name ~ '^[a-z0-9_-]{1,48}$'),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);
create table conduit.events (
  workspace text not null references conduit.workspaces(name),
  seq bigint not null,
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now(),
  primary key (workspace, seq)
);
alter table conduit.workspaces enable row level security;
alter table conduit.workspaces force row level security;
alter table conduit.events enable row level security;
alter table conduit.events force row level security;
revoke all on all tables in schema conduit from public;
grant select,insert,update on conduit.workspaces to conduit_runtime;
grant select,insert on conduit.events to conduit_runtime;
create policy workspace_isolation on conduit.workspaces to conduit_runtime
  using (name = current_setting('conduit.space', true))
  with check (name = current_setting('conduit.space', true));
create policy event_isolation on conduit.events to conduit_runtime
  using (workspace = current_setting('conduit.space', true))
  with check (workspace = current_setting('conduit.space', true));
