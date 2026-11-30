import type { Meta, StoryObj } from '@storybook/react-vite'
import { ChartTooltip } from './ChartTooltip'

const meta = {
  title: 'Components/ChartTooltip',
  component: ChartTooltip,
  args: {
    title: 'Nov 2026',
    rows: [
      { color: 'var(--amount-positive)', value: 'US$5,200.00', label: 'Income' },
      { color: 'var(--outflow)', value: 'US$3,011.15', label: 'Expense' },
    ],
    footer: 'Saved US$2,188.85 (42.1%)',
  },
  parameters: {
    docs: {
      description: {
        component: 'The one tooltip every chart uses (`<Tooltip content={…}>` in recharts, or positioned with `.chart-tooltip-anchor` for HTML charts). Glass, like other popovers.',
      },
    },
  },
} satisfies Meta<typeof ChartTooltip>

export default meta
type Story = StoryObj<typeof meta>

export const TwoSeries: Story = {}
export const SingleValue: Story = { args: { title: 'Groceries', rows: [{ value: 'US$412.80' }], footer: undefined } }
