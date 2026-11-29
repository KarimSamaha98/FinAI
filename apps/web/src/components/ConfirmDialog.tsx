import { useState, type ReactNode } from 'react'
import { Modal } from './Modal'
import { Button } from './Button'
import { Alert } from './Alert'

interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  title: string
  /** What will happen, in plain words; say if it can't be undone. */
  children: ReactNode
  confirmLabel: string
  /** danger for deletes; primary for everything else. */
  tone?: 'danger' | 'primary'
  onConfirm: () => Promise<void> | void
  /** An optional safer alternative shown as a secondary button (e.g. Archive). */
  alternative?: { label: string; onSelect: () => Promise<void> | void }
}

/**
 * Asks before a consequential action. The confirm button names the action
 * ("Delete transaction"), never "OK"; failures stay in the dialog.
 */
export function ConfirmDialog({ open, onClose, title, children, confirmLabel, tone = 'danger', onConfirm, alternative }: ConfirmDialogProps) {
  const [busy, setBusy] = useState<'confirm' | 'alternative' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run(which: 'confirm' | 'alternative', action: () => Promise<void> | void) {
    setBusy(which)
    setError(null)
    try {
      await action()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <div className="confirm-body">{children}</div>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="sheet-actions">
        <Button variant="secondary" onClick={onClose} disabled={busy !== null}>
          Cancel
        </Button>
        {alternative && (
          <Button variant="secondary" loading={busy === 'alternative'} disabled={busy !== null} onClick={() => run('alternative', alternative.onSelect)}>
            {alternative.label}
          </Button>
        )}
        <Button variant={tone} loading={busy === 'confirm'} disabled={busy !== null} onClick={() => run('confirm', onConfirm)}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
