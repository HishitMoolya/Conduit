# Conduit

**Review business data before it moves between systems.** Conduit maps CSV and JSON columns, separates exceptions from incomplete records and sends an approved list to a team inbox through the Model Context Protocol (MCP).

[**Open the live workbench**](https://conduit-hm.onrender.com/) · [Run the example client](examples/README.md) · [Integration guide](docs/integration.md) · [Pilot walkthrough](docs/pilot.md)

[![Conduit checks](https://github.com/HishitMoolya/Conduit/actions/workflows/verify.yml/badge.svg)](https://github.com/HishitMoolya/Conduit/actions/workflows/verify.yml)
[![Hosted demo smoke test](https://github.com/HishitMoolya/Conduit/actions/workflows/hosted.yml/badge.svg)](https://github.com/HishitMoolya/Conduit/actions/workflows/hosted.yml)

## Try the inventory workflow

[![Conduit inventory workbench with three products to route, one on hold and four clear](docs/workbench.jpg)](https://conduit-hm.onrender.com/)

Open the [demo](https://conduit-hm.onrender.com/) with the eight-row [stock export](examples/inventory.csv) already loaded. The free host may take a minute to start.

1. **Inspect the hold.** BOLT-60 has a blank count. Sending a reorder alert would assume the warehouse has none left.
2. **Review the transfer.** Three products are below their reorder points. LOOP-40 is exactly at its minimum and stays clear.
3. Select **Send exceptions**, then **View received data**. Check that the temporary inbox received only NOVA-08, ALTO-55 and MESA-22.

Use fictional data. Refreshing starts a new session. [See the mobile layout](docs/mobile.jpg).

## Run locally

Use Node.js 22.16 or later and npm. The default configuration needs no credentials.

```sh
git clone https://github.com/HishitMoolya/Conduit.git
cd Conduit
npm ci
npm start
```

Open [the local workbench](http://127.0.0.1:7860/). Confirming a transfer starts a separate MCP receiver that writes a JSON packet under `.data/inbox/`. The workspace resets on restart. The files stay on disk.

Prefer the terminal? Run `node examples/replay.mjs` to inspect both CSVs or add `--send` to verify delivery and replay in a temporary inbox. [See expected records](examples/README.md).

## Five workflows, one review process

Each row gets a decision. **Route** sends it for action after confirmation. **Hold** keeps it back for correction. **Clear** requires no action.

| Built-in sample | Routing rule | Route | Hold | Clear |
| --- | --- | ---: | ---: | ---: |
| Retail inventory | Available units below the reorder point | 3 | 1 | 4 |
| CRM ownership | Valid, unique email with no owner | 2 | 2 | 1 |
| Support response | Reply time exceeds the supplied target | 2 | 1 | 2 |
| Engineering triage | Open issue with zero comments | 3 | 0 | 1 |
| Custom threshold | Value above 100 in this example | 1 | 0 | 2 |

These counts come from [built-in fixtures](examples/exports.json). Engineering triage uses [four public issue snapshots](docs/pilot.md#data-provenance). The other records are fictional. The separate [contacts CSV](examples/contacts.csv) adds an invalid address to test how the importer handles it.

## Architecture

```mermaid
flowchart TD
    A["Workbench or external client"] -->|REST upload| B["Dataset snapshot"]
    A -->|MCP tools| C["Mapping and review"]
    B --> C
    C -->|Confirmed run| D["Delivery service"]
    C <--> E[("Memory or PostgreSQL")]
    D <--> E
    D -->|MCP| F["Temporary inbox, local inbox or Google Sheets"]
```

REST accepts datasets. MCP handles mapping, preview, inspection and delivery. Deterministic rules classify each row. A retry reuses the transfer ID so the receiver can recognize a repeated request.

| Where to go next | What you can verify |
| --- | --- |
| [Integration guide](docs/integration.md) | Upload limits, tool arguments, data sent and retry behavior |
| [Design decisions](docs/plan.md) | Why the pilot uses explicit rules and how to evaluate it with a team |
| [Operator guide](docs/pilot.md) | Recovery steps and optional Google Sheets setup |
| [Supabase guide](docs/supabase.md) | PostgreSQL workspace isolation, audit history and deployment limits |
| [Contributing](CONTRIBUTING.md) | Test commands, code locations and review checklist |

## Verification and scope

[GitHub Actions](https://github.com/HishitMoolya/Conduit/actions) runs rule and transport tests, replays both CSVs, applies the migration to disposable PostgreSQL 17 and exercises the browser UI. A [separate hosted test](tests/hosted.spec.mjs) checks the deployed sample from upload through receipt.

Conduit processes exported snapshots. It does not poll source systems or update their records. The public demo uses temporary memory. Google Sheets is an optional external destination with a simulated provider in CI.
