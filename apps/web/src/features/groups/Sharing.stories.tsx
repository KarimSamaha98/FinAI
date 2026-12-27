import type { Meta, StoryObj } from '@storybook/react-vite'
import { SharedModal } from './SharedModal'
import { SplitWizard } from './SplitWizard'
import { PayBackWizard } from './PayBackWizard'
import { SharedActionSheet } from '../shared/SharedActionSheet'
import { SplitFlow } from '../shared/SplitFlow'
import { SettleUpWizard } from '../people/SettleUpWizard'
import { withApiData } from '../../stories/apiData'
import { accounts, accountSummaries, categories, contacts, groupSummaries, dinnerSplit, linkedSam, paidSamBack, paymentCandidates, peopleSummary, priyaSummary, samPaymentConfirmed, samPaymentSplit, samRecordedPayback } from '../../stories/fixtures'

/**
 * Sharing money you paid out with people, and reimbursements. Money out is
 * split ("Split with people") or pays someone back ("You paid someone
 * back"); money in only ever means someone paying you back ("Someone paid
 * you back"): it's all theirs. Nothing links a payment to an expense; the
 * balance with a person is the sum. With someone you're connected with, both
 * sync; a payment you both recorded is linked so it counts once.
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
  // No one recorded these payments on their side.
  [`/people/payments/open?transaction=${paymentCandidates[0].id}`]: [],
})

/** A shared expense opened as a group: the total, who paid (you) and how it's split. */
export const SharedTransaction: Story = {
  decorators: [data],
  render: () => <SharedModal transactionId={dinnerId} accounts={accounts} onClose={() => {}} />,
}

/**
 * A payback opens the payback view, the same for the payer and the payee:
 * who paid whom back, the date, and "Recorded by" (your record, and theirs).
 * Here Sam isn't on Frugal, so only your record counts.
 */
export const Payback: Story = {
  decorators: [data],
  render: () => <SharedModal transactionId={samPaymentSplit.transaction.id} accounts={accounts} onClose={() => {}} />,
}

/** The payee's view of a payback both people recorded and linked: "Confirmed by both", both records shown. */
export const PaybackConfirmedByBoth: Story = {
  decorators: [withApiData({ '/accounts': accountSummaries, '/categories': categories, [`/shares/${samPaymentConfirmed.transaction.id}`]: samPaymentConfirmed })],
  render: () => <SharedModal transactionId={samPaymentConfirmed.transaction.id} accounts={accounts} onClose={() => {}} />,
}

/** The payer's view, the same layout: you paid Sam back; Sam hasn't recorded it yet ("Only you recorded it"). */
export const PaybackPayerOnlyYou: Story = {
  decorators: [withApiData({ '/accounts': accountSummaries, '/categories': categories, [`/shares/${paidSamBack.transaction.id}`]: paidSamBack })],
  render: () => <SharedModal transactionId={paidSamBack.transaction.id} accounts={accounts} onClose={() => {}} />,
}

/** "Split with people" on an expense: who's in on it, then how it's split (Equal / Amount / %). Editing opens the same wizard. */
export const SplitWithPeople: Story = {
  decorators: [data],
  render: () => <SplitWizard transactionId={dinnerId} onClose={() => {}} />,
}

/** "Someone paid you back" on money in: pick who sent it; all of it comes off what they owe. */
export const SomeonePaidYouBack: Story = {
  decorators: [data],
  render: () => <PayBackWizard transaction={{ id: paymentCandidates[0].id, description: 'E-transfer from Priya Patel', amount: 30, currencyCode: 'USD', date: '2026-11-28' }} onClose={() => {}} />,
}

/**
 * Someone paid you back, from someone you're connected with who recorded it
 * already: step 1 lists them as "Recorded this payment"; Continue opens step 2,
 * Link to their record (confirmed by both, counts once) or Record as a new payment.
 */
export const PaidBackAlreadyRecorded: Story = {
  decorators: [
    withApiData({
      '/accounts': accountSummaries,
      '/categories': categories,
      '/contacts': [linkedSam, ...contacts.slice(1)],
      '/people': peopleSummary,
      [`/people/payments/open?transaction=${paymentCandidates[1].id}`]: [
        { kind: 'payment', shareId: samRecordedPayback.shareId, contactId: linkedSam.id, group: null, mine: false, date: '2026-11-28', description: 'E-transfer to Demo', currencyCode: 'USD', transactionAmount: -20, likely: true },
      ],
    }),
  ],
  render: () => <PayBackWizard transaction={{ id: paymentCandidates[1].id, description: 'Interac e-Transfer from Sam Lee', amount: 20, currencyCode: 'USD', date: '2026-11-28' }} currentContactId={linkedSam.id} onClose={() => {}} />,
}

/** Money out paying someone back: lists the people you owe (Sam is owed $30 here). */
export const YouPaidSomeoneBack: Story = {
  decorators: [
    withApiData({
      '/expense-groups': [],
      '/contacts': contacts,
      '/people': { homeCurrencyCode: 'USD', people: [{ ...priyaSummary, contact: contacts[0], net: -30, balances: [{ currencyCode: 'USD', amount: -30 }] }] },
    }),
  ],
  render: () => <PayBackWizard transaction={{ id: paymentCandidates[0].id, description: 'E-transfer to Sam Lee', amount: -30, currencyCode: 'USD', date: '2026-11-28' }} onClose={() => {}} />,
}

/** No one owes anything in the payment's currency. */
export const NoOneOwes: Story = {
  decorators: [withApiData({ '/people': { homeCurrencyCode: 'USD', people: [] }, '/contacts': contacts })],
  render: () => <PayBackWizard transaction={{ id: paymentCandidates[0].id, description: 'Refund', amount: 30, currencyCode: 'USD', date: '2026-11-28' }} onClose={() => {}} />,
}

/** Settle up from a person's page: match money already in your accounts, or add it. */
export const SettleUp: Story = {
  decorators: [data],
  render: () => <SettleUpWizard summary={priyaSummary} onClose={() => {}} />,
}

/** "Shared…" on money out: a Split or a Pay back. (Money in goes straight to the payback.) */
export const SharedOnMoneyOut: Story = {
  render: () => <SharedActionSheet transaction={{ id: paymentCandidates[0].id, description: 'Grocery Mart', amount: -30, currencyCode: 'USD' }} onChoose={() => {}} onClose={() => {}} />,
}

/**
 * Shared… → Split: what's already recorded first (a cost you paid in a
 * group, recorded by Sam, the same money), then who it's with: people or
 * one of your groups.
 */
export const SplitAlreadyRecordedOrNew: Story = {
  decorators: [
    withApiData({
      '/expense-groups': groupSummaries,
      '/contacts': contacts,
      [`/people/entries/open?transaction=${dinnerId}`]: [
        { kind: 'cost', shareId: samRecordedPayback.shareId, contactId: null, group: { groupId: groupSummaries[0].id, groupName: groupSummaries[0].name, otherName: 'Sam Lee' }, date: '2026-11-26', description: 'Dinner at Lucia', currencyCode: 'USD', transactionAmount: -90, likely: true, mine: false },
      ],
    }),
  ],
  render: () => <SplitFlow transaction={dinnerSplit.transaction} onPickPeople={() => {}} onClose={() => {}} />,
}

const cabinId = groupSummaries[0].id
const member = (n: number, displayName: string, isYou: boolean, net: number) => ({
  id: `00000000-0000-4000-8000-0000000009${String(n).padStart(2, '0')}`,
  displayName,
  isYou,
  onFrugal: isYou,
  username: null,
  net: net ? [{ currencyCode: 'USD', amount: net }] : [],
  spent: [],
})
const cabinMembers = [member(1, 'Demo User', true, 45), member(2, 'Sam', false, -30), member(3, 'Priya', false, -15)]

/**
 * Shared… on money in, or Shared… → Pay back: groups the balance runs the
 * right way with sit next to people. Picking the group asks who in it, right
 * there (the settle-up's suggestion first), and Save records the payment
 * with the transaction's amount and date: no form.
 */
export const PaybackFromAGroup: Story = {
  decorators: [
    withApiData({
      '/contacts': contacts,
      '/people': { homeCurrencyCode: 'USD', people: [] },
      '/expense-groups': [{ ...groupSummaries[0], name: 'Ski cabin', currencyCode: 'USD', yourNet: [{ currencyCode: 'USD', amount: 45 }] }],
      [`/expense-groups/${cabinId}`]: {
        group: { ...groupSummaries[0], name: 'Ski cabin', currencyCode: 'USD', yourNet: [{ currencyCode: 'USD', amount: 45 }] },
        members: cabinMembers,
        suggestions: [
          { from: cabinMembers[1].id, to: cabinMembers[0].id, currencyCode: 'USD', amount: 30 },
          { from: cabinMembers[2].id, to: cabinMembers[0].id, currencyCode: 'USD', amount: 15 },
        ],
        entries: [],
        createdBy: cabinMembers[0].id,
      },
      [`/people/payments/open?transaction=${paymentCandidates[1].id}`]: [],
    }),
  ],
  render: () => <PayBackWizard transaction={{ id: paymentCandidates[1].id, description: 'E-transfer from Sam Lee', amount: 20, currencyCode: 'USD', date: '2026-11-28' }} onClose={() => {}} />,
}
