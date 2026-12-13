import { useEffect, useRef, type ReactNode } from 'react'
import { CloseIcon } from './icons'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  /** One line under the title: what this dialog does or what it acts on. */
  description?: ReactNode
  /** sm 26rem (confirmations), md 32rem (forms, default), lg 44rem (tables, pickers), xl 60rem (bulk work lists). */
  size?: 'sm' | 'md' | 'lg' | 'xl'
  children: ReactNode
}

/**
 * A centred dialog (native <dialog>: focus trap, Escape, top layer). Put the
 * buttons in a trailing `.sheet-actions` row; it renders as the footer bar.
 */
export function Modal({ open, onClose, title, description, size = 'md', children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  // Set while the app closes the dialog (open went false): the browser's
  // close event then isn't the user closing it, so onClose must not run.
  // Without this, hiding a sheet to show a confirmation over it (open={!confirming})
  // reported a close, and the parent unmounted both.
  const closingFromProp = useRef(false)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      // showModal() focuses the first focusable element (the ✕); a field marked
      // data-autofocus wins instead, with any text in it selected (e.g. a rename).
      const field = dialog.querySelector<HTMLElement>('[data-autofocus]')
      field?.focus()
      if (field instanceof HTMLInputElement) field.select()
    }
    if (!open && dialog.open) {
      closingFromProp.current = true
      dialog.close()
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      onClose={() => {
        if (closingFromProp.current) {
          closingFromProp.current = false
          return
        }
        onClose()
      }}
      onCancel={onClose}
      className={`sheet sheet--${size}`}
    >
      <div className="sheet-body">
        <div className="sheet-header">
          <div className="sheet-heading">
            <h2 className="sheet-title">{title}</h2>
            {description && <p className="sheet-description">{description}</p>}
          </div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
