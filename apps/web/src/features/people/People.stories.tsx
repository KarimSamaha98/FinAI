import type { Meta, StoryObj } from '@storybook/react-vite'
import type { PersonDetail as PersonDetailData } from 'shared-types'
import { PersonDetail } from './PersonDetail'
import { PeoplePage } from './PeoplePage'
import { PeopleCard } from './PeopleCard'
import { PersonInitials } from './PersonInitials'
import { AddPersonSheet, LinkPersonSheet } from './AddPersonSheet'
import { withApiData } from '../../stories/apiData'
import { accountSummaries, categories, contacts, linkedSam, linkedSamDetail, peopleSummary, samDetail, samSummary } from '../../stories/fixtures'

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
const base = { '/accounts': accountSummaries, '/categories': categories, '/contacts': contacts, '/people': peopleSummary }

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
 * Sam is a linked Frugal user: the "On Frugal" badge, and "Shared by Sam
 * Lee" lists what Sam split with you from their side. Sam's record of the
 * $75 e-transfer is "Counted once", because yours already counts it.
 */
export const LinkedPerson: Story = {
  decorators: [withApiData({ ...base, '/contacts': [linkedSam, ...contacts.slice(1)], [`/people/${sam.id}`]: linkedSamDetail })],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <PersonDetail contactId={sam.id} onBack={() => {}} />
    </div>
  ),
}

/** Add a person: someone on Frugal (by email, one shared balance) or just a name. */
export const AddPerson: Story = {
  decorators: [withApiData(base)],
  render: () => <AddPersonSheet onClose={() => {}} />,
}

/** Link an existing person to their Frugal account: says what they'll see first. */
export const LinkExistingPerson: Story = {
  decorators: [withApiData(base)],
  render: () => <LinkPersonSheet contactId={sam.id} name={sam.displayName} onClose={() => {}} />,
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
