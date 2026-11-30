import { useEffect, useRef, type ReactNode } from 'react'
import { CloseIcon } from './icons'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  /** One line under the title: what this dialog does or what it acts on. */
  description?: ReactNode
  /** sm 26rem (confirmations), md 32rem (forms, default), lg 44rem (tables, pickers). */
  size?: 'sm' | 'md' | 'lg'
  children: ReactNode
}

/**
 * A centred dialog (native <dialog>: focus trap, Escape, top layer). Put the
 * buttons in a trailing `.sheet-actions` row; it renders as the footer bar.
 */
export function Modal({ open, onClose, title, description, size = 'md', children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)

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
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog ref={ref} onClose={onClose} onCancel={onClose} className={`sheet sheet--${size}`}>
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
