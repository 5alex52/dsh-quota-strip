/** The wire body the client strip draws: which window, which colour, which number. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { colorForUsed, payload, percentLabel, present, usedPercent, windowsOf, worstWindow } from '../lib/payload.js'

/** An OpenCode answer: remaining share plus three windows already used. */
const opencode = {
  id: 'opencode',
  title: 'OC',
  kind: 'opencode-go',
  icon: '❯',
  state: 'ok',
  detail: '1m window',
  windows: [{ label: '5h', used: 5 }, { label: '1w', used: 11 }, { label: '1m', used: 91 }],
}

test('the used share is the complement of what is left', () => {
  assert.equal(usedPercent({ percent: 34.2 }), 65.8)
  assert.equal(usedPercent({ percent: 0 }), 100)
  assert.equal(usedPercent({ percent: 100 }), 0)
  assert.equal(usedPercent({}), undefined)
})

test('colour follows the used share, not the remaining one', () => {
  const thresholds = { warnPercent: 80, criticalPercent: 95 }
  assert.equal(colorForUsed(0, thresholds), 'green')
  assert.equal(colorForUsed(79.9, thresholds), 'green')
  assert.equal(colorForUsed(80, thresholds), 'yellow')
  assert.equal(colorForUsed(94.9, thresholds), 'yellow')
  assert.equal(colorForUsed(95, thresholds), 'red')
  assert.equal(colorForUsed(100, thresholds), 'red')
})

test('a provider with no window falls back to its percent', () => {
  assert.deepEqual(windowsOf({ percent: 42 }), [{ label: '', used: 58 }])
  assert.deepEqual(windowsOf({ percent: undefined }), [])
})

test('the strip draws the most pressured window and keeps the rest for the hover text', () => {
  assert.equal(worstWindow(opencode).label, '1m')
  const entry = present(opencode, { warnPercent: 80, criticalPercent: 95 })
  assert.equal(entry.show.label, '1m')
  assert.equal(entry.show.text, '91%')
  assert.equal(entry.show.color, 'yellow')
  assert.equal(entry.windows.length, 3, 'every window stays in the payload')
})

test('a number held through a failed retry keeps its bar and is marked stale', () => {
  const entry = present({ ...opencode, stale: true }, { warnPercent: 80, criticalPercent: 95 })
  assert.equal(entry.stale, true)
  assert.equal(entry.show.text, '91%', 'the last good number survives the failed retry')
  assert.equal(entry.show.used, 91)
  assert.equal(present(opencode).stale, undefined, 'a fresh reading carries no flag')
})

test('a number keeps the decimal it was reported with', () => {
  assert.equal(percentLabel(65.8), '65.8%')
  assert.equal(percentLabel(5), '5%')
  assert.equal(percentLabel(100), '100%')
  assert.equal(percentLabel(-3), '0%')
  assert.equal(percentLabel(120), '100%')
})

test('a provider without a number carries a mark instead of a bar', () => {
  const cases = {
    'no-credential': '—',
    'needs-login': '⇢',
    error: '!',
    unsupported: '?',
    stale: '?',
  }
  for (const [state, mark] of Object.entries(cases)) {
    const entry = present({ id: 'x', title: 'X', state, detail: 'why' })
    assert.equal(entry.mark, mark, state)
    assert.equal(entry.show, undefined, state)
    assert.equal(entry.windows, undefined, state)
  }
})


test('a window carries the moment it resets, and the client prints it', () => {
  const reset = '2026-12-05T09:00:00.000Z'
  const entry = present({
    id: 'oc', title: 'GO', kind: 'opencode-go', state: 'ok',
    windows: [{ label: '5h', used: 91, reset }, { label: '1m', used: 10 }],
  })
  assert.equal(entry.windows[0].reset, reset)
  assert.equal(entry.windows[1].reset, undefined)
  assert.equal(entry.show.reset, reset, 'the drawn window keeps its own reset time')
})

test('a limit in credits travels as an amount, so the panel can print the sum', () => {
  const entry = present({
    id: 'or', title: 'OR', kind: 'openrouter-key', state: 'ok',
    used: 1.234, limit: 10, unit: 'usd',
    windows: [{ label: '', used: 12.3 }],
  })
  assert.deepEqual(entry.amount, { used: 1.234, limit: 10, unit: 'usd' })
  // Numbers without a declared unit are shares, not money: no amount.
  assert.equal(present({ id: 'x', title: 'X', state: 'ok', used: 58, limit: 100, windows: [{ label: '', used: 58 }] }).amount, undefined)
})
test('a limit without a number is healthy and endless', () => {
  const entry = present({ id: 'or', title: 'OR', state: 'ok', detail: 'no limit' })
  assert.equal(entry.limitless, true)
  assert.equal(entry.show, undefined)
})

test('a fresh snapshot starts empty rather than inventing rows', () => {
  const body = payload([], 0)
  assert.deepEqual(body, { updatedAt: 0, providers: [] })
})

test('the payload carries the time it was taken', () => {
  const body = payload([opencode], 1764633600000, { warnPercent: 80, criticalPercent: 95 })
  assert.equal(body.updatedAt, 1764633600000)
  assert.equal(body.providers[0].id, 'opencode')
  assert.equal(body.providers[0].kind, 'opencode-go', 'the client draws the mark of this kind')
  assert.equal(body.providers[0].icon, '❯')
  assert.equal(body.providers[0].detail, '1m window')
})