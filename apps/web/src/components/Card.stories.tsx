import type { Meta, StoryObj } from '@storybook/react-vite'
import { Card } from './Card'
import { Button } from './Button'

const meta = {
  title: 'Components/Card',
  component: Card,
  args: {
    title: 'Categories',
    description: 'Rename, reorder or remove categories.',
    children: <p className="muted">Card content sits here, on the surface one step above the page.</p>,
  },
  argTypes: { action: { control: false }, children: { control: false } },
  parameters: {
    docs: {
      description: {
        component:
          'A grouped section: the raised surface on the page background, no border. Give it a `title` (Headline), an optional `description` (Footnote, secondary) and an optional `action`, and every section in the app introduces itself the same way. `flush` drops the padding for edge-to-edge lists.',
      },
    },
  },
} satisfies Meta<typeof Card>

export default meta
type Story = StoryObj<typeof meta>

export const WithHeader: Story = {}
export const WithAction: Story = {
  args: {
    action: <Button variant="tinted">Add category</Button>,
  },
}
export const Plain: Story = { args: { title: undefined, description: undefined } }
