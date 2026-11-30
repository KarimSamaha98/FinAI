import type { Meta, StoryObj } from '@storybook/react-vite'
import { Stepper } from './Stepper'

const meta = {
  title: 'Components/Stepper',
  component: Stepper,
  args: { steps: ['Upload', 'Account', 'Columns', 'Categorize', 'Review'], current: 2 },
  argTypes: { current: { control: { type: 'range', min: 0, max: 4 } } },
  parameters: {
    docs: {
      description: {
        component:
          'Progress through a multi-step flow (the import). Goes under the PageHeader; the page title stays the same across steps and the PageHeader description changes per step.',
      },
    },
  },
} satisfies Meta<typeof Stepper>

export default meta
type Story = StoryObj<typeof meta>

export const MidFlow: Story = {}
export const FirstStep: Story = { args: { current: 0 } }
export const LastStep: Story = { args: { current: 4 } }
