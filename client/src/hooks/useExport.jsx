import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LuDownload, LuFileSpreadsheet, LuFileText } from 'react-icons/lu'
import { useToast } from './useToast'
import { exportTable } from '../utils/exportTable'

/**
 * The page-header "Export" button (Excel / CSV) for a list page.
 *
 *   const exp = useExport(async () => ({
 *     filename: 'bookings', sheet: 'Bookings', title: 'Bookings',
 *     columns: [...], rows: await fetchAllPages(...), info: [...], dates,
 *   }))
 *   headerActions={[ …, exp.action ]}
 *
 * `build` gathers ALL rows matching the page's current filters (tab, search,
 * status, date range) — see utils/exportTable for the column format.
 */
export default function useExport(build, { disabled = false } = {}) {
  const { t } = useTranslation('common')
  const toast = useToast()
  const [exporting, setExporting] = useState(false)

  const run = async (format) => {
    if (exporting) return
    setExporting(true)
    try {
      const spec = await build(format)
      if (!spec?.rows?.length) { toast(t('exportMenu.empty'), 'info'); return }
      const n = await exportTable(format, spec)
      toast(t('exportMenu.done', { count: n }))
    } catch (err) {
      toast(err?.response?.data?.message || t('exportMenu.failed'), 'error')
    } finally {
      setExporting(false)
    }
  }

  return {
    exporting,
    run,
    action: {
      id: 'export',
      label: exporting ? t('exportMenu.working') : t('exportMenu.label'),
      icon: <LuDownload />,
      disabled: disabled || exporting,
      menu: [
        { id: 'xlsx', label: t('exportMenu.excel'), icon: <LuFileSpreadsheet />, onClick: () => run('xlsx') },
        { id: 'csv', label: t('exportMenu.csv'), icon: <LuFileText />, onClick: () => run('csv') },
      ],
    },
  }
}
