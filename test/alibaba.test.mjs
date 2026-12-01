/** Alibaba Token Plan adapter: CLI discovery, parsing and failure states. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findBl, read } from '../lib/providers/alibaba.js'

/**
 * Load one fixture.
 * @param name - fixture file name.
 * @returns parsed JSON body.
 */
function fixture(name) {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
}

/**
 * Build a fake execFile that reports one canned run.
 * @param run - exit code and streams.
 * @returns an execFile-compatible function.
 */
function fakeExec({ code = 0, stdout = '', stderr = '' }) {
  return (bin, args, options, callback) => {
    const error = code === 0 ? null : Object.assign(new Error('failed'), { code })
    callback(error, stdout, stderr)
  }
}

test('a successful run reports the window with the least left', async () => {
  const result = await read({ exec: fakeExec({ stdout: fixture('bl-token-plan.json') }), find: () => '/fake/bl' })
  assert.equal(result.state, 'ok')
  assert.equal(result.percent, 42)
  assert.equal(result.used, 58)
  assert.equal(result.limit, 100)
  assert.equal(result.detail, '5h window')
})

test('an expired console session is needs-login, not an error', async () => {
  const result = await read({ exec: fakeExec({ code: 3, stdout: fixture('bl-no-login.json') }), find: () => '/fake/bl' })
  assert.equal(result.state, 'needs-login')
  assert.match(result.detail, /not logged in/i)
})

test('an error envelope on stderr still yields the message, not raw JSON', async () => {
  const result = await read({ exec: fakeExec({ code: 3, stderr: fixture('bl-no-login.json') }), find: () => '/fake/bl' })
  assert.equal(result.state, 'needs-login')
  assert.equal(result.detail, 'Console session is not logged in or has expired.')
})

test('a missing CLI is unsupported', async () => {
  assert.deepEqual(await read({ find: () => undefined }), { state: 'unsupported', detail: 'bl CLI not found' })
  const missing = await read({ exec: fakeExec({ code: 'ENOENT' }), find: () => '/fake/bl' })
  assert.equal(missing.state, 'unsupported')
})

test('a broken payload is an error, not a crash', async () => {
  assert.equal((await read({ exec: fakeExec({ stdout: 'not json at all' }), find: () => '/fake/bl' })).state, 'error')
  assert.equal((await read({ exec: fakeExec({ code: 1, stderr: 'boom' }), find: () => '/fake/bl' })).state, 'error')
  assert.equal((await read({ exec: fakeExec({ stdout: '{"hasQuotaData":false}' }), find: () => '/fake/bl' })).state, 'error')
})

test('warning lines before the JSON body are tolerated', async () => {
  const stdout = `warning: console region defaulted\n${fixture('bl-token-plan.json')}\n`
  const result = await read({ exec: fakeExec({ stdout }), find: () => '/fake/bl' })
  assert.equal(result.state, 'ok')
  assert.equal(result.percent, 42)
})

test('findBl checks PATH first, then the newest nvm Node', () => {
  const seen = []
  const path = findBl({
    path: '/usr/bin:/opt/homebrew/bin',
    home: '/home/u',
    exists: candidate => {
      seen.push(candidate)
      return candidate === '/home/u/.nvm/versions/node/v24.22.2/bin/bl'
    },
    readdir: () => ['v22.1.0', 'v24.22.2'],
  })
  assert.equal(path, '/home/u/.nvm/versions/node/v24.22.2/bin/bl')
  assert.deepEqual(seen.slice(0, 2), ['/usr/bin/bl', '/opt/homebrew/bin/bl'])
})
