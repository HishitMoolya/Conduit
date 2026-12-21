# Reproduce a transfer

Run these commands from the repository root with Node.js 22.16 or later. Use a clean shell without `DATABASE_URL` or `CONDUIT_SHEET`. Demo mode refuses live connections.

```sh
npm ci
node examples/replay.mjs
node examples/replay.mjs --send
```

The first run prints each row, its decision and the reason. The second also delivers to a temporary inbox and repeats each request. Each run starts its own loopback server on an available port and discards the session on exit. You can leave the workbench running.

## Expected decisions

| Source | Route | Hold | Clear |
| --- | --- | --- | --- |
| [Inventory CSV](inventory.csv) | NOVA-08, ALTO-55, MESA-22 | BOLT-60 | ARC-12, LOOP-40, LINE-11, ELM-79 |
| [Contacts CSV](contacts.csv) | Alex | Both Robin rows and the invalid address `404` | Casey |

The [built-in samples](exports.json) include a **different** set of contacts. The workbench's **Load sample data** button uses those records. Use **Import dataset** to reproduce the CSV results above.

## Read the receipt

[The example client](replay.mjs) uploads each CSV through REST, then calls the same MCP tools as the workbench. A received inventory record looks like this.

```json
{
  "row": 1,
  "key": "NOVA-08",
  "reason": "32 available / 40 minimum"
}
```

The row number starts at one after the header. A packet also carries the team, rule type and transfer ID. A reference can contain an email address, so even a small packet may be sensitive.

The client checks that the second confirmation returns the same receipt and the audit history contains one completed delivery. [The transport test](../tests/transport.test.mjs) repeats the exercise with a separate local process and a disk-backed inbox.
