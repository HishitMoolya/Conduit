# Design decisions and pilot plan

[Conduit](../README.md) · [Walkthrough](pilot.md) · [Integration guide](integration.md)

## Start with an exception

A team receives an export and needs to decide which records deserve attention. A useful first interview asks for a recent error, the original row, the person who caught it and the decision that followed. Agree on the identity, unit, boundary condition and destination before configuring a rule.

| Team | Identity | Decision to agree on |
| --- | --- | --- |
| Inventory | SKU within one store export | Count only [sellable inventory](https://shopify.dev/docs/apps/build/inventory-management-apps). Hold blanks and route counts below the reorder point. |
| Sales operations | Normalized email | Hold both copies of a duplicate before checking for an owner. [HubSpot deduplication](https://knowledge.hubspot.com/records/deduplication-of-records) |
| Support | Ticket ID | Compare supplied calendar minutes with the first reply target. Confirm whether the team needs business hours. [Zendesk reply time](https://support.zendesk.com/hc/en-us/articles/4408821871642-Understanding-ticket-reply-time) |
| Engineering | Issue number within one repository | Route open issues with zero comments. A comment alone cannot establish a maintainer response. |
| Logistics | Shipment reference | Use a custom threshold for hours in transit. Agree on the unit and whether equality should trigger review. |

## Why these choices

- **Snapshots.** An operator can reproduce a decision against the original rows. Correcting an export creates a separate snapshot. Continuous synchronization would require source-specific checkpoints and a policy for deleted records.
- **Explicit mapping.** A single matching alias suggests a field. Ambiguous headers require review. This makes [schema changes](https://docs.airbyte.com/platform/using-airbyte/schema-change-management) visible before an incorrect column can drive a decision.
- **REST intake and MCP tools.** An uploader needs one HTTP operation. The browser and external clients can then share the same tools for mapping, preview and delivery. [MCP transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) · [TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)
- **A receipt per transfer.** A lost reply can leave the receiver ahead of the sender. A stable packet ID lets the inbox compare the content on retry. The [Sheets adapter](pilot.md#optional-google-sheets-destination) reads back a dedicated tab. Concurrent manual edits still require reconciliation.
- **Bounded persistence.** A locked PostgreSQL workspace snapshot keeps the pilot simple. Busy teams would need normalized records, retention rules and a delivery queue. [Storage design](supabase.md)

## Proposed pilot

These are proposed experiments. The repository reports fixture results only.

1. Ask a domain owner to label 50 anonymized records as route, hold or clear. Include duplicates, boundary values and missing fields.
2. Configure the mapping with a separate example export. Freeze the rule before evaluating the labelled rows.
3. Compare the expected and observed decisions. Record false alerts, missed exceptions and unnecessary holds separately. Review every disagreement with the owner.
4. Interrupt a delivery, inspect the destination and replay the original run. Confirm that the receiver has one matching packet. Repeat for each proposed destination.
5. Compare mapping time, review time and recovery time with the team's manual process. Agree on acceptance criteria and a manual fallback before handling operational data.

## Model research

[MiniLM](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and [BGE small](https://huggingface.co/BAAI/bge-small-en-v1.5) are candidates for ranking unfamiliar headers. A useful comparison would measure top-choice accuracy and incorrect high-confidence suggestions against the current alias rules on unseen exports. Keep approval with the reviewer. No model currently receives uploaded records.

The support sample is fictional. The [candidate ticket dataset](https://huggingface.co/datasets/Tobi-Bueck/customer-support-tickets) has a noncommercial licence. Product references illustrate source formats and business rules. The pilot reads exported files.
