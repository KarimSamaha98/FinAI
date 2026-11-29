import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Modal } from './Modal'
import { Button } from './Button'
import { Alert } from './Alert'
import { ActionMenu } from './ActionMenu'

/**
 * A sheet: native <dialog>, 34pt corners, elevated surface over a scrim.
 * Focus moves in (to a field marked data-autofocus, else the close button),
 * Escape closes. Footer buttons go in `.sheet-actions`, primary last.
 */
const meta = {
  title: 'Components/Modal',
  component: Modal,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof Modal>

export default meta
type Story = StoryObj<typeof meta>

function Demo() {
  const [open, setOpen] = useState(true)
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        Open sheet
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Rename category">
        <form className="form-stack" onSubmit={(e) => e.preventDefault()}>
          <label>
            Category name
            <input type="text" defaultValue="Dining" data-autofocus />
          </label>
          <div className="sheet-actions">
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit">
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </>
  )
}

function Destructive() {
  const [open, setOpen] = useState(true)
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Delete…
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Delete “Dining”?">
        <p className="muted">Its 14 transactions become Uncategorized. This can’t be undone.</p>
        <Alert variant="info">Archiving instead hides it from pickers and keeps your history.</Alert>
        <div className="sheet-actions">
          <Button variant="danger">Remove permanently</Button>
          <Button variant="primary">Archive</Button>
        </div>
      </Modal>
    </>
  )
}

function Actions() {
  const [open, setOpen] = useState(true)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open actions</Button>
      <ActionMenu
        open={open}
        onClose={() => setOpen(false)}
        title="-US$100.00"
        subtitle="Nov 1, 2026 · Annual Travel Insurance"
        actions={[
          { label: 'Edit', onClick: () => {} },
          { label: 'Split across months', onClick: () => {} },
          { label: 'Reconcile', onClick: () => {} },
          { label: 'Delete', onClick: () => {}, variant: 'danger' },
        ]}
      />
    </>
  )
}

export const Form: Story = { args: { open: true, title: '', onClose: () => {}, children: null }, render: () => <Demo /> }
export const DestructiveChoice: Story = { args: { open: true, title: '', onClose: () => {}, children: null }, render: () => <Destructive /> }
export const ActionSheet: Story = { args: { open: true, title: '', onClose: () => {}, children: null }, render: () => <Actions /> }
