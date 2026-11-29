import type { Meta, StoryObj } from '@storybook/react-vite'
import { Stat, StatGroup } from './Stat'
import { Card } from './Card'

const meta = {
  title: 'Components/Stat',
  component: Stat,
  args: { label: 'Spent', value: 'US$3,011.15', tone: 'neutral' },
  argTypes: { tone: { control: 'inline-radio', options: ['neutral', 'income', 'expense', 'positive', 'negative'] } },
  parameters: {
    docs: {
      description: {
        component:
          'A labelled figure on a tile one step below the card. Tones are semantic: **income**/**expense** for money flows, **positive**/**negative** for better/worse than before. Group with `StatGroup` (4 across, 2 on narrow screens).',
      },
    },
  },
} satisfies Meta<typeof Stat>

export default meta
type Story = StoryObj<typeof meta>

export const Neutral: Story = {}
export const Income: Story = { args: { label: 'Earned', value: 'US$5,200.00', tone: 'income' } }
export const Negative: Story = { args: { label: 'Transport', value: '+40%', tone: 'negative', caption: 'vs. last 3 months' } }

export const InASummaryCard: Story = {
  render: () => (
    <Card title="Summary" description="Where this period’s money came from and went.">
      <StatGroup>
        <Stat label="Spent" value="US$3,011.15" />
        <Stat label="Earned" value="US$5,200.00" tone="income" />
        <Stat label="Net" value="US$2,188.85" tone="income" />
        <Stat label="Savings rate" value="42.1%" tone="income" />
      </StatGroup>
    </Card>
  ),
}
