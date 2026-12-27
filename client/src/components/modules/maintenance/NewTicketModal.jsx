import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Field, Button } from '../../ui-tw'
import { roomsApi } from '../../../api/client'
import { bedLabel } from '../../../utils/beds'
import { CATEGORIES, PRIORITIES, AREAS } from './constants'

const REPORTERS = ['Front Desk', 'Housekeeping', 'Guest', 'Manager']
const OTHER = '__other'

const EMPTY = {
  where: 'room', roomId: '', bedNo: '', area: AREAS[0], areaOther: '', category: CATEGORIES[0], title: '',
  description: '', priority: 'Medium', assignedTo: '', reportedBy: 'Front Desk', dueAt: '', blocksRoom: false,
}

/**
 * Create a maintenance ticket for a room (optionally one PG bed) or a common
 * area. Calls onSave(payload) with the API-shaped body; the parent posts it.
 */
export default function NewTicketModal({ isOpen, onClose, onSave, assignees = [] }) {
  const { t } = useTranslation('maintenance')
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [rooms, setRooms] = useState([])
  const [loadingRooms, setLoadingRooms] = useState(false)
  const [saving, setSaving] = useState(false)

  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }))

  useEffect(() => {
    if (!isOpen) return
    setLoadingRooms(true)
    roomsApi.getAll()
      .then((res) => {
        const list = res.data?.rooms || res.data || []
        setRooms(list)
        setValues((v) => ({ ...v, roomId: v.roomId || list[0]?.id || '' }))
      })
      .catch(() => setRooms([]))
      .finally(() => setLoadingRooms(false))
  }, [isOpen])

  const room = useMemo(() => rooms.find((r) => r.id === values.roomId), [rooms, values.roomId])
  const beds = (room?.bedCount || 1) > 1 ? room.bedCount : 0
  const inRoom = values.where === 'room'
  const occupied = room?.status === 'occupied'

  const validate = () => {
    const e = {}
    if (inRoom && !values.roomId) e.roomId = t('form.selectRoom')
    if (!inRoom && values.area === OTHER && !values.areaOther.trim()) e.areaOther = t('form.areaRequired')
    if (!values.title.trim()) e.title = t('form.titleRequired')
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const reset = () => { setValues(EMPTY); setErrors({}) }

  const handleSubmit = async () => {
    if (!validate()) return
    setSaving(true)
    const ok = await onSave({
      ...(inRoom
        ? { roomId: values.roomId, bedNo: beds && values.bedNo ? Number(values.bedNo) : undefined, blocksRoom: values.blocksRoom && !occupied }
        : { area: values.area === OTHER ? values.areaOther.trim() : values.area }),
      category: values.category,
      title: values.title.trim(),
      description: values.description.trim() || undefined,
      priority: values.priority,
      assignedTo: values.assignedTo.trim() || undefined,
      reportedBy: values.reportedBy,
      dueAt: values.dueAt ? new Date(values.dueAt).toISOString() : undefined,
    })
    setSaving(false)
    if (ok !== false) reset()
  }

  const close = () => { reset(); onClose() }

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title={t('form.title')}
      subtitle={t('form.subtitle')}
      footer={
        <>
          <Button variant="ghost" onClick={close}>{t('common:cancel')}</Button>
          <Button onClick={handleSubmit} icon="＋" disabled={loadingRooms || saving}>{t('form.create')}</Button>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Where is the problem */}
        <div className="sm:col-span-2">
          <span className="block text-xs font-medium text-ink2 mb-1.5">{t('form.where')}</span>
          <div role="group" className="inline-flex gap-1 p-0.5 bg-surface2 border border-line rounded-lg">
            {['room', 'area'].map((w) => (
              <button key={w} type="button" aria-pressed={values.where === w}
                onClick={() => setValues((v) => ({ ...v, where: w }))}
                className={`px-3 py-1.5 pointer-coarse:min-h-10 rounded-md text-sm font-medium transition-colors ${values.where === w ? 'bg-gold text-black' : 'text-ink2 hover:text-gold'}`}>
                {t(`form.where_${w}`)}
              </button>
            ))}
          </div>
        </div>

        {inRoom ? (
          <>
            <Field label={t('common:room')} value={values.roomId} error={errors.roomId}
                   onChange={(e) => setValues((v) => ({ ...v, roomId: e.target.value, bedNo: '' }))}
                   className={beds ? '' : 'sm:col-span-2'}
                   options={
                     loadingRooms
                       ? [{ value: '', label: t('form.loadingRooms') }]
                       : rooms.length
                         ? rooms.map((r) => ({ value: r.id, label: `${t('roomNo', { number: r.number })}${r.status === 'occupied' ? ` · ${t('form.occupied')}` : ''}` }))
                         : [{ value: '', label: t('form.noRooms') }]
                   } />
            {beds > 0 && (
              <Field label={t('form.bed')} value={values.bedNo} onChange={set('bedNo')}
                     options={[{ value: '', label: t('form.wholeRoom') }, ...Array.from({ length: beds }, (_, i) => ({ value: String(i + 1), label: t('bedNo', { bed: bedLabel(i + 1) }) }))]} />
            )}
          </>
        ) : (
          <>
            <Field label={t('form.area')} value={values.area} onChange={set('area')}
                   className={values.area === OTHER ? '' : 'sm:col-span-2'}
                   options={[...AREAS.map((a) => ({ value: a, label: t(`area.${a}`, a) })), { value: OTHER, label: t('form.areaOther') }]} />
            {values.area === OTHER && (
              <Field label={t('form.areaName')} value={values.areaOther} onChange={set('areaOther')} error={errors.areaOther}
                     placeholder={t('form.areaPlaceholder')} maxLength={80} required />
            )}
          </>
        )}

        <Field label={t('form.titleLabel')} value={values.title} onChange={set('title')} placeholder={t('form.titlePlaceholder')}
               error={errors.title} required maxLength={120} className="sm:col-span-2" />
        <Field label={t('form.description')} textarea value={values.description} onChange={set('description')}
               placeholder={t('form.descriptionPlaceholder')} maxLength={1000} className="sm:col-span-2" />
        <Field label={t('form.category')} value={values.category} onChange={set('category')}
               options={CATEGORIES.map((c) => ({ value: c, label: t(`category.${c}`, c) }))} />
        <Field label={t('form.priority')} value={values.priority} onChange={set('priority')}
               options={PRIORITIES.map((p) => ({ value: p, label: t(`priority.${p}`, p) }))} />
        <Field label={t('form.assignTo')} value={values.assignedTo} onChange={set('assignedTo')} placeholder={t('form.assignPlaceholder')}
               list="mt-assignees" maxLength={100} />
        <Field label={t('form.dueAt')} type="datetime-local" value={values.dueAt} onChange={set('dueAt')}
               hint={t(`form.dueHint.${values.priority}`)} />
        <Field label={t('form.reportedBy')} value={values.reportedBy} onChange={set('reportedBy')}
               options={REPORTERS.map((r) => ({ value: r, label: t(`reporter.${r}`, r) }))} className="sm:col-span-2" />

        {inRoom && (
          <label className={`sm:col-span-2 flex items-start gap-3 rounded-lg border border-line p-3 ${occupied ? 'opacity-60' : 'cursor-pointer'}`}>
            <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[var(--gold)]" disabled={occupied}
                   checked={values.blocksRoom && !occupied}
                   onChange={(e) => setValues((v) => ({ ...v, blocksRoom: e.target.checked }))} />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-ink">{t('form.blockRoom')}</span>
              <span className="block text-xs text-ink3 mt-0.5">{occupied ? t('form.blockOccupied') : t('form.blockHint')}</span>
            </span>
          </label>
        )}
      </div>
      <datalist id="mt-assignees">{assignees.map((a) => <option key={a} value={a} />)}</datalist>
    </Modal>
  )
}
