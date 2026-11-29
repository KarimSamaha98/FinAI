import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { NoticeBox } from './NoticeBox'

const meta = {
  title: 'Components/NoticeBox',
  component: NoticeBox,
  args: {
    tone: 'attention',
    title: '3 uncategorized transactions',
    description: 'Categorize them so Insights can count them.',
    onClick: fn(),
  },
  argTypes: { tone: { control: 'inline-radio', options: ['tint', 'attention'] }, icon: { control: false } },
  parameters: {
    docs: {
      description: {
        component:
          'A tappable banner that leads somewhere (it is a button with a disclosure chevron). **attention** (soft yellow): something waiting on the user that is not an error. **tint**: a tip or suggestion.',
      },
    },
  },
} satisfies Meta<typeof NoticeBox>

export default meta
type Story = StoryObj<typeof meta>

export const Attention: Story = {}
export const Tint: Story = {
  args: { tone: 'tint', title: 'Set up a CSV profile', description: 'Import this bank’s exports in one step next time.' },
}
