import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation, Trans } from 'react-i18next'
import { LuTrash2, LuBan, LuPercent, LuIndianRupee, LuClock, LuRefreshCw } from 'react-icons/lu'
import { PageWrapper, StatCard, TableCard, DataTable, Button, EmptyState, Modal, Field } from '../../ui-tw'
import ConfirmModal from '../../ui/ConfirmModal'
import CancelModal from './CancelModal'
import { useToast } from '../../../hooks/useToast'
import { usePrimaryAction } from '../../../store/hooks'
import { bookingsApi } from '../../../api/client'
import { normalizeBooking } from '../../../utils/normalizeBooking'
import { formatCurrency, formatDate } from '../../../utils/format'
import { dateRangeLabel } from '../../../utils/booking'
import useDateRange from '../../../hooks/useDateRange'
import useExport from '../../../hooks/useExport'

export default function Cancellations() {
  const { t } = useTranslation('cancellations')
  const toast = useToast()
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [view, setView] = useState('all')   // all | lost (value lost, largest first)
  const [showCancel, setShowCancel] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [refundTarget, setRefundTarget] = useState(null)   // cancelled booking whose refund is being paid
  const [refundPay, setRefundPay] = useState({ method: 'cash', reference: '' })
  const [payingRefund, setPayingRefund] = useState(false)
  const [deleting, setDeleting] = useState(false)
  // From / to filter in the header: the day a booking was cancelled. The list
  // and the cancelled / rate / lost KPIs follow it.
  const dates = useDateRange('cancellations')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const { data } = await bookingsApi.getAll()
      setBookings((data.bookings || []).map(normalizeBooking))
    } catch {
      setError(t('loadError'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => { load() }, [load])

  const cancelled = useMemo(
    () => bookings.filter((b) => b.status === 'Cancelled' && dates.inRange(b.cancelledAt || b.updatedAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookings, dates.paramsKey],
  )
  const cancellable = useMemo(
    () => bookings.filter((b) => b.status === 'Confirmed' || b.status === 'Pending' || b.status === 'CheckedIn'),
    [bookings],
  )

  // Opens the cancel dialog: the header's primary button, and any other page
  // that triggers the 'cancellations' primary action remotely.
  const openCancel = () => {
    if (cancellable.length) setShowCancel(true)
    else toast(t('noneEligible'), 'error')
  }
  usePrimaryAction('cancellations', openCancel)

  const stats = useMemo(() => {
    const lostRevenue = cancelled.reduce((s, b) => s + (Number(b.amount) || 0), 0)
    // Of the bookings made in the selected dates, the share later cancelled
    // (numerator and denominator over the same bookings).
    const made = bookings.filter((b) => dates.inRange(b.createdAt))
    const rate = made.length ? Math.round((made.filter((b) => b.status === 'Cancelled').length / made.length) * 100) : 0
    return { cancelled: cancelled.length, cancellable: cancellable.length, lostRevenue, rate }
  }, [cancelled, cancellable, bookings, dates])

  const filtered = useMemo(() => {
    let list = cancelled
    if (view === 'lost') {
      list = list.filter((b) => Number(b.amount) > 0).sort((a, b) => Number(b.amount) - Number(a.amount))
    }
    const q = query.trim().toLowerCase()
    if (!q) return list
    return list.filter((b) =>
      b.guestName?.toLowerCase().includes(q) ||
      b.bookingNo?.toLowerCase().includes(q) ||
      (b.cancelReason || '').toLowerCase().includes(q))
  }, [cancelled, query, view])
  const narrowed = !!query.trim() || view !== 'all'

  // Export (Excel / CSV): the cancelled bookings shown (view, search, dates).
  const exp = useExport(async () => ({
    filename: 'cancellations', sheet: 'Cancellations', title: t('title'), dates,
    rows: filtered,
    info: [['View', view === 'lost' ? 'Value lost' : 'All'], ['Search', query.trim()]],
    columns: [
      { header: 'Booking no', value: (b) => b.bookingNo },
      { header: 'Guest', value: (b) => b.guestName, width: 24 },
      { header: 'Phone', value: (b) => b.guestPhone },
      { header: 'Room', value: (b) => b.roomNumber },
      { header: 'Bed', value: (b) => b.bed },
      { header: 'Room type', value: (b) => b.roomType },
      { header: 'Stay type', value: (b) => b.stayType },
      { header: 'Planned check-in', value: (b) => b.fromDate, type: 'date' },
      { header: 'Planned check-out', value: (b) => b.toDate, type: 'date' },
      { header: 'Cancelled at', value: (b) => b.cancelledAt, type: 'datetime' },
      { header: 'Reason', value: (b) => b.cancelReason, width: 28 },
      { header: 'Details', value: (b) => b.cancelNote, width: 32 },
      { header: 'Cancelled by', value: (b) => b.cancelledBy },
      { header: 'Refunded', value: (b) => b.refundAmount, type: 'money' },
      { header: 'Refund still to pay', value: (b) => b.refundDue, type: 'money' },
      { header: 'Refund method', value: (b) => b.refundMethod },
      { header: 'Refund reference', value: (b) => b.refundReference },
      { header: 'Kept (cancellation charge)', value: (b) => b.cancelCharge, type: 'money' },
      { header: 'Amount lost', value: (b) => b.amount, type: 'money' },
      { header: 'Paid', value: (b) => b.advance, type: 'money' },
      { header: 'Source', value: (b) => b.source },
      { header: 'Notes', value: (b) => b.notes, width: 28 },
      { header: 'Booked on', value: (b) => b.createdAt, type: 'datetime' },
    ],
  }))

  // Pay out a refund that was left "to pay later" when the booking was cancelled.
  const payRefund = async () => {
    const b = refundTarget
    if (!b || payingRefund) return
    setPayingRefund(true)
    try {
      const { data } = await bookingsApi.payCancelRefund(b.id, {
        method: refundPay.method, reference: refundPay.method === 'cash' ? undefined : refundPay.reference.trim() || undefined,
      })
      setBookings((prev) => prev.map((x) => (x.id === b.id ? normalizeBooking(data.booking) : x)))
      toast(t('toast.refundPaid', { amount: formatCurrency(b.refundDue), no: b.bookingNo }))
      setRefundTarget(null)
    } catch (err) {
      toast(err.response?.data?.message || t('toast.refundFailed'), 'error')
    } finally {
      setPayingRefund(false)
    }
  }

  const handleCancel = async ({ id, ...details }) => {
    const b = bookings.find((x) => x.id === id)
    try {
      const { data } = await bookingsApi.cancel(id, details)
      setBookings((prev) => prev.map((x) => (x.id === id ? normalizeBooking(data.booking) : x)))
      toast(t('toast.cancelled', { no: b?.bookingNo || '' }), 'error')
      setShowCancel(false)
    } catch (err) {
      toast(err.response?.data?.message || t('toast.cancelFailed'), 'error')
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await bookingsApi.remove(deleteTarget.id)
      setBookings((prev) => prev.filter((b) => b.id !== deleteTarget.id))
      toast(t('toast.deleted', { no: deleteTarget.bookingNo }))
      setDeleteTarget(null)
    } catch (err) {
      toast(err.response?.data?.message || t('toast.deleteFailed'), 'error')
    } finally {
      setDeleting(false)
    }
  }

  const columns = [
    {
      key: 'booking', header: t('columns.booking'),
      render: (b) => (
        <div className="min-w-0">
          <div className="font-medium text-ink truncate">{b.guestName}</div>
          <div className="text-xs text-ink3 font-mono mt-0.5">{b.bookingNo}</div>
        </div>
      ),
    },
    { key: 'room', header: t('common:room'), render: (b) => `${b.roomNumber} · ${b.roomType}` },
    { key: 'stay', header: t('columns.plannedStay'), render: (b) => dateRangeLabel(b) },
    {
      key: 'reason', header: t('columns.reason'), className: 'md:whitespace-normal md:min-w-[160px]',
      render: (b) => (
        <div className="min-w-0">
          <div className="text-ink2">{b.cancelReason || '—'}</div>
          {b.cancelNote && <div className="text-xs text-ink3 mt-0.5 whitespace-pre-wrap break-words">{b.cancelNote}</div>}
          {b.cancelledBy && <div className="text-xs text-ink3 mt-0.5">{t('by', { name: b.cancelledBy })}</div>}
        </div>
      ),
    },
    {
      // What happened to the money the guest had paid.
      key: 'money', header: t('columns.money'), align: 'right',
      render: (b) => {
        const refunded = Number(b.refundAmount) || 0
        const due = Number(b.refundDue) || 0
        const kept = Number(b.cancelCharge) || 0
        if (!refunded && !due && !kept) return <span className="text-ink3">{t('money.nothingPaid')}</span>
        return (
          <div className="text-right text-xs space-y-0.5">
            {refunded > 0 && (
              <div className="text-ink">
                {t('money.refunded', { amount: formatCurrency(refunded) })}
                {b.refundMethod && <span className="text-ink3"> · {t(`bookings:methods.${b.refundMethod}`, { defaultValue: b.refundMethod })}</span>}
              </div>
            )}
            {due > 0 && <div className="font-semibold text-warning-text">{t('money.due', { amount: formatCurrency(due) })}</div>}
            {kept > 0 && <div className="text-ink2">{t('money.kept', { amount: formatCurrency(kept) })}</div>}
            {!refunded && !due && <div className="text-ink3">{t('money.noRefund')}</div>}
          </div>
        )
      },
    },
    {
      key: 'cancelledAt', header: t('columns.cancelled'), align: 'right', primary: true,
      render: (b) => (
        <div className="text-right">
          <div className="text-ink">{formatDate(b.cancelledAt)}</div>
          <div className="text-xs text-ink3 mt-0.5">{t('value', { amount: formatCurrency(b.amount) })}</div>
        </div>
      ),
    },
    {
      key: 'actions', header: '', align: 'right',
      render: (b) => (
        <div className="inline-flex items-center gap-2">
          {Number(b.refundDue) > 0 && (
            <Button size="sm" onClick={() => { setRefundPay({ method: 'cash', reference: '' }); setRefundTarget(b) }}>
              {t('payRefund')}
            </Button>
          )}
          <Button variant="danger" size="sm" title={t('deleteOne')} aria-label={t('deleteOne')} onClick={() => setDeleteTarget(b)}>
            <LuTrash2 size={14} /><span className="lg:hidden">{t('common:delete')}</span>
          </Button>
        </div>
      ),
    },
  ]

  return (
    <PageWrapper
      dateRange={dates.filter}
      title={t('title')}
      subtitle={t('subtitle')}
      search={{ value: query, onChange: setQuery, placeholder: t('searchPlaceholder') }}
      headerActions={[
        { id: 'refresh', label: t('common:refresh'), icon: <LuRefreshCw />, variant: 'icon', disabled: loading, onClick: load },
        exp.action,
        { id: 'cancel', label: t('cancelBooking'), icon: <LuBan />, variant: 'primary', disabled: !cancellable.length, onClick: openCancel },
      ]}
      stats={
        <>
          {/* Cancelled and rate both show the whole list (only the first is marked
              selected); lost value narrows it to cancellations that cost money,
              largest first; still cancellable opens the cancel picker, which is
              the list of those bookings. */}
          <StatCard icon={<LuBan />} tone="red" label={t('stats.cancelled')} value={stats.cancelled}
                    selected={view === 'all'} onClick={() => setView('all')} />
          <StatCard icon={<LuPercent />} tone="amber" label={t('stats.rate')} value={`${stats.rate}%`}
                    onClick={() => setView('all')} />
          <StatCard icon={<LuIndianRupee />} tone="grey" label={t('stats.lost')} value={formatCurrency(stats.lostRevenue)}
                    selected={view === 'lost'} onClick={() => setView('lost')} />
          <StatCard icon={<LuClock />} tone="blue" label={t('stats.cancellable')} value={stats.cancellable}
                    onClick={openCancel} />
        </>
      }
    >
      <TableCard
        title={t('listTitle')}
        actions={view === 'lost' && (
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs text-ink2 truncate">{t('filter.lostOnly')}</span>
            <Button variant="ghost" size="sm" onClick={() => setView('all')}>{t('filter.showAll')}</Button>
          </div>
        )}
        error={error}
      >
        <DataTable
          columns={columns}
          rows={filtered}
          tableFrom="lg"
          loading={loading && filtered.length === 0}
          empty={
            <EmptyState
              icon="✓"
              title={narrowed ? t('empty.noMatch') : t('empty.none')}
              message={narrowed ? t('empty.tryAgain') : t('empty.hint')}
            />
          }
        />
      </TableCard>

      <CancelModal
        isOpen={showCancel}
        bookings={cancellable}
        onClose={() => setShowCancel(false)}
        onConfirm={handleCancel}
      />

      {refundTarget && (
        <Modal
          isOpen
          onClose={() => setRefundTarget(null)}
          title={t('refundModal.title')}
          subtitle={`${refundTarget.bookingNo} · ${refundTarget.guestName}`}
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setRefundTarget(null)} disabled={payingRefund}>{t('common:cancel')}</Button>
              <Button onClick={payRefund} disabled={payingRefund}>{t('refundModal.confirm', { amount: formatCurrency(refundTarget.refundDue) })}</Button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label={t('modal.refundMethod')} value={refundPay.method}
                   onChange={(e) => setRefundPay((p) => ({ ...p, method: e.target.value }))}
                   options={['cash', 'upi', 'card', 'bank_transfer', 'cheque'].map((value) => ({ value, label: t(`bookings:methods.${value}`) }))} />
            {refundPay.method !== 'cash' && (
              <Field label={t('bookings:rent.reference')} value={refundPay.reference} maxLength={100}
                     placeholder={t('bookings:rent.referencePlaceholder')}
                     onChange={(e) => setRefundPay((p) => ({ ...p, reference: e.target.value }))} />
            )}
            <p className="m-0 text-xs text-ink3">{t('refundModal.footnote')}</p>
          </div>
        </Modal>
      )}

      <ConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title={t('delete.title')}
        message={deleteTarget ? (
          <Trans t={t} i18nKey="delete.message" values={{ no: deleteTarget.bookingNo, name: deleteTarget.guestName }}
                 components={{ b: <b /> }} />
        ) : null}
        confirmLabel={t('common:delete')}
        cancelLabel={t('common:cancel')}
        danger
        busy={deleting}
      />
    </PageWrapper>
  )
}
