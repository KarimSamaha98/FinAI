import type { Meta, StoryObj } from '@storybook/react-vite'
import { Stat, StatDelta, StatGroup } from './Stat'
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
          'A labelled figure on a tile one step below the card. Tones are semantic: **income**/**expense** for money flows, **positive**/**negative** for better/worse than before. Group with `StatGroup` (4 across, 2 on narrow screens; `columns={2}` for a 2×2 grid in a half-width card). For the caption prefer a `StatDelta` ("↓ 61% vs Oct": arrow = direction, colour = good or bad news, the full sentence as tooltip and screen-reader text) over a sentence.',
      },
    },
  },
} satisfies Meta<typeof Stat>

export default meta
type Story = StoryObj<typeof meta>

export const Neutral: Story = {}
export const Income: Story = { args: { label: 'Earned', value: 'US$5,200.00', tone: 'income' } }
export const Negative: Story = { args: { label: 'Transport', value: '+40%', tone: 'negative', caption: 'vs 6-month average' } }
export const WithDelta: Story = {
  args: {
    label: 'Spent',
    value: 'US$3,017.47',
    caption: (
      <StatDelta direction="down" good suffix="vs Oct" description="Spending: 61% less than Oct">
        61%
      </StatDelta>
    ),
  },
}

export const InASummaryCard: Story = {
  render: () => (
    <Card title="Summary" description="Compared with Oct." style={{ maxWidth: 560 }}>
      <StatGroup columns={2}>
        <Stat
          label="Spent"
          value="US$3,017.47"
          caption={<StatDelta direction="down" good suffix="vs Oct" description="Spending: 61% less than Oct">61%</StatDelta>}
        />
        <Stat
          label="Earned"
          value="US$5,259.15"
          tone="income"
          caption={<StatDelta direction="down" good={false} suffix="vs Oct" description="Income: 58% less than Oct">58%</StatDelta>}
        />
        <Stat
          label="Saved"
          value="US$2,241.68"
          tone="income"
          caption={<StatDelta direction="down" good={false} suffix="vs Oct" description="Net: US$2,637 worse than Oct">US$2.6K</StatDelta>}
        />
        <Stat
          label="Savings rate"
          value="43%"
          tone="positive"
          caption={<StatDelta direction="up" good suffix="vs Oct" description="Savings rate: 4 points higher than Oct">4 pts</StatDelta>}
        />
      </StatGroup>
    </Card>
  ),
}
