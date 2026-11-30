import type { Meta, StoryObj } from '@storybook/react-vite'
import { Alert } from './Alert'
import { Button } from './Button'

const meta = {
  title: 'Components/Alert',
  component: Alert,
  args: { variant: 'error', children: 'Couldn’t save the transaction. Check your connection and try again.' },
  argTypes: { variant: { control: 'inline-radio', options: ['error', 'success', 'info'] } },
  parameters: {
    docs: {
      description: {
        component:
          'Inline status banner, tinted and borderless. Put it where the problem is (top of a form or section), not in a modal. For a section that can’t render at all, use EmptyState with `tone="error"` and a retry.',
      },
    },
  },
} satisfies Meta<typeof Alert>

export default meta
type Story = StoryObj<typeof meta>

export const Error: Story = {}
export const Success: Story = { args: { variant: 'success', children: 'Imported 42 transactions.' } }
export const Info: Story = { args: { variant: 'info', children: '3 rows were skipped because they were already imported.' } }
export const WithAction: Story = {
  args: {
    variant: 'error',
    children: (
      <>
        <p>Imported, but some rows couldn’t be priced in your home currency yet.</p>
        <Button>Continue</Button>
      </>
    ),
  },
}
