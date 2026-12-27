import { bedLabel } from '../../../utils/beds'

// Mirrors MAINTENANCE_CATEGORIES / MAINTENANCE_FREQUENCIES in server/src/middleware/validate.js
export const CATEGORIES = ['Plumbing', 'Electrical', 'HVAC', 'Furniture', 'Appliances', 'WiFi', 'Housekeeping', 'Pest Control', 'Civil', 'Safety', 'Other']
export const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent']
export const STATUSES = ['Open', 'In Progress', 'On Hold', 'Resolved']
export const FREQUENCIES = ['Weekly', 'Fortnightly', 'Monthly', 'Quarterly', 'Half-Yearly', 'Yearly']
// Places that are not a room. Stored as typed; staff can also write their own.
export const AREAS = ['Reception', 'Lobby', 'Corridor', 'Staircase', 'Lift', 'Kitchen', 'Dining hall', 'Common washroom', 'Terrace', 'Parking', 'Water tank', 'Generator', 'Laundry', 'Garden', 'Whole building']

export const isOpen = (tk) => tk.status !== 'Resolved'
export const isOverdue = (tk) => isOpen(tk) && !!tk.dueAt && new Date(tk.dueAt) < new Date()
export const isUrgent = (tk) => tk.priority === 'Urgent' && isOpen(tk)

/** "Room 106 · Bed B", or the common area name. */
export const placeLabel = (t, tk) => {
  if (tk.room?.number) return t('roomNo', { number: tk.room.number }) + (tk.bedNo ? ` · ${t('bedNo', { bed: bedLabel(tk.bedNo) })}` : '')
  return tk.area ? t(`area.${tk.area}`, tk.area) : t('commonArea')
}

/** Short line about the fix-by time: overdue, due, or when it was fixed. */
export const dueInfo = (t, tk, formatDate) => {
  if (!isOpen(tk)) return tk.resolvedAt ? { text: t('due.fixed', { date: formatDate(tk.resolvedAt) }), tone: 'ok' } : null
  if (!tk.dueAt) return null
  const diff = Date.now() - new Date(tk.dueAt).getTime()
  if (diff <= 0) return { text: t('due.by', { date: formatDate(tk.dueAt) }), tone: 'plain' }
  const hours = Math.floor(diff / 3600000)
  return { text: hours < 24 ? t('due.overdueH', { n: Math.max(1, hours) }) : t('due.overdueD', { count: Math.floor(hours / 24) }), tone: 'late' }
}

// <input type="datetime-local"> value ⇄ ISO
export const toLocalInput = (d) => {
  if (!d) return ''
  const x = new Date(d)
  return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export const toDayInput = (d) => toLocalInput(d).slice(0, 10)

const DAY = 86400000
/** Planned task: overdue · soon (due within 7 days) · later */
export const taskState = (s) => {
  const days = Math.floor((new Date(s.nextDue).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY)
  return { days, state: days < 0 ? 'overdue' : days <= 7 ? 'soon' : 'later' }
}
