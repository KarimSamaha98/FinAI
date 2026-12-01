import type { Meta, StoryObj } from '@storybook/react-vite'
import type { PersonDetail } from 'shared-types'
import { SharedModal } from './SharedModal'
import { SplitWizard } from './SplitWizard'
import { PayBackWizard } from './PayBackWizard'
import { SettleUpWizard } from '../people/SettleUpWizard'
import { withApiData } from '../../stories/apiData'
import { accounts, accountSummaries, categories, contacts, dinner, dinnerSplit, paymentCandidates, peopleSummary, priyaSummary } from '../../stories/fixtures'

/**
 * Sharing money you paid out with people, and getting paid back. Only money
 * out is split ("Split with people"); money in only ever means someone paying
 * you back ("Someone paid you back"). Each share stays pending until a
 * payment pays it in full.
 */
const meta = {
  title: 'Patterns/Sharing with people',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const priya = contacts[1]
const dinnerId = dinnerSplit.transaction.id
const priyaDetail: PersonDetail = {
  summary: priyaSummary,
  shares: [{ shareId: dinnerSplit.shares[1].shareId, transactionId: dinnerId, date: dinner.date, description: dinner.description, currencyCode: 'USD', amount: 30, payment: null, outstanding: 30 }],
  transactions: [dinner],
}
const data = withApiData({
  '/accounts': accountSummaries,
  '/categories': categories,
  '/contacts': contacts,
  '/people': peopleSummary,
  [`/people/${priya.id}`]: priyaDetail,
  [`/people/${priya.id}/settle-up/candidates`]: paymentCandidates,
  [`/shares/${dinnerId}`]: dinnerSplit,
  [`/shares/${dinnerId}/payment-candidates`]: paymentCandidates,
})

/** A shared transaction opened as a group: who paid (you, Sam's payment, Priya still pending) and how it's split. */
export const SharedTransaction: Story = {
  decorators: [data],
  render: () => <SharedModal transactionId={dinnerId} accounts={accounts} onEdit={() => {}} onMarkPaid={() => {}} onClose={() => {}} />,
}

/** "Split with people" on an expense: who's in on it, then how it's split (Equal / Amount / %). Editing opens the same wizard. */
export const SplitWithPeople: Story = {
  decorators: [data],
  render: () => <SplitWizard transactionId={dinnerId} onClose={() => {}} />,
}

/** "Someone paid you back" on money in: pick who paid, then which of their pending shares it pays (the oldest that fit start ticked). */
export const SomeonePaidYouBack: Story = {
  decorators: [data],
  render: () => <PayBackWizard transaction={{ id: paymentCandidates[0].id, description: 'E-transfer from Priya Patel', amount: 30, currencyCode: 'USD' }} onClose={() => {}} />,
}

/** Only Priya owes: she's picked, and her pending shares are listed to tick (the oldest that fit start ticked). */
export const PickShares: Story = {
  decorators: [
    withApiData({
      '/people': { homeCurrencyCode: 'USD', people: [priyaSummary] },
      [`/people/${priya.id}`]: priyaDetail,
    }),
  ],
  render: () => <PayBackWizard transaction={{ id: paymentCandidates[0].id, description: 'E-transfer from Priya Patel', amount: 30, currencyCode: 'USD' }} onClose={() => {}} />,
}

/** No one owes anything in the payment's currency. */
export const NoOneOwes: Story = {
  decorators: [withApiData({ '/people': { homeCurrencyCode: 'USD', people: [] } })],
  render: () => <PayBackWizard transaction={{ id: paymentCandidates[0].id, description: 'Refund', amount: 30, currencyCode: 'USD' }} onClose={() => {}} />,
}

/** Settle up from a person's page: match a payment, add one, or forgive what's left. */
export const SettleUp: Story = {
  decorators: [data],
  render: () => <SettleUpWizard summary={priyaSummary} onClose={() => {}} />,
}
