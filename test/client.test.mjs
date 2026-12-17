/** The client bundle: what it registers and what the strip draws. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

/**
 * Load the shipped bundle the way the Web module system does: execute the
 * classic script, capture the registration, then call the factory with a
 * module table holding only React.
 * @returns the registration and the factory's exports.
 */
function loadBundle() {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  let registration
  const React = {
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children }
    },
    useEffect() {},
    useState(value) { return [value, () => {}] },
    useRef(value) { return { current: value } },
  }
  vm.runInNewContext(source, {
    window: { __ModuleLoader__: { load(entry) { registration = entry } } },
    URL,
    document: { baseURI: 'http://localhost:3080/' },
    fetch: async () => { throw new Error('offline in a unit test') },
    setInterval: () => 0,
    clearInterval: () => {},
    Date,
    console,
  })
  assert.ok(registration, 'the bundle registers itself')
  const exports = registration.factory((specifier) => {
    if (specifier === 'react') return React
    throw new Error(`unexpected module request: ${specifier}`)
  })
  return { registration, exports }
}

/** All text under an element tree. */
function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.children)
}

/** Every element under a tree that matches, depth first. */
function findAll(node, match) {
  if (node === null || typeof node !== 'object') return []
  if (Array.isArray(node)) return node.flatMap(child => findAll(child, match))
  const here = match(node) ? [node] : []
  return [...here, ...findAll(node.children, match)]
}

const opencode = {
  id: 'opencode',
  title: 'GO',
  kind: 'opencode-go',
  icon: '❯',
  state: 'ok',
  detail: '1m window',
  windows: [
    { label: '5h', text: '5%', used: 5, color: 'green' },
    { label: '1w', text: '11%', used: 11, color: 'green' },
    { label: '1m', text: '91%', used: 91, color: 'yellow' },
  ],
  show: { label: '1m', text: '91%', used: 91, color: 'yellow' },
}

test('the bundle is the client half of the package and mounts into the shell foot', () => {
  const { registration, exports } = loadBundle()
  assert.equal(registration.id, 'dsh-quota-strip')
  // The bundle runs in its own realm, so compare structure rather than prototypes.
  assert.deepEqual([...exports.inject], ['slots'])
  assert.equal(typeof exports.apply, 'function')

  const calls = []
  exports.apply({
    slots: {
      inject(name, callback) { calls.push(name); callback() },
      register(options, component) { calls.push(options.name); calls.push(typeof component) },
    },
  })
  assert.deepEqual(calls, ['shell.bottom', 'shell.bottom', 'function'])
})

test('a healthy provider draws a bar, its window and its number', () => {
  const { exports } = loadBundle()
  const node = exports.__test.cell(opencode)
  assert.equal(textOf(node), 'GO1m91%')

  const fill = findAll(node, candidate => typeof candidate.props.style?.width === 'string' && candidate.props.style.width.endsWith('%'))[0]
  assert.equal(fill.props.style.width, '91%')
  assert.match(fill.props.style.background, /state-warn-primary/)
})

test('the card carries every window the strip has no room for', () => {
  const { exports } = loadBundle()
  const rows = exports.__test.rowsOf(opencode)
  assert.deepEqual([...rows.map(row => row.label)], ['5 hours', '1 week', '1 month'])
  assert.deepEqual([...rows.map(row => row.value)], ['5%', '11%', '91%'])
  assert.deepEqual([...rows.map(row => row.used)], [5, 11, 91])
  assert.deepEqual([...rows.map(row => row.note)], ['', '', ''])
})

test('a provider without a number shows a mark instead of a bar', () => {
  const { exports } = loadBundle()
  const node = exports.__test.cell({ id: 'or', title: 'OR', state: 'no-credential', mark: '—' })
  assert.equal(textOf(node), 'OR—')
  assert.equal(findAll(node, candidate => typeof candidate.props.style?.width === 'string').length, 0)
})

test('a provider with no limit at all says so, without a bar', () => {
  const { exports } = loadBundle()
  const node = exports.__test.cell({ id: 'or', title: 'OR', state: 'ok', limitless: true })
  assert.equal(textOf(node), 'OR∞')
  const card = exports.__test.cardOf({ id: 'or', title: 'OR', state: 'ok', limitless: true }, { left: 0, bottom: 0 })
  assert.match(textOf(card), /ORno limit on this key/)
})

test('a known kind draws the vendor mark instead of a glyph', () => {
  const { exports } = loadBundle()
  const node = exports.__test.cell(opencode)
  const [mark] = findAll(node, candidate => candidate.type === 'svg')
  assert.ok(mark, 'the cell carries a mark')
  assert.equal(mark.props.viewBox, '0 0 240 300')
  assert.equal(mark.props['aria-label'], 'GO')
  const [path] = findAll(mark, candidate => candidate.type === 'path')
  assert.match(path.props.d, /^M240 300H0V0H240V300Z /, 'the card, with its block cut out')
  assert.equal(path.props.fillRule, 'evenodd')
  assert.equal(path.props.fill, 'currentColor', 'the mark follows the strip colour rather than a brand colour')
  assert.equal(textOf(node).includes('❯'), false, 'the glyph steps aside for the mark')
})

test('a kind without a mark keeps the glyph the configuration asked for', () => {
  const { exports } = loadBundle()
  const node = exports.__test.cell({ id: 'x', title: 'X', kind: 'custom', icon: '★', state: 'no-credential', mark: '—' })
  assert.equal(textOf(node), '★X—')
  assert.equal(findAll(node, candidate => candidate.type === 'svg').length, 0)
  assert.equal(textOf(exports.__test.cell({ id: 'y', title: 'Y', kind: 'custom', state: 'ok', limitless: true })), 'Y∞')
})

test('every built-in kind ships a mark with its own box', () => {
  const { exports } = loadBundle()
  const logos = exports.__test.logos
  for (const kind of ['alibaba-token-plan', 'opencode-go', 'openrouter-key']) {
    const logo = logos[kind]
    assert.ok(logo, kind)
    assert.match(logo.box, /^[\d.\s-]+$/, kind)
    assert.ok(logo.d.startsWith('M') && logo.d.length > 40, `${kind} carries real path data`)
    assert.ok(logo.width > 0 && logo.height > 0, kind)
  }
})

test('the strip lists the providers and the time of the snapshot', () => {
  const { exports } = loadBundle()
  const tree = exports.__test.view({
    status: 'ready',
    body: { updatedAt: 1764633600000, providers: [opencode] },
  })
  assert.match(textOf(tree), /GO1m91%/)
  assert.match(textOf(tree), /\d{2}:\d{2}/)
})

test('an empty and an offline strip read differently', () => {
  const { exports } = loadBundle()
  assert.match(textOf(exports.__test.view({ status: 'loading', body: null })), /quota …/)
  assert.match(textOf(exports.__test.view({ status: 'failed', body: null })), /quota —/)
})
test('a phone drops the window name and the reset span, the card keeps them', () => {
  const { exports } = loadBundle()
  const node = exports.__test.cell({
    id: 'go', title: 'GO', kind: 'opencode-go', state: 'ok',
    show: { label: '1m', used: 91, text: '91%', color: 'yellow', reset: new Date(Date.now() + 2 * 86_400_000).toISOString() },
  })
  // The stylesheet hides these two on a narrow viewport; the markers are what
  // lets it do that without the card losing the words.
  const windowSpan = findAll(node, candidate => candidate.props['data-quota-window'] === 'true')[0]
  const resetSpan = findAll(node, candidate => candidate.props['data-quota-reset'] === 'true')[0]
  assert.equal(textOf(windowSpan), '1m')
  assert.match(textOf(resetSpan), /^· \d+d$/)
  const card = exports.__test.cardOf({ ...opencode, checkedAt: Date.now() }, { left: 0, bottom: 0 })
  assert.match(textOf(card), /1 month/, 'the card still spells the window out')
})

test('the card says how old its number is', () => {
  const { exports } = loadBundle()
  const { ageOf } = exports.__test
  assert.equal(ageOf(undefined), '')
  assert.equal(ageOf(0), '')
  assert.equal(ageOf(Date.now()), 'read just now')
  assert.equal(ageOf(Date.now() - 4 * 60_000), 'read 4 min ago')
  assert.equal(ageOf(Date.now() - 3 * 3_600_000), 'read 3 h ago')
  const kept = exports.__test.cardOf({ ...opencode, checkedAt: Date.now() - 9 * 60_000, stale: true }, { left: 0, bottom: 0 })
  assert.match(textOf(kept), /read 9 min ago — the last poll failed/)
})

test('a stale number stays readable but steps back in the strip', () => {
  const { exports } = loadBundle()
  const fresh = exports.__test.cell(opencode)
  const stale = exports.__test.cell({ ...opencode, stale: true })
  // The percent itself, not the window label that shares its numeric style.
  const numberColor = (node) => findAll(node, candidate => typeof candidate.props.style?.color === 'string'
    && candidate.props.style.fontVariantNumeric === 'tabular-nums' && textOf(candidate).includes('%'))[0].props.style.color
  assert.notEqual(numberColor(fresh), numberColor(stale), 'a held number steps back in weight')
  assert.equal(numberColor(fresh), 'var(--dsw-alias-label-secondary)')
  assert.equal(numberColor(stale), 'var(--dsw-alias-label-caption)')
  assert.match(textOf(stale), /GO1m91%/, 'the number itself is untouched')
})

test('a cell is a button that opens the breakdown', () => {
  const { exports } = loadBundle()
  const closed = exports.__test.cell(opencode)
  assert.equal(closed.props.role, 'button')
  assert.equal(closed.props['aria-expanded'], 'false')
  assert.equal(closed.props.tabIndex, 0)
  assert.equal(closed.props.onClick, undefined, 'without a handler the cell stays inert')
  assert.equal(closed.props.onMouseEnter, undefined, 'and shows no card')
  assert.equal(closed.props.style.background, undefined, 'the hover wash comes from the stylesheet')
  const open = exports.__test.cell(opencode, { liveId: 'opencode', onPick() {}, onHover() {}, onLeave() {} })
  assert.equal(open.props['aria-expanded'], 'true')
  assert.equal(typeof open.props.onClick, 'function')
  assert.equal(typeof open.props.onMouseEnter, 'function')
  assert.equal(typeof open.props.onMouseLeave, 'function')
  assert.equal(typeof open.props.onFocus, 'function', 'the keyboard sees the card too')
})

test('a window says how long it still has, not only how much is spent', () => {
  const { exports } = loadBundle()
  const now = Date.parse('2026-12-01T12:00:00.000Z')
  const { resetShort } = exports.__test
  assert.equal(resetShort('2026-12-03T12:00:00.000Z', now), '2d')
  assert.equal(resetShort('2026-12-01T17:00:00.000Z', now), '5h')
  assert.equal(resetShort('2026-12-01T12:35:00.000Z', now), '35m')
  assert.equal(resetShort('2026-12-01T11:59:00.000Z', now), '', 'a window already reset says nothing')
  assert.equal(resetShort('2026-12-03T12:00:00.000Z', Date.parse('2026-12-03T12:00:00.000Z')), '')
  assert.equal(resetShort('not a date', now), '')
  assert.equal(resetShort(undefined, now), '', 'a provider that reports no reset stays as it was')

  // The cell measures from the clock it renders on, so the exact span moves;
  // its shape is what the test can hold on to.
  const soon = new Date(Date.now() + 2 * 86_400_000 + 3_600_000).toISOString()
  const node = exports.__test.cell({
    id: 'go', title: 'GO', state: 'ok',
    show: { label: '1m', used: 91, text: '91%', color: 'yellow', reset: soon },
  })
  assert.equal(textOf(node), 'GO1m91%· 2d')
  const bare = exports.__test.cell(opencode)
  assert.equal(textOf(bare), 'GO1m91%', 'without a reset moment the cell is unchanged')
})

test('the card lists every window with its long name and reset time', () => {
  const { exports } = loadBundle()
  const reset = '2026-12-05T09:00:00.000Z'
  const rows = exports.__test.rowsOf({
    windows: [
      { label: '5h', used: 5, text: '5%', color: 'green', reset },
      { label: '1w', used: 11, text: '11%', color: 'green' },
      { label: '1m', used: 91, text: '91%', color: 'yellow' },
    ],
  })
  assert.deepEqual([...rows.map(row => row.label)], ['5 hours', '1 week', '1 month'])
  assert.match(rows[0].note, /^resets /)
  assert.equal(rows[1].note, '')

  const card = exports.__test.cardOf({ ...opencode, detail: '1m window' }, { left: 100, bottom: 40 })
  assert.equal(card.props.style.left, '100px')
  assert.equal(card.props.style.bottom, '40px')
  const text = textOf(card)
  assert.match(text, /GO/)
  assert.match(text, /5 hours/)
  assert.match(text, /1 month/)
  assert.match(text, /91%/)
  assert.match(text, /1m window/)
})

test('hover draws a tooltip, a press pins the same card as a dialog', () => {
  const { exports } = loadBundle()
  const hovered = exports.__test.cardOf(opencode, { left: 20, bottom: 40 })
  assert.equal(hovered.props.role, 'tooltip')
  assert.equal(hovered.props.style.pointerEvents, 'auto', 'the pointer can reach the pace switch')
  assert.equal(hovered.props['data-quota-panel'], undefined)

  const pinned = exports.__test.cardOf(opencode, { left: 20, bottom: 40 }, true)
  assert.equal(pinned.props.role, 'dialog')
  assert.equal(pinned.props['data-quota-panel'], 'true')
  assert.equal(pinned.props.style.pointerEvents, 'auto')
  assert.equal(textOf(pinned), textOf(hovered), 'one component draws both, so they cannot disagree')
})

test('the normal pace spreads 100% over each window from its reset moment', () => {
  const { exports } = loadBundle()
  const { paceOf } = exports.__test
  const now = Date.parse('2026-12-01T12:00:00.000Z')
  const at = (ms) => new Date(now + ms).toISOString()
  assert.equal(paceOf({ label: '5h', reset: at(2.5 * 3_600_000) }, now), 50)
  assert.equal(paceOf({ label: '1w', reset: at(7 * 86_400_000) }, now), 0)
  assert.equal(paceOf({ label: '1w', reset: at(3.5 * 86_400_000) }, now), 50)
  assert.equal(Math.round(paceOf({ label: '1m', reset: at(29 * 86_400_000) }, now) * 10) / 10, 3.3, 'a monthly window spends about 3.3% a day')
  assert.equal(paceOf({ label: '5h', reset: at(-3_600_000) }, now), 100, 'a window already past its reset is full')
  assert.equal(paceOf({ label: '1m' }, now), undefined, 'a window without a reset has no pace')
  assert.equal(paceOf({ label: '', reset: at(86_400_000) }, now), undefined, 'an unlabelled window has no length')
  assert.equal(paceOf({ label: '1y', reset: at(86_400_000) }, now), undefined)
  assert.equal(paceOf({ label: '5h', reset: 'not a date' }, now), undefined)
})

test('the card offers a switch and draws the pace line only when it is on', () => {
  const { exports } = loadBundle()
  const windows = [
    { label: '5h', used: 5, text: '5%', color: 'green', reset: new Date(Date.now() + 2.5 * 3_600_000).toISOString() },
    { label: '1w', used: 11, text: '11%', color: 'green', reset: new Date(Date.now() + 3.5 * 86_400_000).toISOString() },
  ]
  const provider = { id: 'go', title: 'GO', kind: 'opencode-go', state: 'ok', detail: '1w window', windows, show: windows[1] }

  let toggles = 0
  const off = exports.__test.cardOf(provider, { left: 0, bottom: 0 }, false, { pace: false, onTogglePace: () => { toggles += 1 } })
  const offSwitch = findAll(off, (node) => node.props['data-quota-pace-toggle'] === 'true')[0]
  assert.ok(offSwitch, 'the switch is in the card')
  assert.equal(offSwitch.props.role, 'switch')
  assert.equal(offSwitch.props['aria-checked'], 'false')
  assert.equal(findAll(off, (node) => node.props['data-quota-pace-line'] === 'true').length, 0, 'no line while off')
  offSwitch.props.onClick({ stopPropagation() {} })
  assert.equal(toggles, 1, 'pressing the switch changes the setting')

  const on = exports.__test.cardOf(provider, { left: 0, bottom: 0 }, false, { pace: true, onTogglePace() {} })
  assert.equal(findAll(on, (node) => node.props['data-quota-pace-toggle'] === 'true')[0].props['aria-checked'], 'true')
  const lines = findAll(on, (node) => node.props['data-quota-pace-line'] === 'true')
  assert.equal(lines.length, 2, 'one hairline per window with a known length and reset')
  const left = Number(/calc\(([\d.]+)% - 0\.5px\)/.exec(lines[0].props.style.left)[1])
  assert.ok(left > 49 && left < 51, 'the 5h line sits at half the window')

  // A credit balance has no window to spread, so it gets no switch.
  const money = exports.__test.cardOf({
    id: 'or', title: 'OR', state: 'ok',
    windows: [{ label: '', used: 42, text: '42%', color: 'green' }],
    show: { label: '', used: 42, text: '42%', color: 'green' },
    amount: { used: 42, limit: 100, unit: 'usd' },
  }, { left: 0, bottom: 0 }, false, { pace: true })
  assert.equal(findAll(money, (node) => node.props['data-quota-pace-toggle'] === 'true').length, 0)
})

test('the strip bar carries the pace line too, without changing its text', () => {
  const { exports } = loadBundle()
  const show = { label: '5h', used: 20, text: '20%', color: 'green', reset: new Date(Date.now() + 2.5 * 3_600_000).toISOString() }
  const provider = { id: 'go', title: 'GO', state: 'ok', windows: [show], show }
  const off = exports.__test.cell(provider)
  assert.equal(findAll(off, (node) => node.props['data-quota-pace-line'] === 'true').length, 0)
  const on = exports.__test.cell(provider, { pace: true })
  assert.equal(findAll(on, (node) => node.props['data-quota-pace-line'] === 'true').length, 1)
  assert.equal(textOf(on), textOf(off), 'the line is visual only')

  const tree = exports.__test.view({ status: 'ready', body: { updatedAt: Date.now(), providers: [provider] } }, {
    pace: true,
    hover: { id: 'go', left: 10, bottom: 20 },
    onPick() {}, onHover() {}, onLeave() {}, onTogglePace() {},
  })
  assert.equal(findAll(tree, (node) => node.props['data-quota-pace-line'] === 'true').length, 2, 'one in the strip, one in the card')
  assert.equal(findAll(tree, (node) => node.props['data-quota-pace-toggle'] === 'true').length, 1)
})

test('a money limit replaces the single unlabelled window it stands for', () => {
  const { exports } = loadBundle()
  const rows = exports.__test.rowsOf({
    windows: [{ label: '', used: 12.3, text: '12.3%', color: 'green' }],
    show: { label: '', used: 12.3, text: '12.3%', color: 'green' },
    amount: { used: 1.234, limit: 10, unit: 'usd' },
  })
  assert.deepEqual([...rows.map(row => row.label)], ['limit'])
  assert.equal(rows[0].value, '$1.23 of $10.00')
  assert.equal(rows[0].note, '', 'the bar carries the share, the row the sum')
  assert.equal(rows[0].used, 12.3, 'the sum keeps its share, so it still draws a bar')
  assert.equal(exports.__test.moneyOf({ used: 4.5, limit: 10, unit: 'usd' }), '$4.50 of $10.00')

  const card = exports.__test.cardOf({
    id: 'or', title: 'OR', kind: 'openrouter-key', state: 'ok',
    show: { label: '', used: 12.3, text: '12.3%', color: 'green' },
    windows: [{ label: '', used: 12.3, text: '12.3%', color: 'green' }],
    amount: { used: 1.234, limit: 10, unit: 'usd' },
  }, { left: 0, bottom: 0 })
  assert.match(textOf(card), /limit.*\$1\.23 of \$10\.00/)
})

test('the anchor is numbers read while the event still has its element', () => {
  const { exports } = loadBundle()
  const { anchorOf, toggleOf } = exports.__test
  assert.equal(anchorOf(undefined), null)
  assert.equal(anchorOf(null), null)
  assert.equal(anchorOf({ currentTarget: null }), null, 'an emptied event is not a reason to throw')
  assert.equal(anchorOf({}), null)

  const cell = { getBoundingClientRect: () => ({ left: 40, top: 700 }) }
  assert.deepEqual({ ...anchorOf(cell) }, { left: 40, bottom: 768 - 700 + 8 })
  const far = { getBoundingClientRect: () => ({ left: 4000, top: 10 }) }
  assert.equal(anchorOf(far).left, 1024 - 292 - 8, 'kept on screen')

  const opened = toggleOf(null, opencode, { left: 10, bottom: 20 })
  assert.deepEqual({ ...opened }, { id: 'opencode', left: 10, bottom: 20 })
  assert.equal(toggleOf(opened, opencode, { left: 10, bottom: 20 }), null, 'the same cell closes it')
  assert.deepEqual({ ...toggleOf(opened, { ...opencode, id: 'other' }, { left: 5, bottom: 6 }) }, { id: 'other', left: 5, bottom: 6 })
  assert.equal(toggleOf(opened, opencode, null), opened, 'a press without an anchor changes nothing')
})

test('the pinned card keeps the screen and the glance steps aside', () => {
  const { exports } = loadBundle()
  const body = { updatedAt: 1764633600000, providers: [opencode] }
  const cards = tree => findAll(tree, node => node.props?.['data-quota-card'] === 'true')

  const pinned = exports.__test.view({ status: 'ready', body }, {
    pinned: { id: 'opencode', left: 10, bottom: 30 },
    hover: { id: 'opencode', left: 99, bottom: 99 },
    onPick() {}, onHover() {}, onLeave() {},
  })
  assert.equal(cards(pinned).length, 1, 'one card, not two')
  assert.equal(cards(pinned)[0].props.style.left, '10px')
  assert.equal(cards(pinned)[0].props.role, 'dialog')

  const hovered = exports.__test.view({ status: 'ready', body }, {
    hover: { id: 'opencode', left: 22, bottom: 33 },
    onPick() {}, onHover() {}, onLeave() {},
  })
  assert.equal(cards(hovered)[0].props.style.left, '22px')
  assert.equal(cards(hovered)[0].props.role, 'tooltip')
  assert.equal(cards(hovered)[0].props.style.pointerEvents, 'auto')

  const idle = exports.__test.view({ status: 'ready', body }, { onPick() {}, onHover() {}, onLeave() {} })
  assert.equal(cards(idle).length, 0)
})
