import type { Meta, StoryObj } from '@storybook/react-vite'
import { PrivacyToggle } from './PrivacyToggle'
import { PrivateAmount } from './PrivateAmount'
import { Card } from './Card'
import { withApiData } from '../stories/apiData'

/**
 * Privacy mode hides balances behind dots, app-wide: net worth, account
 * balances and balances with people (Home's People card, the People list, a
 * person's balance). Transaction amounts always show. The eye flips it: on
 * a screen it's always the first page action (PageHeader's `privacyToggle`).
 */
const meta = {
  title: 'Components/Privacy',
  parameters: { layout: 'padded' },
  decorators: [withApiData({})],
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

/** Press the eye: every PrivateAmount on screen hides or shows together. */
export const BalanceWithToggle: Story = {
  render: () => (
    <Card title="Total net worth" action={<PrivacyToggle variant="filled" size="regular" />} style={{ maxWidth: 420 }}>
      <div className="balance-line">
        <PrivateAmount className="mono balance-card-amount" amount={53346.01} currencyCode="USD" />
      </div>
      <p className="muted">
        Everyday Checking <PrivateAmount amount={18754.99} currencyCode="USD" />
      </p>
    </Card>
  ),
}
