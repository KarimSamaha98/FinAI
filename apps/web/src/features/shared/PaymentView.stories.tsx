import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { Button } from '../../components/Button'
import { PaymentView } from './PaymentView'
import { LinkTransactionSection } from './LinkTransactionSection'

/**
 * The reimbursement view: what opens for **every** payment in Shared, with
 * a person or in a group, whoever recorded it and whichever side you're on.
 *
 * - **Title**: who paid whom, from your side. **Subtitle**: the date, where
 *   (the group, or "With *name*"), who recorded it.
 * - **Status** (`accountsSummary`, the same cue on a person's cards and a
 *   group's rows): *In both accounts*, *Only in your accounts*, *Only in
 *   Sam's accounts*, *Not in anyone's accounts yet*. Someone not on Frugal
 *   can't link, so only your side counts then.
 * - **Who paid / Who got it**: each side with the amount and its status.
 *   Yours shows **your own transaction** (what, which account, when); theirs
 *   only says whether it's in their accounts (it stays private).
 * - **Then**: Link your transaction (`LinkTransactionSection`) or Unlink;
 *   Edit / Delete only for whoever recorded it.
 *
 * Used by `PaymentRecordModal` (people) and `EntryModal` (a group's payments).
 */
const meta = {
  title: 'Components/Payment view',
  component: PaymentView,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof PaymentView>

export default meta
type Story = StoryObj<typeof meta>

const yourTransaction = { description: 'E-transfer from Riley', accountName: 'Everyday Checking', date: '2026-12-20' }

/** Riley paid you back, and both of you have your transaction on it. */
export const InBothAccounts: Story = {
  args: {
    title: 'Riley paid you',
    date: '2026-12-20',
    context: 'With Riley',
    recordedBy: 'Recorded by Riley',
    amount: 60,
    currencyCode: 'USD',
    payer: { name: 'Riley', you: false, status: 'in' },
    receiver: { name: 'You', you: true, status: 'in', transaction: yourTransaction },
    onClose: fn(),
    actions: <Button variant="secondary">Unlink transaction</Button>,
  },
}

/** A payment in a group you recorded in cash: only Priya's side is left, and you have nothing to link. */
export const InAGroupNotLinked: Story = {
  args: {
    title: 'Priya paid you',
    date: '2026-12-21',
    context: 'Lisbon trip',
    recordedBy: 'Recorded by you',
    amount: 40,
    currencyCode: 'EUR',
    note: 'Cash at dinner',
    payer: { name: 'Priya', you: false, status: 'not-yet' },
    receiver: { name: 'You', you: true, status: 'not-yet' },
    onClose: fn(),
    actions: (
      <>
        <Button variant="danger">Delete</Button>
        <Button variant="secondary">Edit payment</Button>
        <Button variant="primary" disabled>
          Link transaction
        </Button>
      </>
    ),
    children: (
      <LinkTransactionSection
        candidates={[{ id: '1', date: '2026-12-22', description: 'Deposit', amount: 40, currencyCode: 'EUR', accountName: 'Everyday Checking', likely: true }]}
        loading={false}
        selectedId={null}
        onPick={fn()}
        hint="Pick the money you received. The group counts it either way; linking puts it in your accounts too."
        emptyText="No €40.00 coming in in your accounts yet."
      />
    ),
  },
}

/** Sam isn't on Frugal: only your side can be in accounts, so that's all the status says. */
export const NotOnFrugal: Story = {
  args: {
    title: 'You paid Sam',
    date: '2026-11-29',
    context: 'With Sam',
    recordedBy: 'Recorded by you',
    amount: 30,
    currencyCode: 'USD',
    payer: { name: 'You', you: true, status: 'in', transaction: { description: 'E-transfer to Sam Lee', accountName: 'Everyday Checking', date: '2026-11-29' } },
    receiver: { name: 'Sam', you: false, status: 'off-frugal' },
    onClose: fn(),
  },
}
