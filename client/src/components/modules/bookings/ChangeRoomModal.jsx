import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from '../../ui/Modal'
import { bookingsApi } from '../../../api/client'
import { formatCurrency, formatDate } from '../../../utils/format'
import { bedLabel } from '../../../utils/beds'
import { dateRangeLabel, stayLabel } from '../../../utils/booking'

// Whole room is sent as bedNo null; in the <select> it is this value.
const WHOLE = 'whole'

/**
 * Move a live booking to another room or bed (hotel stay or PG tenancy).
 *
 * GET /bookings/:id/change-room lists every room with what is free for the rest
 * of the stay and the rate it would cost; POST does the move. For a day or
 * fixed-term stay the nights already spent keep the old room's rate and the rest
 * are re-priced — previewed here, computed for real by the server. A tenancy's
 * new rent applies from the next monthly bill, with an optional one-time charge
 * for the days left in the month already billed.
 */
export default function ChangeRoomModal({ booking, onClose, onChanged }) {
  const { t } = useTranslation('bookings')
  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [roomId, setRoomId] = useState('')
  const [place, setPlace] = useState(WHOLE)
  const [rate, setRate] = useState('')
  const [adjustment, setAdjustment] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const here = (room, bedNo) => room.id === booking.roomId && (bedNo ?? null) === (booking.bedNo ?? null)

  // Each room with the places in it this stay could take. Someone renting a bed
  // is offered beds first; a whole-room guest the whole room first.
  const rooms = useMemo(() => (data?.rooms || [])
    .map((room) => {
      const beds = room.beds.filter((b) => b.free).map((b) => ({ value: String(b.bedNo), bedNo: b.bedNo, rate: room.bedRate }))
      const whole = room.wholeFree ? [{ value: WHOLE, bedNo: null, rate: room.wholeRate }] : []
      const places = (booking.bedNo ? [...beds, ...whole] : [...whole, ...beds]).filter((p) => !here(room, p.bedNo))
      return { ...room, places }
    })
    .filter((room) => room.places.length),
  // `here` only reads the booking, which is fixed while the modal is open.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [data, booking])

  useEffect(() => {
    let cancelled = false
    bookingsApi.changeRoomOptions(booking.id)
      .then(({ data: d }) => { if (!cancelled) setData(d) })
      .catch((err) => { if (!cancelled) setLoadError(err.response?.data?.message || t('changeRoom.loadFailed')) })
    return () => { cancelled = true }
  }, [booking.id, t])

  const room = rooms.find((r) => r.id === roomId)
  const picked = room?.places.find((p) => p.value === place)

  const pickRoom = (id) => {
    const next = rooms.find((r) => r.id === id)
    setRoomId(id)
    setPlace(next?.places[0]?.value ?? WHOLE)
    setRate(next?.places[0]?.rate ?? '')
    setAdjustment('')
    setError('')
  }
  const pickPlace = (value) => {
    setPlace(value)
    setRate(room?.places.find((p) => p.value === value)?.rate ?? '')
    setAdjustment('')
  }

  const stay = data?.stay
  const newRate = Number(rate) || 0
  const oldRate = Number(booking.roomRate) || 0
  const placeName = (number, bedNo) => `${t('roomN', { room: number })}${bedNo ? ` · ${t('bedN', { bed: bedLabel(bedNo) })}` : ''}`
  const units = (n) => t(stay?.unit === 'month' ? 'form.months' : 'form.nights', { count: n })

  // Mirrors the server: earlier rooms + nights so far here at the old rate, the
  // rest at the new one; discount and extras as they were.
  const preview = useMemo(() => {
    if (!stay || stay.tenancy || !picked) return null
    const stayedCharge = stay.stayed * oldRate
    const leftCharge = stay.left * newRate
    const gross = Math.max(0, stay.lockedCharge + stayedCharge + leftCharge - (Number(booking.discount) || 0))
    const total = gross + (Number(booking.extraCharges) || 0)
    return { stayedCharge, leftCharge, total, change: total - (Number(booking.amount) || 0), balance: total - (Number(booking.advance) || 0) }
  }, [stay, picked, oldRate, newRate, booking])

  // Tenancy: the month in hand is billed at the old rent — what the days left of
  // it would cost extra at the new one (a 30-day month, as rent is pro-rated).
  const canAdjust = stay?.tenancy && booking.status === 'CheckedIn'
  const suggested = canAdjust && newRate > oldRate ? Math.round((newRate - oldRate) * stay.billedDaysLeft / 30) : 0

  const valid = !!picked && rate !== '' && newRate >= 0

  const submit = async () => {
    if (!valid || saving) return
    setSaving(true)
    setError('')
    try {
      const { data: res } = await bookingsApi.changeRoom(booking.id, {
        roomId,
        bedNo: picked.bedNo,
        roomRate: newRate,
        ...(canAdjust && Number(adjustment) > 0 && { adjustment: Number(adjustment) }),
        reason: reason.trim() || undefined,
      })
      onChanged(res.booking, placeName(room.number, picked.bedNo))
    } catch (err) {
      setError(err.response?.data?.message || t('changeRoom.failed'))
      setSaving(false)
    }
  }

  const row = 'flex justify-between gap-3'

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={t('changeRoom.title', { name: booking.guestName })}
      maxWidth="480px"
      footer={
        <>
          <button className="btn btn-outline btn-sm" disabled={saving} onClick={onClose}>{t('common:cancel')}</button>
          <button className="btn btn-primary btn-sm" disabled={saving || !valid} onClick={submit}>
            {saving ? t('changeRoom.saving') : t('changeRoom.confirm')}
          </button>
        </>
      }
    >
      {/* Where the guest is now */}
      <div className="bg-surface2 rounded-lg px-3.5 py-3 mb-4 border border-line">
        <div className={`${row} mb-1.5`}>
          <span className="t-xs text-ink3">{t('table.columns.booking')}</span>
          <span className="t-xs text-ink2" style={{ fontFamily: 'var(--font-mono)' }}>{booking.bookingNo}</span>
        </div>
        <div className={`${row} mb-1.5`}>
          <span className="t-xs text-ink3 shrink-0">{t('changeRoom.current')}</span>
          <span className="text-[13px] font-medium text-right min-w-0 truncate">
            {placeName(booking.roomNumber, booking.bedNo)} · {booking.roomType} · {formatCurrency(oldRate)}
          </span>
        </div>
        <div className={row}>
          <span className="t-xs text-ink3 shrink-0">{t('extend.currentStay')}</span>
          <span className="t-xs text-ink2 text-right min-w-0">{dateRangeLabel(booking)} · {stayLabel(booking)}</span>
        </div>
      </div>

      {loadError ? (
        <p className="text-sm text-danger-text" role="alert">{loadError}</p>
      ) : !data ? (
        <p className="t-xs text-ink3">{t('changeRoom.loading')}</p>
      ) : !rooms.length ? (
        <p className="text-sm text-ink2">{t('changeRoom.noRooms')}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div className={room?.bedCount > 1 ? '' : 'col-span-2'}>
              <label className="form-label block mb-[5px]" htmlFor="move-room">{t('changeRoom.room')}</label>
              <select id="move-room" className="form-select w-full" value={roomId} onChange={(e) => pickRoom(e.target.value)}>
                <option value="">{t('changeRoom.pickRoom')}</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {t('roomN', { room: r.number })}{r.type ? ` · ${r.type}` : ''}
                    {r.bedCount > 1 ? ` · ${t('changeRoom.bedsFree', { count: r.beds.filter((b) => b.free).length })}` : ''}
                  </option>
                ))}
              </select>
            </div>
            {room?.bedCount > 1 && (
              <div>
                <label className="form-label block mb-[5px]" htmlFor="move-bed">{t('changeRoom.bed')}</label>
                <select id="move-bed" className="form-select w-full" value={place} onChange={(e) => pickPlace(e.target.value)}>
                  {room.places.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.bedNo ? t('bedN', { bed: bedLabel(p.bedNo) }) : t('changeRoom.wholeRoom')}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {picked && (
            <>
              <div className="mb-3">
                <label className="form-label block mb-[5px]" htmlFor="move-rate">
                  {stay.tenancy ? t('edit.rentPerMonth') : stay.unit === 'month' ? t('edit.ratePerMonth') : t('edit.ratePerNight')}
                </label>
                <input id="move-rate" className="form-input" type="number" min="0" value={rate} onChange={(e) => setRate(e.target.value)} />
                <p className="t-xs text-ink3 mt-1.5">{t('changeRoom.rateHint', { rate: formatCurrency(oldRate) })}</p>
              </div>

              <div className="mb-4">
                <label className="form-label block mb-[5px]" htmlFor="move-reason">{t('changeRoom.reason')}</label>
                <input id="move-reason" className="form-input" maxLength={200} value={reason}
                       placeholder={t('changeRoom.reasonPlaceholder')} onChange={(e) => setReason(e.target.value)} />
              </div>

              {preview && (
                <div className="rounded-lg bg-gold-bg border border-gold-border px-4 py-3 text-sm">
                  {stay.lockedUnits > 0 && (
                    <div className={`${row} text-ink2`}>
                      <span>{units(stay.lockedUnits)} · {t('changeRoom.earlierRooms')}</span>
                      <span className="tabular-nums">{formatCurrency(stay.lockedCharge)}</span>
                    </div>
                  )}
                  {stay.stayed > 0 && (
                    <div className={`${row} text-ink2 mt-1`}>
                      <span>{units(stay.stayed)} · {placeName(booking.roomNumber, booking.bedNo)}</span>
                      <span className="tabular-nums">{formatCurrency(preview.stayedCharge)}</span>
                    </div>
                  )}
                  <div className={`${row} text-ink2 mt-1`}>
                    <span>{units(stay.left)} · {placeName(room.number, picked.bedNo)}</span>
                    <span className="tabular-nums">{formatCurrency(preview.leftCharge)}</span>
                  </div>
                  <div className={`${row} text-ink2 mt-2 pt-2 border-t border-gold-border`}>
                    <span>{t('edit.newTotal')}</span>
                    <span className="tabular-nums">
                      {formatCurrency(preview.total)}
                      {preview.change !== 0 && ` (${preview.change > 0 ? '+' : '−'}${formatCurrency(Math.abs(preview.change))})`}
                    </span>
                  </div>
                  <div className={`${row} font-medium text-gold mt-1`}>
                    <span>{preview.balance < 0 ? t('changeRoom.overpaid') : t('changeRoom.balance')}</span>
                    <span className="tabular-nums">{formatCurrency(Math.abs(preview.balance))}</span>
                  </div>
                  {booking.status !== 'CheckedIn' && <p className="t-xs text-ink3 mt-2">{t('changeRoom.notArrived')}</p>}
                </div>
              )}

              {stay.tenancy && (
                <div className="rounded-lg bg-gold-bg border border-gold-border px-4 py-3 text-sm">
                  <p className="text-ink2">{t('changeRoom.tenancyNote', { rate: formatCurrency(newRate) })}</p>
                  {canAdjust && (
                    <div className="mt-3">
                      <label className="form-label block mb-[5px]" htmlFor="move-adjust">{t('changeRoom.adjustment')}</label>
                      <input id="move-adjust" className="form-input" type="number" min="0" value={adjustment}
                             placeholder="0" onChange={(e) => setAdjustment(e.target.value)} />
                      {suggested > 0 && (
                        <p className="t-xs text-ink3 mt-1.5">
                          {t('changeRoom.adjustmentHint', { days: stay.billedDaysLeft, amount: formatCurrency(suggested) })}{' '}
                          <button type="button" className="underline text-gold" onClick={() => setAdjustment(String(suggested))}>
                            {t('changeRoom.useSuggested')}
                          </button>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}

      {error && <p className="text-sm text-danger-text mt-3" role="alert">{error}</p>}

      {data?.history?.length > 0 && (
        <div className="mt-4">
          <div className="t-xs text-ink3 mb-1">{t('changeRoom.history')}</div>
          {data.history.map((h) => (
            <div key={h.id} className="t-xs text-ink2">
              {formatDate(h.changedAt)} · {placeName(h.fromRoomNumber, h.fromBedNo)} → {placeName(h.toRoomNumber, h.toBedNo)}
              {h.reason ? ` · ${h.reason}` : ''}
            </div>
          ))}
        </div>
      )}

      <p className="t-xs text-ink3 mt-3">{t('changeRoom.footnote')}</p>
    </Modal>
  )
}
