import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Modal } from './Modal'
import { Button } from './Button'
import { Alert } from './Alert'
import { ConfirmDialog } from './ConfirmDialog'

/**
 * A dialog: native <dialog>, 14px corners, solid surface with a border over a scrim.
 * Focus moves in (to a field marked data-autofocus, else the close button),
 * Escape closes. Footer buttons go in a trailing `.sheet-actions` row (it
 * renders as the footer bar), primary last. Sizes: sm (confirmations), md
 * (forms), lg (tables and pickers).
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

function Confirm() {
  const [open, setOpen] = useState(true)
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Delete…
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Delete transaction?"
        confirmLabel="Delete transaction"
        onConfirm={() => new Promise((r) => setTimeout(r, 800))}
      >
        <p>
          <strong>Annual Travel Insurance</strong> (-US$100.00 on Nov 1, 2026) will be removed from its account and from Insights. This can’t be undone.
        </p>
      </ConfirmDialog>
    </>
  )
}

export const Form: Story = { args: { open: true, title: '', onClose: () => {}, children: null }, render: () => <Demo /> }
export const DestructiveChoice: Story = { args: { open: true, title: '', onClose: () => {}, children: null }, render: () => <Destructive /> }
export const Confirmation: Story = { args: { open: true, title: '', onClose: () => {}, children: null }, render: () => <Confirm /> }
