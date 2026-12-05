import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation, Trans } from 'react-i18next'
import {
  LuPlus, LuRefreshCw, LuArrowUpRight, LuArrowDownLeft, LuScale, LuReceipt, LuWallet,
  LuBookOpen, LuLayoutDashboard, LuTags, LuBuilding2,
} from 'react-icons/lu'
import { PageWrapper, StatCard, Card, Button } from '../../ui-tw'
import ConfirmModal from '../../ui/ConfirmModal'
import ExpenseLedger from './ExpenseLedger'
import ExpenseDashboard from './ExpenseDashboard'
import ExpenseCategories from './ExpenseCategories'
import ExpenseModal from './ExpenseModal'
import ExpenseDetailModal from './ExpenseDetailModal'
import { useToast } from '../../../hooks/useToast'
import { useCan } from '../../../hooks/useCan'
import { usePrimaryAction, useAppSelector, useAuthActions, useUiActions } from '../../../store/hooks'
import { selectProperties, selectActiveProperty } from '../../../store/slices/authSlice'
import { canSeePortfolio, canDeleteExpenses } from '../../../utils/permissions'
import { expensesApi } from '../../../api/client'
import useDateRange from '../../../hooks/useDateRange'
import { formatCurrency } from '../../../utils/format'
import useExport from '../../../hooks/useExport'
import { fetchAllPages } from '../../../utils/exportTable'
import { signedMoney, today } from './expenseUtils'

const PAGE_SIZE = 25
const TABS = ['dashboard', 'ledger', 'categories']
// The tabs sit in the header as a view toggle (like Rooms' floor / board switch).
const TAB_ICONS = { dashboard: <LuLayoutDashboard />, ledger: <LuBookOpen />, categories: <LuTags /> }

// Ledger filters — one at a time; the KPI strip and the ledger's own tabs both set it.
const RANK = { NONE: 0, VIEW: 1, MANAGE: 2 }
// Expenses access at one property (the user's per-property access from currentUser).
const levelAt = (user, p) => (user?.isOwner || p.isOwner ? 2 : RANK[p.permissions?.expenses] || 0)

const FILTERS = {
  all:       {},
  out:       { type: 'expense' },
  in:        { type: 'income' },
  unpaid:    { status: 'unpaid' },
  reception: { paidFrom: 'reception' },
}

// Categories are per property: in 'all' scope, say so and offer the properties.
function PerPropertyNote({ properties, onOpen }) {
  const { t } = useTranslation('expenses')
  return (
    <Card>
      <div className="px-4 sm:px-5 py-4 space-y-3">
        <p className="text-sm text-ink2 m-0">{t('categories.perProperty')}</p>
        <div className="flex flex-wrap gap-2">
          {properties.filter((p) => p.status !== 'archived').map((p) => (
            <Button key={p.id} variant="ghost" icon={<LuBuilding2 />} onClick={() => onOpen(p.id)}>{p.name}</Button>
          ))}
        </div>
      </div>
    </Card>
  )
}

export default function Expenses() {
  const { t } = useTranslation('expenses')
  const toast = useToast()
  const canManage = useCan('expenses', 'MANAGE')
  const currentUser = useAppSelector((s) => s.auth.currentUser)
  const properties = useAppSelector(selectProperties)
  const active = useAppSelector(selectActiveProperty)
  const expenseScope = useAppSelector((s) => s.ui.expenseScope)
  const { setActiveProperty } = useAuthActions()
  const { setExpenseScope } = useUiActions()

  // "All properties" (chosen in the topbar switcher): every property's cash book together.
  const all = expenseScope === 'all' && canSeePortfolio(currentUser) && properties.length > 1
  const viewable = useMemo(() => properties.filter((p) => levelAt(currentUser, p) >= RANK.VIEW), [properties, currentUser])
  const writable = useMemo(() => viewable.filter((p) => p.status !== 'archived' && levelAt(currentUser, p) >= RANK.MANAGE), [viewable, currentUser])
  const canWriteAt = useCallback((id) => writable.some((p) => p.id === id), [writable])
  // Deleting is for the owner or an admin at the entry's property, never ordinary staff.
  const canDeleteAt = useCallback((id) => {
    const p = properties.find((x) => x.id === id)
    return !!p && p.status !== 'archived' && canDeleteExpenses(currentUser, p)
  }, [properties, currentUser])
  const canAdd = all ? writable.length > 0 : canManage
  const ids = properties.map((p) => p.id).join(',')

  const [tab, setTab] = useState('dashboard')
  const [catEditing, setCatEditing] = useState(null) // category form: null | {} (new) | { group } | category
  const dates = useDateRange('expenses', { preset: 'thisMonth', from: '', to: '' })
  const dateParams = dates.params
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const [list, setList] = useState({ expenses: [], total: 0, totals: { out: 0, in: 0, net: 0 } })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState(null)       // this property (GET /expenses/summary)
  const [portfolio, setPortfolio] = useState(null)   // 'all' scope (GET /expenses/portfolio)
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [categories, setCategories] = useState([])

  const [editing, setEditing] = useState(null)       // null | {} (new) | expense
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [viewing, setViewing] = useState(null)       // ledger row whose details are open
  const [busyId, setBusyId] = useState(null)

  // Debounced search; a new query starts back on page 1.
  useEffect(() => {
    const id = setTimeout(() => { setSearch(query.trim()); setPage(1) }, 300)
    return () => clearTimeout(id)
  }, [query])

  const listParams = useCallback((extra = {}) => ({
    ...dateParams, ...FILTERS[filter], search: search || undefined,
    ...(all && { scope: 'all' }), ...extra,
  }), [dates.paramsKey, filter, search, all]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadList = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await expensesApi.list(listParams({ page, limit: PAGE_SIZE }))
      setList({ expenses: data.expenses || [], total: data.total ?? 0, totals: data.totals || { out: 0, in: 0, net: 0 } })
    } catch {
      setError(t('loadError'))
    } finally {
      setLoading(false)
    }
  }, [listParams, page, t])

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true)
    try {
      if (all) {
        const { data } = await expensesApi.portfolio({ ...dateParams, properties: ids })
        setPortfolio(data)
      } else {
        const { data } = await expensesApi.summary(dateParams)
        setSummary(data)
      }
    } catch {
      /* the list's error banner already covers an outage */
    } finally {
      setSummaryLoading(false)
    }
  }, [dates.paramsKey, all, ids]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadCategories = useCallback(async () => {
    try {
      const { data } = await expensesApi.categories()
      setCategories(data.categories || [])
    } catch { /* the add form shows an empty category list */ }
  }, [])

  useEffect(() => { setPage(1) }, [dates.paramsKey])
  useEffect(() => { loadList() }, [loadList])
  useEffect(() => { loadSummary() }, [loadSummary])
  useEffect(() => { loadCategories() }, [loadCategories])

  // Paid / deleted the last row of the last page → step back to page 1.
  useEffect(() => {
    if (!loading && !error && !list.expenses.length && page > 1) setPage(1)
  }, [loading, error, list.expenses.length, page])

  const reload = useCallback(() => { loadList(); loadSummary() }, [loadList, loadSummary])

  const openNew = () => canAdd && setEditing({})
  usePrimaryAction('expenses', openNew)

  const applyFilter = (next) => { setFilter(next); setPage(1); setTab('ledger') }
  // Narrow the page to one property (dashboard comparison, Categories note).
  const openProperty = (id) => { setExpenseScope('property'); if (id !== active?.id) setActiveProperty(id) }
  // In 'all' scope a row is acted on at its own property.
  const rowProperty = (e) => (all ? e.property?.id : undefined)

  // ── Row actions ──
  const markPaid = async (e) => {
    setBusyId(e.id)
    try {
      await expensesApi.pay(e.id, { date: today() }, rowProperty(e))
      toast(t('toast.paid', { payee: e.payee }))
      setViewing(null)
      reload()
    } catch (err) {
      toast(err.response?.data?.message || t('toast.failed'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const confirmDelete = async () => {
    const e = deleteTarget
    if (!e) return
    setBusyId(e.id)
    try {
      await expensesApi.remove(e.id, rowProperty(e))
      toast(t('toast.deleted', { payee: e.payee }), 'error')
      setDeleteTarget(null)
      setViewing(null)
      reload()
    } catch (err) {
      toast(err.response?.data?.message || t('toast.failed'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  // Export (Excel / CSV): every ledger row matching the filter, search and dates.
  const exp = useExport(async () => ({
    filename: all ? 'expenses_all-properties' : 'expenses', sheet: 'Expenses', title: t('title'), dates,
    rows: await fetchAllPages(async (p, size) => {
      const { data } = await expensesApi.list(listParams({ page: p, limit: size }))
      return { rows: data.expenses || [], total: data.total }
    }),
    info: [['Scope', all ? 'All properties' : active?.name], ['Filter', t(`filters.${filter}`, { defaultValue: filter })], ['Search', search]],
    columns: [
      all && { header: 'Property', value: (e) => e.property?.name, width: 20 },
      { header: 'Date', value: (e) => e.date, type: 'date' },
      { header: 'Type', value: (e) => (e.type === 'income' ? 'Income' : 'Expense') },
      { header: 'Payee', value: (e) => e.payee, width: 22 },
      { header: 'Category', value: (e) => e.category?.name, width: 20 },
      { header: 'Group', value: (e) => t(`groups.${e.category?.group}`, { defaultValue: e.category?.group || '' }) },
      { header: 'Note', value: (e) => e.description, width: 28 },
      { header: 'Paid from', value: (e) => t(`paidFrom.${e.paidFrom}`, { defaultValue: e.paidFrom }) },
      { header: 'Paid by', value: (e) => e.paidByName },
      { header: 'Payment mode', value: (e) => t(`modes.${e.paymentMode}`, { defaultValue: e.paymentMode }) },
      { header: 'Reference', value: (e) => e.reference },
      { header: 'Status', value: (e) => t(`status.${e.status}`, { defaultValue: e.status }) },
      { header: 'Money out', value: (e) => (e.type === 'expense' ? e.amount : null), type: 'money' },
      { header: 'Money in', value: (e) => (e.type === 'income' ? e.amount : null), type: 'money' },
      { header: 'Created at', value: (e) => e.createdAt, type: 'datetime' },
    ],
  }))

  const canManageRow = (e) => (all ? canWriteAt(e.property?.id) : canManage)
  const canDeleteRow = (e) => canDeleteAt(all ? e.property?.id : active?.id)

  const shown = all ? portfolio : summary
  const totals = shown?.totals
  const cash = shown?.cash
  const money = (v) => formatCurrency(v ?? 0)

  const kpis = [
    { id: 'out', icon: <LuArrowUpRight />, tone: 'red', label: t('kpi.expenses'), value: money(totals?.expenses),
      trend: all ? undefined : totals?.expenseTrend ?? undefined, trendGoodWhenDown: true },
    { id: 'in', icon: <LuArrowDownLeft />, tone: 'green', label: t('kpi.revenue'), value: money(totals?.revenue),
      hint: t('kpi.otherIncomeHint', { amount: money(totals?.otherIncome) }) },
    { id: 'all', icon: <LuScale />, tone: 'gold', label: t('kpi.net'), value: money(totals?.net),
      hint: t('kpi.marginHint', { pct: Math.round((totals?.margin ?? 0) * 10) / 10 }) },
    { id: 'unpaid', icon: <LuReceipt />, tone: 'amber', label: t('kpi.unpaid'), value: money(totals?.unpaid),
      hint: t('kpi.unpaidHint', { count: totals?.unpaidCount ?? 0 }) },
    { id: 'reception', icon: <LuWallet />, tone: 'blue', label: t('kpi.cash'), value: money(cash?.inHand),
      hint: t('kpi.cashHint', { amount: money(cash?.spent) }) },
  ]

  return (
    <PageWrapper
      title={t('title')}
      dateRange={tab === 'categories' ? null : dates.filter}
      search={tab === 'ledger' ? { value: query, onChange: setQuery, placeholder: t('searchPlaceholder') } : null}
      headerActions={[
        tab === 'ledger' && exp.action,
        { id: 'refresh', label: t('common:refresh'), icon: <LuRefreshCw />, variant: 'icon', disabled: loading, onClick: () => { reload(); loadCategories() } },
        ...TABS.map((id) => ({ id: `tab-${id}`, label: t(`tabs.${id}`), icon: TAB_ICONS[id], variant: 'icon', active: tab === id, onClick: () => setTab(id) })),
        tab === 'categories'
          ? canManage && !all && { id: 'add-category', label: t('categories.add'), icon: <LuPlus />, variant: 'primary', onClick: () => setCatEditing({}) }
          : canAdd && { id: 'add', label: t('addExpense'), icon: <LuPlus />, variant: 'primary', onClick: openNew },
      ]}
      stats={kpis.map((k) => (
        <StatCard key={k.id} {...k} loading={summaryLoading && !shown}
          selected={tab === 'ledger' && filter === k.id} onClick={() => applyFilter(k.id)} />
      ))}
    >
      {tab === 'ledger' && (
        <ExpenseLedger
          expenses={list.expenses}
          total={list.total}
          totals={list.totals}
          loading={loading}
          error={error}
          page={page}
          pageSize={PAGE_SIZE}
          onPage={setPage}
          filter={filter}
          onFilter={applyFilter}
          busyId={busyId}
          canManage={canAdd}
          canManageRow={canManageRow}
          canDeleteRow={canDeleteRow}
          onOpen={setViewing}
          showProperty={all}
          searching={!!search}
          onAdd={openNew}
          onPay={markPaid}
          onEdit={setEditing}
          onDelete={setDeleteTarget}
        />
      )}
      {tab === 'dashboard' && (
        <ExpenseDashboard all={all} summary={summary} portfolio={portfolio} loading={summaryLoading}
          onOpenUnpaid={() => applyFilter('unpaid')} onOpenProperty={openProperty} />
      )}
      {tab === 'categories' && all && (
        <PerPropertyNote properties={viewable} onOpen={openProperty} />
      )}
      {tab === 'categories' && !all && (
        <ExpenseCategories categories={categories} canManage={canManage} onChanged={loadCategories}
          editing={catEditing} onEdit={setCatEditing} />
      )}

      {editing && (
        <ExpenseModal
          expense={editing.id ? editing : null}
          categories={categories}
          propertyId={all ? (editing.id ? editing.property?.id : (canWriteAt(active?.id) ? active.id : writable[0]?.id)) : undefined}
          propertyOptions={all && !editing.id ? writable : null}
          onClose={() => setEditing(null)}
          onSaved={(_, keepOpen) => { reload(); if (!keepOpen) setEditing(null) }}
        />
      )}

      {viewing && (
        <ExpenseDetailModal
          key={viewing.id}
          expense={viewing}
          propertyId={rowProperty(viewing)}
          canManage={canManageRow(viewing)}
          canDelete={canDeleteRow(viewing)}
          busy={busyId === viewing.id}
          onClose={() => setViewing(null)}
          onPay={markPaid}
          onEdit={(e) => { setViewing(null); setEditing(e) }}
          onDelete={setDeleteTarget}
        />
      )}

      <ConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title={t('delete.title')}
        message={deleteTarget ? (
          <Trans t={t} i18nKey="delete.message" values={{ payee: deleteTarget.payee, amount: signedMoney(deleteTarget) }}
                 components={{ b: <b /> }} />
        ) : null}
        confirmLabel={t('common:delete')}
        cancelLabel={t('common:cancel')}
        danger
        busy={busyId === deleteTarget?.id}
      />
    </PageWrapper>
  )
}
