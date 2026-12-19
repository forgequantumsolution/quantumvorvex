import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LuCamera, LuExternalLink, LuFileText, LuImage, LuTrash2, LuUpload } from 'react-icons/lu'
import useOpenDocument from './useOpenDocument'

const MAX_FILES = 5
const MAX_BYTES = 8 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

const fileSize = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

function Thumb({ file, mimeType }) {
  const img = useRef(null)
  const isImage = !!file && file.type.startsWith('image/')
  useEffect(() => {
    if (!isImage) return
    const url = URL.createObjectURL(file)
    img.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file, isImage])
  const Icon = mimeType === 'application/pdf' ? LuFileText : LuImage
  return (
    <span aria-hidden className="w-10 h-10 shrink-0 rounded-md bg-surface2 border border-line overflow-hidden flex items-center justify-center text-ink3">
      {isImage ? <img ref={img} alt="" className="w-full h-full object-cover" /> : <Icon size={18} />}
    </span>
  )
}

export function FileRow({ name, size, mimeType, file, onOpen, onRemove, disabled }) {
  const { t } = useTranslation('expenses')
  return (
    <li className="flex items-center gap-3 rounded-lg border border-line bg-surface px-2.5 py-2">
      <Thumb file={file} mimeType={mimeType} />
      <span className="flex-1 min-w-0">
        <span className="block truncate text-[13px] font-medium text-ink" title={name}>{name}</span>
        <span className="block text-[11px] text-ink3">{fileSize(size)}{file && ` · ${t('files.pending')}`}</span>
      </span>
      {onOpen && (
        <button type="button" onClick={onOpen} aria-label={t('files.open', { name })}
          className="shrink-0 bg-transparent border-0 p-2 text-ink3 hover:text-ink cursor-pointer">
          <LuExternalLink size={15} aria-hidden />
        </button>
      )}
      {onRemove && (
        <button type="button" onClick={onRemove} disabled={disabled} aria-label={t('files.remove', { name })}
          className="shrink-0 bg-transparent border-0 p-2 text-ink3 hover:text-danger cursor-pointer disabled:opacity-50">
          <LuTrash2 size={15} aria-hidden />
        </button>
      )}
    </li>
  )
}

/**
 * Bills and receipts for one entry. `queued` files are uploaded by the form
 * after it saves; `saved` ones are already on the server.
 */
export default function ExpenseAttachments({ expenseId, propertyId, saved, queued, onQueue, onRemoveSaved, disabled }) {
  const { t } = useTranslation('expenses')
  const open = useOpenDocument(expenseId, propertyId)
  const picker = useRef(null)
  const camera = useRef(null)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState('')
  const room = MAX_FILES - saved.length - queued.length

  const add = (list) => {
    const files = Array.from(list || [])
    const good = files.filter((f) => TYPES.includes(f.type) && f.size <= MAX_BYTES)
    setError(good.length < files.length ? t('files.invalid') : good.length > room ? t('files.tooMany', { max: MAX_FILES }) : '')
    if (good.length && room > 0) onQueue([...queued, ...good.slice(0, room)])
  }

  const onPick = (e) => { add(e.target.files); e.target.value = '' }

  return (
    <div className="space-y-2">
      {(saved.length > 0 || queued.length > 0) && (
        <ul className="m-0 p-0 list-none space-y-2">
          {saved.map((d) => (
            <FileRow key={d.id} name={d.name} size={d.size} mimeType={d.mimeType} disabled={disabled}
              onOpen={() => open(d)} onRemove={() => onRemoveSaved(d)} />
          ))}
          {queued.map((f, i) => (
            <FileRow key={`${f.name}-${f.lastModified}-${i}`} name={f.name} size={f.size} mimeType={f.type} file={f} disabled={disabled}
              onRemove={() => { setError(''); onQueue(queued.filter((_, j) => j !== i)) }} />
          ))}
        </ul>
      )}

      {room > 0 && (
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); if (!disabled) add(e.dataTransfer.files) }}
          className={`rounded-lg border border-dashed px-4 py-4 text-center transition-colors ${dragOver ? 'border-gold bg-gold/10' : 'border-line2 bg-surface2'}`}>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button type="button" disabled={disabled} onClick={() => picker.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line2 bg-surface px-3 py-2 min-h-10 text-[13px] font-medium text-ink cursor-pointer hover:border-gold disabled:opacity-50">
              <LuUpload size={15} aria-hidden /> {t('files.upload')}
            </button>
            {/* Camera capture only exists on phones and tablets */}
            <button type="button" disabled={disabled} onClick={() => camera.current?.click()}
              className="sm:hidden inline-flex items-center gap-1.5 rounded-lg border border-line2 bg-surface px-3 py-2 min-h-10 text-[13px] font-medium text-ink cursor-pointer disabled:opacity-50">
              <LuCamera size={15} aria-hidden /> {t('files.camera')}
            </button>
          </div>
          <p className="m-0 mt-2 text-xs text-ink3">{t('files.hint', { max: MAX_FILES })}</p>
          <input ref={picker} type="file" multiple accept={TYPES.join(',')} className="hidden" onChange={onPick} />
          <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />
        </div>
      )}

      {error && <p role="alert" className="m-0 text-xs font-medium text-danger-text">{error}</p>}
    </div>
  )
}
