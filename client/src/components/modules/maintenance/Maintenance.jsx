import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LuWrench, LuCircleDot, LuLoader, LuTriangleAlert, LuPlus, LuRefreshCw, LuClock } from 'react-icons/lu'
import { PageWrapper, StatCard, Card, FilterTabs, EmptyState } from '../../ui-tw'
import TicketCard from './TicketCard'
import NewTicketModal from './NewTicketModal'
import TicketModal from './TicketModal'
import ResolveModal from './ResolveModal'
import PlannedWork, { TaskModal } from './PlannedWork'
import { CATEGORIES, isOverdue, isUrgent, isOpen, placeLabel, taskState } from './constants'
import { bedLabel } from '../../../utils/beds'
import ConfirmModal from '../../ui/ConfirmModal'
import { useToast } from '../../../hooks/useToast'
import useDateRange from '../../../hooks/useDateRange'
import { usePrimaryAction } from '../../../store/hooks'
import { maintenanceApi } from '../../../api/client'
import useExport from '../../../hooks/useExport'

// Tab ids are the ticket status values, plus 'urgent' (urgent and not yet
// resolved, in any status); labels are translated at render.
const TABS = ['all', 'Open', 'In Progress', 'On Hold', 'Resolved', 'overdue', 'urgent']
const tabLabel = (t, id) => (id === 'all' ? t('common:all') : id === 'urgent' || id === 'overdue' ? t(`tabs.${id}`) : t(`status.${id}`))
const PRIORITY_RANK = { Urgent: 0, High: 1, Medium: 2, Low: 3 }
// Work still to do first: overdue, then by priority, then newest. Resolved last.
const byNeed = (a, b) =>
  (isOpen(b) - isOpen(a)) || (isOverdue(b) - isOverdue(a))
  || (isOpen(a) ? (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) : 0)
  || new Date(b.createdAt) - new Date(a.createdAt)
const selectCls = 'bg-surface border border-line2 rounded-lg px-2.5 py-2 text-sm text-ink min-h-10 focus:outline-none focus:border-gold'

const normalize = (t) => ({ ...t, roomNumber: t.room?.number || t.room || '' })

export default function Maintenance() {
  const { t } = useTranslation('maintenance')
  const toast = useToast()
  const dates = useDateRange('maintenance')
  const [allTickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [tab, setTab] = useState('all')
  const [query, setQuery] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [view, setView] = useState('tickets') // tickets | planned
  const [category, setCategory] = useState('')
  const [assignee, setAssignee] = useState('')
  const [openId, setOpenId] = useState(null)
  const [resolveTarget, setResolveTarget] = useState(null)
  const [meta, setMeta] = useState({ assignees: [], expenseCategories: [] })
  const [tasks, setTasks] = useState([])
  const [taskForm, setTaskForm] = useState(null) // { task } | { task: null }
  const [taskDelete, setTaskDelete] = useState(null)

  const load = useCallback(async () => {
    setLoading(true); setError(false)
    try {
      const [{ data }, sch, m] = await Promise.all([
        maintenanceApi.getAll(),
        maintenanceApi.schedules().catch(() => null),
        maintenanceApi.meta().catch(() => null),
      ])
      setTickets((data.requests || []).map(normalize))
      if (sch) setTasks(sch.data?.schedules || [])
      if (m) setMeta({ assignees: m.data?.assignees || [], expenseCategories: m.data?.expenseCategories || [] })
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  // Lets other pages open the new-ticket dialog remotely
  usePrimaryAction('maintenance', () => { setView('tickets'); setShowNew(true) })

  const { inRange } = dates
  const tickets = useMemo(() => allTickets.filter((tk) => inRange(tk.createdAt)), [allTickets, dates.paramsKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => ({
    all: tickets.length,
    Open: tickets.filter((t) => t.status === 'Open').length,
    'In Progress': tickets.filter((t) => t.status === 'In Progress').length,
    'On Hold': tickets.filter((t) => t.status === 'On Hold').length,
    Resolved: tickets.filter((t) => t.status === 'Resolved').length,
    overdue: tickets.filter(isOverdue).length,
    urgent: tickets.filter(isUrgent).length,
  }), [tickets])

  const assigneeOptions = useMemo(
    () => [...new Set(tickets.map((tk) => tk.assignedTo).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [tickets])
  const roomTypes = useMemo(() => [...new Set(allTickets.map((tk) => tk.room?.type?.name).filter(Boolean))], [allTickets])
  const tasksDue = useMemo(() => tasks.filter((s) => taskState(s).state !== 'later').length, [tasks])
  const openTicket = useMemo(() => allTickets.find((tk) => tk.id === openId) || null, [allTickets, openId])

  const filtered = useMemo(() => {
    let list = tickets
    if (tab === 'urgent') list = list.filter(isUrgent)
    else if (tab === 'overdue') list = list.filter(isOverdue)
    else if (tab !== 'all') list = list.filter((t) => t.status === tab)
    if (category) list = list.filter((t) => t.category === category)
    if (assignee) list = list.filter((t) => (assignee === '__none' ? !t.assignedTo : t.assignedTo === assignee))
    const q = query.trim().toLowerCase()
    if (q) {
      list = list.filter((t) =>
        t.title?.toLowerCase().includes(q) ||
        String(t.roomNumber || '').toLowerCase().includes(q) ||
        t.area?.toLowerCase().includes(q) ||
        t.assignedTo?.toLowerCase().includes(q) ||
        t.ticketNo?.toLowerCase().includes(q) ||
        t.category?.toLowerCase().includes(q))
    }
    return [...list].sort(byNeed)
  }, [tickets, tab, query, category, assignee])

  // Export (Excel / CSV): the requests shown (date range, tab and search), already in the browser.
  const exp = useExport(async () => ({
    filename: 'maintenance', sheet: 'Maintenance', title: t('title'), dates, rows: filtered,
    info: [['Tab', tabLabel(t, tab)], ['Search', query.trim()]],
    columns: [
      { header: 'Ticket no', value: (r) => r.ticketNo },
      { header: 'Place', value: (r) => placeLabel(t, r), width: 22 },
      { header: 'Room', value: (r) => r.roomNumber },
      { header: 'Bed', value: (r) => (r.bedNo ? bedLabel(r.bedNo) : '') },
      { header: 'Floor', value: (r) => r.room?.floor },
      { header: 'Title', value: (r) => r.title, width: 30 },
      { header: 'Category', value: (r) => t(`category.${r.category}`, r.category || '') },
      { header: 'Description', value: (r) => r.description, width: 36 },
      { header: 'Priority', value: (r) => t(`priority.${r.priority}`, r.priority || '') },
      { header: 'Status', value: (r) => t(`status.${r.status}`, r.status || '') },
      { header: 'Reported by', value: (r) => r.reportedBy, width: 20 },
      { header: 'Assigned to', value: (r) => r.assignedTo, width: 20 },
      { header: 'Room out of service', value: (r) => (r.blocksRoom ? 'Yes' : 'No') },
      { header: 'Fix by', value: (r) => r.dueAt, type: 'datetime' },
      { header: 'Overdue', value: (r) => (isOverdue(r) ? 'Yes' : 'No') },
      { header: 'Work done', value: (r) => r.resolution, width: 36 },
      { header: 'Cost', value: (r) => r.cost || 0, type: 'number' },
      { header: 'Paid to', value: (r) => r.vendor, width: 20 },
      { header: 'Notes', value: (r) => (r.notes || []).filter((n) => n.kind !== 'event').map((n) => `${n.author}: ${n.content}`).join(' | '), width: 36 },
      { header: 'Created at', value: (r) => r.createdAt, type: 'datetime' },
      { header: 'Started at', value: (r) => r.startedAt, type: 'datetime' },
      { header: 'Resolved at', value: (r) => r.resolvedAt, type: 'datetime' },
    ],
  }))

  const replace = (request) => setTickets((prev) => prev.map((x) => (x.id === request.id ? normalize(request) : x)))
  const errText = (err, fallback) => err.response?.data?.message || err.response?.data?.error || fallback

  const handleCreate = async (payload) => {
    try {
      const { data } = await maintenanceApi.create(payload)
      setTickets((prev) => [normalize(data.request), ...prev])
      toast(t('toast.createdAt', { ticketNo: data.request.ticketNo, place: placeLabel(t, data.request) }))
      setShowNew(false)
      return true
    } catch (err) {
      toast(errText(err, t('toast.createFailed')), 'error')
      return false
    }
  }

  // Save any change to a ticket. Returns true when it went through.
  const saveTicket = async (ticket, body, okMsg) => {
    setBusyId(ticket.id)
    try {
      const { data } = await maintenanceApi.update(ticket.id, body)
      replace(data.request)
      toast(okMsg || t('toast.saved'), body.status === 'Resolved' ? 'success' : 'info')
      return true
    } catch (err) {
      toast(errText(err, t('toast.updateFailed')), 'error')
      return false
    } finally {
      setBusyId(null)
    }
  }

  // Resolving asks what was done and what it cost; other statuses save at once.
  const handleStatus = (ticket, status) => {
    if (status === 'Resolved') { setResolveTarget(ticket); return }
    saveTicket(ticket, { status }, t('toast.marked', { status: t(`status.${status}`, status) }))
  }

  const handleResolve = async (ticket, body) => {
    const ok = await saveTicket(ticket, body, t('toast.resolved', { ticketNo: ticket.ticketNo }))
    if (ok) {
      setResolveTarget(null)
      if (ticket.scheduleId) maintenanceApi.schedules().then((r) => setTasks(r.data?.schedules || [])).catch(() => {})
    }
  }

  const handleAddNote = async (ticket, content) => {
    try {
      const { data } = await maintenanceApi.addNote(ticket.id, { content })
      replace(data.request)
      return true
    } catch (err) {
      toast(errText(err, t('toast.updateFailed')), 'error')
      return false
    }
  }

  // ── Planned work ──
  const reloadTasks = async () => {
    try { const r = await maintenanceApi.schedules(); setTasks(r.data?.schedules || []) } catch { /* keep the list shown */ }
  }
  const taskAction = async (task, run, okMsg) => {
    setBusyId(task.id)
    try {
      const res = await run()
      await reloadTasks()
      toast(okMsg(res), 'success')
      return res
    } catch (err) {
      toast(errText(err, t('toast.updateFailed')), 'error')
      return null
    } finally {
      setBusyId(null)
    }
  }
  const handleTaskDone = (task) => taskAction(task, () => maintenanceApi.scheduleDone(task.id, {}), () => t('planned.toast.done', { task: task.task }))
  const handleTaskTicket = async (task) => {
    const res = await taskAction(task, () => maintenanceApi.scheduleTicket(task.id), (r) => t('planned.toast.ticket', { ticketNo: r.data.request.ticketNo }))
    if (res) setTickets((prev) => [normalize(res.data.request), ...prev])
  }
  const handleTaskSave = async (task, body) => {
    try {
      if (task) await maintenanceApi.updateSchedule(task.id, body)
      else await maintenanceApi.createSchedule(body)
      await reloadTasks()
      toast(t('planned.toast.saved'), 'success')
      setTaskForm(null)
    } catch (err) {
      toast(errText(err, t('toast.updateFailed')), 'error')
    }
  }
  const handleTaskDelete = async () => {
    if (!taskDelete) return
    setDeleting(true)
    try {
      await maintenanceApi.removeSchedule(taskDelete.id)
      setTasks((prev) => prev.filter((x) => x.id !== taskDelete.id))
      toast(t('planned.toast.deleted'))
      setTaskDelete(null)
    } catch (err) {
      toast(errText(err, t('toast.deleteFailed')), 'error')
    } finally {
      setDeleting(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await maintenanceApi.remove(deleteTarget.id)
      setTickets((prev) => prev.filter((t) => t.id !== deleteTarget.id))
      toast(t('toast.deleted', { ticketNo: deleteTarget.ticketNo }))
      setDeleteTarget(null)
      setOpenId((cur) => (cur === deleteTarget.id ? null : cur))
      load()
    } catch (err) {
      toast(err.response?.data?.message || t('toast.deleteFailed'), 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <PageWrapper
      title={t('title')}
      dateRange={dates.filter}
      subtitle={t('subtitle')}
      search={{ value: query, onChange: setQuery, placeholder: t('searchPlaceholder') }}
      headerActions={[
        { id: 'refresh', label: t('common:refresh'), icon: <LuRefreshCw />, variant: 'icon', disabled: loading, onClick: load },
        exp.action,
        view === 'planned'
          ? { id: 'new', label: t('planned.newTask'), icon: <LuPlus />, variant: 'primary', onClick: () => setTaskForm({ task: null }) }
          : { id: 'new', label: t('newTicket'), icon: <LuPlus />, variant: 'primary', onClick: () => setShowNew(true) },
      ]}
      stats={
        <>
          {/* Each card picks the matching tab below. */}
          {[
            { id: 'all', icon: <LuWrench />, tone: 'gold', label: t('stats.total'), value: counts.all },
            { id: 'Open', icon: <LuCircleDot />, tone: 'amber', label: t('status.Open'), value: counts.Open },
            { id: 'In Progress', icon: <LuLoader />, tone: 'blue', label: t('status.In Progress'), value: counts['In Progress'] },
            { id: 'overdue', icon: <LuClock />, tone: 'red', label: t('stats.overdue'), value: counts.overdue },
            { id: 'urgent', icon: <LuTriangleAlert />, tone: 'red', label: t('stats.urgent'), value: counts.urgent },
          ].map(({ id, ...k }) => (
            <StatCard key={id} {...k} selected={view === 'tickets' && tab === id} onClick={() => { setView('tickets'); setTab(id) }} />
          ))}
        </>
      }
    >
      {/* Tickets (things that broke) or planned work (jobs that repeat) */}
      <div className="mb-3">
        <FilterTabs
          tabs={[
            { id: 'tickets', label: t('tickets'), count: counts.all - counts.Resolved },
            { id: 'planned', label: t('planned.title'), count: tasksDue },
          ]}
          active={view} onChange={setView} />
      </div>

      {view === 'planned' ? (
        <Card title={t('planned.title')} subtitle={t('planned.subtitle')}>
          <PlannedWork tasks={tasks} loading={loading} busyId={busyId}
            onDone={handleTaskDone} onTicket={handleTaskTicket}
            onEdit={(task) => setTaskForm({ task })} onDelete={setTaskDelete} />
        </Card>
      ) : (
      <Card title={t('tickets')} subtitle={t('shown', { count: filtered.length, total: tickets.length })}>
        {/* Status tabs scroll sideways on phones */}
        <div className="min-w-0 px-4 sm:px-5 py-3 border-b border-line flex flex-wrap items-center gap-3">
          <FilterTabs tabs={TABS.map((id) => ({ id, label: tabLabel(t, id), count: counts[id] }))} active={tab} onChange={setTab} />
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t('form.category')} className={selectCls}>
              <option value="">{t('filter.allCategories')}</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(`category.${c}`, c)}</option>)}
            </select>
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label={t('form.assignTo')} className={selectCls}>
              <option value="">{t('filter.everyone')}</option>
              <option value="__none">{t('unassigned')}</option>
              {assigneeOptions.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
        </div>

        <div className="p-3 sm:p-4">
          {error && <div className="text-sm text-danger-text mb-3">{t('loadFailed')}</div>}
          {filtered.length === 0 ? (
            <EmptyState
              icon="🔧"
              title={loading ? t('common:loading') : query ? t('empty.noMatch') : t('empty.none')}
              message={loading ? t('empty.fetching') : query ? t('empty.tryDifferent') : t('empty.createHint')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
              {filtered.map((tk) => (
                <TicketCard key={tk.id} ticket={tk} busy={busyId === tk.id} onStatusChange={handleStatus} onDelete={setDeleteTarget} onOpen={(x) => setOpenId(x.id)} />
              ))}
            </div>
          )}
        </div>
      </Card>
      )}

      <NewTicketModal isOpen={showNew} onClose={() => setShowNew(false)} onSave={handleCreate} assignees={meta.assignees} />
      {openTicket && !resolveTarget && !deleteTarget && (
        <TicketModal key={openTicket.id} ticket={openTicket} onClose={() => setOpenId(null)} busy={busyId === openId}
          onSave={(tk, body) => saveTicket(tk, body)} onStatusChange={handleStatus} onAddNote={handleAddNote}
          onDelete={setDeleteTarget} assignees={meta.assignees} />
      )}
      {resolveTarget && (
        <ResolveModal key={resolveTarget.id} ticket={resolveTarget} onClose={() => setResolveTarget(null)} onSave={handleResolve} expenseCategories={meta.expenseCategories} />
      )}
      {taskForm && (
        <TaskModal key={taskForm.task?.id || 'new'} task={taskForm.task} onClose={() => setTaskForm(null)} onSave={handleTaskSave}
          assignees={meta.assignees} roomTypes={roomTypes} />
      )}
      <ConfirmModal
        isOpen={!!taskDelete}
        onClose={() => setTaskDelete(null)}
        onConfirm={handleTaskDelete}
        title={t('planned.deleteTitle')}
        message={taskDelete ? t('planned.deleteMsg', { task: taskDelete.task }) : null}
        confirmLabel={t('common:delete')}
        danger
        busy={deleting}
      />
      <ConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title={t('delete.title')}
        message={deleteTarget ? <>{t('delete.before')} <b>{deleteTarget.ticketNo}</b> ({deleteTarget.title}){t('delete.after')}</> : null}
        confirmLabel={t('common:delete')}
        danger
        busy={deleting}
      />
    </PageWrapper>
  )
}
