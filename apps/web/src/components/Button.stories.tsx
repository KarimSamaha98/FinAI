import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './Button'

const meta = {
  title: 'Components/Button',
  component: Button,
  args: { children: 'Add transaction', variant: 'secondary' },
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'secondary', 'tinted', 'ghost', 'danger'] },
    size: { control: 'inline-radio', options: ['md', 'sm'] },
  },
  parameters: {
    docs: {
      description: {
        component:
          'Rectangular buttons, 8px corners, 36px tall (`size="sm"`: 30px). **primary** (solid accent): the one prominent action in a view. **secondary** (outlined): the default. **tinted**: emphasis without competing with the primary. **ghost**: no chrome until hovered, for inline/toolbar actions. **danger**: destructive, never the primary. Labels name the action ("Save transaction", not "OK"). `loading` shows a spinner and keeps the label. Touch screens get a 44px target.',
      },
    },
  },
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Secondary: Story = {}
export const Primary: Story = { args: { variant: 'primary' } }
export const Tinted: Story = { args: { variant: 'tinted', children: 'Add category' } }
export const Danger: Story = { args: { variant: 'danger', children: 'Delete account' } }
export const Ghost: Story = { args: { variant: 'ghost', children: 'Skip remaining 11' } }
export const Small: Story = { args: { size: 'sm', children: 'Upload logo' } }
export const Loading: Story = { args: { variant: 'primary', loading: true } }
export const Disabled: Story = { args: { variant: 'primary', disabled: true } }

/** How the variants sit together: one primary, trailing; destructive apart. */
export const AllVariants: Story = {
  render: () => (
    <div className="sb-stack">
      <div className="sb-row">
        <Button variant="primary">Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="tinted">Tinted</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
        <button type="button" className="text-button">
          Text button
        </button>
      </div>
      <div className="sheet-actions" style={{ maxWidth: 420 }}>
        <Button variant="secondary">Cancel</Button>
        <Button variant="primary">Save</Button>
      </div>
    </div>
  ),
}
