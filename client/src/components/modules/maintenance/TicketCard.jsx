import { useTranslation } from 'react-i18next'
import { LuTrash2, LuUser, LuClock, LuBan, LuMessageSquare, LuIndianRupee } from 'react-icons/lu'
import { StatusBadge } from '../../ui-tw'
import { STATUSES, placeLabel, dueInfo } from './constants'
import { formatDate, formatCurrency } from '../../../utils/format'

const PRIORITY_BAR = {
  Urgent: 'bg-danger',
  High: 'bg-warning',
  Medium: 'bg-info',
  Low: 'bg-line2',
}
const DUE_TONE = { late: 'text-danger-text font-medium', ok: 'text-success-text', plain: 'text-ink3' }

/**
 * A single maintenance ticket: where, what, who, fix-by time, and an inline
 * status switcher. The title opens the full ticket (notes, edit, cost).
 */
export default function TicketCard({ ticket, busy, onStatusChange, onDelete, onOpen }) {
  const { t } = useTranslation('maintenance')
  const due = dueInfo(t, ticket, formatDate)
  const notes = (ticket.notes || []).filter((n) => n.kind !== 'event').length
  return (
    <div className="relative min-w-0 bg-surface border border-line rounded-xl shadow-soft overflow-hidden flex flex-col">
      <span className={`absolute left-0 top-0 h-full w-1 ${PRIORITY_BAR[ticket.priority] || 'bg-line2'}`} />

      <div className="p-4 pl-5 flex flex-col gap-3 flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-medium text-ink">{placeLabel(t, ticket)}</span>
              <StatusBadge status={ticket.priority} label={t(`priority.${ticket.priority}`, ticket.priority)} />
            </div>
            <div className="text-xs text-ink3 font-mono mt-0.5 truncate">{ticket.ticketNo} · {t(`category.${ticket.category}`, ticket.category)}</div>
          </div>
          <div className="shrink-0"><StatusBadge status={ticket.status} label={t(`status.${ticket.status}`, ticket.status)} /></div>
        </div>

        <button type="button" onClick={() => onOpen?.(ticket)} className="min-w-0 text-left group">
          <div className="font-medium text-ink text-[15px] break-words group-hover:text-gold transition-colors">{ticket.title}</div>
          {ticket.description && <p className="text-sm text-ink2 mt-1 leading-snug break-words line-clamp-2">{ticket.description}</p>}
        </button>

        {(ticket.blocksRoom && ticket.status !== 'Resolved') && (
          <div className="inline-flex self-start items-center gap-1.5 rounded-md bg-danger-bg text-danger-text text-xs font-medium px-2 py-1">
            <LuBan size={13} /> {t('roomBlocked')}
          </div>
        )}

        <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-xs text-ink3 mt-auto pt-1">
          <span className="inline-flex items-center gap-1 min-w-0 truncate"><LuUser size={13} /> {ticket.assignedTo || t('unassigned')}</span>
          {due && <span className={`inline-flex items-center gap-1 ${DUE_TONE[due.tone]}`}><LuClock size={13} /> {due.text}</span>}
          {ticket.cost > 0 && <span className="inline-flex items-center gap-0.5"><LuIndianRupee size={12} />{formatCurrency(ticket.cost).replace('₹', '')}</span>}
          {notes > 0 && <span className="inline-flex items-center gap-1"><LuMessageSquare size={13} /> {notes}</span>}
        </div>
      </div>

      <div className="flex items-center gap-2 px-3 pl-4 py-2.5 border-t border-line bg-surface2">
        <div role="group" aria-label={t('common:status')} className="flex-1 min-w-0 flex gap-1 p-0.5 bg-surface border border-line rounded-lg">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              aria-pressed={ticket.status === s}
              onClick={() => ticket.status !== s && onStatusChange(ticket, s)}
              className={[
                'flex-auto min-w-0 truncate text-xs px-1.5 py-1.5 pointer-coarse:min-h-10 rounded-md font-medium transition-colors disabled:opacity-50',
                ticket.status === s
                  ? 'bg-gold text-black'
                  : 'text-ink2 hover:text-gold',
              ].join(' ')}
            >
              {t(`status.${s}`, s)}
            </button>
          ))}
        </div>
        {onDelete && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onDelete(ticket)}
            title={t('deleteTicket')}
            aria-label={t('deleteTicket')}
            className="shrink-0 inline-flex items-center justify-center w-9 h-9 pointer-coarse:w-11 pointer-coarse:h-11 rounded-lg transition-colors disabled:opacity-50 bg-danger-bg text-danger-text hover:bg-danger hover:text-white"
          >
            <LuTrash2 size={15} />
          </button>
        )}
      </div>
    </div>
  )
}
