import type { CSSProperties } from 'react'
import type { Account, Category, DisplayRow, DisplayRowPeople, DisplayRowTransfer, MonthSplit } from 'shared-types'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate, formatMonthYear } from '../../lib/formatDate'
import { categoryColor } from '../../lib/categoryColor'
import { CategoryIcon } from '../../components/categoryIcons'
import { FlagIcon, LinkIcon, MoreIcon, PeopleIcon, SplitIcon, TransferIcon } from '../../components/icons'
import { AccountMark } from './AccountMark'

interface TransactionRowProps {
  row: DisplayRow
  categories: Category[]
  accounts: Account[]
  /** Lookup for month-split metadata, used to describe split portions. */
  splitByTransactionId?: Map<string, MonthSplit>
  /** Show the account (mark + name): only worth it when more than one account is in view. */
  showAccount?: boolean
  /** Show the date in the meta line. Off when rows sit under a day header. */
  showDate?: boolean
  /** Opens the row's actions, anchored to the row. Omit for a display-only row (e.g. the CSV wizard's preview). */
  onClick?: (anchor: HTMLElement) => void
  /**
   * A short note at the end of the meta line, e.g. on a person's page
   * whether the row is in sync with them ("sync") or only in the user's
   * books ("local").
   */
  note?: { label: string; tone: 'sync' | 'local' }
  /** Leave out the kind pill (Shared, Payment, …), e.g. on a person's page where every row is shared. */
  hideKind?: boolean
  /**
   * The amount as a plain size: no sign, no income colour. A person's page
   * reads as a history; which way the money went is in the view a card opens.
   */
  neutralAmount?: boolean
}

/** 1-based index of a portion's month within its split, e.g. Sep within Sep–Aug = 1. */
function monthIndexIn(portionDate: string, startMonth: string): number {
  const [portionYear, portionMonth] = portionDate.split('-').slice(0, 2).map(Number)
  const [startYear, startMonthNum] = startMonth.split('-').slice(0, 2).map(Number)
  return portionYear * 12 + portionMonth - (startYear * 12 + startMonthNum) + 1
}

function names(people: string[]): string {
  if (people.length <= 2) return people.join(' and ')
  return `${people.slice(0, 2).join(', ')} +${people.length - 2}`
}

/** The meta for money out shared with people ("With Sam and Priya"), money in from someone ("From Sam") or out paying them back ("To Sam"). */
function peopleMeta(people: DisplayRowPeople, amount: number): string {
  return `${people.role === 'payment' ? (amount < 0 ? 'To' : 'From') : 'With'} ${names(people.names)}`
}

/** The meta for a transfer between the user's accounts: "Chequing → Visa", with both amounts across currencies. */
function transferMeta(transfer: DisplayRowTransfer, accounts: Account[]): string {
  const name = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? 'another account'
  const route = `${name(transfer.fromAccountId)} → ${name(transfer.toAccountId)}`
  if (transfer.sentCurrencyCode === transfer.receivedCurrencyCode) return route
  return `${route} · ${formatCurrency(transfer.sent, transfer.sentCurrencyCode)} → ${formatCurrency(transfer.received, transfer.receivedCurrencyCode)}`
}

/**
 * Real view: why the amount is less than the transaction. A split shows the
 * user's part "of $90.00"; a cost paid wholly for others is 0, "all theirs".
 * A reimbursement received is just 0, no caption: its Shared badge, the meta
 * line ("From Sam", "In Lisbon trip") and the row's menu (Open …) say what it is. Null when the
 * row is the whole transaction.
 */
function fullAmountNote(row: Pick<DisplayRow, 'amount' | 'fullAmount' | 'currencyCode' | 'people' | 'group'>): string | null {
  if (row.fullAmount == null) return null
  const full = formatCurrency(Math.abs(row.fullAmount), row.currencyCode)
  const payment = row.people?.role === 'payment' || row.group?.entryKind === 'payment'
  if (row.amount === 0 && payment) return null
  if (row.amount === 0) return `of ${full} · all theirs`
  return `of ${full}`
}

function shortDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/**
 * The transaction card: one ledger row, read left to right as
 * what → where → how much.
 *
 *   [category tile]  Description            [Linked]      −$54.71  ⋯
 *                    Groceries · [icon] Everyday Checking
 *
 * The category is a tile in the category's chart colour (so a month scans by
 * category, matching Insights) with its name spelled out in the meta line;
 * uncategorized rows get a yellow dashed tile and say so. The account shows as
 * its type icon + name when several accounts are in view. Linked, split
 * (across months), transfer and Shared (anything with people or in a group: a split, a payback,
 * a group entry) rows carry an inline badge; the badge is the only hint on the card (who, where
 * and which month stay in the accessible label). A flagged row shows a flag
 * ("needs attention"). Income is teal, expenses use the text colour.
 */
export function TransactionRow({ row, categories, accounts, splitByTransactionId, showAccount = false, showDate = true, onClick, note, hideKind = false, neutralAmount = false }: TransactionRowProps) {
  const isSplitPortion = row.kind === 'month_split_portion'
  const isGroup = row.kind === 'reconciliation_net'
  const split = isSplitPortion ? splitByTransactionId?.get(row.sourceTransactionIds[0]) : undefined

  const account = row.anchorAccountId ? accounts.find((a) => a.id === row.anchorAccountId) : undefined
  const category = categories.find((c) => c.id === row.categoryId)
  const categoryLabel = category?.name ?? 'Uncategorized'
  const tint = categoryColor(row.categoryId, categories)

  const splitMeta = isSplitPortion
    ? split
      ? `Month ${monthIndexIn(row.date, split.startMonth)} of ${split.numMonths}, from ${formatMonthYear(split.startMonth)}`
      : 'Split across months'
    : null

  const peopleText = row.people ? peopleMeta(row.people, row.amount) : row.group ? `In ${row.group.groupName}` : null
  const transferText = row.transfer ? transferMeta(row.transfer, accounts) : null

  const description = row.description || 'No description'
  const kind = isSplitPortion
    ? { label: 'Split', icon: <SplitIcon /> }
    : row.transfer
      ? { label: 'Transfer', icon: <TransferIcon /> }
      : row.people || row.group
        ? // One pill for everything in Shared (a split, a payback, a group entry); who or which group is in the meta and the menu.
          { label: 'Shared', icon: <PeopleIcon /> }
        : isGroup
          ? { label: 'Linked', icon: <LinkIcon /> }
          : null
  const kindLabel = kind?.label ?? null
  const amount = formatCurrency(neutralAmount ? Math.abs(row.amount) : row.amount, row.currencyCode)
  const fullNote = fullAmountNote(row)
  const ariaLabel = [row.flagged ? 'Needs attention' : null, formatDate(row.date), description, amount, fullNote, categoryLabel, showAccount ? account?.name : null, kindLabel, splitMeta, peopleText, transferText, note?.label]
    .filter(Boolean)
    .join(', ')

  return (
    <li className="txn-item">
      <button
        type="button"
        className={`txn-row${onClick ? '' : ' is-static'}`}
        aria-label={ariaLabel}
        aria-haspopup={onClick ? 'menu' : undefined}
        onClick={onClick ? (event) => onClick(event.currentTarget) : undefined}
      >
        <span className={`txn-category${category ? '' : ' is-empty'}`} style={tint ? ({ '--category-color': tint } as CSSProperties) : undefined} aria-hidden="true">
          <CategoryIcon name={category?.icon ?? null} size={16} />
        </span>

        <span className="txn-main">
          <span className="txn-title">
            {row.flagged && (
              <span className="txn-flag" title="Needs attention" aria-hidden="true">
                <FlagIcon />
              </span>
            )}
            <span className="txn-description">{description}</span>
            {kind && !hideKind && (
              <span className="txn-kind">
                {kind.icon}
                {kind.label}
              </span>
            )}
          </span>
          <span className="txn-meta">
            <span className={`txn-meta-category${category ? '' : ' is-empty'}`}>{categoryLabel}</span>
            {showAccount && account && (
              <span className="txn-meta-account">
                <AccountMark type={account.type} size="xs" />
                {account.name}
              </span>
            )}
            {showDate && <span className="txn-meta-date">{shortDate(row.date)}</span>}
            {note && (
              <span className={`txn-meta-note is-${note.tone}`}>
                {note.tone === 'sync' && <LinkIcon />}
                {note.label}
              </span>
            )}
          </span>
        </span>

        <span className={`txn-amount${row.amount > 0 && !neutralAmount ? ' is-income' : ''}${row.amount === 0 ? ' is-zero' : ''}${fullNote ? ' has-full' : ''}`}>
          {fullNote ? (
            <>
              <span>{amount}</span>
              <span className="txn-amount-full">{fullNote}</span>
            </>
          ) : (
            amount
          )}
        </span>
        {onClick && (
          <span className="txn-more" aria-hidden="true">
            <MoreIcon />
          </span>
        )}
      </button>
    </li>
  )
}

/** Sticky day divider in a date-sorted ledger ("Wednesday, Nov 26"). */
export function TransactionDayHeader({ date }: { date: string }) {
  const [year, month, day] = date.split('-').map(Number)
  const value = new Date(year, month - 1, day)
  const sameYear = value.getFullYear() === new Date().getFullYear()
  const label = value.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' })
  return <li className="txn-day">{label}</li>
}
