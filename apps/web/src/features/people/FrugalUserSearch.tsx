import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { FrugalUserMatch } from 'shared-types'
import { useDropdown } from '../../hooks/useDropdown'
import { useFloatingPanel } from '../../hooks/useFloatingPanel'
import { isSearchable, useFrugalUserSearch } from '../../hooks/usePeople'
import { PersonInitials } from './PersonInitials'

interface FrugalUserSearchProps {
  /** The person picked from the list (null: nothing picked yet). */
  selected: FrugalUserMatch | null
  onSelect: (user: FrugalUserMatch | null) => void
  autoFocus?: boolean
  /**
   * They aren't on Frugal: the list ends with "Not on Frugal yet: add ‘…’
   * by name", called with what was typed. Searching stays first; a plain
   * name is the fallback.
   */
  onNotOnFrugal?: (query: string) => void
}

/** The typed value, once typing pauses. */
function useDebounced(value: string, delay = 250): string {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(id)
  }, [value, delay])
  return debounced
}

/** A name to suggest from what was typed: not an email or a @username. */
export function nameHint(query: string): string {
  const q = query.trim()
  if (q.startsWith('@') || q.includes('@')) return ''
  return q
}

/**
 * Find a Frugal user by their email (exact) or username (as you type): the
 * matches drop down under the field, and one has to be picked. Picked, the
 * field becomes that person (name and @username) with a way to change it.
 * Emails are never shown, only matched.
 */
export function FrugalUserSearch({ selected, onSelect, autoFocus, onNotOnFrugal }: FrugalUserSearchProps) {
  const [query, setQuery] = useState('')
  const debounced = useDebounced(query)
  const { matches, loading } = useFrugalUserSearch(debounced)
  const { open, setOpen, rootRef, panelRef } = useDropdown()
  const inputRef = useRef<HTMLInputElement>(null)
  const [activeIndex, setActiveIndex] = useState(-1)

  const searching = isSearchable(query)
  const settled = debounced === query && !loading
  const showPanel = open && searching
  const { style } = useFloatingPanel(showPanel, inputRef, panelRef)
  // The options: each match, then (when offered) "not on Frugal yet".
  const optionCount = matches.length + (onNotOnFrugal ? 1 : 0)
  const fallbackIndex = onNotOnFrugal ? matches.length : -1

  function notOnFrugal() {
    setOpen(false)
    setActiveIndex(-1)
    onNotOnFrugal?.(query.trim())
  }

  function choose(user: FrugalUserMatch) {
    onSelect(user)
    setOpen(false)
    setActiveIndex(-1)
    setQuery('')
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) setOpen(true)
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((i) => (optionCount === 0 ? -1 : (i + step + optionCount) % optionCount))
    } else if (event.key === 'Enter') {
      // Enter picks the highlighted match (or the only one) instead of submitting.
      event.preventDefault()
      if (activeIndex === fallbackIndex && searching) return notOnFrugal()
      const pick = matches[activeIndex] ?? (matches.length === 1 ? matches[0] : undefined)
      if (pick) choose(pick)
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      setOpen(false)
    }
  }

  if (selected) {
    return (
      <div className="frugal-user-picked">
        <PersonInitials name={selected.displayName} />
        <span className="frugal-user-text">
          <span className="frugal-user-name">{selected.displayName}</span>
          <span className="frugal-user-handle">@{selected.username}</span>
        </span>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            onSelect(null)
            window.setTimeout(() => inputRef.current?.focus(), 0)
          }}
        >
          Change
        </button>
      </div>
    )
  }

  return (
    <div className="field-select" ref={rootRef}>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={showPanel}
        aria-autocomplete="list"
        aria-controls="frugal-user-matches"
        aria-label="Email or username"
        placeholder="name@example.com or @username"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus={autoFocus}
        maxLength={320}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          setActiveIndex(-1)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKey}
        style={{ width: '100%' }}
      />
      {showPanel && (
        <div ref={panelRef} id="frugal-user-matches" className="dropdown-panel field-select-panel" role="listbox" aria-label="Frugal users" style={style}>
          {matches.map((user, index) => (
            <button
              key={user.username}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              tabIndex={-1}
              className={`dropdown-item dropdown-option frugal-user-option${index === activeIndex ? ' is-active' : ''}`}
              // mousedown keeps focus in the input, so the list doesn't close before the click lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(user)}
            >
              <PersonInitials name={user.displayName} />
              <span className="frugal-user-text">
                <span className="frugal-user-name">{user.displayName}</span>
                <span className="frugal-user-handle">@{user.username}</span>
              </span>
            </button>
          ))}
          {matches.length === 0 && (
            <div className="frugal-user-empty" role="status">
              {settled ? (query.includes('@') && !query.startsWith('@') ? 'No one on Frugal signs in with that email' : 'No one on Frugal has a username like that') : 'Searching…'}
            </div>
          )}
          {onNotOnFrugal && (
            <button
              type="button"
              role="option"
              aria-selected={activeIndex === fallbackIndex}
              tabIndex={-1}
              className={`dropdown-item dropdown-option frugal-user-option is-fallback${activeIndex === fallbackIndex ? ' is-active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={notOnFrugal}
            >
              <span className="avatar avatar-fallback person-initials" aria-hidden="true">
                +
              </span>
              <span className="frugal-user-text">
                <span className="frugal-user-name">Not on Frugal yet</span>
                <span className="frugal-user-handle">{nameHint(query) ? `Add “${nameHint(query)}” by name and invite them` : 'Add them by name and invite them'}</span>
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
