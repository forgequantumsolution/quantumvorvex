import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from '../../ui/Modal'
import { Field } from '../../ui-tw'
import { bookingsApi } from '../../../api/client'
import { formatCurrency, formatDateTime } from '../../../utils/format'

const KINDS = ['wrong_amount', 'wrong_method', 'missed', 'duplicate', 'other']

/**
 * Write down a payment mistake on a booking — wrong amount or method, a payment
 * missed or entered twice — at any stage, including after check-out. This is a
 * record only: the booking's payments, balance and the reports stay as they are.
 * Earlier notes are listed underneath, newest first, with who wrote them.
 */
export default function PaymentNoteModal({ booking, onClose, onSaved }) {
  const { t } = useTranslation('bookings')
  const [notes, setNotes] = useState(booking.paymentNotes || [])
  const [kind, setKind] = useState('wrong_amount')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [changed, setChanged] = useState(false)

  const submit = async () => {
    if (note.trim().length < 5) { setError(t('payNote.errNote')); return }
    setSaving(true)
    setError('')
    try {
      const { data } = await bookingsApi.addPaymentNote(booking.id, { kind, amount: amount === '' ? null : Number(amount), note: note.trim() })
      setNotes(data.booking.paymentNotes || [])
      setNote(''); setAmount('')
      setChanged(true)
      onSaved?.()
    } catch (err) {
      setError(err.response?.data?.details?.[0]?.message || err.response?.data?.message || t('payNote.failed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={() => onClose(changed)}
      title={t('payNote.title', { name: booking.guestName })}
      maxWidth="520px"
      footer={
        <>
          <button className="btn btn-outline btn-sm" disabled={saving} onClick={() => onClose(changed)}>{t('common:close')}</button>
          <button className="btn btn-primary btn-sm" disabled={saving} onClick={submit}>
            {saving ? t('payNote.saving') : t('payNote.save')}
          </button>
        </>
      }
    >
      <div className="bg-surface2 rounded-lg px-3.5 py-3 mb-4 border border-line text-xs text-ink2 flex flex-wrap gap-x-4 gap-y-1">
        <span style={{ fontFamily: 'var(--font-mono)' }}>{booking.bookingNo}</span>
        <span>{t('payNote.total')}: <b className="text-ink">{formatCurrency(booking.amount)}</b></span>
        <span>{t('payNote.paid')}: <b className="text-ink">{formatCurrency(booking.advance)}</b></span>
        <span>{t('payNote.balance')}: <b className="text-ink">{formatCurrency(booking.balanceDue)}</b></span>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-3">
        <Field label={t('payNote.kind')} value={kind} onChange={(e) => setKind(e.target.value)}
               options={KINDS.map((value) => ({ value, label: t(`payNote.kinds.${value}`) }))} />
        <Field label={t('payNote.amount')} type="number" min="0" value={amount} placeholder={t('common:optional')}
               onChange={(e) => setAmount(e.target.value)} />
      </div>
      <Field label={t('payNote.note')} required textarea rows={4} maxLength={1000} value={note}
             placeholder={t('payNote.notePlaceholder')} error={error || undefined}
             onChange={(e) => { setNote(e.target.value); setError('') }} />
      <p className="t-xs text-ink3 mt-2">{t('payNote.footnote')}</p>

      <div className="mt-5">
        <div className="text-xs font-semibold text-ink2 mb-2">{t('payNote.history', { count: notes.length })}</div>
        {notes.length === 0 ? (
          <p className="t-xs text-ink3">{t('payNote.none')}</p>
        ) : (
          <ul className="space-y-2">
            {notes.map((n) => (
              <li key={n.id} className="rounded-lg border border-line px-3 py-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
                  <span className="font-semibold text-ink">
                    {t(`payNote.kinds.${n.kind}`, { defaultValue: n.kind })}
                    {n.amount != null && ` · ${formatCurrency(n.amount)}`}
                  </span>
                  <span className="text-ink3">{formatDateTime(n.createdAt)}{n.createdByName ? ` · ${n.createdByName}` : ''}</span>
                </div>
                <p className="m-0 mt-1 text-sm text-ink2 whitespace-pre-wrap break-words">{n.note}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  )
}
