import type { Meta, StoryObj } from '@storybook/react-vite'
import { Badge } from './Badge'

const meta = {
  title: 'Components/Badge',
  component: Badge,
  args: { children: 'Reconciled', variant: 'neutral' },
  argTypes: { variant: { control: 'inline-radio', options: ['neutral', 'accent'] } },
  parameters: {
    docs: { description: { component: 'A small status capsule (split, reconciled, account type). Never uses the chart series palette.' } },
  },
} satisfies Meta<typeof Badge>

export default meta
type Story = StoryObj<typeof meta>

export const Neutral: Story = {}
export const Accent: Story = { args: { variant: 'accent', children: 'Selected' } }
