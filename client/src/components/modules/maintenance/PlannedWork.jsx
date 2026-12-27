import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LuCheck, LuTicket, LuPencil, LuTrash2 } from 'react-icons/lu'
import { Modal, Field, Button, EmptyState, StatusBadge } from '../../ui-tw'
import { FREQUENCIES, AREAS, toDayInput, taskState } from './constants'
import { formatDate } from '../../../utils/format'

const TONE = { overdue: 'red', soon: 'amber', later: 'grey' }

const EMPTY = { task: '', roomType: '', frequency: 'Monthly', assignedTo: '', nextDue: '', notes: '' }

export function TaskModal({ task, onClose, onSave, assignees = [], roomTypes = [] }) {
  const { t } = useTranslation('maintenance')
  // Mounted only while open (the parent renders it per task).
  const [v, setV] = useState(() => (task
    ? { task: task.task, roomType: task.roomType, frequency: task.frequency, assignedTo: task.assignedTo || '', nextDue: toDayInput(task.nextDue), notes: task.notes || '' }
    : { ...EMPTY, nextDue: toDayInput(new Date()) }))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }))
  const submit = async () => {
    const e = {}
    if (v.task.trim().length < 2) e.task = t('planned.err.task')
    if (!v.roomType.trim()) e.roomType = t('planned.err.where')
    if (!v.nextDue) e.nextDue = t('planned.err.nextDue')
    setErrors(e)
    if (Object.keys(e).length) return
    setSaving(true)
    await onSave(task, {
      task: v.task.trim(), roomType: v.roomType.trim(), frequency: v.frequency,
      assignedTo: v.assignedTo.trim() || null, nextDue: v.nextDue, notes: v.notes.trim() || null,
    })
    setSaving(false)
  }

  return (
    <Modal isOpen onClose={onClose} title={task ? t('planned.editTitle') : t('planned.newTitle')} subtitle={t('planned.formHint')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{t('common:cancel')}</Button>
          <Button onClick={submit} disabled={saving}>{t('common:save')}</Button>
        </>
      }>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={t('planned.task')} value={v.task} onChange={set('task')} placeholder={t('planned.taskPlaceholder')}
               error={errors.task} required maxLength={120} className="sm:col-span-2" />
        <Field label={t('planned.where')} value={v.roomType} onChange={set('roomType')} placeholder={t('planned.wherePlaceholder')}
               error={errors.roomType} required maxLength={80} list="mt-where" />
        <Field label={t('planned.frequency')} value={v.frequency} onChange={set('frequency')}
               options={FREQUENCIES.map((f) => ({ value: f, label: t(`frequency.${f}`, f) }))} />
        <Field label={t('planned.nextDue')} type="date" value={v.nextDue} onChange={set('nextDue')} error={errors.nextDue} required />
        <Field label={t('form.assignTo')} value={v.assignedTo} onChange={set('assignedTo')} placeholder={t('form.assignPlaceholder')}
               list="mt-assignees-p" maxLength={100} />
        <Field label={t('common:notes')} textarea value={v.notes} onChange={set('notes')} maxLength={500} className="sm:col-span-2" />
      </div>
      <datalist id="mt-where">
        <option value={t('planned.allRooms')} />
        {roomTypes.map((r) => <option key={r} value={r} />)}
        {AREAS.map((a) => <option key={a} value={a} />)}
      </datalist>
      <datalist id="mt-assignees-p">{assignees.map((a) => <option key={a} value={a} />)}</datalist>
    </Modal>
  )
}

/**
 * Planned work: repeating jobs (AC service, pest control, tank cleaning…) with
 * the date each is next due. "Done" moves the date on by the task's frequency;
 * "Create ticket" hands the job to the team as a normal ticket.
 */
export default function PlannedWork({ tasks, loading, busyId, onDone, onTicket, onEdit, onDelete }) {
  const { t } = useTranslation('maintenance')
  if (!tasks.length) {
    return <EmptyState icon="🗓️" title={loading ? t('common:loading') : t('planned.empty')} message={loading ? '' : t('planned.emptyHint')} />
  }
  return (
    <ul className="divide-y divide-line">
      {tasks.map((s) => {
        const { days, state } = taskState(s)
        const busy = busyId === s.id
        return (
          <li key={s.id} className="flex flex-col lg:flex-row lg:items-center gap-3 px-4 sm:px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-ink break-words">{s.task}</span>
                <StatusBadge tone={TONE[state]} label={
                  state === 'overdue' ? t('planned.overdue', { count: -days })
                    : days === 0 ? t('planned.dueToday')
                      : t('planned.dueIn', { count: days })} />
                {s.openTicketNo && <StatusBadge tone="blue" label={t('planned.ticketOpen', { ticketNo: s.openTicketNo })} />}
              </div>
              <div className="text-xs text-ink3 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                <span>{s.roomType}</span>
                <span>{t(`frequency.${s.frequency}`, s.frequency)}</span>
                <span>{s.assignedTo || t('unassigned')}</span>
              </div>
              {s.notes && <div className="text-xs text-ink2 mt-1 break-words">{s.notes}</div>}
            </div>
            <div className="flex gap-6 text-sm shrink-0">
              <div><div className="text-[11px] uppercase tracking-wide text-ink3">{t('planned.lastDone')}</div><div className="text-ink2">{s.lastDone ? formatDate(s.lastDone) : '—'}</div></div>
              <div><div className="text-[11px] uppercase tracking-wide text-ink3">{t('planned.nextDue')}</div><div className={state === 'overdue' ? 'text-danger-text font-medium' : 'text-ink'}>{formatDate(s.nextDue)}</div></div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button size="sm" variant="success" icon={<LuCheck />} disabled={busy} onClick={() => onDone(s)}>{t('planned.done')}</Button>
              <Button size="sm" variant="ghost" icon={<LuTicket />} disabled={busy || !!s.openTicketNo} onClick={() => onTicket(s)}>{t('planned.createTicket')}</Button>
              <Button size="sm" variant="ghost" icon={<LuPencil />} disabled={busy} onClick={() => onEdit(s)} aria-label={t('common:edit')} title={t('common:edit')} />
              <Button size="sm" variant="danger" icon={<LuTrash2 />} disabled={busy} onClick={() => onDelete(s)} aria-label={t('common:delete')} title={t('common:delete')} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
