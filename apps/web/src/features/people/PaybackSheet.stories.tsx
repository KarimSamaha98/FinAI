import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { PaybackSheet } from './PaybackSheet'
import { missingThem } from './peopleText'
import { LinkTransactionSection } from '../shared/LinkTransactionSection'

/**
 * The payback view: what opens for **every** payback, whoever paid and
 * whoever recorded it. The payer and the payee see the same thing, each
 * from their side.
 *
 * - **Title**: who paid whom back, from the viewer's side.
 * - **Subtitle**: the date and, with someone on Frugal, the status:
 *   **Confirmed by both** / **Only you recorded it** / **Only *name*
 *   recorded it**.
 * - **Recorded by**: a row for **You** and one for **them**, each with its
 *   record and amount, or why there isn't one ("—").
 * - **Actions**: on your own payback, *Not a payback* and *Change who paid*.
 *   On one only they recorded, a *Link your transaction* list, then *Not
 *   now* and *Link transaction*.
 *
 * Splits keep their own view (Who paid / How it's split). A payback isn't
 * split; it settles a balance. Used by `SharedModal` (your paybacks) and
 * `LinkPaymentModal` (one only they recorded).
 */
const meta = {
  title: 'Components/Payback view',
  component: PaybackSheet,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof PaybackSheet>

export default meta
type Story = StoryObj<typeof meta>

const ownActions = (theyPaid: boolean) => (
  <>
    <Button variant="danger">Not a payback</Button>
    <Button variant="primary">{theyPaid ? 'Change who paid' : 'Change who you paid'}</Button>
  </>
)

/** The payer's view: you paid Riley back, and Riley recorded it too. */
export const PayerConfirmedByBoth: Story = {
  args: {
    theyPaid: false,
    name: 'Riley',
    date: '2026-12-20',
    currencyCode: 'USD',
    connected: true,
    you: { who: 'You', meta: 'E-transfer to Riley · Everyday Checking', amount: 20 },
    them: { who: 'Riley', meta: 'E-transfer from Demo · Dec 20, 2026', amount: 20, onOpenPerson: fn() },
    onClose: fn(),
    actions: ownActions(false),
  },
}

/** The payee's view of the same payment: the same rows, from Riley's side. */
export const PayeeConfirmedByBoth: Story = {
  args: {
    theyPaid: true,
    name: 'Demo User',
    date: '2026-12-20',
    currencyCode: 'USD',
    connected: true,
    you: { who: 'You', meta: 'E-transfer from Demo · Riley Checking', amount: 20 },
    them: { who: 'Demo User', meta: 'E-transfer to Riley · Dec 20, 2026', amount: 20, onOpenPerson: fn() },
    onClose: fn(),
    actions: ownActions(true),
  },
}

/** You recorded it; Riley (connected) hasn't yet. It counts already. */
export const OnlyYouRecorded: Story = {
  args: {
    theyPaid: false,
    name: 'Riley',
    date: '2026-12-20',
    currencyCode: 'USD',
    connected: true,
    you: { who: 'You', meta: 'E-transfer to Riley · Everyday Checking', amount: 20 },
    them: { who: 'Riley', ...missingThem(true), onOpenPerson: fn() },
    onClose: fn(),
    actions: ownActions(false),
  },
}

/** Only Riley recorded it: your row is empty, and you can link your side of the same money. */
export const OnlyTheyRecorded: Story = {
  args: {
    theyPaid: false,
    name: 'Riley',
    date: '2026-12-20',
    currencyCode: 'USD',
    connected: true,
    you: { who: 'You', meta: 'Not in your accounts yet', amount: null },
    them: { who: 'Riley', meta: 'E-transfer from Demo · Dec 20, 2026', amount: 20 },
    onClose: fn(),
    actions: (
      <>
        <Button variant="secondary">Not now</Button>
        <Button variant="primary" disabled>
          Link transaction
        </Button>
      </>
    ),
    children: (
      <section className="sheet-section" aria-labelledby="story-link">
        <h3 id="story-link" className="sheet-section-title">
          Link your transaction
        </h3>
        <p className="add-person-hint">It already counts in your balance. Pick the money you sent, so it’s confirmed by both.</p>
        <EmptyState title="Nothing to link yet" description="No US$20.00 going out in your accounts yet. Link it when it shows up; it counts in your balance meanwhile." />
      </section>
    ),
  },
}

/** Someone not on Frugal: only your record counts, so there's no status. */
export const NotOnFrugal: Story = {
  args: {
    theyPaid: true,
    name: 'Sam',
    date: '2026-09-17',
    currencyCode: 'USD',
    connected: false,
    you: { who: 'You', meta: 'E-transfer from Sam · Everyday Checking', amount: 40 },
    them: { who: 'Sam', ...missingThem(false) },
    onClose: fn(),
    actions: ownActions(true),
  },
}

/**
 * A payment recorded in Shared, with no transaction yet (`PaymentRecordModal`):
 * cash Sam handed you. It counts in the balance already; the shared
 * **Link your transaction** list (`LinkTransactionSection`, also used by
 * group entries and paybacks the other person recorded) offers the same
 * money from your accounts, closest date first.
 */
export const RecordedInShared: Story = {
  args: {
    theyPaid: true,
    name: 'Sam',
    date: '2026-12-21',
    currencyCode: 'USD',
    connected: false,
    you: { who: 'You', meta: 'Recorded here · not in your accounts', amount: 40 },
    them: { who: 'Sam', ...missingThem(false) },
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
        candidates={[
          { id: '1', date: '2026-12-22', description: 'E-transfer from Sam Lee', amount: 40, currencyCode: 'USD', accountName: 'Everyday Checking', likely: true },
          { id: '2', date: '2026-11-02', description: 'Deposit', amount: 40, currencyCode: 'USD', accountName: 'Savings', likely: false },
        ]}
        loading={false}
        selectedId={null}
        onPick={fn()}
        hint="It counts in your balance already. When the money you received is in your accounts, link it here."
        emptyText="No US$40.00 coming in in your accounts yet. Cash? Then there’s nothing to link."
      />
    ),
  },
}
