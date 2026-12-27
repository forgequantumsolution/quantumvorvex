/** PG occupant-card helpers shared by PgOccupants and BookingForm. */
import { bedLabel } from '../../../utils/beds'
import i18n from '../../../i18n'
import { EMPTY_GUARDIAN, GUARDIAN_DOC_LABELS, guardianDocs, guardianErrors } from './guardian'

let occKey = 0

// A blank occupant for `bedNo`, rent pre-filled from the room's bed rate.
// `rateAuto` marks the rent as the default so a stay-type switch can refresh it.
export const newOccupant = (bedNo, rate) => ({
  key: ++occKey,
  bedNo,
  name: '', phone: '', email: '',
  idType: 'Aadhaar', idNumber: '',
  ...EMPTY_GUARDIAN,
  rate: rate ? String(rate) : '', rateAuto: true,
  advance: '', deposit: '',
  front: null, back: null,
  // Returning tenant (found by phone): bookings on the number, and their
  // documents on file from earlier stays ({ id, kind, docType, url, uploadedAt }).
  returning: 0, onFile: [],
})

// The on-file documents that go onto this occupant's new booking: their ID and
// guardian scans, except where a fresh file was added for the same slot.
export const occupantCarry = (o) => {
  const fresh = new Set([
    o.front && `${o.idType} — Front`, o.back && `${o.idType} — Back`, ...guardianDocs(o).map(([label]) => label),
  ].filter(Boolean))
  const slots = [`${o.idType} — Front`, `${o.idType} — Back`, ...Object.values(GUARDIAN_DOC_LABELS)]
  return (o.onFile || []).filter((d) => slots.includes(d.docType) && !fresh.has(d.docType))
}

// Form-field names, so a failed submit can scroll to the first bad field.
export const occField = (o, k) => `occ-${o.key}-${k}`

/** Per-occupant validation; merges keyed errors into `e`. */
// Messages are looked up when validating (not at import), so they follow the language.
export function occupantErrors(occupants, beds) {
  const t = (key, vars) => i18n.t(`bookings:pg.err.${key}`, vars)
  const e = {}
  occupants.forEach((o) => {
    const bed = bedLabel(o.bedNo)
    if (o.name.trim().length < 2) e[occField(o, 'name')] = t('name', { bed })
    if (!/^\d{10}$/.test(o.phone.replace(/\D/g, ''))) e[occField(o, 'phone')] = t('phone', { bed })
    if (o.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email.trim())) e[occField(o, 'email')] = t('email')
    Object.assign(e, guardianErrors(o, (k) => occField(o, k)))
    if (!(Number(o.rate) > 0)) e[occField(o, 'rate')] = t('rent', { bed })
    const held = beds?.find((b) => b.bedNo === o.bedNo)
    if (held && !held.free) e[occField(o, 'bed')] = t('taken', { bed })
  })
  return e
}
