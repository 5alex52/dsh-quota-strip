/** The Host loop over a custom adapter, served to the strip through one route. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROUTE, apply, backoffFor } from '../lib/index.js'

/**
 * Wait until a predicate holds.
 * @param predicate - checked every 20 ms.
 * @param timeoutMs - budget.
 */
async function waitFor(predicate, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await predicate()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error('condition not reached in time')
}

/**
 * Minimal cordis context: the route registry and the effect ledger a real
 * Host would supply, without a server.
 * @param options - `rejection` overrides what the connection admits.
 * @returns context stub with the registered route and a dispose helper.
 */
function fakeContext({ rejection = undefined } = {}) {
  const cleanups = []
  const routes = []
  return {
    routes,
    logger: () => ({ info: () => {}, warn: () => {} }),
    credentials: { resolve: async () => undefined },
    get(name) {
      if (name === 'webServer') {
        return {
          register(route) {
            routes.push(route)
            return () => {
              const index = routes.indexOf(route)
              if (index >= 0) routes.splice(index, 1)
            }
          },
        }
      }
      if (name === 'connection') return { requestRejection: () => rejection }
      return undefined
    },
    effect(effect) {
      const cleanup = effect()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
      return () => {}
    },
    dispose() {
      for (const cleanup of cleanups.reverse()) cleanup()
    },
  }
}

/**
 * Call the registered route once.
 * @param ctx - context stub holding it.
 * @param method - HTTP method.
 * @returns status, headers and the body that was ended.
 */
function request(ctx, method = 'GET') {
  const route = ctx.routes.find(candidate => candidate.path === ROUTE)
  assert.ok(route, 'the strip has a route to read')
  assert.equal(route.kind, 'exact')
  const headers = {}
  const answer = { statusCode: 0, headers, body: undefined }
  route.handler({ method, headers: {} }, {
    setHeader(name, value) { headers[name] = value },
    end(body) { answer.body = body },
    get statusCode() { return answer.statusCode },
    set statusCode(value) { answer.statusCode = value },
  })
  return answer
}

test('one poll reaches the strip as JSON, and stopping marks it stale', async () => {
  const root = mkdtempSync(join(tmpdir(), 'quota-'))
  try {
    const providersDir = join(root, 'providers')
    mkdirSync(providersDir, { recursive: true })
    writeFileSync(join(providersDir, 'custom.mjs'), "export async function read() { return { state: 'ok', percent: 42, used: 58, limit: 100, detail: 'test window' } }\n")
    const ctx = fakeContext()

    apply(ctx, {
      providersDir,
      refreshSeconds: 10,
      providers: [
        { id: 'custom', title: 'CU', kind: 'custom', icon: '★' },
        // No key configured: the adapter answers without a network call, and
        // the cell falls back to the mark of the "no credential" state.
        { id: 'or', title: 'OR', kind: 'openrouter-key' },
      ],
    })

    const first = JSON.parse(request(ctx).body)
    assert.equal(first.updatedAt, 0, 'nothing is claimed before the first poll')
    assert.deepEqual(first.providers.map(provider => provider.state), ['stale', 'stale'])

    await waitFor(() => {
      const body = JSON.parse(request(ctx).body)
      return body.providers[0].state === 'ok'
    })

    const body = JSON.parse(request(ctx).body)
    assert.equal(body.providers[0].id, 'custom')
    assert.equal(body.providers[0].kind, 'custom', 'a custom kind travels so the client can pick a mark')
    assert.equal(body.providers[0].icon, '★')
    assert.equal(body.providers[0].detail, 'test window')
    assert.equal(body.providers[0].show.text, '58%')
    assert.equal(body.providers[0].show.color, 'green')
    assert.equal(body.providers[1].state, 'no-credential')
    assert.equal(body.providers[1].mark, '—')
    assert.equal(request(ctx).headers['cache-control'], 'no-store')

    ctx.dispose()
    assert.equal(ctx.routes.length, 0, 'a stopped plugin stops answering, so the strip keeps its last numbers')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a window keeps the moment it resets on its way to the strip', async () => {
  const root = mkdtempSync(join(tmpdir(), 'quota-'))
  try {
    const providersDir = join(root, 'providers')
    mkdirSync(providersDir, { recursive: true })
    const reset = '2026-12-05T09:00:00.000Z'
    writeFileSync(join(providersDir, 'resetting.mjs'), "export async function read() { return { state: 'ok', percent: 8, used: 92, limit: 100, detail: '1m window', windows: [ { label: '5h', used: 5, reset: '2026-12-01T18:00:00.000Z' }, { label: '1m', used: 92, reset: '" + reset + "' } ] } }\n")
    const ctx = fakeContext()

    apply(ctx, {
      providersDir,
      refreshSeconds: 10,
      providers: [{ id: 'resetting', title: 'RE', kind: 'resetting' }],
    })

    await waitFor(() => JSON.parse(request(ctx).body).providers[0].state === 'ok')
    const entry = JSON.parse(request(ctx).body).providers[0]
    assert.equal(entry.windows[0].reset, '2026-12-01T18:00:00.000Z')
    assert.equal(entry.windows[1].reset, reset)
    assert.equal(entry.show.reset, reset, 'the drawn window keeps its own reset time')

    ctx.dispose()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a request the connection does not admit is refused before it is answered', () => {
  const ctx = fakeContext({ rejection: 401 })
  apply(ctx, { providers: [] })
  try {
    assert.equal(request(ctx).statusCode, 401)
  } finally {
    ctx.dispose()
  }
})

test('the route answers GET and HEAD and nothing else', () => {
  const ctx = fakeContext()
  apply(ctx, { providers: [] })
  try {
    assert.equal(request(ctx, 'GET').statusCode, 200)
    const head = request(ctx, 'HEAD')
    assert.equal(head.statusCode, 200)
    assert.equal(head.body, undefined)
    const post = request(ctx, 'POST')
    assert.equal(post.statusCode, 405)
    assert.equal(post.headers.allow, 'GET, HEAD')
  } finally {
    ctx.dispose()
  }
})

test('backoff grows per failure and stops at fifteen minutes', () => {
  assert.equal(backoffFor(1), 30_000)
  assert.equal(backoffFor(2), 60_000)
  assert.equal(backoffFor(3), 120_000)
  assert.equal(backoffFor(20), 900_000)
})