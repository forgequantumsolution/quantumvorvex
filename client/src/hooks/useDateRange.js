import { useCallback, useMemo, useState } from 'react'
import {
  ALL_DATES, resolveRange, isRangeActive, rangeParams, inDateRange, overlapsDateRange,
} from '../utils/dateRange'

const read = (key) => {
  if (!key) return null
  try {
    const v = JSON.parse(sessionStorage.getItem(`dateRange:${key}`) || 'null')
    return v && typeof v.preset === 'string' ? v : null
  } catch { return null }
}

/**
 * State for a page's date-range filter.
 *
 *   const dates = useDateRange('bookings')          // key: remembered per page for the browser tab
 *   <PageWrapper dateRange={dates.filter} …>         // the header control
 *   bookingsApi.getAll({ ...dates.params })           // server filtering: ?from=&to=
 *   rows.filter((r) => dates.inRange(r.createdAt))    // or client-side, one date
 *   rows.filter((r) => dates.overlaps(r.from, r.to))  // or a span
 *
 * `paramsKey` is a stable string of the params, for effect / callback deps.
 */
export default function useDateRange(key, initial = ALL_DATES) {
  const [range, setRangeState] = useState(() => read(key) || initial)

  const setRange = useCallback((next) => {
    setRangeState(next)
    if (key) {
      try { sessionStorage.setItem(`dateRange:${key}`, JSON.stringify(next)) } catch { /* private mode: not remembered */ }
    }
  }, [key])

  const { from, to } = resolveRange(range)
  return useMemo(() => {
    const params = rangeParams(range)
    return {
      range,
      setRange,
      from,
      to,
      active: isRangeActive(range),
      params,
      paramsKey: `${params.from || ''}|${params.to || ''}`,
      inRange: (value) => inDateRange(value, range),
      overlaps: (start, end) => overlapsDateRange(start, end, range),
      clear: () => setRange(ALL_DATES),
      // For PageWrapper / usePageHeader: the header's date control.
      filter: { value: range, onChange: setRange },
    }
  }, [range, setRange, from, to])
}
