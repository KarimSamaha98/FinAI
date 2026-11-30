import type { Meta, StoryObj } from '@storybook/react-vite'
import { IconButton } from './IconButton'
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, PencilIcon, SearchIcon, TrashIcon } from './icons'

const meta = {
  title: 'Components/IconButton',
  component: IconButton,
  args: { label: 'Search', icon: <SearchIcon />, variant: 'filled', size: 'regular' },
  argTypes: {
    variant: { control: 'inline-radio', options: ['filled', 'plain', 'danger'] },
    size: { control: 'inline-radio', options: ['regular', 'small'] },
    icon: { control: false },
  },
  parameters: {
    docs: {
      description: {
        component:
          'Round, icon-only. `label` is required: it is the accessible name and the tooltip. **filled** for toolbars, **plain** for row actions (no fill until hover), **danger** for destructive row actions (red only on hover/focus, so a list never becomes a wall of red).',
      },
    },
  },
} satisfies Meta<typeof IconButton>

export default meta
type Story = StoryObj<typeof meta>

export const Filled: Story = {}
export const Plain: Story = { args: { variant: 'plain', label: 'Rename', icon: <PencilIcon />, size: 'small' } }
export const Danger: Story = { args: { variant: 'danger', label: 'Delete', icon: <TrashIcon />, size: 'small' } }
export const Disabled: Story = { args: { disabled: true, label: 'Back', icon: <ChevronLeftIcon /> } }

export const RowActions: Story = {
  render: () => (
    <div className="card" style={{ maxWidth: 420 }}>
      <div className="sb-row" style={{ justifyContent: 'space-between' }}>
        <span>Groceries</span>
        <span className="sb-row" style={{ gap: 4 }}>
          <IconButton variant="plain" size="small" label="Rename Groceries" icon={<PencilIcon />} />
          <IconButton variant="danger" size="small" label="Delete Groceries" icon={<TrashIcon />} />
        </span>
      </div>
    </div>
  ),
}

export const Paging: Story = {
  render: () => (
    <div className="sb-row" style={{ gap: 4 }}>
      <IconButton variant="plain" size="small" label="Back 4 months" icon={<ChevronLeftIcon />} />
      <IconButton variant="plain" size="small" label="Forward 4 months" icon={<ChevronRightIcon />} />
      <IconButton label="Close" icon={<CloseIcon />} />
    </div>
  ),
}
