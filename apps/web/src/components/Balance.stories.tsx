import type { Meta, StoryObj } from '@storybook/react-vite'
import { Balance, BalanceAmount, StatusPill } from './Balance'
import { Card } from './Card'
import { PrivacyToggle } from './PrivacyToggle'
import { withApiData } from '../stories/apiData'

/**
 * Who owes whom, the same on every screen (People, Groups, Home, invites).
 * The **status is always a pill**, and only the pill is coloured: tint when
 * money comes to the user, coral when they owe, grey when settled. The
 * **amount is always plain text**: never coloured, never signed. Balances
 * hide in privacy mode.
 */
const meta = {
  title: 'Components/Balance',
  parameters: { layout: 'padded' },
  decorators: [withApiData({})],
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

/** The three subjects: the user's own balance, a person's, a group member's. */
export const Subjects: Story = {
  render: () => (
    <Card title="Balances" action={<PrivacyToggle />} style={{ maxWidth: 460 }}>
      <div className="stack">
        <Balance subject="you" amount={470} currencyCode="EUR" />
        <Balance subject="you" amount={-35.5} currencyCode="EUR" />
        <Balance subject="person" amount={42} currencyCode="USD" />
        <Balance subject="person" amount={-12.25} currencyCode="USD" />
        <Balance subject="member" amount={80} currencyCode="EUR" />
        <Balance subject="member" amount={-160} currencyCode="EUR" />
        <Balance subject="member" amount={0} currencyCode="EUR" />
      </div>
    </Card>
  ),
}

/** A hero: the pill above a large amount. */
export const Hero: Story = {
  render: () => <Balance subject="you" amount={470} currencyCode="EUR" size="lg" stacked />,
}

/** The pieces alone, for rows that lay them out apart (pill under the name, amount at the end). */
export const Pieces: Story = {
  render: () => (
    <div className="stack">
      <span>
        <StatusPill tone="owed">You lent</StatusPill> <BalanceAmount amount={645} currencyCode="EUR" size="sm" private={false} />
      </span>
      <span>
        <StatusPill tone="owe">You borrowed</StatusPill> <BalanceAmount amount={45} currencyCode="EUR" size="sm" private={false} />
      </span>
      <span>
        <StatusPill tone="settled">You received</StatusPill> <BalanceAmount amount={100} currencyCode="EUR" size="sm" private={false} />
      </span>
    </div>
  ),
}
