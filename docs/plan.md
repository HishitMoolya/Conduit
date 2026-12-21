# Conduit • discovery to handoff

## Discovery

A customer gives an engineer a messy export and a target system. Which identity, field names, business rules and access rights apply? How can an operator spot a bad mapping before data leaves, and recover from a connection loss without duplicating the work?

Examples informing this build include [Vori's retailer onboarding](https://jobs.ashbyhq.com/Vori/a544737e-bc24-4f8a-b491-cbfd22a40ed8), [Whippy's integrations role](https://jobs.ashbyhq.com/whippy/978fa940-e3e0-4e39-98b3-e686db13b70f) and [Airbyte schema changes](https://docs.airbyte.com/platform/using-airbyte/schema-change-management). The acceptance criteria below are proposed pilot targets. No customer or measured time savings are claimed.

| Customer | Input and identity | Rule and operator |
|---|---|---|
| Retail | Stock export, SKU per store export | If sellable units fall below reorder point, route to inventory planning. [Shopify states](https://shopify.dev/docs/apps/build/inventory-management-apps) |
| Revenue ops | Contact export, normalized email | Hold all conflicting identities, flag missing ownership. [HubSpot](https://knowledge.hubspot.com/records/deduplication-of-records) |
| Support | Ticket export, ticket ID | Compare elapsed minutes with supplied first reply target. These are calendar minutes, no holiday calendar. [Zendesk](https://support.zendesk.com/hc/en-us/articles/4408821871642-Understanding-ticket-reply-time) |
| Engineering | Public issue snapshots, issue number | Flag open threads with zero comments. A comment does not prove a maintainer response. |
| Custom | Chosen identifier and numeric field | Customer sets direction, threshold and team. |

## Delivery sequence

1. Validate and map rows, quarantine ambiguities, review a preview, approve a fixed snapshot. REST adds datasets only. Streamable HTTP MCP handles the remaining operations. Use a second MCP server as the receiver.
2. Add isolated PostgreSQL persistence, optimistic concurrency, leased delivery, retries and an append-only event trail for each workspace. Run migration tests on throwaway PostgreSQL only.
3. Build the operator UI around field mapping, held records, delivery evidence and recovery. Validate with a keyboard and narrow layout.
4. Pilot with anonymized exports. Have a domain owner annotate 50 records, then compare false alerts and missed exceptions. Measure setup time, reviewer minutes, recovery time and duplicate transfers. Ask an independent contributor to review the connector contract.

## Research trade-offs

[MiniLM](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and [BGE small](https://huggingface.co/BAAI/bge-small-en-v1.5) could suggest column names. [FunctionGemma](https://huggingface.co/google/functiongemma-270m-it) is a tool routing candidate. Start with reviewable aliases and exact numeric checks. Benchmark on manually labelled headers before adding inference. The [support dataset](https://huggingface.co/datasets/Tobi-Bueck/customer-support-tickets) has a noncommercial licence, so the bundled ticket fixture is fictional. [7labs](https://7labs.org/) and [ElevenLabs MCP](https://elevenlabs.io/docs/eleven-agents/customization/tools/mcp/) were reviewed. A voice interface would be a separate client. No model or voice service receives customer data.

Transport references: [MCP spec](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), [SDK](https://github.com/modelcontextprotocol/typescript-sdk), [Sheets server](https://github.com/xing5/mcp-google-sheets), [Supabase connections](https://supabase.com/docs/guides/database/connecting-to-postgres). Product names describe source formats. No claim of vendor endorsement.
