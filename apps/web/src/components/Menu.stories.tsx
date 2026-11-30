import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Menu } from './Menu'
import { Button } from './Button'
import { LinkIcon, MoreIcon, PencilIcon, SplitIcon, TrashIcon } from './icons'

/**
 * Actions on a thing (a row, a card) live in a Menu anchored to it, not in a
 * modal. Destructive items come last, set apart by a divider, and open a
 * ConfirmDialog rather than acting immediately.
 */
const meta = {
  title: 'Components/Menu',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function Demo() {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(true)
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-start', paddingTop: '1rem', minHeight: 260 }}>
      <Button ref={setAnchor} variant="secondary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <MoreIcon />
        Actions
      </Button>
      <Menu
        anchor={anchor}
        open={open}
        onClose={() => setOpen(false)}
        aria-label="Transaction actions"
        items={[
          { label: 'Edit', icon: <PencilIcon />, onSelect: () => {} },
          { label: 'Split across months', icon: <SplitIcon />, onSelect: () => {} },
          { label: 'Link to other transactions', icon: <LinkIcon />, onSelect: () => {} },
          { label: 'Delete', icon: <TrashIcon />, danger: true, onSelect: () => {} },
        ]}
      />
    </div>
  )
}

export const RowActions: Story = { render: () => <Demo /> }
