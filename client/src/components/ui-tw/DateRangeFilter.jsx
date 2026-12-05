import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LuCalendarRange, LuChevronDown, LuX, LuCheck } from 'react-icons/lu'
import { appLocale } from '../../i18n'
import { ALL_DATES, DATE_PRESETS, isRangeActive, rangeLabel, resolveRange } from '../../utils/dateRange'

/**
 * From / to date filter: a compact button that opens quick presets (today,
 * last 7 days, this month…) and a custom From – To pair. Controlled:
 *
 *   <DateRangeFilter value={range} onChange={setRange} />
 *
 * Pages normally get it through the page header (PageWrapper `dateRange` /
 * usePageHeader) with state from hooks/useDateRange; it can also sit on its own.
 * `align` puts the panel under the button's right (default) or left edge.
 */
export default function DateRangeFilter({ value = ALL_DATES, onChange, align = 'right', className = '' }) {
  const { t } = useTranslation('common')
  const [open, setOpen] = useState(false)
  const resolved = resolveRange(value)
  const [from, setFrom] = useState(resolved.from)
  const [to, setTo] = useState(resolved.to)
  const ref = useRef(null)
  const active = isRangeActive(value)

  // Opening shows the current days in the custom fields.
  const toggle = () => {
    if (!open) { const r = resolveRange(value); setFrom(r.from); setTo(r.to) }
    setOpen((o) => !o)
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const pick = (next) => { onChange?.(next); setOpen(false) }
  const applyCustom = () => pick(from || to ? { preset: 'custom', from, to } : ALL_DATES)
  const label = rangeLabel(t, value, appLocale())

  return (
    <div ref={ref} className={`relative shrink-0 ${className}`}>
      <div className={`inline-flex items-stretch h-9 pointer-coarse:h-11 rounded-lg border bg-surface overflow-hidden transition-colors ${
        active ? 'border-gold' : 'border-line2 hover:border-gold'}`}>
        <button type="button" onClick={toggle} aria-haspopup="dialog" aria-expanded={open}
          title={t('dateRange.title')}
          className={`inline-flex items-center gap-1.5 pl-2.5 ${active ? 'pr-1.5' : 'pr-2'} text-[13px] font-semibold whitespace-nowrap ${
            active ? 'text-gold bg-gold-bg' : 'text-ink2 hover:text-gold'}`}>
          <LuCalendarRange size={15} aria-hidden />
          <span className="max-w-[11rem] truncate">{label}</span>
          <LuChevronDown size={13} aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {active && (
          <button type="button" onClick={() => pick(ALL_DATES)} aria-label={t('dateRange.clear')} title={t('dateRange.clear')}
            className="w-7 pointer-coarse:w-9 flex items-center justify-center text-gold bg-gold-bg hover:text-ink border-l border-gold/30">
            <LuX size={13} aria-hidden />
          </button>
        )}
      </div>

      {open && (
        <div role="dialog" aria-label={t('dateRange.title')}
          className={`absolute z-50 top-full mt-2 ${align === 'left' ? 'left-0' : 'right-0'} w-[min(calc(100vw-2rem),30rem)]
                      rounded-xl border border-line bg-surface shadow-[var(--shadow)] p-3 sm:flex sm:gap-3`}>
          <ul className="m-0 p-0 list-none grid grid-cols-2 sm:grid-cols-1 gap-1 sm:w-40 sm:shrink-0 sm:border-r sm:border-line sm:pr-3">
            {['all', ...DATE_PRESETS].map((p) => {
              const on = value.preset === p
              return (
                <li key={p}>
                  <button type="button" onClick={() => pick(p === 'all' ? ALL_DATES : { preset: p, from: '', to: '' })}
                    className={`w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 pointer-coarse:min-h-10 text-left text-[13px] ${
                      on ? 'bg-gold-bg text-gold font-semibold' : 'text-ink2 hover:bg-surface2'}`}>
                    {t(`dateRange.${p}`)}
                    {on && <LuCheck size={13} aria-hidden />}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="mt-3 sm:mt-0 flex-1 min-w-0 flex flex-col gap-2.5 border-t border-line pt-3 sm:border-0 sm:pt-0">
            <p className="m-0 text-xs font-semibold text-ink2">{t('dateRange.custom')}</p>
            <label className="block">
              <span className="block text-xs text-ink3 mb-1">{t('dateRange.from')}</span>
              <input type="date" className="form-input w-full h-9" value={from} max={to || undefined}
                onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="block">
              <span className="block text-xs text-ink3 mb-1">{t('dateRange.to')}</span>
              <input type="date" className="form-input w-full h-9" value={to} min={from || undefined}
                onChange={(e) => setTo(e.target.value)} />
            </label>
            <div className="mt-auto flex gap-2 pt-1">
              <button type="button" onClick={() => pick(ALL_DATES)}
                className="flex-1 h-9 pointer-coarse:h-11 rounded-lg border border-line2 bg-surface text-[13px] font-semibold text-ink2 hover:border-gold hover:text-gold">
                {t('dateRange.clear')}
              </button>
              <button type="button" onClick={applyCustom}
                className="flex-1 h-9 pointer-coarse:h-11 rounded-lg bg-gold text-[#1a1712] text-[13px] font-semibold hover:bg-[var(--gold2)]">
                {t('dateRange.apply')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
