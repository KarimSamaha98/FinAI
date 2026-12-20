import { useState } from 'react'
import type { Contact, FrugalUserMatch } from 'shared-types'
import { apiErrorMessage, isSearchable, peopleApi, useContacts, useFrugalUserSearch } from '../../hooks/usePeople'
import { useDebounced } from '../../hooks/useDebounced'
import { Alert } from '../../components/Alert'
import { LinkIcon } from '../../components/icons'
import { PersonInitials } from './PersonInitials'
import { nameHint } from './peopleText'

interface ContactPickerProps {
  selectedIds: string[]
  onChange: (ids: string[]) => void
  /** One person or several. */
  multiple?: boolean
  /** People to leave out (e.g. already in the split). */
  excludeIds?: string[]
}

/**
 * Pick people. Typing filters your People; below them, people on Frugal
 * whose username (or exact email) matches, who are added and asked to
 * connect when picked. Last, a name that isn't anywhere yet can be added on
 * the spot as someone not on Frugal yet (no email or phone needed); you can
 * invite them once the split is saved.
 */
export function ContactPicker({ selectedIds, onChange, multiple = false, excludeIds = [] }: ContactPickerProps) {
  const { contacts, loading } = useContacts()
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const trimmed = query.trim()
  const debounced = useDebounced(trimmed)
  const { matches } = useFrugalUserSearch(debounced)
  const linkedUsernames = new Set(contacts.map((c) => c.link?.username).filter(Boolean))
  const frugalMatches = isSearchable(trimmed) && debounced === trimmed ? matches.filter((m) => !linkedUsernames.has(m.username)) : []
  const visible = contacts.filter((c) => !excludeIds.includes(c.id) && c.displayName.toLowerCase().includes(trimmed.toLowerCase()))
  const suggestedName = nameHint(trimmed)
  const exactMatch = contacts.some((c) => c.displayName.toLowerCase() === suggestedName.toLowerCase())

  function select(id: string) {
    onChange(multiple ? [...selectedIds, id] : [id])
    setQuery('')
  }

  function toggle(contact: Contact) {
    if (!multiple) {
      onChange([contact.id])
      return
    }
    onChange(selectedIds.includes(contact.id) ? selectedIds.filter((id) => id !== contact.id) : [...selectedIds, contact.id])
  }

  async function add(request: () => Promise<Contact>, key: string) {
    setAdding(key)
    setError(null)
    try {
      select((await request()).id)
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t add that person. Try again.'))
    } finally {
      setAdding(null)
    }
  }

  const addByName = () => {
    if (suggestedName && !exactMatch) void add(() => peopleApi.createContact(suggestedName), 'name')
  }
  const addFrugal = (user: FrugalUserMatch) => void add(() => peopleApi.addLinkedContact(user.username), user.username)

  return (
    <div className="contact-picker">
      <input
        type="text"
        value={query}
        maxLength={80}
        placeholder={contacts.length ? 'Search your people, or find someone on Frugal' : 'A name, an email or a @username'}
        aria-label="Search or add a person"
        autoCapitalize="words"
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (visible.length === 1 && trimmed) toggle(visible[0])
            else if (visible.length === 0 && frugalMatches.length === 1) addFrugal(frugalMatches[0])
            else addByName()
          }
        }}
      />
      {error && <Alert variant="error">{error}</Alert>}
      <ul className="contact-picker-list" role="listbox" aria-multiselectable={multiple} aria-label="People">
        {visible.map((contact) => {
          const selected = selectedIds.includes(contact.id)
          return (
            <li key={contact.id}>
              <button type="button" role="option" aria-selected={selected} className={`contact-picker-row${selected ? ' is-selected' : ''}`} onClick={() => toggle(contact)}>
                <PersonInitials name={contact.displayName} />
                <span className="contact-picker-name">
                  {contact.displayName}
                  {contact.link && (
                    <span className="contact-picker-linked" aria-label="On Frugal">
                      <LinkIcon />
                    </span>
                  )}
                </span>
                <span className={`contact-picker-check${selected ? ' is-on' : ''}`} aria-hidden="true">
                  {selected ? '✓' : ''}
                </span>
              </button>
            </li>
          )
        })}
        {frugalMatches.length > 0 && <li className="contact-picker-section">On Frugal</li>}
        {frugalMatches.map((user) => (
          <li key={user.username}>
            <button type="button" role="option" aria-selected={false} className="contact-picker-row" onClick={() => addFrugal(user)} disabled={adding !== null}>
              <PersonInitials name={user.displayName} />
              <span className="contact-picker-name contact-picker-two-line">
                <span>{adding === user.username ? 'Adding…' : user.displayName}</span>
                <span className="contact-picker-sub">@{user.username} · gets a request to connect</span>
              </span>
            </button>
          </li>
        ))}
        {suggestedName && !exactMatch && (
          <li>
            <button type="button" className="contact-picker-row is-add" onClick={addByName} disabled={adding !== null}>
              <span className="avatar avatar-fallback person-initials" aria-hidden="true">
                +
              </span>
              <span className="contact-picker-name contact-picker-two-line">
                <span>{adding === 'name' ? 'Adding…' : `Add “${suggestedName}”`}</span>
                <span className="contact-picker-sub">Not on Frugal yet: you can invite them after</span>
              </span>
            </button>
          </li>
        )}
        {!loading && contacts.length === 0 && !trimmed && <li className="contact-picker-empty">Type a name, or find someone on Frugal by email or @username.</li>}
      </ul>
    </div>
  )
}
