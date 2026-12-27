import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Field, Button } from '../../ui-tw'
import { placeLabel } from './constants'

const MODES = ['cash', 'upi', 'bank', 'card', 'cheque']
const PAID_FROM = ['reception', 'owner', 'bank']

/**
 * Closing a ticket: what was done, what it cost and who was paid. The cost can
 * go straight into Expenses so it is not typed twice.
 */
export default function ResolveModal({ ticket, onClose, onSave, expenseCategories = [] }) {
  const { t } = useTranslation('maintenance')
  // Mounted once per ticket (the parent keys it by id).
  const [v, setV] = useState(() => ({
    resolution: ticket.resolution || '', cost: ticket.cost ? String(ticket.cost) : '', vendor: ticket.vendor || '',
    addExpense: true, categoryId: expenseCategories[0]?.id || '', paymentMode: 'cash', paidFrom: 'reception',
  }))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }))
  const cost = Number(v.cost) || 0
  const canExpense = cost > 0 && !ticket.expenseId && expenseCategories.length > 0

  const submit = async () => {
    if (v.resolution.trim().length < 3) { setError(t('resolve.required')); return }
    if (cost < 0) { setError(t('resolve.costInvalid')); return }
    setSaving(true)
    await onSave(ticket, {
      status: 'Resolved',
      resolution: v.resolution.trim(),
      cost,
      vendor: v.vendor.trim() || null,
      ...(canExpense && v.addExpense ? { expense: { categoryId: v.categoryId, paymentMode: v.paymentMode, paidFrom: v.paidFrom } } : {}),
    })
    setSaving(false)
  }

  return (
    <Modal isOpen onClose={onClose} title={t('resolve.title')} subtitle={`${ticket.ticketNo} · ${placeLabel(t, ticket)} · ${ticket.title}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{t('common:cancel')}</Button>
          <Button variant="success" onClick={submit} disabled={saving}>{t('resolve.confirm')}</Button>
        </>
      }>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={t('resolve.work')} textarea value={v.resolution} onChange={set('resolution')} placeholder={t('resolve.workPlaceholder')}
               error={error} required maxLength={1000} className="sm:col-span-2" />
        <Field label={t('resolve.cost')} type="number" min="0" step="1" inputMode="decimal" value={v.cost} onChange={set('cost')} placeholder="0"
               hint={t('resolve.costHint')} />
        <Field label={t('resolve.vendor')} value={v.vendor} onChange={set('vendor')} placeholder={t('resolve.vendorPlaceholder')} maxLength={100} />

        {ticket.expenseId && cost > 0 && <p className="sm:col-span-2 text-xs text-ink3">{t('resolve.alreadyInExpenses')}</p>}
        {canExpense && (
          <div className="sm:col-span-2 rounded-lg border border-line p-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[var(--gold)]" checked={v.addExpense}
                     onChange={(e) => setV((x) => ({ ...x, addExpense: e.target.checked }))} />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink">{t('resolve.addExpense')}</span>
                <span className="block text-xs text-ink3 mt-0.5">{t('resolve.addExpenseHint')}</span>
              </span>
            </label>
            {v.addExpense && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
                <Field label={t('resolve.expenseCategory')} value={v.categoryId} onChange={set('categoryId')}
                       options={expenseCategories.map((c) => ({ value: c.id, label: c.name }))} />
                <Field label={t('resolve.paymentMode')} value={v.paymentMode} onChange={set('paymentMode')}
                       options={MODES.map((m) => ({ value: m, label: t(`resolve.mode.${m}`) }))} />
                <Field label={t('resolve.paidFrom')} value={v.paidFrom} onChange={set('paidFrom')}
                       options={PAID_FROM.map((m) => ({ value: m, label: t(`resolve.from.${m}`) }))} />
              </div>
            )}
          </div>
        )}
        {ticket.blocksRoom && <p className="sm:col-span-2 text-xs text-ink3">{t('resolve.unblocks')}</p>}
      </div>
    </Modal>
  )
}
