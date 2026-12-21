# Conduit

[![Conduit checks](https://github.com/HishitMoolya/Conduit/actions/workflows/verify.yml/badge.svg)](https://github.com/HishitMoolya/Conduit/actions/workflows/verify.yml)
[![Hosted demo smoke test](https://github.com/HishitMoolya/Conduit/actions/workflows/hosted.yml/badge.svg)](https://github.com/HishitMoolya/Conduit/actions/workflows/hosted.yml)

Conduit maps and validates CSV and JSON exports, then sends flagged records to a team inbox through the Model Context Protocol (MCP). An operator reviews each transfer before it leaves. Retries reuse the same delivery ID.

For example, a warehouse export can contain both low stock and missing counts. Conduit routes the low-stock items to inventory planning and holds missing counts for correction. The same workflow handles duplicate contacts, support response times and engineering triage.

**[Open the live workbench](https://conduit-hm.onrender.com/)** · [Try the sample CSV](examples/inventory.csv)

In the public demo, click **Review transfer**, confirm, then expand **View received data**. Only the three low-stock rows should arrive. Refresh to start over. The free host can take a minute to wake up. Use only fictional information.

[Discovery and design](docs/plan.md) · [Pilot walkthrough](docs/pilot.md) · [Supabase setup](docs/supabase.md) · [Verification runs](https://github.com/HishitMoolya/Conduit/actions)

![Conduit showing three routed items, one held row and four clear records](docs/workbench.jpg)

[Mobile view](docs/mobile.jpg)

## Try it in two minutes

Use Node.js 22.16+ and npm. No API keys, hosted databases or paid model accounts are needed for the local demo.

```sh
git clone https://github.com/HishitMoolya/Conduit.git conduit
cd conduit
npm ci
npm start
```

Open [127.0.0.1:7860](http://127.0.0.1:7860). The first local visit loads a fictional stock report.

1. Click **Hold**. One record has an unknown quantity. Treating it as zero would cause an unnecessary purchase.
2. Inspect **Route**. Three SKUs are below their reorder points. **Review transfer** shows the full transfer count even when the table is filtered.
3. Confirm to write a review packet to `.data/inbox/` using a separate MCP process. Check the receipt and open **Run history**.
4. Switch to **Engineering triage** and load the sample. Try **Custom threshold** with a CSV containing `reference,metric` and set your own team and threshold.

The hosted demo isolates each page load with a random session identifier. Sessions expire after 20 idle minutes or on restart. The hosted inbox uses paired in-memory MCP transports and cannot write to a live spreadsheet. A session accepts up to 10 imports and 24 previews within a 400 KB workspace. Each import permits 100 rows and 32 KiB of parsed records. The [hosted check](.github/workflows/hosted.yml) exercises a fresh session against the deployed site.

The default local server is loopback-only. Its workspace resets after restart. Local inbox packets remain on disk. Use fictional information. The optional Google Sheets destination writes to a real spreadsheet when configured and confirmed.

## What the rules do

| Workflow | Rows | Route | Hold | Clear |
|---|---:|---:|---:|---:|
| Retail inventory | 8 | 3 | 1 | 4 |
| Contact ownership | 5 | 2 | 2 | 1 |
| Support response | 5 | 2 | 1 | 2 |
| Engineering triage | 4 | 3 | 0 | 1 |
| Custom values above 100 | 3 | 1 | 0 | 2 |

These are reproducible fixture counts, not customer outcomes. Engineering uses [four public issues](docs/pilot.md#data-provenance) from the MCP TypeScript SDK. The other examples are fictional. No model chooses which records to send.

### Try a CRM import

Download [the fictional contacts CSV](examples/contacts.csv), select **CRM ownership** and import the file. Both versions of Robin’s address should be held because they share the same normalized email. The invalid address also stays in review. Only Alex’s unassigned contact should reach the Sales ops queue.

## Architecture

The Node.js server accepts dataset uploads through REST. MCP tools handle mapping, previews, approval and delivery. For persistent workspaces, the included Supabase migration uses PostgreSQL row-level security and a separate audit table. The public demo keeps its data in memory.

```mermaid
flowchart TD
    UI[Workbench] -->|POST /v1/datasets| Intake[Dataset intake]
    UI -->|Streamable HTTP MCP| Tools[Conduit tools]
    Client[External MCP client] --> Tools
    Intake --> Store[(Workspace store)]
    Tools --> Rules[Mapping and rules]
    Rules --> Store
    Tools -->|Confirmed run| Lease[Delivery lease]
    Lease --> Store
    Lease -->|stdio MCP| Inbox[Local inbox]
    Lease -->|Demo MCP| Session[Temporary inbox]
    Lease -->|stdio MCP| Sheets[Google Sheets adapter]
```

**One REST operation.** `POST /v1/datasets` accepts a JSON envelope with a name and either an array of flat rows or a CSV string. The local server limits input to 256 KiB per request, 500 rows and 40 columns. Matching row payloads within a workspace return the existing dataset ID. A corrected export produces a new snapshot.

```sh
curl -X POST http://127.0.0.1:7860/v1/datasets \
  -H 'Content-Type: application/json' \
  -d '{"name":"North depot","rows":[{"sku":"R-52","available":3,"minimum":7}]}'
```

**MCP for operations.** Connect an MCP client over Streamable HTTP at `http://127.0.0.1:7860/mcp`. For protected workspaces provide the bearer key on every call. The UI and external clients share the same tools.

| Tool | Arguments | Result |
|---|---|---|
| `workspace` | none | Recipes, datasets, run summaries and destination |
| `mapping` | dataset, type | Suggested fields and sample rows |
| `preview` | dataset, type, map, optional options | Frozen decisions and counts |
| `inspect` | id | Decisions, activity and receipt |
| `deliver` | id, confirm set to true | Delivery attempt or prior receipt |

MCP is the application transport. Persistence uses PostgreSQL directly. The Sheets adapter itself talks to Google through its vendor API. There is no REST endpoint for listing, approving or exporting datasets.

## Checks and limits

Run `npm test` for rule checks, a simulated Sheets contract and an actual HTTP-to-stdio transfer. The database test is skipped without a dedicated local TEST_DATABASE_URL. CI applies the migration to a fresh PostgreSQL 17 container and runs that test. `npm run test:ui` uses installed Google Chrome via Playwright.

The pilot handles one exported snapshot at a time. It does not subscribe to Shopify, HubSpot, Zendesk or GitHub, and never modifies those systems. Only the Sheets connector can write externally. Review [deployment limits](docs/supabase.md#isolation-and-limits) before using with real customer data.
