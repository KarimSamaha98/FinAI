import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import type { FrugalUserMatch, PersonDetail as PersonDetailData } from 'shared-types'
import { PersonDetail } from './PersonDetail'
import { PaymentRecordModal } from './PaymentRecordModal'
import { SharedPage } from './SharedPage'
import { SharedCard } from './SharedCard'
import { PersonInitials } from './PersonInitials'
import { AcceptRequestSheet, AddPersonSheet, LinkPersonSheet } from './AddPersonSheet'
import { FrugalUserSearch } from './FrugalUserSearch'
import { NotificationsPage } from '../notifications/NotificationsPage'
import { withApiData } from '../../stories/apiData'
import { accountSummaries, categories, contacts, notificationItems, linkedSam, linkedSamDetail, paymentCandidates, samRecordedPayback, peopleSummary, pendingSam, pendingSamDetail, samDetail, samSummary, groupSummaries } from '../../stories/fixtures'

/**
 * People: the People page, a person's page, and Home's People card.
 *
 * A person's page has the balance at the top, then every transaction with
 * them in full, under day headers like Transactions: each expense shared with
 * them and each time they paid you back; the balance is simply the sum.
 * Opening one shows it as a group (who paid, how it's split).
 */
const meta = {
  title: 'Patterns/People',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const sam = contacts[0]
const base = { '/accounts': accountSummaries, '/categories': categories, '/contacts': contacts, '/people': peopleSummary, '/notifications': { items: [], hasMore: false }, '/expense-groups': groupSummaries }
const matches = [
  { username: 'samlee', displayName: 'Sam Lee' },
  { username: 'sammy.k', displayName: 'Sammy Kim' },
]

/** Sam owes $32: their parts of three expenses (+$107) minus one $75 e-transfer. */
export const PersonPage: Story = {
  decorators: [withApiData({ ...base, [`/people/${sam.id}`]: samDetail })],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <PersonDetail contactId={sam.id} onBack={() => {}} />
    </div>
  ),
}

const settled: PersonDetailData = {
  ...samDetail,
  summary: { ...samSummary, net: 0, balances: [] },
  shares: samDetail.shares.filter((s) => s.description !== 'Costco run'),
  transactions: samDetail.transactions.filter((t) => t.description !== 'Costco run'),
}

/** Settled up: no balance and no Settle up button; the history stays. */
export const SettledUp: Story = {
  decorators: [withApiData({ ...base, [`/people/${sam.id}`]: settled })],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <PersonDetail contactId={sam.id} onBack={() => {}} />
    </div>
  ),
}

/** Someone added but nothing shared with them yet. */
export const NothingYet: Story = {
  decorators: [withApiData({ ...base, [`/people/${sam.id}`]: { summary: { ...samSummary, net: 0, balances: [] }, shares: [], linkedShares: [], linkedPayments: [], transactions: [] } })],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <PersonDetail contactId={sam.id} onBack={() => {}} />
    </div>
  ),
}

/**
 * Sam is a connected Frugal user: "Connected" badge and @username, and one
 * list like Transactions. Everything syncs, so only paybacks carry a note:
 * the e-transfer from Sam is "Confirmed by both" (each has a transaction for
 * it; it counts once), and a $2 payback only Sam recorded says "Only Sam
 * recorded it" until the user links their own transaction (it counts already).
 * The header's actions: Settle up when there's a balance, Invite for someone
 * not on Frugal, and ⋯ for Rename / Unlink / Delete.
 */
export const ConnectedPerson: Story = {
  decorators: [withApiData({ ...base, '/contacts': [linkedSam, ...contacts.slice(1)], [`/people/${sam.id}`]: linkedSamDetail })],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <PersonDetail contactId={sam.id} onBack={() => {}} />
    </div>
  ),
}

/** A payback only Sam recorded: the same payback view, your row "Not in your accounts yet", and Link your transaction (closest date first). */
export const LinkSamsPayback: Story = {
  decorators: [
    withApiData({
      ...base,
      [`/people/payments/${samRecordedPayback.shareId}`]: {
        shareId: samRecordedPayback.shareId,
        contactId: sam.id,
        contactName: 'Sam',
        theyPaid: true,
        amount: 2,
        currencyCode: 'USD',
        date: samRecordedPayback.date,
        description: samRecordedPayback.description,
        record: true,
        recordedByYou: false,
        inTheirAccounts: true,
        transaction: null,
        connected: true,
        theirs: { date: samRecordedPayback.date, description: 'In their accounts', transactionAmount: -2 },
      },
      [`/people/payments/${samRecordedPayback.shareId}/candidates`]: [{ ...paymentCandidates[1], description: 'Interac e-Transfer from Sam Lee', amount: 2, date: '2026-11-28', likely: true }],
    }),
  ],
  render: () => <PaymentRecordModal shareId={samRecordedPayback.shareId} onClose={() => {}} />,
}

/** The user asked Sam to connect and Sam hasn't answered: usable, but nothing is in sync. */
export const RequestPending: Story = {
  decorators: [withApiData({ ...base, '/contacts': [pendingSam, ...contacts.slice(1)], [`/people/${sam.id}`]: pendingSamDetail })],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <PersonDetail contactId={sam.id} onBack={() => {}} />
    </div>
  ),
}

/** Add a person: search Frugal by email or username, pick from the list, send a request. Not on Frugal yet is the search's last option (see Patterns/Inviting people). */
export const AddPerson: Story = {
  decorators: [withApiData({ ...base, '/connections/search?q=sam': matches })],
  render: () => <AddPersonSheet onClose={() => {}} />,
}

/** The Frugal user search on its own: type "sam" to see the dropdown; picking one replaces the field with them. */
export const UserSearch: Story = {
  decorators: [withApiData({ '/connections/search?q=sam': matches })],
  render: function Render() {
    const [picked, setPicked] = useState<FrugalUserMatch | null>(null)
    return (
      <div style={{ maxWidth: 380 }}>
        <FrugalUserSearch selected={picked} onSelect={setPicked} />
      </div>
    )
  },
}

/** Connect an existing person on Frugal: says what they'll see first. */
export const LinkExistingPerson: Story = {
  decorators: [withApiData(base)],
  render: () => <LinkPersonSheet contactId={sam.id} name={sam.displayName} onClose={() => {}} />,
}

const morganRequest = notificationItems.find((i) => i.kind === 'connection_request')!

/** Accepting a request: as a new person, or as someone already in your People. */
export const AcceptRequest: Story = {
  decorators: [withApiData(base)],
  render: () => <AcceptRequestSheet requestId={morganRequest.requestId} from={{ username: 'morgan', displayName: 'Morgan Lee' }} onClose={() => {}} />,
}

/**
 * Notifications: one list, one line per row. A request to answer (with
 * buttons) first, then updates (nothing to do: a new one has a dot until you
 * leave the page; seen ones stay as history).
 */
export const Notifications: Story = {
  decorators: [withApiData({ ...base, '/notifications': { items: notificationItems, hasMore: true } })],
  render: () => <NotificationsPage />,
}

/** Notifications with nothing in them. */
export const NotificationsEmpty: Story = {
  decorators: [withApiData(base)],
  render: () => <NotificationsPage />,
}

/** The Shared page with nothing selected: groups, then people, each with the user's balance. */
export const PeopleList: Story = {
  decorators: [withApiData(base)],
  render: () => <SharedPage />,
}

/** Home's Shared card, like the Accounts card: open groups and people with an open balance, under titles. */
export const HomeCard: Story = {
  decorators: [withApiData(base)],
  render: () => (
    <div style={{ maxWidth: 480 }}>
      <SharedCard />
    </div>
  ),
}

/** Contacts have no photos: their initials in the neutral Avatar circle, in two sizes. */
export const Initials: Story = {
  render: () => (
    <div className="sb-row">
      {contacts.map((c) => (
        <PersonInitials key={c.id} name={c.displayName} />
      ))}
      <PersonInitials name={contacts[0].displayName} size="lg" />
    </div>
  ),
}
