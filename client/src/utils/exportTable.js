/**
 * Export a page's rows to Excel (.xlsx) or CSV from one column definition.
 *
 *   await exportTable('xlsx', {
 *     filename: 'bookings',                       // date range / today and extension are added
 *     sheet: 'Bookings',
 *     columns: [
 *       { header: 'Booking no', value: (b) => b.bookingNo },
 *       { header: 'Check-in', value: (b) => b.fromDate, type: 'date' },
 *       { header: 'Amount', value: (b) => b.amount, type: 'money' },
 *     ],
 *     rows,
 *     info: [['Status', 'Confirmed'], ['Search', 'kumar']],   // filters, shown on an "Export info" sheet
 *     dates,                                       // optional useDateRange() result
 *   })
 *
 * Column types: text (default), number, money, date, datetime. Excel gets typed
 * cells (sums and date filters work); CSV gets plain text with a UTF-8 BOM so
 * Excel opens ₹ and Hindi/Marathi/Telugu names correctly.
 *
 * fetchAllPages() pulls every page of a server-paged list with the page's
 * current filters, so an export is never just the visible page.
 */
import { buildXlsx } from './xlsx'

const pad = (n) => String(n).padStart(2, '0')
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** "bookings_2026-11-01_to_2026-11-30" (or "_2026-12-05" when no date range). */
export function exportFilename(base, dates) {
  if (dates?.active) return `${base}_${dates.from || 'start'}_to_${dates.to || stamp()}`
  return `${base}_${stamp()}`
}

function download(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// CSV text for a value of a column type (dates as yyyy-mm-dd [hh:mm]).
function csvValue(v, type) {
  if (v === null || v === undefined) return ''
  if ((type === 'date' || type === 'datetime') && v) {
    const d = v instanceof Date ? v : new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? `${v}T00:00` : v)
    if (!isNaN(d)) return type === 'date' ? stamp(d) : `${stamp(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  const s = String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export async function exportTable(format, { filename, sheet = 'Data', columns, rows, info = [], dates, title }) {
  const cols = columns.filter(Boolean)
  const values = rows.map((r) => cols.map((c) => {
    try { const v = c.value(r); return v === undefined ? null : v } catch { return null }
  }))
  const name = exportFilename(filename, dates)
  if (format === 'csv') {
    const text = [cols.map((c) => csvValue(c.header)).join(','), ...values.map((row) => row.map((v, i) => csvValue(v, cols[i].type)).join(','))].join('\r\n')
    download(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }), `${name}.csv`)
    return values.length
  }
  const now = new Date()
  const meta = [
    ['Report', title || sheet],
    ['Exported on', `${stamp(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}`],
    ['Rows', String(values.length)],
    ...(dates ? [['Dates', dates.active ? `${dates.from || '…'} to ${dates.to || '…'}` : 'All dates']] : []),
    ...info.filter(([, v]) => v !== undefined && v !== null && v !== ''),
  ]
  const blob = buildXlsx([
    { name: sheet, columns: cols.map((c) => ({ header: c.header, width: c.width, type: c.type })), rows: values },
    { name: 'Export info', info: meta },
  ])
  download(blob, `${name}.xlsx`)
  return values.length
}

/**
 * Every row of a paged list: `fetchPage(page, pageSize)` resolves to
 * { rows, total }. Stops at `max` rows (a guard, not a normal limit).
 */
export async function fetchAllPages(fetchPage, { pageSize = 100, max = 20000 } = {}) {
  const all = []
  for (let page = 1; all.length < max; page++) {
    const { rows, total } = await fetchPage(page, pageSize)
    all.push(...(rows || []))
    if (!rows?.length) break
    // Trust the server's total when it gives one: it may cap page size below ours.
    if (total != null ? all.length >= total : rows.length < pageSize) break
  }
  return all
}
