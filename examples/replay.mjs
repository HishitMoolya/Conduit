// Run from a checkout with npm dependencies installed. No cloud credentials required.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { app } from '../src/http.mjs'

// An isolated public-demo server restricts delivery to an in-memory inbox.
const server = app({ demo: true })
const client = new Client({ name: 'conduit-replay', version: '1.0.0' })
const headers = { 'Content-Type': 'application/json', 'x-conduit-session': randomUUID() }

async function call(name, args) {
  const result = await client.callTool({ name, arguments: args })
  if (result.isError) throw new Error(result.content[0].text)
  return result.structuredContent
}

async function run(base, file, type, expected, send) {
  const csv = await readFile(new URL(file, import.meta.url), 'utf8')
  const response = await fetch(base + '/v1/datasets', {
    method: 'POST', headers, body: JSON.stringify({ name: file, csv })
  })
  assert.equal(response.status, 201)
  const { id: dataset } = await response.json()
  const { suggested: map } = await call('mapping', { dataset, type })
  const { id, items, summary } = await call('preview', { dataset, type, map })
  console.log(file, summary)
  console.table(items)
  assert.deepEqual(summary, expected.counts)
  assert.deepEqual(items.filter(i => i.state === 'route').map(i => i.key), expected.keys)
  if (!send) return

  const first = await call('deliver', { id, confirm: true })
  assert.equal(first.status, 'sent')
  const { packet } = first.receipt
  assert.deepEqual(packet.records.map(record => record.key), expected.keys)
  for (const record of packet.records) {
    assert.deepEqual(Object.keys(record).sort(), ['key', 'reason', 'row'])
  }

  // Repeat the same request as if the first response had been lost.
  const replay = await call('deliver', { id, confirm: true })
  assert.deepEqual(replay.receipt, first.receipt)
  const audit = await call('inspect', { id })
  assert.equal(audit.attempts, 1)
  assert.equal(audit.events.filter(event => event.action === 'sent').length, 1)
  console.log('Temporary inbox received', packet.records.length, 'records in one attempt.')
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const transport = new StreamableHTTPClientTransport(new URL('/mcp', base), {
    requestInit: { headers }
  })
  await client.connect(transport)
  const send = process.argv.includes('--send')
  await run(base, 'inventory.csv', 'stock', {
    counts: { route: 3, hold: 1, clear: 4 },
    keys: ['NOVA-08', 'ALTO-55', 'MESA-22']
  }, send)
  await run(base, 'contacts.csv', 'contacts', {
    counts: { route: 1, hold: 3, clear: 1 },
    keys: ['alex@example.com']
  }, send)
} finally {
  await client.close()
  server.close()
}
