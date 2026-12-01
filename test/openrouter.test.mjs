/** OpenRouter key adapter. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { read } from '../lib/providers/openrouter.js'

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
 * @param value - credential value, or undefined when unset.
 * @returns a plugin context stub.
 */
function context(value) {
  return { credentials: { resolve: async () => (value === undefined ? undefined : { value }) } }
}

/**
 * A fetch stub answering one JSON body.
 * @param options - status and body.
 * @returns a fetch function.
 */
function fetchJson({ status = 200, body } = {}) {
  return async () => ({ ok: status >= 200 && status < 300, status, json: async () => body })
}

test('a limited key reports the remaining share', async () => {
  const result = await read({ ctx: context('k'), config: { tokenRef: 'OPENROUTER_API_KEY' }, fetchImpl: fetchJson({ body: fixture('openrouter-key.json') }) })
  assert.equal(result.state, 'ok')
  assert.equal(result.percent, 58)
  assert.equal(result.used, 42)
  assert.equal(result.limit, 100)
})

test('a key without a limit is ok with no percentage', async () => {
  const result = await read({ ctx: context('k'), config: { tokenRef: 'OPENROUTER_API_KEY' }, fetchImpl: fetchJson({ body: fixture('openrouter-unlimited.json') }) })
  assert.equal(result.state, 'ok')
  assert.equal(result.percent, undefined)
  assert.equal(result.detail, 'no limit')
})

test('an unset credential short-circuits before the request', async () => {
  let called = false
  const result = await read({
    ctx: context(undefined),
    config: { tokenRef: 'OPENROUTER_API_KEY' },
    fetchImpl: async () => {
      called = true
      return { ok: true, status: 200, json: async () => ({}) }
    },
  })
  assert.equal(result.state, 'no-credential')
  assert.equal(called, false)
})

test('401 means the key is not usable', async () => {
  const result = await read({ ctx: context('k'), config: { tokenRef: 'OPENROUTER_API_KEY' }, fetchImpl: fetchJson({ status: 401 }) })
  assert.equal(result.state, 'no-credential')
})

test('server failures and broken bodies are errors', async () => {
  assert.equal((await read({ ctx: context('k'), config: { tokenRef: 'OPENROUTER_API_KEY' }, fetchImpl: fetchJson({ status: 500 }) })).state, 'error')
  const broken = await read({
    ctx: context('k'),
    config: { tokenRef: 'OPENROUTER_API_KEY' },
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error('bad') } }),
  })
  assert.equal(broken.state, 'error')
})
