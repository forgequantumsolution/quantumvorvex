/**
 * Date-range filter shared by every list page (see ui-tw/DateRangeFilter and
 * hooks/useDateRange).
 *
 * A range is `{ preset, from, to }`:
 *   preset  'all' | 'today' | 'yesterday' | 'last7' | 'last30' | 'thisMonth' |
 *           'lastMonth' | 'thisYear' | 'custom'
 *   from/to 'yyyy-mm-dd' local days, both inclusive; used only for 'custom'
 *           (a preset is re-resolved against today each time, so "This month"
 *           stays right after midnight). Either end may be '' (open-ended).
 *
 * Servers take the resolved days as `?from=yyyy-mm-dd&to=yyyy-mm-dd` and treat
 * them as whole local days (from 00:00 to 23:59:59.999).
 */

export const DATE_PRESETS = ['today', 'yesterday', 'last7', 'last30', 'thisMonth', 'lastMonth', 'thisYear']
export const ALL_DATES = { preset: 'all', from: '', to: '' }

export const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** The concrete { from, to } days of a range ('' = open end), resolved against `now`. */
export function resolveRange(range, now = new Date()) {
  const r = range || ALL_DATES
  const y = now.getFullYear()
  const m = now.getMonth()
  const d = now.getDate()
  const day = (yy, mm, dd) => ymd(new Date(yy, mm, dd))
  switch (r.preset) {
    case 'today':     return { from: day(y, m, d), to: day(y, m, d) }
    case 'yesterday': return { from: day(y, m, d - 1), to: day(y, m, d - 1) }
    case 'last7':     return { from: day(y, m, d - 6), to: day(y, m, d) }
    case 'last30':    return { from: day(y, m, d - 29), to: day(y, m, d) }
    case 'thisMonth': return { from: day(y, m, 1), to: day(y, m + 1, 0) }
    case 'lastMonth': return { from: day(y, m - 1, 1), to: day(y, m, 0) }
    case 'thisYear':  return { from: day(y, 0, 1), to: day(y, 11, 31) }
    case 'custom': {
      // A reversed custom range is read the right way round.
      const [a, b] = [r.from || '', r.to || '']
      return a && b && a > b ? { from: b, to: a } : { from: a, to: b }
    }
    default:          return { from: '', to: '' }
  }
}

/** Is any date limit set? */
export const isRangeActive = (range) => {
  const { from, to } = resolveRange(range)
  return !!(from || to)
}

/** Query params for an API: { from, to } with only the ends that are set. */
export function rangeParams(range) {
  const { from, to } = resolveRange(range)
  return { ...(from && { from }), ...(to && { to }) }
}

// A Date / ISO string / yyyy-mm-dd as a local 'yyyy-mm-dd' day, or null.
function dayOf(value) {
  if (!value) return null
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const d = value instanceof Date ? value : new Date(value)
  return isNaN(d) ? null : ymd(d)
}

/** Does a single date (created, paid, raised…) fall inside the range? Empty dates never match an active range. */
export function inDateRange(value, range) {
  const { from, to } = resolveRange(range)
  if (!from && !to) return true
  const day = dayOf(value)
  if (!day) return false
  return (!from || day >= from) && (!to || day <= to)
}

/**
 * Does a span (a stay, a plan, a subscription) touch the range? `end` may be
 * empty for an open-ended span (e.g. a tenancy until move-out).
 */
export function overlapsDateRange(start, end, range) {
  const { from, to } = resolveRange(range)
  if (!from && !to) return true
  const s = dayOf(start)
  if (!s) return false
  const e = dayOf(end)
  return (!to || s <= to) && (!from || !e || e >= from)
}

/** Button text: the preset's name, or the custom days ("1 Nov – 25 Nov 2026"). */
export function rangeLabel(t, range, locale) {
  const r = range || ALL_DATES
  if (r.preset !== 'custom') return t(`dateRange.${r.preset === 'all' ? 'all' : r.preset}`)
  const { from, to } = resolveRange(r)
  const fmt = (s, withYear) => new Date(`${s}T00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', ...(withYear && { year: 'numeric' }) })
  if (from && to) {
    if (from === to) return fmt(from, true)
    const sameYear = from.slice(0, 4) === to.slice(0, 4)
    return `${fmt(from, !sameYear)} – ${fmt(to, true)}`
  }
  if (from) return t('dateRange.since', { date: fmt(from, true) })
  if (to) return t('dateRange.until', { date: fmt(to, true) })
  return t('dateRange.all')
}
