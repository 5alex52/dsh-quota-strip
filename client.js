/**
 * dsh-quota-strip — the client half: one strip at the foot of the Web app.
 *
 * The Host serves this file as a classic script; the Web module system calls
 * the factory on first import. There is no build step in this package, so the
 * factory is written by hand: `require('react')` resolves through the module
 * table, and the element tree is built with `createElement` rather than JSX.
 *
 * The strip is dumb on purpose. The Host decides which window to draw, in which
 * colour and with which text; this half only places it in the footer, re-reads
 * the snapshot every half minute, draws the vendor's own mark before each title,
 * turns the window's reset moment into the short span the cell has room for and
 * renders a short mark when a provider has no usable number.
 *
 * A card hangs above the cell under the pointer, and the same card stays on
 * screen once the cell is pressed. One component draws both, so the glance and
 * the pinned view can never disagree.
 */
window.__ModuleLoader__.load({
  id: 'dsh-quota-strip',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    const { createElement: h, useEffect, useRef, useState } = require('react')

    /** Where the Host publishes the snapshot, relative to the page. */
    const ROUTE = 'quota/status.json'
    /** The Host polls its providers every few minutes; reading more often is free and keeps the strip fresh after a restart. */
    const POLL_MS = 30_000

    /** Where the normal-pace switch remembers its position in this browser. */
    const PACE_KEY = 'dsh-quota-strip:normal-pace'

    /** How long the pointer may be off a cell before its card closes, so it can reach the switch. */
    const LEAVE_MS = 160

    /** Length of one window label unit, in milliseconds. A month is 30 days: 3.3% a day. */
    const WINDOW_MS = { h: 3_600_000, d: 86_400_000, w: 604_800_000, m: 2_592_000_000 }

    /** Colour of a full bar, by the bucket the Host assigned. */
    const TONE = {
      green: 'var(--dsw-alias-state-success-primary)',
      yellow: 'var(--dsw-alias-state-warn-primary)',
      red: 'var(--dsw-alias-state-error-primary)',
    }

    /** Why a provider has no number, for the card's foot. */
    const STATE_TEXT = {
      'no-credential': 'no credential',
      'needs-login': 'login expired',
      error: 'error',
      unsupported: 'unsupported',
      stale: 'stale',
    }

    /**
     * Every vendor's own mark, in the vendor's own path data, drawn in the
     * strip's text colour: the bar's severity is the only colour code here, so
     * a logo never reads as a warning. A mark that shows its background
     * (OpenCode's card has a slot cut out of it) uses a hole rather than a
     * second colour, so it stays right on either theme.
     */
    const LOGOS = {
      // Alibaba Cloud: the pair of brackets and the dash between them.
      'alibaba-token-plan': {
        width: 14,
        height: 14,
        box: '0 0 24 24',
        d: 'M3.996 4.517h5.291L8.01 6.324 4.153 7.506a1.668 1.668 0 0 0-1.165 1.601v5.786a1.668 1.668 0 0 0 1.165 1.6l3.857 1.183 1.277 1.807H3.996A3.996 3.996 0 0 1 0 15.487V8.513a3.996 3.996 0 0 1 3.996-3.996m16.008 0h-5.291l1.277 1.807 3.857 1.182c.715.227 1.17.889 1.165 1.601v5.786a1.668 1.668 0 0 1-1.165 1.6l-3.857 1.183-1.277 1.807h5.291A3.996 3.996 0 0 0 24 15.487V8.513a3.996 3.996 0 0 0-3.996-3.996m-4.007 8.345H8.002v-1.804h7.995Z',
      },
      // OpenCode: the card with its block cut out.
      'opencode-go': {
        width: 10.6,
        height: 13.25,
        box: '0 0 240 300',
        rule: 'evenodd',
        d: 'M240 300H0V0H240V300Z M180 240H60V120H180V240Z',
      },
      // OpenRouter: the routing glyph, cropped to its own edges.
      'openrouter-key': {
        width: 14,
        height: 9.9,
        box: '19.82 17.199 365.56 258.298',
        d: 'M303.9475,17.19926c42.79734,0,77.48933,34.69327,77.48933,77.48933s-34.69199,77.48933-77.48933,77.48933l76.86166,76.86244c9.76367,9.76313,2.84903,26.45667-10.95697,26.45667h-220.88335c-71.32686,0-129.14889-57.82202-129.14889-129.14889S77.64197,17.19926,148.96884,17.19926h154.97866ZM148.96884,68.85881c-42.79607,0-77.48933,34.69327-77.48933,77.48933s34.69327,77.48933,77.48933,77.48933,77.48933-34.69327,77.48933-77.48933-34.69327-77.48933-77.48933-77.48933Z',
      },
    }

    /** Stylesheet injected once: motion, the focus ring and the cell's hover wash. */
    const SHEET_ID = 'dsh-quota-strip-style'
    const SHEET = [
      /* Only the rise is animated: a card whose visibility waits on a frame
         would stay invisible in a throttled window. */
      '@keyframes quota-card-in { from { transform: translateY(3px) } }',
      '[data-quota-card] { animation: quota-card-in 140ms var(--ds-ease-in-out, ease-out) }',
      '[data-quota-cell] { transition: background 120ms var(--ds-ease-in-out, ease-out) }',
      '[data-quota-cell]:hover { background: var(--dsw-alias-interactive-bg-hover) }',
      '[data-quota-cell]:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px }',
      '[data-quota-pace-toggle] { transition: background 120ms var(--ds-ease-in-out, ease-out) }',
      '[data-quota-pace-knob] { transition: transform 120ms var(--ds-ease-in-out, ease-out), background 120ms var(--ds-ease-in-out, ease-out) }',
      '@media (prefers-reduced-motion: reduce) { [data-quota-card] { animation: none } }',
      '@media (prefers-reduced-motion: reduce) { [data-quota-pace-toggle], [data-quota-pace-knob] { transition: none } }',
      /* The cell row scrolls instead of clipping. A cell refuses to shrink
         (its flex basis is its content), so a narrow window never squeezes the
         nowrap text out of its own box and over the next cell: every cell keeps
         its natural width and the overflow becomes a swipe. */
      '[data-quota-cells] { overflow-x: auto; overflow-y: hidden; scrollbar-width: none; -webkit-overflow-scrolling: touch }',
      '[data-quota-cells]::-webkit-scrollbar { display: none; width: 0; height: 0 }',
      /* A phone has no room for the window name and the span it spans: the card
         that opens on a press still spells both out. */
      '@media (max-width: 640px) {',
      "  [data-quota-strip] { --qs-strip-gap: 8px; --qs-cells-gap: 8px; --qs-track-w: 26px; --qs-cell-pad: 4px }",
      '  [data-quota-window], [data-quota-reset], [data-quota-stamp] { display: none }',
      '}',
    ].join('\n')

    /**
     * Type and colour follow the shell's aliases rather than fixed hex values,
     * so the strip is right on both themes; the card borrows the elevation and
     * radius the app's own popovers use.
     */
    const S = {
      strip: {
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--qs-strip-gap, 16px)',
        height: '30px',
        padding: '0 14px',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-secondary)',
        fontFamily: 'var(--dsw-font-family)',
        fontSize: '12px',
        lineHeight: '1',
        overflow: 'hidden',
      },
      /* Overflow lives in the stylesheet above: an inline value would win over
         the rule and a phone would clip instead of scroll. */
      cells: {
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--qs-cells-gap, 24px)',
        flex: '1 1 auto',
        minWidth: '0',
      },
      /* The padding gives the hover wash room to breathe; the negative margin
         keeps the strip's rhythm without it. Four pixels top and bottom put the
         cell at 21px, the compact-control band, so it takes R8, not R4. */
      cell: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        /* flex: none is what keeps a narrow window readable: a shrunken cell
           still paints its nowrap text at full width, straight over the next
           one. The row scrolls instead (see the stylesheet). */
        flex: 'none',
        margin: '0 calc(-1 * var(--qs-cell-pad, 8px))',
        padding: '4px var(--qs-cell-pad, 8px)',
        borderRadius: 'var(--dsw-radius-sm, 8px)',
        whiteSpace: 'nowrap',
      },
      /* The cell whose card is up keeps a wash of its own, so a pinned card is
         still tied to its row once the pointer has left. */
      live: { background: 'var(--dsw-alias-interactive-bg-hover)' },
      icon: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11px' },
      logo: { display: 'block', flex: 'none', color: 'var(--dsw-alias-label-tertiary)' },
      title: { color: 'var(--dsw-alias-label-tertiary)', letterSpacing: '0.02em' },
      /* A 4px bar capped at half its height is a pill: the theme's superellipse
         would square its ends, so the capsule opts out of the curve. */
      track: {
        flex: 'none',
        width: 'var(--qs-track-w, 46px)',
        height: '4px',
        borderRadius: '999px',
        cornerShape: 'round',
        background: 'var(--dsw-alias-border-l2)',
        position: 'relative',
        overflow: 'visible',
      },
      fill: { display: 'block', height: '100%', borderRadius: '999px', cornerShape: 'round' },
      /* Where usage would be at an even pace: a hairline, not a second bar. */
      paceLine: {
        position: 'absolute',
        top: '-2px',
        bottom: '-2px',
        width: '1px',
        borderRadius: '1px',
        background: 'var(--dsw-alias-label-secondary)',
        opacity: '0.55',
        pointerEvents: 'none',
      },
      window: { color: 'var(--dsw-alias-label-caption)', fontVariantNumeric: 'tabular-nums' },
      text: { color: 'var(--dsw-alias-label-secondary)', fontVariantNumeric: 'tabular-nums' },
      mark: { color: 'var(--dsw-alias-label-tertiary)' },
      stamp: {
        flex: 'none',
        marginLeft: 'auto',
        color: 'var(--dsw-alias-label-caption)',
        fontVariantNumeric: 'tabular-nums',
      },
      hint: { color: 'var(--dsw-alias-label-caption)' },

      /* The card: a quiet surface above the strip, not a second toolbar. */
      card: {
        position: 'fixed',
        zIndex: '1250',
        boxSizing: 'border-box',
        width: '292px',
        padding: '11px 13px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        borderRadius: 'var(--dsw-radius-lg, 16px)',
        border: '0.5px solid var(--dsw-alias-border-l3)',
        background: 'var(--dsw-alias-bg-layer-2)',
        boxShadow: 'var(--dsw-elevation-panel)',
        color: 'var(--dsw-alias-label-secondary)',
        fontFamily: 'var(--dsw-font-family)',
        fontSize: '12px',
        lineHeight: '1.3',
        /* The card carries a switch, so the pointer has to be able to reach it. */
        pointerEvents: 'auto',
      },
      pinned: { pointerEvents: 'auto' },
      head: {
        display: 'flex',
        alignItems: 'center',
        gap: '7px',
        paddingBottom: '9px',
        borderBottom: '0.5px solid var(--dsw-alias-border-l1)',
      },
      headTitle: { color: 'var(--dsw-alias-label-primary)', fontWeight: '500', letterSpacing: '0.01em' },
      headDetail: {
        marginLeft: 'auto',
        maxWidth: '55%',
        color: 'var(--dsw-alias-label-caption)',
        fontSize: '11px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      rows: { display: 'flex', flexDirection: 'column', gap: '9px' },
      row: { display: 'flex', flexDirection: 'column', gap: '5px' },
      rowTop: { display: 'flex', alignItems: 'baseline', gap: '6px' },
      rowLabel: { color: 'var(--dsw-alias-label-secondary)' },
      rowNote: { color: 'var(--dsw-alias-label-caption)', fontSize: '11px' },
      rowValue: {
        marginLeft: 'auto',
        color: 'var(--dsw-alias-label-primary)',
        fontWeight: '500',
        fontVariantNumeric: 'tabular-nums',
      },
      rowTrack: {
        display: 'block',
        position: 'relative',
        height: '3px',
        borderRadius: '999px',
        cornerShape: 'round',
        background: 'var(--dsw-alias-border-l1)',
        overflow: 'visible',
      },
      paceRow: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        paddingTop: '9px',
        borderTop: '0.5px solid var(--dsw-alias-border-l1)',
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '11px',
      },
      switch: {
        flex: 'none',
        marginLeft: 'auto',
        width: '26px',
        height: '14px',
        padding: '2px',
        boxSizing: 'border-box',
        border: '0',
        borderRadius: '999px',
        background: 'var(--dsw-alias-border-l2)',
        display: 'flex',
        alignItems: 'center',
        cursor: 'pointer',
      },
      switchOn: { background: 'var(--dsw-alias-state-business-primary)' },
      knob: {
        display: 'block',
        width: '10px',
        height: '10px',
        borderRadius: '999px',
        background: 'var(--dsw-alias-label-tertiary)',
      },
      knobOn: { transform: 'translateX(12px)', background: 'var(--dsw-alias-bg-base)' },
      foot: { color: 'var(--dsw-alias-label-caption)', fontSize: '11px' },
    }

    /** Window labels spelled out in the card; the strip only has room for the short form. */
    const LONG = { '5h': '5 hours', '1d': '1 day', '1w': '1 week', '1m': '1 month' }

    /** Width of the card, used to keep it on screen. */
    const CARD_WIDTH = 292

    /**
     * The card spells its labels out in English ('resets', '1 month'), so the
     * clock and the date must not come from the host's locale: a Russian or
     * Chinese machine would otherwise print 'resets 3 дек., 12:59'.
     */
    const LOCALE = 'en-US'

    /**
     * When a window starts over, in local time.
     * @param reset - ISO string the adapter reported.
     * @returns text such as `resets 2:30 PM` or `resets Dec 5, 2:30 PM`, or ''.
     */
    function resetText(reset) {
      const when = new Date(reset)
      if (Number.isNaN(when.getTime())) return ''
      const time = when.toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' })
      if (when.toDateString() === new Date().toDateString()) return 'resets ' + time
      return 'resets ' + when.toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' }) + ', ' + time
    }

    /**
     * How long a window still has, in the two or three characters a cell can
     * spare: `2d`, `5h`, `35m`. The card spells the moment out; a bare share
     * without this says how much is spent but not whether that is late.
     * @param reset - ISO string the adapter reported.
     * @param now - epoch milliseconds to measure from.
     * @returns the span, or '' when the moment is unknown or already past.
     */
    function resetShort(reset, now = Date.now()) {
      const when = new Date(reset).getTime()
      if (!Number.isFinite(when)) return ''
      const left = when - now
      if (left <= 0) return ''
      const minutes = Math.floor(left / 60_000)
      if (minutes < 60) return Math.max(1, minutes) + 'm'
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return hours + 'h'
      return Math.floor(hours / 24) + 'd'
    }

    /**
     * A limit that is not a share: OpenRouter reports credits, which are dollars.
     * @param amount - { used, limit, unit }.
     * @returns text such as `$1.23 of $10.00`.
     */
    function moneyOf(amount) {
      const digits = (value) => (value !== 0 && Math.abs(value) < 0.01 ? 3 : 2)
      if (amount.unit === 'usd') {
        return '$' + amount.used.toFixed(digits(amount.used)) + ' of $' + amount.limit.toFixed(digits(amount.limit))
      }
      return amount.used + ' of ' + amount.limit + ' ' + amount.unit
    }

    /**
     * Length of a window label, in milliseconds. Unknown labels have no pace:
     * there is no honest way to spread a limit over a window of unknown size.
     * @param label - short window label such as `5h`, `1w`, `1m`.
     * @returns milliseconds, or undefined when the label is not a duration.
     */
    function windowMs(label) {
      if (typeof label !== 'string') return undefined
      const match = /^(\d+(?:\.\d+)?)([hdwm])$/.exec(label.trim())
      if (match === null) return undefined
      const count = Number(match[1])
      const unit = WINDOW_MS[match[2]]
      return Number.isFinite(count) && count > 0 && unit !== undefined ? count * unit : undefined
    }

    /**
     * The share of a window that an even pace would have spent by now: 100%
     * spread over the window's length, so a monthly window spends about 3.3% a
     * day. The reset moment is the only clock the provider sends, so the start
     * is the reset minus one window.
     * @param window - wire window with a label and a reset moment.
     * @param now - epoch milliseconds to measure from.
     * @returns expected used percent 0..100, or undefined when not computable.
     */
    function paceOf(window, now = Date.now()) {
      if (window === null || typeof window !== 'object') return undefined
      const duration = windowMs(window.label)
      if (duration === undefined) return undefined
      const reset = new Date(window.reset).getTime()
      if (!Number.isFinite(reset)) return undefined
      const elapsed = duration - (reset - now)
      if (!Number.isFinite(elapsed)) return undefined
      return Math.min(100, Math.max(0, (elapsed / duration) * 100))
    }

    /**
     * The vertical hairline marking the even-pace level inside a bar.
     * @param percent - expected used share 0..100.
     * @returns the line element.
     */
    function paceLineOf(percent) {
      const at = Math.round(percent * 100) / 100
      return h('span', {
        key: 'pace',
        'data-quota-pace-line': 'true',
        'aria-hidden': 'true',
        style: { ...S.paceLine, left: 'calc(' + at + '% - 0.5px)' },
      })
    }

    /**
     * The card's table: one row per window the provider reported, in the order
     * it reported them, plus the sum when the limit is money rather than a
     * share. A single unlabelled window adds nothing to the sum that replaces
     * it, so that row steps aside.
     * @param provider - wire entry.
     * @returns rows of { key, label, note, value, used, color }.
     */
    function rowsOf(provider) {
      const windows = Array.isArray(provider.windows) ? provider.windows : []
      const money = provider.amount === undefined ? '' : moneyOf(provider.amount)
      const singleUnlabelled = windows.length === 1 && (windows[0].label ?? '') === ''
      const rows = []
      if (!(money !== '' && singleUnlabelled)) {
        for (const window of windows) {
          rows.push({
            key: 'w:' + String(window.label),
            label: window.label === '' ? 'used' : (LONG[window.label] ?? window.label),
            note: typeof window.reset === 'string' ? resetText(window.reset) : '',
            value: window.text,
            used: typeof window.used === 'number' ? window.used : undefined,
            color: window.color,
            pace: paceOf(window),
          })
        }
      }
      if (money !== '') {
        const share = provider.show !== undefined && typeof provider.show === 'object' ? provider.show : undefined
        rows.push({
          key: 'amount',
          label: 'limit',
          /* The money row's bar already shows the share; printing the
             percentage between the label and the sum only splits a sentence. */
          note: '',
          value: money,
          used: share === undefined || typeof share.used !== 'number' ? undefined : share.used,
          color: share === undefined ? undefined : share.color,
        })
      }
      return rows
    }

    /**
     * What stands before a title: the vendor's own mark when the kind is
     * known, the configured glyph for a custom adapter, and nothing when there
     * is neither. A known kind always draws its mark, so a stale glyph in an
     * older configuration never hides it.
     * @param provider - wire entry.
     * @returns the mark element, or null.
     */
    function markOf(provider) {
      const logo = LOGOS[provider.kind]
      if (logo !== undefined) {
        return h('svg', {
          key: 'logo',
          style: S.logo,
          viewBox: logo.box,
          width: logo.width,
          height: logo.height,
          role: 'img',
          'aria-label': provider.title,
          focusable: 'false',
        }, h('path', { d: logo.d, fill: 'currentColor', fillRule: logo.rule }))
      }
      if (typeof provider.icon === 'string' && provider.icon !== '') return h('span', { key: 'icon', style: S.icon }, provider.icon)
      return null
    }

    /**
     * One row of the card's table: its name and reset moment on one line, the
     * number on the right, and the bar underneath when there is a share to draw.
     * @param row - one entry from {@link rowsOf}.
     * @param showPace - true when the even-pace hairline is switched on.
     * @returns the row element.
     */
    function rowOf(row, showPace = false) {
      return h('div', { key: row.key, style: S.row },
        h('div', { style: S.rowTop },
          h('span', { style: S.rowLabel }, row.label),
          row.note === '' ? null : h('span', { style: S.rowNote }, row.note),
          h('span', { style: S.rowValue }, row.value)),
        row.used === undefined ? null : h('span', { style: S.rowTrack },
          h('span', { style: { ...S.fill, width: row.used + '%', background: TONE[row.color] ?? TONE.green } }),
          showPace && row.pace !== undefined ? paceLineOf(row.pace) : null))
    }

    /**
     * The card's switch for the normal-pace line. It is the feature's only
     * setting, so it lives where the numbers are looked at.
     * @param on - whether the line is drawn.
     * @param onToggle - called when the switch is pressed.
     * @returns the switch row.
     */
    function paceRowOf(on, onToggle) {
      const press = (event) => {
        if (event !== null && typeof event === 'object' && typeof event.stopPropagation === 'function') event.stopPropagation()
        if (typeof onToggle === 'function') onToggle()
      }
      return h('div', { key: 'pace-row', 'data-quota-pace': 'true', style: S.paceRow },
        h('span', { title: 'Shows where usage would be at an even pace through each window' }, 'normal pace'),
        h('button', {
          type: 'button',
          role: 'switch',
          'aria-checked': on ? 'true' : 'false',
          'aria-label': 'Show normal pace line',
          'data-quota-pace-toggle': 'true',
          onClick: press,
          style: on ? { ...S.switch, ...S.switchOn } : S.switch,
        }, h('span', {
          'data-quota-pace-knob': 'true',
          style: on ? { ...S.knob, ...S.knobOn } : S.knob,
        })))
    }

    /**
     * The card above a cell: who it is, every window with its share, and — when
     * the provider has no windows to break down — the sum it is limited to.
     * Hover draws it as a tooltip, a press pins the same card as a dialog.
     * @param provider - wire entry.
     * @param anchor - { left, bottom } in viewport pixels.
     * @param pinned - true when a press left it on screen.
     * @param options - { pace, onTogglePace, onEnter, onLeave } for the switch and pointer.
     * @returns the card element.
     */
    function cardOf(provider, anchor, pinned = false, options = {}) {
      const rows = rowsOf(provider)
      const showPace = options.pace === true
      const parts = [h('div', { key: 'head', style: S.head },
        markOf(provider),
        h('span', { style: S.headTitle }, provider.title),
        typeof provider.detail === 'string' && provider.detail !== ''
          ? h('span', { style: S.headDetail }, provider.detail)
          : null)]
      if (rows.length > 0) parts.push(h('div', { key: 'rows', style: S.rows }, rows.map((row) => rowOf(row, showPace))))
      // The switch only appears where a line can be drawn: a window needs both
      // a known length and a reset moment, and a credit balance has neither.
      if (rows.some((row) => row.pace !== undefined)) parts.push(paceRowOf(showPace, options.onTogglePace))
      if (provider.limitless === true) parts.push(h('div', { key: 'limitless', style: S.foot }, 'no limit on this key'))
      if (typeof provider.mark === 'string') parts.push(h('div', { key: 'state', style: S.foot }, STATE_TEXT[provider.state] ?? provider.state))
      // The strip's clock is hidden on a phone, so the card says how old its
      // own number is: the whole point of a bar is that it is current.
      const age = ageOf(provider.checkedAt)
      if (age !== '') parts.push(h('div', { key: 'age', style: S.foot }, provider.stale === true ? age + ' — the last poll failed, this is the last good number' : age))
      const props = {
        key: 'card',
        'data-quota-card': 'true',
        role: pinned ? 'dialog' : 'tooltip',
        'aria-label': provider.title + ' quota',
        style: pinned
          ? { ...S.card, ...S.pinned, left: anchor.left + 'px', bottom: anchor.bottom + 'px' }
          : { ...S.card, left: anchor.left + 'px', bottom: anchor.bottom + 'px' },
      }
      if (pinned) props['data-quota-panel'] = 'true'
      if (typeof options.onEnter === 'function') props.onMouseEnter = options.onEnter
      if (typeof options.onLeave === 'function') props.onMouseLeave = options.onLeave
      if (typeof options.onEnter === 'function') props.onFocus = options.onEnter
      if (typeof options.onLeave === 'function') props.onBlur = options.onLeave
      return h('div', props, parts)
    }

    /**
     * One provider cell: mark, title, bar and number. Pressing it pins the
     * card, pointing at it shows the same card for a glance; the cell is a
     * button for the same reason.
     * @param provider - wire entry.
     * @param options - { liveId, onPick, onHover, onLeave } for the behaviour.
     * @returns the cell element.
     */
    function cell(provider, options = {}) {
      const live = options.liveId === provider.id
      const show = provider.show
      const tone = show === undefined ? undefined : (TONE[show.color] ?? TONE.green)
      const parts = [h('span', { key: 'title', style: S.title }, provider.title)]
      if (show === undefined) {
        // A key without a limit is healthy rather than unknown: it keeps the
        // endless mark instead of a state glyph that reads like a failure.
        const mark = provider.limitless === true ? '∞' : (provider.mark ?? '?')
        parts.push(h('span', { key: 'mark', style: { ...S.mark, color: tone } }, mark))
      } else {
        const expected = options.pace === true ? paceOf(show) : undefined
        parts.push(h('span', { key: 'track', style: S.track },
          h('span', { style: { ...S.fill, width: show.used + '%', background: tone } }),
          expected === undefined ? null : paceLineOf(expected)))
        // data-quota-window and data-quota-reset mark the two fragments a phone
        // drops (the stylesheet hides them): both are spelled out in the card.
        if (show.label !== '') parts.push(h('span', { key: 'window', 'data-quota-window': 'true', style: S.window }, show.label))
        // A number held through a failed retry keeps its place but steps back
        // in weight: it is true, it is just not new.
        parts.push(h('span', { key: 'text', style: provider.stale === true ? S.window : S.text }, show.text))
        // How much of the window is left, not only how much is spent: 91% is
        // calm with three weeks to go and a fire with three hours.
        const span = typeof show.reset === 'string' ? resetShort(show.reset) : ''
        if (span !== '') parts.push(h('span', { key: 'reset', 'data-quota-reset': 'true', style: S.window }, '· ' + span))
      }
      const pick = options.onPick
      const hover = options.onHover
      const leave = options.onLeave
      /* The pointer position is read here, in the handler, and only numbers
         travel into state: by the time React runs an updater the event is
         already empty. */
      return h('span', {
        key: provider.id,
        'data-quota-cell': 'true',
        role: 'button',
        tabIndex: 0,
        'aria-expanded': live ? 'true' : 'false',
        'aria-haspopup': 'dialog',
        style: live ? { ...S.cell, ...S.live } : S.cell,
        onClick: pick === undefined ? undefined : (event) => pick(provider, event),
        onMouseEnter: hover === undefined ? undefined : (event) => hover(provider, event),
        onMouseLeave: leave === undefined ? undefined : () => leave(provider),
        onFocus: hover === undefined ? undefined : (event) => hover(provider, event),
        onBlur: leave === undefined ? undefined : () => leave(provider),
        onKeyDown: pick === undefined ? undefined : (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          pick(provider, event)
        },
      },
        markOf(provider),
        parts,
      )
    }

    /**
     * When the snapshot was taken, as the local clock reads it.
     * @param quota - client state.
     * @returns text such as `12:31`, or ''.
     */
    function stampOf(quota) {
      const updatedAt = quota !== null && typeof quota === 'object' && quota.body !== null && typeof quota.body === 'object'
        ? quota.body.updatedAt
        : undefined
      if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || updatedAt <= 0) return ''
      return new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }

    /**
     * How old one provider's number is, in the words the card has room for.
     * The Host polls every few minutes, so a reading older than that is the
     * thing worth noticing; the card says it rather than the clock the strip
     * hides on a phone.
     * @param checkedAt - epoch milliseconds the adapter answered, or undefined.
     * @returns text such as `read 4 min ago`, or ''.
     */
    function ageOf(checkedAt) {
      if (typeof checkedAt !== 'number' || !Number.isFinite(checkedAt) || checkedAt <= 0) return ''
      const minutes = Math.floor(Math.max(0, Date.now() - checkedAt) / 60_000)
      if (minutes < 1) return 'read just now'
      if (minutes < 60) return 'read ' + minutes + ' min ago'
      return 'read ' + Math.floor(minutes / 60) + ' h ago'
    }

    /**
     * The whole strip: every provider, then the time of the snapshot, and the
     * card of the cell that is hovered or pinned.
     * @param quota - client state.
     * @param options - { pinned, hover, onPick, onHover, onLeave }.
     * @returns the strip element.
     */
    function view(quota, options = {}) {
      const body = quota !== null && typeof quota === 'object' ? quota.body : null
      const providers = body !== null && Array.isArray(body.providers) ? body.providers : []
      const hint = quota?.status === 'failed' ? 'quota —' : 'quota …'
      const pinned = options.pinned ?? null
      /* A pinned card already carries the numbers, so the glance steps aside. */
      const hover = pinned === null ? (options.hover ?? null) : null
      const shown = pinned ?? hover
      const owner = shown === null ? undefined : providers.find((provider) => provider.id === shown.id)
      return h('div', { 'data-quota-strip': 'true', style: S.strip, role: 'group', 'aria-label': 'Subscription quotas' },
        h('div', { 'data-quota-cells': 'true', style: S.cells },
          providers.length === 0
            ? h('span', { style: S.hint }, hint)
            : providers.map((provider) => cell(provider, {
              liveId: owner === undefined ? undefined : owner.id,
              onPick: options.onPick,
              onHover: options.onHover,
              onLeave: options.onLeave,
              pace: options.pace,
            }))),
        // A snapshot that can no longer be refreshed keeps its numbers but says
        // so in the warning colour: they were true when the Host last polled.
        h('span', {
          key: 'stamp',
          'data-quota-stamp': 'true',
          style: quota?.status === 'stale' ? { ...S.stamp, color: 'var(--dsw-alias-state-warn-primary)' } : S.stamp,
          title: quota?.status === 'stale' ? 'the last read failed; these numbers are from the last good poll' : undefined,
        }, stampOf(quota)),
        owner === undefined ? null : cardOf(owner, shown, pinned !== null, {
          pace: options.pace,
          onTogglePace: options.onTogglePace,
          onEnter: options.onCardEnter,
          onLeave: options.onCardLeave,
        }))
    }

    /**
     * Read the Host snapshot now and then every {@link POLL_MS}.
     * @returns { status, body } where status is loading, ready, stale or failed.
     */
    function useQuota() {
      const [quota, setQuota] = useState({ status: 'loading', body: null })
      useEffect(() => {
        let live = true
        const read = async () => {
          try {
            const response = await fetch(new URL(ROUTE, document.baseURI), {
              headers: { accept: 'application/json' },
              credentials: 'same-origin',
            })
            if (!response.ok) throw new Error('HTTP ' + response.status)
            const body = await response.json()
            if (live) setQuota({ status: 'ready', body })
          } catch {
            // A snapshot already on screen stays there: a failed read is not a
            // reason to drop numbers that were correct a minute ago.
            if (live) setQuota((current) => (current.body === null ? { status: 'failed', body: null } : { status: 'stale', body: current.body }))
          }
        }
        void read()
        const timer = setInterval(() => { void read() }, POLL_MS)
        return () => {
          live = false
          clearInterval(timer)
        }
      }, [])
      return quota
    }

    /**
     * Where the card goes for the element it belongs to: above it, kept on
     * screen. Everything is read here and reduced to two numbers, because a
     * DOM node can be gone by the time React renders.
     * @param target - the element the card hangs above, when there still is one.
     * @returns { left, bottom } in viewport pixels, or null.
     */
    function anchorOf(target) {
      const rect = target !== null && typeof target === 'object' && typeof target.getBoundingClientRect === 'function'
        ? target.getBoundingClientRect()
        : null
      if (rect === null || typeof rect.left !== 'number' || typeof rect.top !== 'number') return null
      const width = typeof window !== 'undefined' && typeof window.innerWidth === 'number' ? window.innerWidth : 1024
      const height = typeof window !== 'undefined' && typeof window.innerHeight === 'number' ? window.innerHeight : 768
      return {
        left: Math.max(8, Math.min(rect.left, width - CARD_WIDTH - 8)),
        bottom: height - rect.top + 8,
      }
    }

    /**
     * What a press does to the pinned card: the same provider closes it, any
     * other provider moves it, and a press without a measurable anchor leaves
     * it as it was.
     * @param current - the pinned card, or null.
     * @param provider - wire entry that was pressed.
     * @param anchor - { left, bottom }, or null.
     * @returns the next pinned card, or null.
     */
    function toggleOf(current, provider, anchor) {
      if (anchor === null) return current
      if (current !== null && current.id === provider.id) return null
      return { id: provider.id, left: anchor.left, bottom: anchor.bottom }
    }

    /** Read the normal-pace switch from this browser; a blocked storage just means off. */
    function readPace() {
      try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(PACE_KEY) === '1'
      } catch {
        return false
      }
    }

    /** Keep the normal-pace switch for the next visit; a blocked storage does not break the toggle. */
    function writePace(on) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(PACE_KEY, on ? '1' : '0')
      } catch {
        // Private mode or a full quota: the switch still works for this session.
      }
    }

    /** The strip as the Web app mounts it, with the card of the hovered or pinned cell. */
    function QuotaStrip() {
      const quota = useQuota()
      const [pinned, setPinned] = useState(null)
      const [hover, setHover] = useState(null)
      const [pace, setPace] = useState(readPace)
      const leaveTimer = useRef(null)

      useEffect(() => {
        if (typeof document === 'undefined' || document.getElementById(SHEET_ID) !== null) return
        const sheet = document.createElement('style')
        sheet.id = SHEET_ID
        sheet.textContent = SHEET
        document.head.appendChild(sheet)
      }, [])

      const cancelLeave = () => {
        if (leaveTimer.current !== null) {
          clearTimeout(leaveTimer.current)
          leaveTimer.current = null
        }
      }
      const pick = (provider, event) => {
        const anchor = anchorOf(event === null || typeof event !== 'object' ? undefined : event.currentTarget)
        setPinned((current) => toggleOf(current, provider, anchor))
        setHover(null)
      }
      const enter = (provider, event) => {
        cancelLeave()
        const anchor = anchorOf(event === null || typeof event !== 'object' ? undefined : event.currentTarget)
        if (anchor === null) return
        setHover((current) => (current !== null && current.id === provider.id ? current : { id: provider.id, left: anchor.left, bottom: anchor.bottom }))
      }
      // Leaving a cell or the card is delayed a moment: the pointer has to be
      // able to cross the gap to the switch without the card vanishing.
      const leave = () => {
        cancelLeave()
        leaveTimer.current = setTimeout(() => {
          leaveTimer.current = null
          setHover(null)
        }, LEAVE_MS)
      }
      const flipPace = () => setPace((current) => {
        const next = !current
        writePace(next)
        return next
      })

      useEffect(() => () => {
        if (leaveTimer.current !== null) clearTimeout(leaveTimer.current)
      }, [])

      useEffect(() => {
        if (pinned === null) return undefined
        // Any press outside a cell or the card dismisses it; Escape does too.
        const dismiss = (event) => {
          const target = event.target
          if (typeof target?.closest === 'function' && target.closest('[data-quota-cell], [data-quota-panel]') !== null) return
          setPinned(null)
        }
        const onKey = (event) => {
          if (event.key === 'Escape') setPinned(null)
        }
        document.addEventListener('mousedown', dismiss)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', dismiss)
          document.removeEventListener('keydown', onKey)
        }
      }, [pinned])

      useEffect(() => {
        if (pinned === null && hover === null) return undefined
        // A fixed card would drift away from its cell while the app scrolls.
        const clear = () => {
          setPinned(null)
          setHover(null)
        }
        window.addEventListener('scroll', clear, true)
        window.addEventListener('resize', clear)
        return () => {
          window.removeEventListener('scroll', clear, true)
          window.removeEventListener('resize', clear)
        }
      }, [pinned, hover])

      return view(quota, {
        pinned,
        hover,
        onPick: pick,
        onHover: enter,
        onLeave: leave,
        onCardEnter: cancelLeave,
        onCardLeave: leave,
        pace,
        onTogglePace: flipPace,
      })
    }

    /**
     * Mount the strip into the shell's full-width bottom seat.
     * @param ctx - client cordis context with `slots`.
     */
    function apply(ctx) {
      ctx.slots.inject('shell.bottom', () => ctx.slots.register({ name: 'shell.bottom' }, QuotaStrip))
    }

    exports.inject = ['slots']
    exports.apply = apply
    /** Test seam: the pure view helpers, without a browser or a renderer. */
    exports.__test = { view, cell, cardOf, stampOf, ageOf, logos: LOGOS, rowsOf, moneyOf, resetText, resetShort, anchorOf, toggleOf, paceOf, windowMs, stateText: STATE_TEXT }
    return module.exports
  },
})
