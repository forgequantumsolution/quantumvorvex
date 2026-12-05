/**
 * `?from=yyyy-mm-dd&to=yyyy-mm-dd` date filters, as sent by the client's shared
 * date-range control (client/src/utils/dateRange.js). Both ends are optional and
 * inclusive whole local days. Each helper returns a Prisma condition to put in an
 * `AND: [...]` list (an empty object when no date is set), so it never clobbers
 * the caller's own OR / field filters.
 */

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** { from: Date|null, to: Date|null } from req.query (bad values are ignored). */
export function parseDateRange(query = {}) {
  const from = DAY_RE.test(String(query.from || '')) ? new Date(`${query.from}T00:00:00`) : null
  const to = DAY_RE.test(String(query.to || '')) ? new Date(`${query.to}T23:59:59.999`) : null
  return { from, to }
}

export const hasDateRange = (query) => { const r = parseDateRange(query); return !!(r.from || r.to) }

/** One date field (createdAt, paidAt, date…) inside the range. */
export function dateWhere(query, field) {
  const { from, to } = parseDateRange(query)
  if (!from && !to) return {}
  return { [field]: { ...(from && { gte: from }), ...(to && { lte: to }) } }
}

/**
 * A span (stay, plan, subscription) that touches the range: it starts on or
 * before `to` and ends on or after `from`. A null end is open-ended (still going).
 */
export function spanWhere(query, startField, endField) {
  const { from, to } = parseDateRange(query)
  if (!from && !to) return {}
  const and = []
  if (to) and.push({ [startField]: { lte: to } })
  if (from) and.push({ OR: [{ [endField]: null }, { [endField]: { gte: from } }] })
  return { AND: and }
}

/** The same tests for rows already in memory (Date or ISO string values). */
export function inDateRange(value, query) {
  const { from, to } = parseDateRange(query)
  if (!from && !to) return true
  if (!value) return false
  const d = new Date(value)
  return (!from || d >= from) && (!to || d <= to)
}
export function overlapsDateRange(start, end, query) {
  const { from, to } = parseDateRange(query)
  if (!from && !to) return true
  if (!start) return false
  return (!to || new Date(start) <= to) && (!from || !end || new Date(end) >= from)
}
