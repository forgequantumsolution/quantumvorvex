import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Field, Button } from '../../ui-tw'
import { formatCurrency } from '../../../utils/format'
import { balance, dateRangeLabel } from '../../../utils/booking'

// The reason is saved on the booking as typed here, so the stored value stays in
// English (one consistent history); only the dropdown label is translated.
const REASONS = [
  { value: 'Guest changed travel plans', key: 'changedPlans' },
  { value: 'Found alternative accommodation', key: 'alternative' },
  { value: 'Booked by mistake', key: 'mistake' },
  { value: 'Payment not completed', key: 'payment' },
  { value: 'No-show', key: 'noShow' },
  { value: 'Other', key: 'other' },
]
const REFUNDS = ['none', 'full', 'partial']
const METHODS = ['cash', 'upi', 'card', 'bank_transfer', 'cheque']

// What the guest has paid on a booking: advance (all payments so far) + deposit.
const paidOn = (b) =>
  Math.max(0, (Number(b?.advance) || 0) + (Number(b?.securityDeposit) || 0) - (Number(b?.depositUsed) || 0))

/**
 * Cancel-a-booking dialog. Works in two modes:
 *  - fixed:  pass `booking` → confirm cancelling that specific booking.
 *  - picker: pass `bookings` (list of cancellable ones) → user selects one.
 *
 * Besides the reason (and details in the staff's own words) it settles the
 * money: of what the guest paid, nothing / all / part goes back, and the rest is
 * kept as the cancellation charge. A refund is either handed over now (with its
 * method) or left to pay later from the Cancellations list.
 *
 * Calls onConfirm({ id, reason, note, refund, refundPaid, refundMethod, refundReference }).
 */
export default function CancelModal({ isOpen, onClose, booking, bookings = [], onConfirm }) {
  const { t } = useTranslation('cancellations')
  const isPicker = !booking
  const [selectedId, setSelectedId] = useState('')
  const [reason, setReason] = useState(REASONS[0].value)
  const [note, setNote] = useState('')
  const [refundKind, setRefundKind] = useState('none')
  const [partial, setPartial] = useState('')
  const [refundPaid, setRefundPaid] = useState(true)
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')
  const [errors, setErrors] = useState({})

  // Derive the target without an effect: prefer the explicit selection, then the
  // fixed booking, then the first cancellable one.
  const target =
    booking ||
    bookings.find((b) => b.id === selectedId) ||
    bookings[0] ||
    null

  const paid = paidOn(target)
  const refund = !paid || refundKind === 'none' ? 0 : refundKind === 'full' ? paid : Math.min(paid, Number(partial) || 0)
  const kept = Math.max(0, paid - refund)

  const reset = () => {
    setSelectedId('')
    setReason(REASONS[0].value)
    setNote(''); setRefundKind('none'); setPartial(''); setRefundPaid(true); setMethod('cash'); setReference('')
    setErrors({})
  }

  const handleClose = () => {
    reset()
    onClose()
  }

  const handleConfirm = () => {
    const e = {}
    if (!target) e.booking = t('modal.select')
    if (reason === 'Other' && note.trim().length < 3) e.note = t('modal.errNote')
    if (paid > 0 && refundKind === 'partial' && !(Number(partial) > 0 && Number(partial) < paid)) {
      e.partial = t('modal.errPartial', { max: formatCurrency(paid) })
    }
    setErrors(e)
    if (Object.keys(e).length) return
    onConfirm({
      id: target.id, reason, note: note.trim() || undefined,
      refund,
      ...(refund > 0 && {
        refundPaid,
        ...(refundPaid && { refundMethod: method, refundReference: method === 'cash' ? undefined : reference.trim() || undefined }),
      }),
    })
    reset()
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('modal.title')}
      subtitle={booking ? `${booking.bookingNo} · ${booking.guestName}` : t('modal.select')}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={handleClose}>{t('modal.keep')}</Button>
          <Button variant="danger" onClick={handleConfirm} icon="✕">{t('modal.confirm')}</Button>
        </>
      }
    >
      {isPicker && (
        <Field
          label={t('modal.booking')}
          value={target?.id || ''}
          onChange={(e) => { setSelectedId(e.target.value); setRefundKind('none'); setPartial('') }}
          options={bookings.map((b) => ({ value: b.id, label: `${b.bookingNo} · ${b.guestName} · ${t('modal.roomN', { room: b.roomNumber || b.room })}` }))}
          error={errors.booking}
          className="mb-4"
        />
      )}

      {target && (
        <div className="rounded-lg bg-surface2 border border-line px-4 py-3 mb-4 text-sm space-y-1.5">
          <Row label={t('common:guest')} value={target.guestName} />
          <Row label={t('common:room')} value={`${target.roomNumber || target.room} · ${target.roomType}`} />
          <Row label={t('modal.stay')} value={dateRangeLabel(target)} />
          <Row label={t('modal.bookingValue')} value={formatCurrency(target.amount)} />
          <Row label={t('modal.paidSoFar')} value={formatCurrency(paid)} />
          {!paid && <Row label={t('modal.outstanding')} value={formatCurrency(balance(target))} />}
        </div>
      )}

      {/* ── Why ── */}
      <div className="space-y-3">
        <Field label={t('modal.reason')} value={reason} onChange={(e) => setReason(e.target.value)}
               options={REASONS.map((r) => ({ value: r.value, label: t(`reasons.${r.key}`) }))} />
        <Field label={t('modal.details')} textarea maxLength={1000} value={note} required={reason === 'Other'}
               placeholder={t('modal.detailsPlaceholder')} error={errors.note}
               onChange={(e) => { setNote(e.target.value); setErrors((x) => ({ ...x, note: undefined })) }} />
      </div>

      {/* ── Money ── */}
      {target && (
        <fieldset className="m-0 p-0 border-0 mt-4">
          <legend className="block text-xs font-medium text-ink2 mb-1.5">{t('modal.refund')}</legend>
          {paid <= 0 ? (
            <p className="m-0 text-sm text-ink3">{t('modal.nothingPaid')}</p>
          ) : (
            <>
              <div role="radiogroup" className="grid grid-cols-3 rounded-lg border border-line2 overflow-hidden">
                {REFUNDS.map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={refundKind === k}
                          onClick={() => { setRefundKind(k); setErrors((x) => ({ ...x, partial: undefined })) }}
                          className={`px-2 py-2 text-sm font-semibold border-0 cursor-pointer min-h-11 sm:min-h-0 ${refundKind === k ? 'bg-gold text-black' : 'bg-surface text-ink2 hover:text-gold'}`}>
                    {t(`modal.refundKinds.${k}`)}
                  </button>
                ))}
              </div>

              {refundKind === 'partial' && (
                <Field className="mt-3" label={t('modal.refundAmount')} type="number" min="0" max={paid} value={partial}
                       error={errors.partial} hint={t('modal.refundAmountHint', { max: formatCurrency(paid) })}
                       onChange={(e) => { setPartial(e.target.value); setErrors((x) => ({ ...x, partial: undefined })) }} />
              )}

              {refund > 0 && (
                <div className="mt-3 space-y-3">
                  <div role="radiogroup" className="inline-flex rounded-lg border border-line2 overflow-hidden">
                    {[true, false].map((now) => (
                      <button key={String(now)} type="button" role="radio" aria-checked={refundPaid === now}
                              onClick={() => setRefundPaid(now)}
                              className={`px-3 py-1.5 text-sm font-medium border-0 cursor-pointer min-h-11 sm:min-h-0 ${refundPaid === now ? 'bg-gold-bg text-gold' : 'bg-surface text-ink2 hover:text-gold'}`}>
                        {t(now ? 'modal.paidNow' : 'modal.payLater')}
                      </button>
                    ))}
                  </div>
                  {refundPaid && (
                    <div className="grid grid-cols-2 gap-3">
                      <Field label={t('modal.refundMethod')} value={method} onChange={(e) => setMethod(e.target.value)}
                             options={METHODS.map((value) => ({ value, label: t(`bookings:methods.${value}`) }))} />
                      {method !== 'cash' && (
                        <Field label={t('bookings:rent.reference')} value={reference} maxLength={100}
                               placeholder={t('bookings:rent.referencePlaceholder')} onChange={(e) => setReference(e.target.value)} />
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="mt-3 rounded-lg bg-gold-bg border border-gold-border px-4 py-3 text-sm space-y-1">
                <Row label={refund > 0 && !refundPaid ? t('modal.refundLater') : t('modal.refundToGuest')} value={formatCurrency(refund)} />
                <Row label={t('modal.kept')} value={formatCurrency(kept)} />
              </div>
            </>
          )}
        </fieldset>
      )}

      <p className="mt-4 text-[12.5px] text-danger-text bg-danger-bg border border-danger/30 rounded-lg px-3 py-2">
        {t('modal.warning')}
      </p>
    </Modal>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-ink3 shrink-0">{label}</span>
      <span className="text-ink font-medium text-right min-w-0 break-words">{value}</span>
    </div>
  )
}
