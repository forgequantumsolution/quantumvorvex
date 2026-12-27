import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LuTrash2, LuSend } from 'react-icons/lu'
import { Modal, Field, Button, StatusBadge } from '../../ui-tw'
import { CATEGORIES, PRIORITIES, STATUSES, placeLabel, dueInfo, toLocalInput } from './constants'
import { formatDate, formatDateTime, formatCurrency } from '../../../utils/format'

const Fact = ({ label, children }) => (
  <div className="min-w-0">
    <div className="text-[11px] uppercase tracking-wide text-ink3">{label}</div>
    <div className="text-sm text-ink break-words">{children}</div>
  </div>
)

/**
 * The full ticket: details that can be edited, status, the fix-by time, the
 * work done and its cost, and the running log of notes and changes.
 */
export default function TicketModal({ ticket, onClose, onSave, onStatusChange, onAddNote, onDelete, busy, assignees = [] }) {
  const { t } = useTranslation('maintenance')
  // Mounted once per ticket (the parent keys it by id), so the form starts from the ticket.
  const [v, setV] = useState(() => ({
    title: ticket.title || '', description: ticket.description || '', category: ticket.category, priority: ticket.priority,
    assignedTo: ticket.assignedTo || '', dueAt: toLocalInput(ticket.dueAt), blocksRoom: !!ticket.blocksRoom,
  }))
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)

  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }))
  const resolved = ticket.status === 'Resolved'
  const due = dueInfo(t, ticket, formatDate)

  const dirty = v.title.trim() !== (ticket.title || '') || v.description.trim() !== (ticket.description || '')
    || v.category !== ticket.category || v.priority !== ticket.priority || v.assignedTo.trim() !== (ticket.assignedTo || '')
    || v.dueAt !== toLocalInput(ticket.dueAt) || v.blocksRoom !== !!ticket.blocksRoom

  const save = () => {
    if (v.title.trim().length < 2) return
    const body = {
      title: v.title.trim(), description: v.description.trim() || null, category: v.category, priority: v.priority,
      assignedTo: v.assignedTo.trim() || null,
    }
    if (v.dueAt !== toLocalInput(ticket.dueAt)) body.dueAt = v.dueAt ? new Date(v.dueAt).toISOString() : null
    if (ticket.roomId && v.blocksRoom !== !!ticket.blocksRoom) body.blocksRoom = v.blocksRoom
    onSave(ticket, body)
  }

  const send = async () => {
    if (!note.trim()) return
    setSending(true)
    const ok = await onAddNote(ticket, note.trim())
    setSending(false)
    if (ok) setNote('')
  }

  return (
    <Modal isOpen onClose={onClose} size="lg"
      title={`${ticket.ticketNo} · ${placeLabel(t, ticket)}`}
      subtitle={t('detail.reported', { by: t(`reporter.${ticket.reportedBy}`, ticket.reportedBy), date: formatDateTime(ticket.createdAt) })}
      footer={
        <>
          <Button variant="danger" icon={<LuTrash2 />} onClick={() => onDelete(ticket)} disabled={busy} className="mr-auto">{t('common:delete')}</Button>
          <Button variant="ghost" onClick={onClose}>{t('common:close')}</Button>
          <Button onClick={save} disabled={busy || !dirty || v.title.trim().length < 2}>{t('detail.save')}</Button>
        </>
      }>
      <div className="flex flex-col gap-5">
        {/* Status */}
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label={t('common:status')} className="inline-flex max-w-full gap-1 p-0.5 bg-surface2 border border-line rounded-lg">
            {STATUSES.map((s) => (
              <button key={s} type="button" disabled={busy} aria-pressed={ticket.status === s}
                onClick={() => ticket.status !== s && onStatusChange(ticket, s)}
                className={`px-3 py-1.5 pointer-coarse:min-h-10 rounded-md text-xs sm:text-sm font-medium transition-colors disabled:opacity-50 ${ticket.status === s ? 'bg-gold text-black' : 'text-ink2 hover:text-gold'}`}>
                {t(`status.${s}`, s)}
              </button>
            ))}
          </div>
          {due && <span className={`text-sm ${due.tone === 'late' ? 'text-danger-text font-medium' : due.tone === 'ok' ? 'text-success-text' : 'text-ink3'}`}>{due.text}</span>}
          {ticket.blocksRoom && !resolved && <StatusBadge tone="red" label={t('roomBlocked')} />}
        </div>

        {/* Work done (after it is resolved) */}
        {(resolved || ticket.cost > 0 || ticket.resolution) && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg bg-surface2 border border-line p-3">
            <div className="col-span-2 sm:col-span-4"><Fact label={t('detail.workDone')}>{ticket.resolution || '—'}</Fact></div>
            <Fact label={t('detail.cost')}>{ticket.cost > 0 ? formatCurrency(ticket.cost) : '—'}{ticket.expenseId ? ` · ${t('detail.inExpenses')}` : ''}</Fact>
            <Fact label={t('detail.vendor')}>{ticket.vendor || '—'}</Fact>
            <Fact label={t('detail.started')}>{ticket.startedAt ? formatDateTime(ticket.startedAt) : '—'}</Fact>
            <Fact label={t('detail.resolvedAt')}>{ticket.resolvedAt ? formatDateTime(ticket.resolvedAt) : '—'}</Fact>
          </div>
        )}

        {/* Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label={t('form.titleLabel')} value={v.title} onChange={set('title')} maxLength={120} required className="sm:col-span-2" />
          <Field label={t('form.description')} textarea value={v.description} onChange={set('description')} maxLength={1000} className="sm:col-span-2" />
          <Field label={t('form.category')} value={v.category} onChange={set('category')}
                 options={CATEGORIES.map((c) => ({ value: c, label: t(`category.${c}`, c) }))} />
          <Field label={t('form.priority')} value={v.priority} onChange={set('priority')}
                 options={PRIORITIES.map((p) => ({ value: p, label: t(`priority.${p}`, p) }))} />
          <Field label={t('form.assignTo')} value={v.assignedTo} onChange={set('assignedTo')} placeholder={t('form.assignPlaceholder')}
                 list="mt-assignees-d" maxLength={100} />
          <Field label={t('form.dueAt')} type="datetime-local" value={v.dueAt} onChange={set('dueAt')} disabled={resolved} />
          {ticket.roomId && !resolved && (
            <label className="sm:col-span-2 flex items-start gap-3 rounded-lg border border-line p-3 cursor-pointer">
              <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[var(--gold)]" checked={v.blocksRoom}
                     onChange={(e) => setV((x) => ({ ...x, blocksRoom: e.target.checked }))} />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink">{t('form.blockRoom')}</span>
                <span className="block text-xs text-ink3 mt-0.5">{t('form.blockHint')}</span>
              </span>
            </label>
          )}
        </div>
        <datalist id="mt-assignees-d">{assignees.map((a) => <option key={a} value={a} />)}</datalist>

        {/* Notes and history */}
        <div>
          <div className="text-sm font-medium text-ink mb-2">{t('detail.activity')}</div>
          <div className="flex gap-2 items-start mb-3">
            <Field value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('detail.notePlaceholder')} maxLength={1000}
                   aria-label={t('detail.addNote')} className="flex-1"
                   onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); send() } }} />
            <Button onClick={send} disabled={sending || !note.trim()} icon={<LuSend />}>{t('detail.addNote')}</Button>
          </div>
          {(ticket.notes || []).length === 0 ? (
            <p className="text-sm text-ink3">{t('detail.noActivity')}</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {[...ticket.notes].reverse().map((n) => (
                <li key={n.id} className={`rounded-lg px-3 py-2 text-sm ${n.kind === 'event' ? 'text-ink2' : 'bg-surface2 border border-line text-ink'}`}>
                  <div className="break-words">{n.content}</div>
                  <div className="text-[11px] text-ink3 mt-0.5">{n.author} · {formatDateTime(n.createdAt)}</div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </Modal>
  )
}
