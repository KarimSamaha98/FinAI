import { Fragment, useState } from 'react'
import type { ExpenseGroupDetail, ExpenseGroupEntry, SettleSuggestion } from 'shared-types'
import { Card } from '../../components/Card'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { IconButton } from '../../components/IconButton'
import { Menu } from '../../components/Menu'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SkeletonList } from '../../components/Skeleton'
import { ChevronLeftIcon, InfoIcon, InviteIcon, MoreIcon, PencilIcon, PeopleIcon, PlusIcon, SplitIcon, TransferIcon, TrashIcon } from '../../components/icons'
import { usePrivacy } from '../../context/PrivacyContext'
import { isFxUnavailable } from '../../lib/apiClient'
import { formatCurrency } from '../../lib/formatCurrency'
import { expenseGroupsApi, useExpenseGroup } from '../../hooks/useExpenseGroups'
import { TransactionDayHeader } from '../accounts/TransactionRow'
import { PersonInitials } from '../people/PersonInitials'
import { RenameGroupSheet } from './RenameGroupSheet'
import { EntryEditor, type EntryPrefill } from './EntryEditor'
import { EntryModal } from './EntryModal'
import { GroupInviteDialog } from './GroupInviteDialog'
import { GroupMembersSheet } from './GroupMembersSheet'
import { entryForYou, entrySubline, memberName, moneyText } from './groupText'
import { GroupTotals } from './GroupTotals'
import { Balance, BalanceAmount, StatusPill } from '../../components/Balance'
import { balanceLabel, balanceTone } from '../../lib/balance'
import { TabPanel, Tabs } from '../../components/Tabs'
import { pickParam, useUrlState } from '../../hooks/useUrlState'

interface GroupDetailProps {
  groupId: string
  /** Back to the list (phone widths, where the list and the group don't fit side by side). */
  onBack: () => void
}

/**
 * One group (a trip, an event): the user's balance in it, everyone's
 * balance and the fewest payments that settle the group, then every
 * expense and payment under day headers. The People page's right-hand
 * panel when a group is selected (?group=id).
 */
export function GroupDetail({ groupId, onBack }: GroupDetailProps) {
  const { group, loading, error } = useExpenseGroup(groupId)
  const back = (
    <button type="button" className="text-button person-detail-back" onClick={onBack}>
      <ChevronLeftIcon /> Shared
    </button>
  )
  if (isFxUnavailable(error)) {
    return (
      <section className="person-detail">
        {back}
        <Card>
          <EmptyState tone="error" icon={<InfoIcon />} title="Fetching data failed" description="We couldn’t fetch exchange rates, so these totals can’t be shown right now." />
        </Card>
      </section>
    )
  }
  return (
    <section className="person-detail" aria-label={group?.group.name ?? 'Group'}>
      {back}
      {error && <Alert variant="error">{error}</Alert>}
      {loading && (
        <Card>
          <SkeletonList rows={4} />
        </Card>
      )}
      {group && <GroupView group={group} onBack={onBack} />}
    </section>
  )
}

type Editing = { kind: 'cost' | 'payment'; prefill?: EntryPrefill } | null

const TABS = ['expenses', 'balances', 'totals'] as const
type GroupTab = (typeof TABS)[number]

/** A loaded group: the part Storybook shows. */
export function GroupView({ group, onBack }: { group: ExpenseGroupDetail; onBack: () => void }) {
  const { hidden } = usePrivacy()
  const [params, updateParams] = useUrlState()
  const tab = pickParam<GroupTab>(params, 'tab', TABS, 'expenses')
  const summary = group.group
  const members = group.members
  const me = members.find((m) => m.isYou)
  const [editing, setEditing] = useState<Editing>(null)
  const [viewing, setViewing] = useState<ExpenseGroupEntry | null>(null)
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const [sheet, setSheet] = useState<'members' | 'invite' | 'rename' | 'delete' | 'leave' | null>(null)

  const multiCurrency = summary.yourNet.length > 1 || (summary.yourNet.length === 1 && summary.yourNet[0].currencyCode !== summary.homeCurrencyCode)
  const waiting = members.filter((m) => !m.onFrugal)
  const mySuggestions = group.suggestions.filter((s) => s.from === me?.id || s.to === me?.id)
  const otherSuggestions = group.suggestions.filter((s) => s.from !== me?.id && s.to !== me?.id)
  const idBase = `group-${summary.id}`

  const recordSuggestion = (s: SettleSuggestion) => setEditing({ kind: 'payment', prefill: { paidBy: s.from, to: s.to, amount: s.amount, currencyCode: s.currencyCode } })

  return (
    <>
      <Card className="person-hero group-hero">
        <GroupAvatar size="lg" />
        <div className="person-hero-text">
          <h2 className="person-hero-name">{summary.name}</h2>
          <span className="person-hero-handle">
            {summary.memberCount} {summary.memberCount === 1 ? 'member' : 'members'}
            {summary.totalSpent.length > 0 && ` · ${moneyText(summary.totalSpent)} spent`}
            {summary.archived && ' · Archived'}
          </span>
          <Balance subject="you" amount={summary.yourNetHome} currencyCode={summary.homeCurrencyCode} size="lg" stacked />
          {multiCurrency && !hidden && (
            <span className="person-hero-detail">
              {summary.yourNet.map((m) => `In ${m.currencyCode}: ${balanceLabel(balanceTone(m.amount), 'you').toLowerCase()} ${formatCurrency(Math.abs(m.amount), m.currencyCode)}`).join(' · ')}
            </span>
          )}
        </div>
        <IconButton className="person-hero-more" variant="plain" label={`More actions for ${summary.name}`} icon={<MoreIcon />} aria-haspopup="menu" onClick={(e) => setMenu(e.currentTarget)} />
        <div className="person-hero-actions">
          <Button variant="secondary" onClick={() => setSheet('invite')}>
            <InviteIcon /> Invite
          </Button>
          <Button variant="secondary" onClick={() => setEditing({ kind: 'payment', prefill: { paidBy: me?.id } })}>
            <TransferIcon /> Record payment
          </Button>
          <Button variant="primary" onClick={() => setEditing({ kind: 'cost' })}>
            <PlusIcon /> Add expense
          </Button>
        </div>
      </Card>

      {waiting.length > 0 && (
        <p className="person-link-note">
          {waiting.map((m) => m.displayName).join(', ')} {waiting.length === 1 ? 'isn’t' : 'aren’t'} on Frugal yet. Anyone can still add expenses for them;{' '}
          <button type="button" className="text-button" onClick={() => setSheet('invite')}>
            send the group’s link
          </button>{' '}
          so they can see it too.
        </p>
      )}

      <Tabs
        idBase={idBase}
        ariaLabel={summary.name}
        value={tab}
        onChange={(next) => updateParams({ tab: next === 'expenses' ? null : next })}
        tabs={[
          { value: 'expenses', label: 'Expenses' },
          { value: 'balances', label: 'Balances' },
          { value: 'totals', label: 'Totals' },
        ]}
      />

      <TabPanel idBase={idBase} value={tab}>
        {tab === 'expenses' &&
          (group.entries.length === 0 ? (
            <Card>
              <EmptyState
                icon={<SplitIcon />}
                title="No expenses yet"
                description="Add what each of you paid, and who it was for. Frugal works out who owes whom. You can also add one of your own transactions from Transactions: “Add to a group”."
                action={
                  <Button variant="primary" onClick={() => setEditing({ kind: 'cost' })}>
                    Add expense
                  </Button>
                }
              />
            </Card>
          ) : (
            <ul className="txn-list" aria-label={`Expenses and payments in ${summary.name}`}>
              {group.entries.map((entry, index) => (
                <Fragment key={entry.id}>
                  {(index === 0 || group.entries[index - 1].date !== entry.date) && <TransactionDayHeader date={entry.date} />}
                  <EntryRow entry={entry} group={group} onClick={() => setViewing(entry)} />
                </Fragment>
              ))}
            </ul>
          ))}

        {tab === 'balances' && (
          <>
            <Card title="Who owes whom" description="Each person’s balance in the group: what they paid, minus their share.">
              <ul className="group-balance-list" aria-label="Balances">
                {members.map((m) => (
                  <li key={m.id} className="group-balance-row">
                    <PersonInitials name={m.displayName} />
                    <span className="group-balance-name">{m.isYou ? 'You' : m.displayName}</span>
                    <span className="group-balance-amounts">
                      {m.net.length === 0 ? (
                        <StatusPill tone="settled">Settled up</StatusPill>
                      ) : (
                        m.net.map((n) => <Balance key={n.currencyCode} subject={m.isYou ? 'you' : 'member'} amount={n.amount} currencyCode={n.currencyCode} />)
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Settle up" description={group.suggestions.length ? 'The fewest payments that square everyone.' : undefined}>
              {group.suggestions.length === 0 ? (
                <p className="add-person-hint">{group.entries.length ? 'Everyone’s square.' : 'Add an expense to get started.'}</p>
              ) : (
                <ul className="group-settle-list" aria-label="Suggested payments">
                  {[...mySuggestions, ...otherSuggestions].map((s) => {
                    const mine = s.from === me?.id || s.to === me?.id
                    return (
                      <li key={`${s.from}-${s.to}-${s.currencyCode}`} className={`group-settle-row${mine ? ' is-mine' : ''}`}>
                        <span className="group-settle-text">
                          <strong>{memberName(members, s.from)}</strong> {s.from === me?.id ? 'pay' : 'pays'} <strong>{memberName(members, s.to, false)}</strong>
                        </span>
                        <BalanceAmount amount={s.amount} currencyCode={s.currencyCode} />
                        <Button size="sm" variant={mine ? 'primary' : 'secondary'} onClick={() => recordSuggestion(s)}>
                          Record
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          </>
        )}

        {tab === 'totals' && <GroupTotals group={group} />}
      </TabPanel>

      <Menu
        open={!!menu}
        anchor={menu}
        onClose={() => setMenu(null)}
        aria-label={`More actions for ${summary.name}`}
        items={[
          { label: 'Members', icon: <PeopleIcon />, onSelect: () => setSheet('members') },
          { label: 'Rename', icon: <PencilIcon />, onSelect: () => setSheet('rename') },
          { label: summary.archived ? 'Unarchive' : 'Archive', icon: <InfoIcon />, onSelect: () => void expenseGroupsApi.update(summary.id, { archived: !summary.archived }) },
          ...(me ? [{ label: 'Leave group', icon: <ChevronLeftIcon />, onSelect: () => setSheet('leave') }] : []),
          ...(group.entries.length === 0 && group.createdBy === me?.id ? [{ label: 'Delete group', icon: <TrashIcon />, danger: true, onSelect: () => setSheet('delete') }] : []),
        ]}
      />
      {editing && <EntryEditor group={group} kind={editing.kind} prefill={editing.prefill} onClose={() => setEditing(null)} />}
      {viewing && <EntryModal group={group} entry={group.entries.find((e) => e.id === viewing.id) ?? viewing} onClose={() => setViewing(null)} />}
      {sheet === 'members' && <GroupMembersSheet group={group} onClose={() => setSheet(null)} />}
      {sheet === 'invite' && <GroupInviteDialog groupId={summary.id} groupName={summary.name} onClose={() => setSheet(null)} />}
      {sheet === 'rename' && <RenameGroupSheet groupId={summary.id} name={summary.name} onClose={() => setSheet(null)} />}
      <ConfirmDialog
        open={sheet === 'delete'}
        onClose={() => setSheet(null)}
        title={`Delete ${summary.name}?`}
        confirmLabel="Delete group"
        onConfirm={async () => {
          await expenseGroupsApi.remove(summary.id)
          onBack()
        }}
      >
        <p>It has no expenses yet, so nothing is lost. Everyone in it stops seeing it.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={sheet === 'leave'}
        onClose={() => setSheet(null)}
        title={`Leave ${summary.name}?`}
        confirmLabel="Leave group"
        onConfirm={async () => {
          if (me) await expenseGroupsApi.removeMember(summary.id, me.id)
          onBack()
        }}
      >
        <p>
          You’ll stop seeing the group. Your name stays on its expenses so everyone else’s balances still add up, and your transactions are no longer attached to it.
          {summary.yourNet.length > 0 && ' You still have a balance in it: settle up first if you can.'}
        </p>
      </ConfirmDialog>
    </>
  )
}

/** One expense or payment: what it was, who paid for whom, the whole amount, and what it means for the user. */
function EntryRow({ entry, group, onClick }: { entry: ExpenseGroupEntry; group: ExpenseGroupDetail; onClick: () => void }) {
  const forYou = entryForYou(entry, group.members)
  const isCost = entry.kind === 'cost'
  const title = isCost ? entry.description : entrySubline(entry, group.members)
  const subline = isCost ? entrySubline(entry, group.members) : entry.description !== 'Payment' ? entry.description : 'Payment'
  const total = formatCurrency(entry.amount, entry.currencyCode)
  const forYouText = forYou ? `${forYou.label}${forYou.amount !== null ? ` ${formatCurrency(forYou.amount, entry.currencyCode)}` : ''}` : 'Not involved'
  return (
    <li className="txn-item">
      <button type="button" className="txn-row" aria-haspopup="dialog" aria-label={`${title}, ${total}, ${subline}. ${forYouText}`} onClick={onClick}>
        <span className="txn-category group-entry-tile" aria-hidden="true">
          {isCost ? <PeopleIcon /> : <TransferIcon />}
        </span>
        <span className="txn-main">
          <span className="txn-title">
            <span className="txn-description">{title}</span>
          </span>
          <span className="txn-meta">
            <span className="txn-meta-category">{subline}</span>
          </span>
        </span>
        <span className="group-entry-side">
          <span className="txn-amount">{total}</span>
          {forYou && (
            <span className="group-entry-for-you">
              <StatusPill tone={forYou.tone}>{forYou.label}</StatusPill>
              {forYou.amount !== null && <BalanceAmount amount={forYou.amount} currencyCode={entry.currencyCode} size="sm" private={false} />}
            </span>
          )}
        </span>
        <span className="txn-more" aria-hidden="true">
          <MoreIcon />
        </span>
      </button>
    </li>
  )
}

/** A group's picture: the people icon on a tile, the size of a person's initials. */
export function GroupAvatar({ size }: { size?: 'lg' }) {
  return (
    <span className={`avatar avatar-fallback person-initials group-tile${size === 'lg' ? ' is-lg' : ''}`} aria-hidden="true">
      <PeopleIcon />
    </span>
  )
}
