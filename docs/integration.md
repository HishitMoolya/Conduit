# Integration guide

[Conduit](../README.md) · [Runnable client](../examples/replay.mjs) · [Operator guide](pilot.md)

An integration has two interfaces. Upload an export over HTTP, then use its dataset ID with the MCP client. The server keeps the original records in the workspace. The receiving team gets only the exceptions approved for transfer.

## 1. Upload a snapshot

Start the default local server with `npm start`. In a second shell, submit the following request.

```sh
curl -X POST http://127.0.0.1:7860/v1/datasets \
  -H 'Content-Type: application/json' \
  -d '{"name":"North depot","rows":[{"sku":"R-52","available":3,"minimum":7}]}'
```

Use a name of 1–90 characters and supply either a `rows` array of flat objects or a `csv` string containing a header and data. For protected workspaces, send the same `Authorization: Bearer <workspace-key>` header with the upload and all MCP requests. Keep the key outside source control.

| Response | Meaning |
| --- | --- |
| 201 | New dataset. Use the response's `id` as `dataset`. |
| 200 | Existing dataset. Identical serialized rows reuse the original ID even if the name changes. |
| 400 | Check the body, header names, CSV widths and limits. |
| 401 or 403 | Check the workspace key, host and origin. |

The default server accepts a 256 KiB request, up to 500 rows and 40 distinct columns. It stores up to 40 datasets and 120 runs per workspace. Correcting the source creates a new snapshot if the rows change.

## 2. Inspect and approve through MCP

Connect with Streamable HTTP at `http://127.0.0.1:7860/mcp`. [The client example](../examples/replay.mjs) shows the SDK calls. Use the structured result of each step.

| Tool | Arguments | Next step |
| --- | --- | --- |
| `workspace` | Empty object | Check the destination and available recipes. |
| `mapping` | `dataset`, `type` | Review suggested columns and up to three source rows. Resolve blank suggestions. |
| `preview` | `dataset`, `type`, `map`, optional `options` | Check the decisions. Retain the returned run ID. |
| `inspect` | `id` of the run | Read the decisions, activity and any receipt. |
| `deliver` | Run `id` and `confirm` set to true | Send after review. Check the returned status and receipt. |

For the example above, use type `stock` and the map `{"sku":"sku","available":"available","minimum":"minimum"}`. R-52 routes to Inventory because three units are below the minimum of seven.

Other types are `contacts`, `tickets`, `issues` and `custom`. For a custom rule, map `id` and `value`, then supply options such as `{"direction":"above","limit":48,"team":"Logistics"}`. Equality stays clear. [See field aliases and rules](../src/rules.mjs).

## 3. Verify delivery

The dataset ID identifies the serialized input. The run ID also depends on the decisions, mapping and destination. The transfer ID includes the workspace and run ID. Retrying a confirmed run keeps that transfer ID stable.

A packet includes its ID, team, type and a list of routed records. Each record contains the source row number, reference and reason. A reason may include numeric values. A reference may be an email address. Review recipient access before confirming.

| State | Operator action |
| --- | --- |
| `preview` | Check the full routed count, even if the table is filtered. |
| `sending` | Wait for completion. An interrupted attempt holds a lease for 90 seconds. |
| `failed` | Inspect the receiver first. Retry the original run after the delay of 2, 4, 8 or 16 seconds. |
| `blocked` | Five attempts failed. Reconcile the receiver before manual repair. |
| `sent` | Save the receipt. Reconfirming returns the recorded result. |

The service claims delivery in a transaction, releases the workspace lock, calls the receiver and checks the lease token before saving the result. A receiver may have written the packet even if its reply was lost. [Delivery code](../src/service.mjs) · [Receiver checks](../src/delivery.mjs) · [Recovery tests](../tests/core.test.mjs)

## Runtime boundaries

- **Hosted demo** uses a fresh session per page load and an in-memory MCP inbox. Sessions expire after 20 idle minutes or a restart. Limits are 10 imports, 24 previews and 400,000 bytes of state per session. Each upload allows 100 rows and 32 KiB of parsed rows.
- **Local default** uses loopback HTTP, memory for workspace state and a separate stdio MCP receiver for disk receipts.
- **Persistent workspace** uses [PostgreSQL](supabase.md) for state and audit events. Configure the destination independently. Only the [Sheets adapter](pilot.md#optional-google-sheets-destination) writes to an external service.
