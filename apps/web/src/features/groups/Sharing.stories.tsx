import type { Meta, StoryObj } from '@storybook/react-vite'
import { SharedModal } from './SharedModal'
import { SplitWizard } from './SplitWizard'
import { PayBackWizard } from './PayBackWizard'
import { SettleUpWizard } from '../people/SettleUpWizard'
import { withApiData } from '../../stories/apiData'
import { accounts, accountSummaries, categories, contacts, dinnerSplit, paymentCandidates, peopleSummary, priyaSummary, samPaymentSplit } from '../../stories/fixtures'

/**
 * Sharing money you paid out with people, and reimbursements. Money out is
 * split ("Split with people") or pays someone back ("You paid someone
 * back"); money in only ever means someone paying you back ("Someone paid
 * you back"): it's all theirs. Nothing links a payment to an expense; the
 * balance with a person is the sum.
 */
const meta = {
  title: 'Patterns/Sharing with people',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const priya = contacts[1]
const dinnerId = dinnerSplit.transaction.id
const data = withApiData({
  '/accounts': accountSummaries,
  '/categories': categories,
  '/contacts': contacts,
  '/people': peopleSummary,
  [`/people/${priya.id}/settle-up/candidates`]: paymentCandidates,
  [`/shares/${dinnerId}`]: dinnerSplit,
  [`/shares/${samPaymentSplit.transaction.id}`]: samPaymentSplit,
})

/** A shared expense opened as a group: the total, who paid (you) and how it's split. */
export const SharedTransaction: Story = {
  decorators: [data],
  render: () => <SharedModal transactionId={dinnerId} accounts={accounts} onClose={() => {}} />,
}

/** Someone paying you back, opened as a group: they paid, and it's all theirs. */
export const Payback: Story = {
  decorators: [data],
  render: () => <SharedModal transactionId={samPaymentSplit.transaction.id} accounts={accounts} onClose={() => {}} />,
}

/** "Split with people" on an expense: who's in on it, then how it's split (Equal / Amount / %). Editing opens the same wizard. */
export const SplitWithPeople: Story = {
  decorators: [data],
  render: () => <SplitWizard transactionId={dinnerId} onClose={() => {}} />,
}

/** "Someone paid you back" on money in: pick who sent it; all of it comes off what they owe. */
export const SomeonePaidYouBack: Story = {
  decorators: [data],
  render: () => <PayBackWizard transaction={{ id: paymentCandidates[0].id, description: 'E-transfer from Priya Patel', amount: 30, currencyCode: 'USD' }} onClose={() => {}} />,
}

/** Money out paying someone back: lists the people you owe (Sam is owed $30 here). */
export const YouPaidSomeoneBack: Story = {
  decorators: [
    withApiData({
      '/contacts': contacts,
      '/people': { homeCurrencyCode: 'USD', people: [{ ...priyaSummary, contact: contacts[0], net: -30, balances: [{ currencyCode: 'USD', amount: -30 }] }] },
    }),
  ],
  render: () => <PayBackWizard transaction={{ id: paymentCandidates[0].id, description: 'E-transfer to Sam Lee', amount: -30, currencyCode: 'USD' }} onClose={() => {}} />,
}

/** No one owes anything in the payment's currency. */
export const NoOneOwes: Story = {
  decorators: [withApiData({ '/people': { homeCurrencyCode: 'USD', people: [] }, '/contacts': contacts })],
  render: () => <PayBackWizard transaction={{ id: paymentCandidates[0].id, description: 'Refund', amount: 30, currencyCode: 'USD' }} onClose={() => {}} />,
}

/** Settle up from a person's page: match money already in your accounts, or add it. */
export const SettleUp: Story = {
  decorators: [data],
  render: () => <SettleUpWizard summary={priyaSummary} onClose={() => {}} />,
}
