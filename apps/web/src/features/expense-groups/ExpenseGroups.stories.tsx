import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect, useState } from 'react'
import type { ExpenseGroupDetail, ExpenseGroupInvitePreview, ExpenseGroupSummary } from 'shared-types'
import { withApiData } from '../../stories/apiData'
import { useUrlState } from '../../hooks/useUrlState'
import { accountSummaries, categories, contacts } from '../../stories/fixtures'
import { GroupView } from './GroupDetail'
import { GroupsList } from './GroupsList'
import { EntryEditor } from './EntryEditor'
import { EntryModal } from './EntryModal'
import { JoinGroupLanding, type JoinAs } from './JoinGroupPage'

/**
 * Groups: a trip or an event several people keep one tab for, like
 * Splitwise or Tricount. Everyone on Frugal in it sees the same expenses and
 * balances; "Settle up" lists the fewest payments that square everyone.
 */
const meta = {
  title: 'Patterns/Groups',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const you = uuid(1)
const sam = uuid(2)
const priya = uuid(3)
const alex = uuid(4)

const summary: ExpenseGroupSummary = {
  id: uuid(100),
  name: 'Lisbon trip',
  currencyCode: 'EUR',
  memberCount: 4,
  otherNames: ['Sam', 'Priya', 'Alex'],
  yourNet: [{ currencyCode: 'EUR', amount: 182.5 }],
  yourNetHome: 198.21,
  homeCurrencyCode: 'USD',
  totalSpent: [{ currencyCode: 'EUR', amount: 1230 }],
  entryCount: 5,
  lastActivity: '2026-12-14',
  archived: false,
}

const entry = (n: number, e: Partial<ExpenseGroupDetail['entries'][number]>): ExpenseGroupDetail['entries'][number] => ({
  id: uuid(200 + n),
  kind: 'cost',
  date: '2026-12-12',
  description: 'Expense',
  currencyCode: 'EUR',
  amount: 0,
  paidBy: you,
  parts: [],
  recordedBy: you,
  recordedByYou: true,
  yourTransactionId: null,
  inAccountsOf: [],
  ...e,
})

const four = (total: number) => [you, sam, priya, alex].map((memberId) => ({ memberId, amount: total / 4 }))

const detail: ExpenseGroupDetail = {
  group: summary,
  createdBy: you,
  members: [
    { id: you, displayName: 'Demo User', isYou: true, onFrugal: true, username: 'demo', net: [{ currencyCode: 'EUR', amount: 182.5 }], spent: [{ currencyCode: 'EUR', amount: 307.5 }] },
    { id: sam, displayName: 'Sam', isYou: false, onFrugal: true, username: 'samlee', net: [{ currencyCode: 'EUR', amount: 92.5 }], spent: [{ currencyCode: 'EUR', amount: 307.5 }] },
    { id: priya, displayName: 'Priya', isYou: false, onFrugal: false, username: null, net: [{ currencyCode: 'EUR', amount: -137.5 }], spent: [{ currencyCode: 'EUR', amount: 307.5 }] },
    { id: alex, displayName: 'Alex', isYou: false, onFrugal: false, username: null, net: [{ currencyCode: 'EUR', amount: -137.5 }], spent: [{ currencyCode: 'EUR', amount: 307.5 }] },
  ],
  suggestions: [
    { from: priya, to: you, currencyCode: 'EUR', amount: 137.5 },
    { from: alex, to: sam, currencyCode: 'EUR', amount: 92.5 },
    { from: alex, to: you, currencyCode: 'EUR', amount: 45 },
  ],
  entries: [
    entry(1, { date: '2026-12-14', description: 'Fado dinner', amount: 180, paidBy: sam, parts: four(180), recordedBy: sam, recordedByYou: false, inAccountsOf: [sam] }),
    entry(2, { date: '2026-12-13', kind: 'payment', description: 'Payment', amount: 50, paidBy: priya, parts: [{ memberId: you, amount: 50 }] }),
    entry(3, { date: '2026-12-13', description: 'Tram passes', amount: 40, paidBy: you, parts: four(40) }),
    entry(4, { date: '2026-12-12', description: 'Apartment', amount: 860, paidBy: you, parts: four(860), yourTransactionId: uuid(300), inAccountsOf: [you] }),
    entry(5, { date: '2026-12-12', description: 'Airport taxi', amount: 150, paidBy: sam, parts: [{ memberId: sam, amount: 75 }, { memberId: you, amount: 75 }], recordedBy: sam, recordedByYou: false }),
  ],
}

const base = { '/accounts': accountSummaries, '/categories': categories, '/contacts': contacts, '/users/me': { homeCurrencyCode: 'USD' } }

/** A trip four people share: your balance, then every transaction in it (laid out like a person's page). */
export const GroupPage: Story = {
  decorators: [withApiData(base)],
  render: () => (
    <div style={{ maxWidth: 760 }} className="person-detail">
      <GroupView group={detail} onBack={() => {}} />
    </div>
  ),
}

/** Opens the group on one tab (the tab lives in the URL, ?tab=). */
function OnTab({ tab, group }: { tab: 'balances' | 'totals'; group: ExpenseGroupDetail }) {
  const [params, update] = useUrlState()
  useEffect(() => update({ tab }), [tab, update])
  if (params.get('tab') !== tab) return null
  return (
    <div style={{ maxWidth: 760 }} className="person-detail">
      <GroupView group={group} onBack={() => {}} />
    </div>
  )
}

/** Balances: what each person owes or gets back, and the fewest payments that settle everyone. */
export const GroupBalances: Story = {
  decorators: [withApiData(base)],
  render: () => <OnTab tab="balances" group={detail} />,
}

/** Totals: what the group spent, your share, the spending per day, and each person's share and what they paid for. */
export const GroupTotals: Story = {
  decorators: [withApiData(base)],
  render: () => <OnTab tab="totals" group={detail} />,
}

/** Nothing recorded yet. */
export const EmptyGroup: Story = {
  decorators: [withApiData(base)],
  render: () => (
    <div style={{ maxWidth: 760 }} className="person-detail">
      <GroupView
        group={{ ...detail, entries: [], suggestions: [], group: { ...summary, yourNet: [], yourNetHome: 0, totalSpent: [], entryCount: 0 }, members: detail.members.map((m) => ({ ...m, net: [], spent: [] })) }}
        onBack={() => {}}
      />
    </div>
  ),
}

/** The Shared page's list of groups, with one archived. */
export const ListOfGroups: Story = {
  decorators: [withApiData({})],
  render: function Render() {
    const [selected, setSelected] = useState<string | null>(summary.id)
    return (
      <div style={{ maxWidth: 320 }}>
        <GroupsList
          groups={[
            summary,
            { ...summary, id: uuid(101), name: 'Roadtrip 2026', otherNames: ['Riley'], yourNet: [{ currencyCode: 'USD', amount: -64 }], yourNetHome: -64, lastActivity: '2026-08-02' },
            { ...summary, id: uuid(102), name: 'Ski weekend', archived: true, yourNet: [], yourNetHome: 0 },
          ]}
          selectedId={selected}
          onSelect={setSelected}
          onCreate={() => {}}
        />
      </div>
    )
  },
}

/** Adding a transaction: who paid, and who it's for (equally here). */
export const AddExpense: Story = {
  decorators: [withApiData(base)],
  render: () => <EntryEditor group={detail} kind="cost" onClose={() => {}} />,
}

/** Adding one of your transactions: its amount and currency are fixed, and you paid. */
export const AddFromTransaction: Story = {
  decorators: [withApiData(base)],
  render: () => (
    <EntryEditor group={detail} kind="cost" prefill={{ amount: 96.4, currencyCode: 'EUR', date: '2026-12-15', description: 'Pingo Doce', transactionId: uuid(301), paidBy: you }} onClose={() => {}} />
  ),
}

/** Recording a suggested payment. */
export const RecordPayment: Story = {
  decorators: [withApiData(base)],
  render: () => <EntryEditor group={detail} kind="payment" prefill={{ paidBy: priya, to: you, amount: 137.5, currencyCode: 'EUR' }} onClose={() => {}} />,
}

/** A transaction someone else recorded: who paid and how it's split, read-only. */
export const ExpenseSomeoneElseRecorded: Story = {
  decorators: [withApiData(base)],
  render: () => <EntryModal group={detail} entry={detail.entries[0]} onClose={() => {}} />,
}

/** A transaction you paid and attached to your own: Who paid says it's in your accounts. */
export const ExpenseInYourAccounts: Story = {
  decorators: [withApiData(base)],
  render: () => <EntryModal group={detail} entry={detail.entries[3]} onClose={() => {}} />,
}

const joinPreview: ExpenseGroupInvitePreview = {
  groupName: 'Lisbon trip',
  invitedBy: 'Demo User',
  members: detail.members.map((m) => ({ id: m.id, displayName: m.displayName, onFrugal: m.onFrugal })),
  entryCount: 5,
  totalSpent: [{ currencyCode: 'EUR', amount: 1230 }],
}

/** The public join page: say which member you are, then sign up. */
export const JoinPage: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData({})],
  render: function Render() {
    const [as, setAs] = useState<JoinAs>({ memberId: priya })
    return <JoinGroupLanding preview={joinPreview} signedInAs={null} as={as} onAsChange={setAs} joining={false} error={null} onJoin={() => {}} onSignOut={() => {}} />
  },
}
