# Operator guide

[Conduit](../README.md) · [Example files](../examples/README.md) · [Delivery states](integration.md#3-verify-delivery)

## A seven-minute walkthrough

Start with inventory and switch to tickets and contacts. Each workflow uses the same review and confirmation steps.

1. Start the local demo. Show the [source CSV](../examples/inventory.csv). Sellable stock and reorder points map through aliases. Open the mapping and try assigning both quantities to the same source. Conduit must reject this.
2. Restore the suggested mapping. **BOLT-60** is missing a count. Hold it for correction. **LOOP-40** equals its minimum and is clear. NOVA-08, ALTO-55 and MESA-22 go to Inventory. Filter to held rows, open the confirmation and check that the transfer count is still three.
3. Send and open the corresponding JSON packet under `.data/inbox/` in the default local setup. It contains no original spreadsheet or unselected columns. Reopen the same run. The server returns the same receipt on replay. A corrected export must be imported as a new snapshot.
4. Load **Support response**. The 60-minute reply at a 60-minute target passes. A negative time is held. Change to **CRM ownership** and select **Load sample data** to see both copies of Jay’s address held. The [standalone CSV](../examples/contacts.csv) uses Robin and adds an invalid email.
5. For an unfamiliar customer, create a two-column CSV with shipment references and hours in transit. Choose **Custom threshold**, map the fields and route values above 48 to Logistics. Use one consistent unit per file.

## Operator recovery

- **Unknown column**. Choose a match explicitly. If two columns both look correct, the client leaves the decision blank. A field missing from a single row causes a hold.
- **Duplicate identity**. All occurrences within a dataset are held. Correct the source, then import a fresh snapshot. Use stable SKU identifiers within a single store. There is no fuzzy entity resolution across datasets.
- **Unconfirmed transfer**. Verify the destination first. If the process stopped mid-delivery, allow the 90-second lease to expire. Retry the same run. The local receiver verifies packet contents, and the Sheets adapter checks the dedicated tab. Avoid creating another mapping just to retry.
- **Privacy**. Contact references may include email addresses. Obtain permission before using operational data. Keep the default local destination for demos. A confirmation flag is an application control, not a separate human identity check.

## Optional Google Sheets destination

Install the [Google Sheets MCP server](https://github.com/xing5/mcp-google-sheets) as an isolated tool with `uv tool install mcp-google-sheets`. Enable Sheets and Drive APIs and share only a dedicated test spreadsheet with a limited service account. Keep the credential file outside the repo. Configure these server environment variables before starting.

| Variable | Purpose |
|---|---|
| CONDUIT_SHEET | Dedicated spreadsheet ID |
| SERVICE_ACCOUNT_PATH | Absolute path to service account JSON |
| WORKSPACE_KEYS | JSON object with one workspace and a random key at least 32 characters long |

The adapter starts the installed executable over stdio and uses list_sheets, create_sheet, get_sheet_data and update_cells. It writes one deterministic tab per packet, prefixes user-supplied references, reads the range back and refuses to overwrite an unexpected value. Only one workspace is allowed for this destination. Reserve these tabs for Conduit. Concurrent spreadsheet edits are not transactional. CI uses a simulated Sheets provider. A live Google account is not required for local inbox delivery.

## Data provenance

The [issue fixture](../examples/exports.json) contains number, opening time, closing time and comment count from the public modelcontextprotocol/typescript-sdk repository on 21 December 2026. [3394](https://github.com/modelcontextprotocol/typescript-sdk/issues/3394), [3393](https://github.com/modelcontextprotocol/typescript-sdk/issues/3393), [3391](https://github.com/modelcontextprotocol/typescript-sdk/issues/3391) and [3388](https://github.com/modelcontextprotocol/typescript-sdk/issues/3388) may have changed since collection. Titles, author identities, messages and comments are omitted. It is a small demonstration, unsuitable for measuring actual support performance.
