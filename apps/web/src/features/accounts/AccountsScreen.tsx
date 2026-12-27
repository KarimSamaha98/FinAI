import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { type DisplayRow, type MonthSplit, type Transaction, type TransactionView } from 'shared-types'
import { SelectDropdown } from '../../components/SelectDropdown'
import { SearchInput } from '../../components/SearchInput'
import { SortControl } from '../../components/SortControl'
import { DateRangePresetPicker } from '../../components/DateRangePresetPicker'
import { rangeFromParams, rangeToParams, type DateRangePreset } from '../../lib/dateRangePresets'
import { pickParam, useUrlState } from '../../hooks/useUrlState'
import { useScrollRestoreWhenReady } from '../../hooks/useScrollRestoreWhenReady'
import { CategoryMultiSelect } from '../../components/CategoryMultiSelect'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Card } from '../../components/Card'
import { Page } from '../../components/Page'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { CheckIcon, FlagIcon, InfoIcon, LinkIcon, PencilIcon, PeopleIcon, SearchIcon, SplitIcon, TransactionIcon, TransferIcon, TrashIcon } from '../../components/icons'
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
import { CategorizeModal } from '../cleanup/CategorizeModal'
import { FlaggedNotice } from './FlaggedNotice'
import { useFlaggedTransactions } from '../../hooks/useFlaggedTransactions'
import { groupsApi, useGroups } from '../../hooks/useGroups'
import { useMonthSplits } from '../../hooks/useMonthSplits'
import { TransactionForm, type TransactionFormValues } from '../transactions/TransactionForm'
import { AddTransactionDialog } from '../transactions/AddTransactionDialog'
import { ReconcilePicker } from '../reconciliation/ReconcilePicker'
import { ReconciliationGroupModal } from '../reconciliation/ReconciliationGroupModal'
import { SplitModal } from '../month-split/SplitModal'
import { SharedModal } from '../groups/SharedModal'
import { SplitWizard } from '../groups/SplitWizard'
import { PayBackWizard } from '../groups/PayBackWizard'
import { TransferModal } from '../groups/TransferModal'
import { TransferWizard } from '../groups/TransferWizard'
import { AddToGroupFlow } from '../expense-groups/AddToGroupFlow'
import { SharedActionSheet } from '../shared/SharedActionSheet'
import { AccountTiles } from './AccountTiles'
import { nextAccountSelection } from '../../lib/accountSelection'
import { SelectionSummary } from './SelectionSummary'
import { AccountHeader } from './AccountHeader'
import { AccountForm } from './AccountForm'
import { TransactionDayHeader, TransactionRow } from './TransactionRow'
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

const LEDGER_DEFAULT_RANGE: DateRangePreset = 'current-month'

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

/** From this many uncategorized transactions, the notice opens categorize-by-merchant instead of the one-at-a-time deck. */
const MERCHANT_MODAL_THRESHOLD = 25

const TRANSACTIONS_DESCRIPTION = 'Your accounts, their balances and every transaction in them.'

export function AccountsScreen() {
  const navigate = useNavigate()
  // Every ledger setting lives in the URL, so Back (from account settings,
  // or to Insights and forward again) and reload bring the view back as it
  // was: ?selected=id1,id2 (accounts; empty = all), ?range= or ?from=&to=,
  // ?category=, ?view=, ?sort=&dir=, ?q=, ?flagged=1. Defaults are left out.
  // Insights' breakdowns link here ("Open in Transactions") with ?from=&to=&category=.
  const [searchParams, updateParams] = useUrlState()
  const selectedParam = searchParams.get('selected') ?? ''
  const selectedIds = useMemo(() => selectedParam.split(',').filter(Boolean), [selectedParam])
  function setSelectedIds(ids: string[]) {
    updateParams({ selected: ids.join(',') })
  }
  const rangeSelection = rangeFromParams(searchParams, LEDGER_DEFAULT_RANGE)
  const dateRange = rangeSelection.range
  const categoryParam = searchParams.get('category') ?? ''
  const categoryIds = useMemo(() => categoryParam.split(',').filter(Boolean), [categoryParam])
  const setCategoryIds = (ids: string[]) => updateParams({ category: ids.join(',') })
  const view = pickParam<TransactionView>(searchParams, 'view', ['real', 'nominal'], 'real')
  const sortField = pickParam<SortField>(searchParams, 'sort', ['date', 'amount', 'description', 'account'], DEFAULT_SORT_FIELD)
  const sortDirection = pickParam<SortDirection>(searchParams, 'dir', ['asc', 'desc'], DEFAULT_SORT_DIRECTION)
  // The search box is local (so typing never waits on navigation) and mirrored to ?q=.
  const urlSearch = searchParams.get('q') ?? ''
  const [search, setSearch] = useState(urlSearch)
  useEffect(() => {
    if (search !== urlSearch) updateParams({ q: search })
    // Only typing drives this; the URL is read once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])
  // ?flagged=1: only what's flagged as needing attention. Turning it on
  // switches the range to All dates (an old range mustn't hide a flag) but
  // the range stays editable; turning it off restores the range from before.
  const flaggedOnly = searchParams.get('flagged') === '1'
  const rangeBeforeFlagged = useRef<ReturnType<typeof rangeToParams> | null>(null)
  function setFlaggedOnly(on: boolean) {
    if (on) {
      rangeBeforeFlagged.current = rangeToParams(rangeSelection, LEDGER_DEFAULT_RANGE)
      updateParams({ flagged: '1', ...rangeToParams({ preset: 'all', range: {} }, LEDGER_DEFAULT_RANGE) })
    } else {
      // Only if the range is still the All dates switched to: a range picked
      // while filtering is the user's choice and stays.
      const restore = rangeSelection.preset === 'all' ? rangeBeforeFlagged.current : null
      updateParams({ flagged: null, ...(restore ?? {}) })
      rangeBeforeFlagged.current = null
    }
  }
  // ?add=account (e.g. People's "Set up your first account" hint) opens the Add account form.
  const [showAccountForm, setShowAccountForm] = useState(() => searchParams.get('add') === 'account')
  const [showAddForm, setShowAddForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [reconcileAnchor, setReconcileAnchor] = useState<Transaction | null>(null)
  const [splitTarget, setSplitTarget] = useState<Transaction | null>(null)
  const [viewingGroupId, setViewingGroupId] = useState<string | null>(null)
  // Sharing a transaction with people: its group sheet, or the split wizard.
  const [viewingShared, setViewingShared] = useState<string | null>(null)
  const [sharing, setSharing] = useState<{ transactionId: string } | null>(null)
  const [transferring, setTransferring] = useState<Transaction | null>(null)
  // A reimbursement: money in from someone ("Someone paid you back") or out to them ("You paid someone back").
  const [payingBack, setPayingBack] = useState<Transaction | null>(null)
  // A transaction going into a group (a trip, an event), and opening one that's in a group.
  const [addingToGroup, setAddingToGroup] = useState<Transaction | null>(null)
  // "Shared…": the sheet that leads to all of the above, or links to what's already recorded.
  const [sharedActions, setSharedActions] = useState<Transaction | null>(null)
  // Shared… → Split: who it's with, people or a group.
  const [splitting, setSplitting] = useState<Transaction | null>(null)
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
  const { transactions, loading, error, refresh: refreshTransactions, createTransaction, updateTransaction, deleteTransaction, setFlagged } = useTransactions(
    dateRange,
    categoryIds,
  )
  const { transactions: uncategorized, refresh: refreshUncategorized, categorize } = useUncategorizedTransactions(accountIds)
  const { count: flaggedCount } = useFlaggedTransactions(accountIds)
  const [showCategorizeDeck, setShowCategorizeDeck] = useState(false)
  const [showMerchantModal, setShowMerchantModal] = useState(false)

  /** Anything that can add, remove or recategorize a transaction also updates the uncategorized notice. */
  async function refreshLedger() {
    await Promise.all([refreshRows(), refreshUncategorized()])
  }

  // Choices made so far in the categorize deck, so closing it (✕) still saves them.
  const deckProgressRef = useRef<CategorizedRow[]>([])

  // A few go through the one-at-a-time deck; a backlog is categorized a merchant at a time.
  function openCategorizeDeck() {
    if (uncategorized.length >= MERCHANT_MODAL_THRESHOLD) {
      setShowMerchantModal(true)
      return
    }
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
    flaggedOnly,
  )
  // Back from account settings returns to the same spot in the list, once it has loaded.
  useScrollRestoreWhenReady(!loading && !rowsLoading && !accountsLoading)
  // Links (a purchase and its refund) and transfers between accounts.
  const { groups } = useGroups()
  const { splits, createSplit, updateSplit } = useMonthSplits()

  // Search + sort are presentation-only over the already-tenant-scoped rows.
  const accountNameById = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts])
  const visibleRows = useMemo(
    () => sortDisplayRows(filterRowsByDescription(rows, search), sortField, sortDirection, accountNameById),
    [rows, search, sortField, sortDirection, accountNameById],
  )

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

  // Links: main's Link transactions / Linked group dialogs, over the groups API.
  // groupsApi refreshes every cached read after a change.
  async function handleCreateGroup(label: string | null, transactionIds: string[]) {
    await groupsApi.createLink({ label, transactionIds })
  }

  async function handleAddMembers(groupId: string, transactionIds: string[]) {
    const group = groups.find((g) => g.id === groupId)
    if (!group) return
    await groupsApi.updateLink(groupId, { label: group.label, transactionIds: [...group.members.map((m) => m.transactionId), ...transactionIds] })
  }

  async function handleRemoveMember(groupId: string, transactionId: string) {
    const group = groups.find((g) => g.id === groupId)
    if (!group) return
    // Fewer than two left unlinks it.
    await groupsApi.updateLink(groupId, { label: group.label, transactionIds: group.members.map((m) => m.transactionId).filter((id) => id !== transactionId) })
    setViewingGroupId(null)
  }

  async function handleDeleteGroup(groupId: string) {
    await groupsApi.remove(groupId)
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
    // Works from the row alone (every kind; a group flags all its
    // transactions), so it's always there, even for rows outside the
    // transactions loaded for the other actions.
    const flagAction: MenuItem = row.flagged
      ? { label: 'Mark as done', icon: <CheckIcon />, onSelect: () => void setFlagged(row.sourceTransactionIds, false) }
      : { label: 'Flag for later', icon: <FlagIcon />, onSelect: () => void setFlagged(row.sourceTransactionIds, true) }

    if (row.kind === 'month_split_portion') {
      const transaction = findTransaction(row.sourceTransactionIds[0])
      if (!transaction) return [flagAction]
      return [flagAction, { label: 'Edit split', icon: <SplitIcon />, onSelect: () => setSplitTarget(transaction) }]
    }

    // A transaction in a group (a trip, an event) opens there.
    if (row.group) {
      const inGroup = row.group
      const openGroup: MenuItem = { label: `Open ${inGroup.groupName}`, icon: <PeopleIcon />, onSelect: () => navigate(`/shared?group=${inGroup.groupId}`) }
      const transaction = findTransaction(row.sourceTransactionIds[0])
      if (!transaction) return [openGroup, flagAction]
      return [
        openGroup,
        { label: 'Edit', icon: <PencilIcon />, onSelect: () => setEditingId(transaction.id) },
        flagAction,
        { label: 'Delete', icon: <TrashIcon />, danger: true, onSelect: () => setDeletingId(transaction.id) },
      ]
    }

    // A transaction shared with people (or someone paying the user back)
    // opens as a group: its total, who paid, and how it's split.
    const sharedId = row.people ? row.sourceTransactionIds[0] : null
    if (sharedId) {
      const openShared: MenuItem = {
        label: row.people?.role === 'payment' ? 'Open payback' : 'Open split',
        icon: <PeopleIcon />,
        onSelect: () => setViewingShared(sharedId),
      }
      const transaction = findTransaction(row.sourceTransactionIds[0])
      if (!transaction) return [openShared, flagAction]
      return [
        openShared,
        { label: 'Edit', icon: <PencilIcon />, onSelect: () => setEditingId(transaction.id) },
        flagAction,
        { label: 'Delete', icon: <TrashIcon />, danger: true, onSelect: () => setDeletingId(transaction.id) },
      ]
    }

    // A linked row always offers its group, even when some of its members fall
    // outside the loaded filters. It can't be split: a transaction is either
    // in a group or split, never both. A transfer opens its own sheet.
    const groupId = row.reconciliationGroupId
    if (groupId) {
      const isTransfer = row.transfer !== null || groups.find((g) => g.id === groupId)?.kind === 'transfer'
      const open: MenuItem = isTransfer
        ? { label: 'Open transfer', icon: <TransferIcon />, onSelect: () => setViewingGroupId(groupId) }
        : { label: 'Manage linked transactions', icon: <LinkIcon />, onSelect: () => setViewingGroupId(groupId) }
      // In the nominal view a member shows on its own and can still be edited.
      const member = row.kind === 'plain' ? findTransaction(row.sourceTransactionIds[0]) : undefined
      return member ? [open, { label: 'Edit', icon: <PencilIcon />, onSelect: () => setEditingId(member.id) }, flagAction] : [open, flagAction]
    }

    const anchorTransaction = findTransaction(row.sourceTransactionIds[0])
    if (!anchorTransaction) return [flagAction]

    const actions: MenuItem[] = [{ label: 'Edit', icon: <PencilIcon />, onSelect: () => setEditingId(anchorTransaction.id) }, flagAction]
    if (anchorTransaction.amount !== 0) {
      // Everything with people and groups is one item: link it to something
      // already recorded in Shared, or split it / a payback / a group entry.
      actions.push({ label: 'Shared…', icon: <PeopleIcon />, onSelect: () => setSharedActions(anchorTransaction) })
      if (anchorTransaction.accountId && accounts.length > 1) {
        actions.push({ label: 'Match transfer', icon: <TransferIcon />, onSelect: () => setTransferring(anchorTransaction) })
      }
    }
    actions.push(
      { label: 'Link to other transactions', icon: <LinkIcon />, onSelect: () => setReconcileAnchor(anchorTransaction) },
      { label: 'Split across months', icon: <SplitIcon />, onSelect: () => setSplitTarget(anchorTransaction) },
      { label: 'Delete', icon: <TrashIcon />, danger: true, onSelect: () => setDeletingId(anchorTransaction.id) },
    )
    return actions
  }

  const editingTransaction = editingId ? findTransaction(editingId) : undefined
  const viewingGroup = viewingGroupId ? groups.find((g) => g.id === viewingGroupId) : undefined
  const editingSplit = splitTarget ? (splits.find((s: MonthSplit) => s.transactionId === splitTarget.id) ?? null) : null

  // A failed exchange-rate fetch means balances can't be converted to home —
  // fail loudly (like Home) rather than showing misleading partial totals.
  if (isFxUnavailable(accountsError) || isFxUnavailable(error) || isFxUnavailable(rowsError)) {
    return (
      <Page width="wide">
        <PageHeader title="Transactions" description={TRANSACTIONS_DESCRIPTION} privacyToggle />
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
    <Page width="wide">
      <PageHeader
        title="Transactions"
        description={TRANSACTIONS_DESCRIPTION}
        privacyToggle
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
      {!flaggedOnly && <FlaggedNotice count={flaggedCount} onOpen={() => setFlaggedOnly(true)} />}
      <div className="filter-bar">
        <DateRangePresetPicker value={rangeSelection} onChange={(next) => updateParams(rangeToParams(next, LEDGER_DEFAULT_RANGE))} allowAllDates />
        <CategoryMultiSelect categories={activeCategories} selectedIds={categoryIds} onChange={setCategoryIds} />
        <SelectDropdown<TransactionView>
          label="View"
          value={view}
          options={[
            { value: 'real', label: 'Real' },
            { value: 'nominal', label: 'Nominal' },
          ]}
          onChange={(next) => updateParams({ view: next === 'real' ? null : next })}
        />
        <button type="button" className="dropdown-trigger filter-toggle" aria-pressed={flaggedOnly} onClick={() => setFlaggedOnly(!flaggedOnly)}>
          <FlagIcon />
          Flagged
        </button>
        <SortControl
          field={sortField}
          direction={sortDirection}
          onFieldChange={(field) => updateParams({ sort: field === DEFAULT_SORT_FIELD ? null : field })}
          onDirectionChange={(dir) => updateParams({ dir: dir === DEFAULT_SORT_DIRECTION ? null : dir })}
        />
        <SearchInput value={search} onChange={setSearch} aria-label="Search transactions by description" />
      </div>

      {(loading || rowsLoading) && (
        <Card>
          <SkeletonList rows={8} />
        </Card>
      )}
      {(error || rowsError) && <Alert variant="error">{error ?? rowsError}</Alert>}
      {!loading && !rowsLoading && rows.length === 0 && (
        <Card>
          <EmptyState
            icon={<TransactionIcon />}
            title={flaggedOnly ? 'Nothing flagged' : 'No transactions in this range'}
            description={
              flaggedOnly
                ? rangeSelection.preset === 'all'
                  ? 'Use “Flag for later” on a transaction to come back to it.'
                  : 'Nothing flagged in this range. Try All dates.'
                : 'Try a longer date range, or add a transaction or import a bank export.'
            }
            action={
              <Button variant="tinted" onClick={() => setShowAddForm(true)}>
                Add transaction
              </Button>
            }
          />
        </Card>
      )}
      {!loading && !rowsLoading && rows.length > 0 && visibleRows.length === 0 && (
        <Card>
          <EmptyState icon={<SearchIcon />} title="No matches" description="No transactions match your search or filters." />
        </Card>
      )}

      {visibleRows.length > 0 && (
        <ul className="txn-list">
          {visibleRows.map((row, index) => {
            // Date-sorted: a sticky header opens each day, and rows drop their own date.
            const groupByDay = sortField === 'date'
            const startsDay = groupByDay && (index === 0 || visibleRows[index - 1].date !== row.date)
            return (
              <Fragment key={`${row.kind}-${index}-${row.sourceTransactionIds[0]}`}>
                {startsDay && <TransactionDayHeader date={row.date} />}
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
          onClose={() => {
            setShowAccountForm(false)
            if (searchParams.get('add')) updateParams({ add: null })
          }}
          createAccount={createAccount}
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

      {showMerchantModal && <CategorizeModal open={showMerchantModal} onClose={() => setShowMerchantModal(false)} />}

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
          existingGroup={groups.find((g) => g.kind === 'link' && g.members.some((m) => m.transactionId === reconcileAnchor.id)) ?? null}
          categories={categories}
          accounts={accounts}
          onCreateGroup={handleCreateGroup}
          onAddMembers={handleAddMembers}
        />
      )}

      {viewingGroup?.kind === 'transfer' && <TransferModal group={viewingGroup} accounts={accounts} onClose={() => setViewingGroupId(null)} />}
      {viewingGroup?.kind === 'link' && (
        <ReconciliationGroupModal
          open={!!viewingGroup}
          onClose={() => setViewingGroupId(null)}
          group={viewingGroup}
          transactions={transactions}
          categories={categories}
          accounts={accounts}
          onRemoveMember={handleRemoveMember}
          onDeleteGroup={handleDeleteGroup}
          onAddMembers={(anchor) => {
            setViewingGroupId(null)
            setReconcileAnchor(anchor)
          }}
        />
      )}

      {viewingShared && (
        <SharedModal
          transactionId={viewingShared}
          accounts={accounts}
          onClose={() => setViewingShared(null)}
        />
      )}
      {sharing && <SplitWizard transactionId={sharing.transactionId} onClose={() => setSharing(null)} />}
      {payingBack && <PayBackWizard transaction={payingBack} onClose={() => setPayingBack(null)} />}
      {sharedActions && (
        <SharedActionSheet
          transaction={sharedActions}
          onClose={() => setSharedActions(null)}
          onChoose={(action) => {
            const transaction = sharedActions
            setSharedActions(null)
            if (action === 'split') setSplitting(transaction)
            else if (action === 'payback') setPayingBack(transaction)
            else setAddingToGroup(transaction)
          }}
        />
      )}
      {splitting && (
        <AddToGroupFlow
          transaction={splitting}
          onClose={() => setSplitting(null)}
          onPickPeople={() => {
            setSharing({ transactionId: splitting.id })
            setSplitting(null)
          }}
        />
      )}
      {addingToGroup && <AddToGroupFlow transaction={addingToGroup} onClose={() => setAddingToGroup(null)} />}
      {transferring && <TransferWizard transaction={transferring} accounts={accounts} onClose={() => setTransferring(null)} />}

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
