import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface MenuItem {
  label: string
  icon?: ReactNode
  onSelect: () => void
  /** Destructive: red, and set apart from the items above it by a divider. */
  danger?: boolean
  disabled?: boolean
}

interface MenuProps {
  /** The element the menu hangs from (it opens below, aligned to its right edge when there's room). */
  anchor: HTMLElement | null
  open: boolean
  onClose: () => void
  items: MenuItem[]
  /** Optional heading row, e.g. what the actions apply to. */
  label?: ReactNode
  /** Accessible name when there's no visible label. */
  'aria-label'?: string
}

const GAP = 6
const EDGE = 8

/**
 * A popover menu of actions anchored to an element (a row, a "⋯" button).
 * Keyboard: focus starts on the first item; arrows/Home/End move, Enter
 * activates, Escape or Tab closes and returns focus to the anchor. Rendered
 * in a portal so table/list overflow never clips it.
 */
export function Menu({ anchor, open, onClose, items, label, 'aria-label': ariaLabel }: MenuProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)

  useLayoutEffect(() => {
    if (!open || !anchor || !panelRef.current) return
    const a = anchor.getBoundingClientRect()
    const panel = panelRef.current.getBoundingClientRect()
    let left = a.right - panel.width
    if (left < EDGE) left = Math.min(a.left, window.innerWidth - panel.width - EDGE)
    let top = a.bottom + GAP
    if (top + panel.height > window.innerHeight - EDGE) top = Math.max(EDGE, a.top - panel.height - GAP)
    setPosition({ top, left: Math.max(EDGE, left) })
  }, [open, anchor])

  // Focus the first item once the menu is placed (it's invisible while measuring).
  useEffect(() => {
    if (open && position) itemRefs.current.find((el) => el && !el.disabled)?.focus({ preventScroll: true })
  }, [open, position])

  useEffect(() => {
    if (!open) setPosition(null)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!panelRef.current?.contains(event.target as Node) && !anchor?.contains(event.target as Node)) onClose()
    }
    const onScroll = (event: Event) => {
      if (!panelRef.current?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', onPointer)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onClose)
    }
  }, [open, anchor, onClose])

  if (!open) return null

  function close() {
    onClose()
    anchor?.focus({ preventScroll: true })
  }

  function handleKey(event: KeyboardEvent) {
    const enabled = itemRefs.current.filter((el): el is HTMLButtonElement => !!el && !el.disabled)
    const index = enabled.indexOf(document.activeElement as HTMLButtonElement)
    const move = (next: number) => {
      event.preventDefault()
      enabled[(next + enabled.length) % enabled.length]?.focus()
    }
    if (event.key === 'ArrowDown') move(index + 1)
    else if (event.key === 'ArrowUp') move(index - 1)
    else if (event.key === 'Home') move(0)
    else if (event.key === 'End') move(enabled.length - 1)
    else if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      close()
    }
  }

  return createPortal(
    <div
      ref={panelRef}
      className="menu"
      role="menu"
      aria-label={ariaLabel}
      style={position ? { top: position.top, left: position.left } : { visibility: 'hidden', top: 0, left: 0 }}
      onKeyDown={handleKey}
    >
      {label && <div className="menu-label">{label}</div>}
      {items.map((item, index) => (
        <div key={item.label} role="none">
          {item.danger && index > 0 && <div className="menu-separator" role="separator" />}
          <button
            ref={(el) => {
              itemRefs.current[index] = el
            }}
            type="button"
            role="menuitem"
            className={`menu-item${item.danger ? ' is-danger' : ''}`}
            disabled={item.disabled}
            onClick={() => {
              onClose()
              item.onSelect()
            }}
          >
            {item.icon && <span className="menu-item-icon">{item.icon}</span>}
            {item.label}
          </button>
        </div>
      ))}
    </div>,
    document.body,
  )
}
