import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import type { FrugalUserMatch, PersonDetail as PersonDetailData } from 'shared-types'
import { PersonDetail } from './PersonDetail'
import { PeoplePage } from './PeoplePage'
import { PeopleCard } from './PeopleCard'
import { PersonInitials } from './PersonInitials'
import { AcceptRequestSheet, AddPersonSheet, LinkPersonSheet } from './AddPersonSheet'
import { FrugalUserSearch } from './FrugalUserSearch'
import { InboxPage } from '../inbox/InboxPage'
import { withApiData } from '../../stories/apiData'
import { accountSummaries, categories, contacts, inboxItems, linkedSam, linkedSamDetail, peopleSummary, pendingSam, pendingSamDetail, samDetail, samSummary } from '../../stories/fixtures'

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
const base = { '/accounts': accountSummaries, '/categories': categories, '/contacts': contacts, '/people': peopleSummary, '/inbox': [] }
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
  decorators: [withApiData({ ...base, [`/people/${sam.id}`]: { summary: { ...samSummary, net: 0, balances: [] }, shares: [], linkedShares: [], transactions: [] } })],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <PersonDetail contactId={sam.id} onBack={() => {}} />
    </div>
  ),
}

/**
 * Sam is a connected Frugal user: "Connected" badge and @username, and one
 * list like Transactions. The user's splits with Sam and the cab Sam split
 * with the user (Sam's transaction, with Sam's initials) say "In sync"; the
 * e-transfer from Sam is a reimbursement, in the user's own books only, so
 * it has no label.
 */
export const ConnectedPerson: Story = {
  decorators: [withApiData({ ...base, '/contacts': [linkedSam, ...contacts.slice(1)], [`/people/${sam.id}`]: linkedSamDetail })],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <PersonDetail contactId={sam.id} onBack={() => {}} />
    </div>
  ),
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

/** Accepting a request: as a new person, or as someone already in your People. */
export const AcceptRequest: Story = {
  decorators: [withApiData(base)],
  render: () => <AcceptRequestSheet requestId={inboxItems[0].requestId} from={{ username: 'morgan', displayName: 'Morgan Lee' }} onClose={() => {}} />,
}

/** The Inbox: a request to answer, an answer to one of yours, and someone who joined from your invite. */
export const Inbox: Story = {
  decorators: [withApiData({ ...base, '/inbox': inboxItems })],
  render: () => <InboxPage />,
}

/** The People page with no one selected: everyone, largest balance first. */
export const PeopleList: Story = {
  decorators: [withApiData(base)],
  render: () => <PeoplePage />,
}

/** Home's People card: open balances, each linking to the person. */
export const HomeCard: Story = {
  decorators: [withApiData(base)],
  render: () => (
    <div style={{ maxWidth: 480 }}>
      <PeopleCard />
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
