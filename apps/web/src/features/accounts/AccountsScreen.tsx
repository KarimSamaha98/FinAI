import { Fragment, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CARD_COLOR_PALETTE, type DisplayRow, type MonthSplit, type Transaction, type TransactionView } from 'shared-types'
import { SelectDropdown } from '../../components/SelectDropdown'
import { SearchInput } from '../../components/SearchInput'
import { SortControl } from '../../components/SortControl'
import { type DateRange } from '../../components/DateRangePicker'
import { DateRangePresetPicker } from '../../components/DateRangePresetPicker'
import { getPresetRange } from '../../lib/dateRangePresets'
import { CategoryMultiSelect } from '../../components/CategoryMultiSelect'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Card } from '../../components/Card'
import { Page } from '../../components/Page'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { InfoIcon, LinkIcon, PencilIcon, SearchIcon, SplitIcon, TransactionIcon, TrashIcon } from '../../components/icons'
import { Modal } from '../../components/Modal'
import { apiClient, isFxUnavailable } from '../../lib/apiClient'
import { Menu, type MenuItem } from '../../components/Menu'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { useCategories } from '../../hooks/useCategories'
import { useAccounts } from '../../hooks/useAccounts'
import { useImportProfiles } from '../../hooks/useImportProfiles'
import { useTransactions } from '../../hooks/useTransactions'
import { useDisplayRows } from '../../hooks/useDisplayRows'
import { useUncategorizedTransactions } from '../../hooks/useUncategorizedTransactions'
import { CategorizationDeck, type CategorizedRow } from '../import/CategorizationDeck'
import { UncategorizedNotice } from './UncategorizedNotice'
import { useReconciliationGroups } from '../../hooks/useReconciliationGroups'
import { useMonthSplits } from '../../hooks/useMonthSplits'
import { TransactionForm, type TransactionFormValues } from '../transactions/TransactionForm'
import { AddTransactionDialog } from '../transactions/AddTransactionDialog'
import { ReconcilePicker } from '../reconciliation/ReconcilePicker'
import { ReconciliationGroupModal } from '../reconciliation/ReconciliationGroupModal'
import { SplitModal } from '../month-split/SplitModal'
import { AccountTiles } from './AccountTiles'
import { nextAccountSelection } from '../../lib/accountSelection'
import { SelectionSummary } from './SelectionSummary'
import { AccountHeader } from './AccountHeader'
import { AccountForm } from './AccountForm'
import { TransactionDayHeader, TransactionRow } from './TransactionRow'
import { useProfile } from '../../hooks/useProfile'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import {
  DEFAULT_SORT_DIRECTION,
  DEFAULT_SORT_FIELD,
  filterRowsByDescription,
  sortDisplayRows,
  type SortDirection,
  type SortField,
} from '../../lib/transactionSort'

function toFormValues(transaction: Transaction): TransactionFormValues {
  return {
    date: transaction.date,
    type: transaction.amount < 0 ? 'expense' : 'income',
    amount: Math.abs(transaction.amount).toString(),
    currencyCode: transaction.currencyCode,
    description: transaction.description,
    categoryId: transaction.categoryId,
    accountId: transaction.accountId,
    fxMode: transaction.rateSource,
    fxRateOverride: transaction.rateSource === 'manual' && transaction.exchangeRate != null ? String(transaction.exchangeRate) : '',
  }
}

export function AccountsScreen() {
  const [searchParams, setSearchParams] = useSearchParams()
  // The card selection lives in the URL (?selected=id1,id2) so Back and reload
  // restore it. Empty = every account selected (the default on arrival).
  const selectedParam = searchParams.get('selected') ?? ''
  const selectedIds = useMemo(() => selectedParam.split(',').filter(Boolean), [selectedParam])
  function setSelectedIds(ids: string[]) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (ids.length) next.set('selected', ids.join(','))
        else next.delete('selected')
        return next
      },
      // Toggling cards shouldn't add history entries — Back leaves the page.
      { replace: true },
    )
  }
  // Deep-link filters from other views (Insights "Show All" hands off its
  // drill: ?from=&to=&category=). Read once on mount — the ledger's filters
  // are local state after arrival.
  const urlFrom = searchParams.get('from') ?? undefined
  const urlTo = searchParams.get('to') ?? undefined
  const urlCategory = searchParams.get('category') ?? null
  const [dateRange, setDateRange] = useState<DateRange>(() => (urlFrom || urlTo ? { from: urlFrom, to: urlTo } : getPresetRange('current-month')))
  const [categoryIds, setCategoryIds] = useState<string[]>(() => (urlCategory ? [urlCategory] : []))
  const [view, setView] = useState<TransactionView>('real')
  const [search, setSearch] = useState('')
  const [sortField, setSortField] = useState<SortField>(DEFAULT_SORT_FIELD)
  const [sortDirection, setSortDirection] = useState<SortDirection>(DEFAULT_SORT_DIRECTION)
  const [showAccountForm, setShowAccountForm] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [reconcileAnchor, setReconcileAnchor] = useState<Transaction | null>(null)
  const [splitTarget, setSplitTarget] = useState<Transaction | null>(null)
  const [viewingGroupId, setViewingGroupId] = useState<string | null>(null)
  const [actionRow, setActionRow] = useState<{ row: DisplayRow; anchor: HTMLElement } | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const { categories, activeCategories } = useCategories()
  const { accounts, loading: accountsLoading, error: accountsError, createAccount, refresh: refreshAccounts } = useAccounts()
  const accountIds = selectedIds
  const singleSelectedId = selectedIds.length === 1 ? selectedIds[0] : null
  const { profiles: accountProfiles, loading: accountProfilesLoading } = useImportProfiles(singleSelectedId ?? undefined)
  // Deliberately NOT scoped to accountIds — this is the candidate pool for
  // reconcile/split pickers and group-member lookups, which must be able to
  // find a transaction in a *different* account than the one currently
  // selected (e.g. reconciling a transfer between two accounts). Only the
  // visible ledger (`rows`, below) is account-scoped.
  const { transactions, loading, error, refresh: refreshTransactions, createTransaction, updateTransaction, deleteTransaction } = useTransactions(
    dateRange,
    categoryIds,
  )
  const { transactions: uncategorized, refresh: refreshUncategorized, categorize } = useUncategorizedTransactions(accountIds)
  const [showCategorizeDeck, setShowCategorizeDeck] = useState(false)

  /** Anything that can add, remove or recategorize a transaction also updates the uncategorized notice. */
  async function refreshLedger() {
    await Promise.all([refreshRows(), refreshUncategorized()])
  }

  // Choices made so far in the categorize deck, so closing it (✕) still saves them.
  const deckProgressRef = useRef<CategorizedRow[]>([])

  function openCategorizeDeck() {
    deckProgressRef.current = []
    setShowCategorizeDeck(true)
  }

  async function handleCategorizeDone(categorized: CategorizedRow[]) {
    const assignments = categorized.flatMap(({ rowIndex, categoryId }) =>
      categoryId ? [{ transactionId: uncategorized[rowIndex].id, categoryId }] : [],
    )
    // Close first: saving shrinks the uncategorized list the open deck is reading from.
    setShowCategorizeDeck(false)
    if (assignments.length > 0) {
      await categorize(assignments)
      await Promise.all([refreshRows(), refreshTransactions()])
    }
  }
  const { rows, loading: rowsLoading, error: rowsError, refresh: refreshRows } = useDisplayRows(
    dateRange,
    categoryIds,
    view,
    accountIds,
  )
  const { groups, createGroup, addMember, removeMember, deleteGroup } = useReconciliationGroups()
  const { splits, createSplit, updateSplit } = useMonthSplits()

  const { profile } = useProfile()
  // Search + sort are presentation-only over the already-tenant-scoped rows.
  const accountNameById = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts])
  const visibleRows = useMemo(
    () => sortDisplayRows(filterRowsByDescription(rows, search), sortField, sortDirection, accountNameById),
    [rows, search, sortField, sortDirection, accountNameById],
  )

  /** Each day's net in the home currency (left out while any row still awaits an exchange rate). */
  const dayTotals = useMemo(() => {
    const totals = new Map<string, string>()
    const home = profile?.homeCurrencyCode
    if (!home) return totals
    const byDay = new Map<string, number | null>()
    for (const row of visibleRows) {
      // Rows already in the home currency add up exactly as displayed; others use their converted value.
      const value = row.currencyCode === home ? row.amount : row.convertedValue
      const current = byDay.has(row.date) ? byDay.get(row.date)! : 0
      byDay.set(row.date, current === null || value === null ? null : current + value)
    }
    for (const [day, total] of byDay) if (total !== null) totals.set(day, formatCurrency(total, home))
    return totals
  }, [visibleRows, profile?.homeCurrencyCode])
  const splitByTransactionId = useMemo(() => new Map(splits.map((s) => [s.transactionId, s])), [splits])

  const selectedAccount = singleSelectedId ? accounts.find((a) => a.id === singleSelectedId) : undefined
  const summarizedAccounts = selectedIds.length === 0 ? accounts : accounts.filter((a) => selectedIds.includes(a.id))
  // Accounts are only ambiguous when more than one is in view (all, or several).
  const showAccountPerRow = selectedIds.length !== 1

  function handleToggleAccount(id: string) {
    setSelectedIds(
      nextAccountSelection(
        selectedIds,
        id,
        accounts.map((a) => a.id),
      ),
    )
  }

  function findTransaction(id: string): Transaction | undefined {
    return transactions.find((t) => t.id === id)
  }

  async function handleCreateGroup(label: string | null, transactionIds: string[]) {
    await createGroup(label, transactionIds)
    await refreshLedger()
  }

  async function handleAddMember(groupId: string, transactionId: string) {
    await addMember(groupId, transactionId)
    await refreshLedger()
  }

  async function handleRemoveMember(groupId: string, transactionId: string) {
    await removeMember(groupId, transactionId)
    await refreshLedger()
    setViewingGroupId(null)
  }

  async function handleDeleteGroup(groupId: string) {
    await deleteGroup(groupId)
    await refreshLedger()
    setViewingGroupId(null)
  }

  async function handleCreateSplit(transactionId: string, startMonth: string, numMonths: number) {
    await createSplit(transactionId, startMonth, numMonths)
    await refreshLedger()
  }

  async function handleUpdateSplit(id: string, startMonth: string, numMonths: number) {
    await updateSplit(id, startMonth, numMonths)
    await refreshLedger()
  }

  async function handleDeleteTransaction(id: string) {
    await deleteTransaction(id)
    await refreshLedger()
    await refreshAccounts()
  }

  function actionsFor(row: DisplayRow): MenuItem[] {
    if (row.kind === 'month_split_portion') {
      const transaction = findTransaction(row.sourceTransactionIds[0])
      if (!transaction) return []
      return [{ label: 'Edit split', icon: <SplitIcon />, onSelect: () => setSplitTarget(transaction) }]
    }

    // A linked row always offers its group, even when some of its members fall
    // outside the loaded filters. It can't be split: a transaction is either
    // linked or split, never both.
    if (row.kind === 'reconciliation_net' && row.reconciliationGroupId) {
      const groupId = row.reconciliationGroupId
      const group = groups.find((g) => g.id === groupId)
      const groupAnchor = group ? findTransaction(group.anchorTransactionId) : undefined
      const linkActions: MenuItem[] = [{ label: 'View linked transactions', icon: <LinkIcon />, onSelect: () => setViewingGroupId(groupId) }]
      if (groupAnchor) linkActions.push({ label: 'Link more transactions', icon: <LinkIcon />, onSelect: () => setReconcileAnchor(groupAnchor) })
      return linkActions
    }

    const anchorTransaction = findTransaction(row.sourceTransactionIds[0])
    if (!anchorTransaction) return []

    const actions: MenuItem[] = [
      { label: 'Edit', icon: <PencilIcon />, onSelect: () => setEditingId(anchorTransaction.id) },
      { label: 'Split across months', icon: <SplitIcon />, onSelect: () => setSplitTarget(anchorTransaction) },
      { label: 'Link to other transactions', icon: <LinkIcon />, onSelect: () => setReconcileAnchor(anchorTransaction) },
      { label: 'Delete', icon: <TrashIcon />, danger: true, onSelect: () => setDeletingId(anchorTransaction.id) },
    ]
    return actions
  }

  const editingTransaction = editingId ? findTransaction(editingId) : undefined
  const viewingGroup = viewingGroupId ? groups.find((g) => g.id === viewingGroupId) : undefined
  const editingSplit = splitTarget ? (splits.find((s: MonthSplit) => s.transactionId === splitTarget.id) ?? null) : null

  // A failed exchange-rate fetch means balances can't be converted to home —
  // fail loudly (like Home) rather than showing misleading partial totals.
  if (isFxUnavailable(accountsError) || isFxUnavailable(error) || isFxUnavailable(rowsError)) {
    return (
      <Page>
        <PageHeader title="Transactions" />
        <Card>
          <EmptyState
            tone="error"
            icon={<InfoIcon />}
            title="Fetching data failed"
            description="We couldn’t fetch exchange rates, so your balances and totals can’t be shown right now."
            action={
          <Button
            variant="primary"
            onClick={() => {
              // Repair any transactions left unpriced (a provider outage at write
              // time) before re-reading, so a retry can actually recover.
              void (async () => {
                await apiClient.post('/fx/sync').catch(() => {})
                await Promise.all([refreshAccounts(), refreshTransactions(), refreshRows()])
              })()
            }}
          >
            Try again
          </Button>
            }
          />
        </Card>
      </Page>
    )
  }

  return (
    <Page>
      <PageHeader
        title="Transactions"
        actions={
          <>
            <Button variant="secondary" onClick={() => setShowAccountForm(true)}>
              Add account
            </Button>
            <Button variant="primary" onClick={() => setShowAddForm(true)}>
              Add transaction
            </Button>
          </>
        }
      />
      {accountsError && <Alert variant="error">{accountsError}</Alert>}
      {!accountsLoading && (
        <AccountTiles
          accounts={accounts}
          selectedIds={selectedIds}
          onToggle={handleToggleAccount}
          onSelectAll={() => setSelectedIds([])}
        />
      )}

      {selectedAccount ? (
        <AccountHeader
          account={selectedAccount}
          hasProfile={accountProfilesLoading ? null : accountProfiles.length > 0}
        />
      ) : (
        <SelectionSummary
          accounts={summarizedAccounts}
          allSelected={selectedIds.length === 0}
        />
      )}

      <UncategorizedNotice count={uncategorized.length} onOpen={openCategorizeDeck} />
      <div className="filter-bar">
        <DateRangePresetPicker value={dateRange} onChange={setDateRange} defaultPreset={urlFrom || urlTo ? 'custom' : 'current-month'} />
        <CategoryMultiSelect categories={activeCategories} selectedIds={categoryIds} onChange={setCategoryIds} />
        <SelectDropdown<TransactionView>
          label="View"
          value={view}
          options={[
            { value: 'real', label: 'Real' },
            { value: 'nominal', label: 'Nominal' },
          ]}
          onChange={setView}
        />
        <SortControl
          field={sortField}
          direction={sortDirection}
          onFieldChange={setSortField}
          onDirectionChange={setSortDirection}
        />
        <SearchInput value={search} onChange={setSearch} aria-label="Search transactions by description" />
      </div>

      {(loading || rowsLoading) && <SkeletonList rows={8} />}
      {(error || rowsError) && <Alert variant="error">{error ?? rowsError}</Alert>}
      {!loading && !rowsLoading && rows.length === 0 && (
        <EmptyState
          icon={<TransactionIcon />}
          title="No transactions in this range"
          description="Try a longer date range, or add a transaction or import a bank export."
          action={
            <Button variant="tinted" onClick={() => setShowAddForm(true)}>
              Add transaction
            </Button>
          }
        />
      )}
      {!loading && !rowsLoading && rows.length > 0 && visibleRows.length === 0 && (
        <EmptyState icon={<SearchIcon />} title="No matches" description="No transactions match your search or filters." />
      )}

      {visibleRows.length > 0 && (
        <ul className="txn-list">
          {visibleRows.map((row, index) => {
            // Date-sorted: a sticky header opens each day, and rows drop their own date.
            const groupByDay = sortField === 'date'
            const startsDay = groupByDay && (index === 0 || visibleRows[index - 1].date !== row.date)
            return (
              <Fragment key={`${row.kind}-${index}-${row.sourceTransactionIds[0]}`}>
                {startsDay && <TransactionDayHeader date={row.date} total={dayTotals.get(row.date)} />}
                <TransactionRow
                  row={row}
                  categories={categories}
                  accounts={accounts}
                  splitByTransactionId={splitByTransactionId}
                  showAccount={showAccountPerRow}
                  showDate={!groupByDay}
                  onClick={(anchor) => setActionRow({ row, anchor })}
                />
              </Fragment>
            )
          })}
        </ul>
      )}

      {showAccountForm && (
        <AccountForm
          open={showAccountForm}
          onClose={() => setShowAccountForm(false)}
          createAccount={createAccount}
          defaultCardColor={CARD_COLOR_PALETTE[accounts.length % CARD_COLOR_PALETTE.length]}
          onCreated={(id) => setSelectedIds([id])}
        />
      )}

      {showAddForm && (
        <AddTransactionDialog
          open={showAddForm}
          onClose={() => setShowAddForm(false)}
          categories={activeCategories}
          accounts={accounts}
          fixedAccountId={singleSelectedId}
          onCreate={async (input) => {
            await createTransaction(input)
            await refreshLedger()
            await refreshAccounts()
            setShowAddForm(false)
          }}
        />
      )}

      {showCategorizeDeck && (
        <Modal open={showCategorizeDeck} onClose={() => handleCategorizeDone(deckProgressRef.current)} title="Categorize transactions">
          <CategorizationDeck
            rows={uncategorized.map((t, rowIndex) => ({
              rowIndex,
              date: t.date,
              amount: t.amount,
              currencyCode: t.currencyCode,
              description: t.description,
              suggestedCategoryId: null,
            }))}
            categories={activeCategories}
            skipHint="Skipped transactions stay Uncategorized — close anytime and your choices so far are saved."
            showSkipAll={false}
            onProgress={(categorized) => {
              deckProgressRef.current = categorized
            }}
            onDone={handleCategorizeDone}
          />
        </Modal>
      )}

      {editingTransaction && (
        <Modal open={!!editingTransaction} onClose={() => setEditingId(null)} title="Edit transaction">
          <TransactionForm
            categories={activeCategories}
            accounts={accounts}
            fixedAccountId={null}
            initialValues={toFormValues(editingTransaction)}
            allowFxOverride
            onSubmit={async (input) => {
              await updateTransaction(editingTransaction.id, input)
              await refreshLedger()
              await refreshAccounts()
              setEditingId(null)
            }}
            onCancel={() => setEditingId(null)}
          />
        </Modal>
      )}

      <Menu
        open={!!actionRow}
        anchor={actionRow?.anchor ?? null}
        onClose={() => setActionRow(null)}
        aria-label="Transaction actions"
        items={actionRow ? actionsFor(actionRow.row) : []}
      />

      <ConfirmDialog
        open={!!deletingId}
        onClose={() => setDeletingId(null)}
        title="Delete transaction?"
        confirmLabel="Delete transaction"
        onConfirm={() => (deletingId ? handleDeleteTransaction(deletingId) : undefined)}
      >
        {(() => {
          const t = deletingId ? findTransaction(deletingId) : undefined
          return t ? (
            <p>
              <strong>{t.description || 'This transaction'}</strong> ({formatCurrency(t.amount, t.currencyCode)} on {formatDate(t.date)}) will be removed
              from its account and from Insights. This can’t be undone.
            </p>
          ) : (
            <p>This can’t be undone.</p>
          )
        })()}
      </ConfirmDialog>

      {reconcileAnchor && (
        <ReconcilePicker
          open={!!reconcileAnchor}
          onClose={() => setReconcileAnchor(null)}
          anchor={reconcileAnchor}
          existingGroup={groups.find((g) => g.memberTransactionIds.includes(reconcileAnchor.id)) ?? null}
          allGroups={groups}
          transactions={transactions}
          categories={categories}
          accounts={accounts}
          onCreateGroup={handleCreateGroup}
          onAddMember={handleAddMember}
        />
      )}

      {viewingGroup && (
        <ReconciliationGroupModal
          open={!!viewingGroup}
          onClose={() => setViewingGroupId(null)}
          group={viewingGroup}
          transactions={transactions}
          categories={categories}
          accounts={accounts}
          onRemoveMember={handleRemoveMember}
          onDeleteGroup={handleDeleteGroup}
        />
      )}

      {splitTarget && (
        <SplitModal
          open={!!splitTarget}
          onClose={() => setSplitTarget(null)}
          transaction={splitTarget}
          existingSplit={editingSplit}
          onCreate={handleCreateSplit}
          onUpdate={handleUpdateSplit}
        />
      )}
    </Page>
  )
}
