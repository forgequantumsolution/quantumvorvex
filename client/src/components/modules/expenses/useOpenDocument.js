import { useTranslation } from 'react-i18next'
import { useToast } from '../../../hooks/useToast'
import { expensesApi } from '../../../api/client'

// Files need the sign-in header, so fetch them and show the blob in a new tab.
export default function useOpenDocument(expenseId, propertyId) {
  const { t } = useTranslation('expenses')
  const toast = useToast()
  return async (doc) => {
    const tab = window.open('', '_blank') // opened now so it isn't blocked as a popup
    try {
      const { data } = await expensesApi.documentFile(expenseId, doc.id, propertyId)
      const url = URL.createObjectURL(data)
      if (tab) tab.location = url
      else window.location.assign(url)
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      tab?.close()
      toast(t('files.openFailed'), 'error')
    }
  }
}
