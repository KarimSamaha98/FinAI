import { useState } from 'react'
import type { Contact, FrugalUserMatch } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { SegmentedControl } from '../../components/SegmentedControl'
import { FieldSelect } from '../../components/FieldSelect'
import { apiErrorMessage, peopleApi, useContacts } from '../../hooks/usePeople'
import { FrugalUserSearch } from './FrugalUserSearch'

type Kind = 'frugal' | 'name'

interface AddPersonSheetProps {
  onClose: () => void
  /** Called with the new person (e.g. to select them). */
  onAdded?: (contact: Contact) => void
  /** Which kind to start on. */
  initialKind?: Kind
}

/**
 * Add a person: someone on Frugal (found by email or username, picked from
 * the list) or just a name. Someone on Frugal gets a connection request;
 * they're in your People straight away, and in sync once they accept. A
 * name stays yours alone.
 */
export function AddPersonSheet({ onClose, onAdded, initialKind = 'frugal' }: AddPersonSheetProps) {
  const [kind, setKind] = useState<Kind>(initialKind)
  const [picked, setPicked] = useState<FrugalUserMatch | null>(null)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmedName = name.trim()
  const canSave = kind === 'frugal' ? picked !== null : trimmedName.length > 0

  async function save() {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      const contact = kind === 'frugal' && picked ? await peopleApi.addLinkedContact(picked.username, trimmedName || undefined) : await peopleApi.createContact(trimmedName)
      onAdded?.(contact)
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t add that person. Try again.'))
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="Add a person" size="sm">
      <form
        className="rename-sheet"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <SegmentedControl<Kind>
          ariaLabel="Who are you adding?"
          value={kind}
          onChange={(value) => {
            setKind(value)
            setError(null)
          }}
          options={[
            { value: 'frugal', label: 'On Frugal' },
            { value: 'name', label: 'Just a name' },
          ]}
        />
        {kind === 'frugal' ? (
          <>
            <p className="add-person-hint">
              They’ll get a request to connect. Once they accept, the costs you split with each other show up for both of you. Payments stay in each person’s own books.
            </p>
            <div className="form-field">
              <span className="form-field-label">Their email or username</span>
              <FrugalUserSearch selected={picked} onSelect={setPicked} autoFocus />
            </div>
            {picked && (
              <label>
                Name in your People (optional)
                <input type="text" value={name} maxLength={80} placeholder={picked.displayName} onChange={(e) => setName(e.target.value)} />
              </label>
            )}
          </>
        ) : (
          <>
            <p className="add-person-hint">Only you see them. No email or phone needed.</p>
            <label>
              Name
              <input type="text" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
            </label>
          </>
        )}
        {error && <Alert variant="error">{error}</Alert>}
        <div className="action-menu-confirm">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" loading={saving} disabled={!canSave}>
            {kind === 'frugal' ? 'Send request' : 'Add person'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * Link an existing person to their Frugal account: sends them a request.
 * Once they accept, they see the costs you've split with this person, so the
 * sheet says so first.
 */
export function LinkPersonSheet({ contactId, name, onClose }: { contactId: string; name: string; onClose: () => void }) {
  const [picked, setPicked] = useState<FrugalUserMatch | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!picked) return
    setSaving(true)
    setError(null)
    try {
      await peopleApi.linkContact(contactId, picked.username)
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t send the request. Try again.'))
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Connect ${name} on Frugal`} size="sm">
      <form
        className="rename-sheet"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <p className="add-person-hint">
          {name} gets a request to connect. Once they accept, they’ll see the costs you’ve split with them (each one’s date, description, total and their share), and you’ll see
          theirs. Payments stay in each person’s own books.
        </p>
        <div className="form-field">
          <span className="form-field-label">Their email or username</span>
          <FrugalUserSearch selected={picked} onSelect={setPicked} autoFocus />
        </div>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="action-menu-confirm">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" loading={saving} disabled={!picked}>
            Send request
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * Accept a connection request: add them as a new person, or say they're
 * someone already in your People (who isn't linked to anyone yet) — then
 * the costs you've split with that person sync to them too.
 */
export function AcceptRequestSheet({ requestId, from, onClose }: { requestId: string; from: FrugalUserMatch; onClose: () => void }) {
  const { contacts } = useContacts()
  const unlinked = contacts.filter((c) => !c.link)
  const [mode, setMode] = useState<'new' | 'existing'>('new')
  const [name, setName] = useState('')
  const [contactId, setContactId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canSave = mode === 'new' || contactId !== ''

  async function save() {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      await peopleApi.acceptRequest(requestId, mode === 'existing' ? { contactId } : name.trim() ? { displayName: name.trim() } : {})
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t accept. Try again.'))
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Connect with ${from.displayName}`} size="sm">
      <form
        className="rename-sheet"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <p className="add-person-hint">
          You’ll each see the costs you split with the other (each one’s date, description, total and share). Payments stay in each person’s own books.
        </p>
        {unlinked.length > 0 && (
          <SegmentedControl<'new' | 'existing'>
            ariaLabel="Who is this in your People?"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'new', label: 'Add as new person' },
              { value: 'existing', label: 'Already in my People' },
            ]}
          />
        )}
        {mode === 'new' ? (
          <label>
            Name in your People
            <input type="text" value={name} maxLength={80} placeholder={from.displayName} onChange={(e) => setName(e.target.value)} />
          </label>
        ) : (
          <>
            <label>
              Who is @{from.username}?
              <FieldSelect value={contactId} placeholder="Pick a person" options={unlinked.map((c) => ({ value: c.id, label: c.displayName }))} onChange={setContactId} aria-label="Person" />
            </label>
            <p className="add-person-hint">The costs you’ve already split with this person will show up for {from.displayName} too.</p>
          </>
        )}
        {error && <Alert variant="error">{error}</Alert>}
        <div className="action-menu-confirm">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" loading={saving} disabled={!canSave}>
            Accept
          </Button>
        </div>
      </form>
    </Modal>
  )
}
