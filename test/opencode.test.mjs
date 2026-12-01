/** OpenCode Go adapter against the official usage endpoint shape. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { read } from '../lib/providers/opencode.js'

/**
 * Load one fixture.
 * @param name - fixture file name.
 * @returns parsed JSON body.
 */
function fixture(name) {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'))
}

/**
 * A context whose credential resolves to one value.
 * @param value - credential value.
 * @returns a plugin context stub.
 */
function context(value) {
  return { credentials: { resolve: async () => ({ value }) } }
}

/**
 * A fetch stub answering one JSON body.
 * @param options - status and body.
 * @returns a fetch function.
 */
function fetchJson({ status = 200, body } = {}) {
  return async () => ({ ok: status >= 200 && status < 300, status, json: async () => body })
}

test('the most used window sets the remaining share', async () => {
  const result = await read({ ctx: context('k'), config: { tokenRef: 'OPENCODE_API_KEY' }, fetchImpl: fetchJson({ body: fixture('opencode-usage.json') }) })
  assert.equal(result.state, 'ok')
  assert.equal(result.percent, 30)
  assert.equal(result.used, 70)
  assert.equal(result.detail, '5h window')
})

test('a rate-limited window means nothing is left', async () => {
  const result = await read({ ctx: context('k'), config: { tokenRef: 'OPENCODE_API_KEY' }, fetchImpl: fetchJson({ body: fixture('opencode-rate-limited.json') }) })
  assert.equal(result.state, 'ok')
  assert.equal(result.percent, 0)
})

test('an unknown response shape is unsupported, not an error', async () => {
  const result = await read({ ctx: context('k'), config: { tokenRef: 'OPENCODE_API_KEY' }, fetchImpl: fetchJson({ body: { usage: {} } }) })
  assert.equal(result.state, 'unsupported')
})

test('404 is unsupported and 401 is no-credential', async () => {
  assert.equal((await read({ ctx: context('k'), config: { tokenRef: 'OPENCODE_API_KEY' }, fetchImpl: fetchJson({ status: 404 }) })).state, 'unsupported')
  assert.equal((await read({ ctx: context('k'), config: { tokenRef: 'OPENCODE_API_KEY' }, fetchImpl: fetchJson({ status: 401 }) })).state, 'no-credential')
})
