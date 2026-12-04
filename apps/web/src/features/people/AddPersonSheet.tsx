import { useState } from 'react'
import type { Contact, FrugalUserMatch } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { SegmentedControl } from '../../components/SegmentedControl'
import { FieldSelect } from '../../components/FieldSelect'
import { apiErrorMessage, peopleApi, useContacts } from '../../hooks/usePeople'
import { FrugalUserSearch } from './FrugalUserSearch'
import { nameHint } from './peopleText'
import { InviteLinkPanel } from '../invite/InviteLinkPanel'

type Step = 'find' | 'name' | 'invite'

interface AddPersonSheetProps {
  onClose: () => void
  /** Called with the new person (e.g. to select them). */
  onAdded?: (contact: Contact) => void
  /** Start on "not on Frugal yet" (by name) instead of the search. */
  startByName?: boolean
}

/**
 * Add a person. Finding them on Frugal comes first: type an email or
 * username and pick them, and they get a request to connect. If they aren't
 * on Frugal, the search's last option ("Not on Frugal yet") adds them by
 * name instead, and the sheet ends on their invite link, so they can see
 * what you split and join.
 */
export function AddPersonSheet({ onClose, onAdded, startByName = false }: AddPersonSheetProps) {
  const [step, setStep] = useState<Step>(startByName ? 'name' : 'find')
  const [picked, setPicked] = useState<FrugalUserMatch | null>(null)
  const [name, setName] = useState('')
  const [added, setAdded] = useState<Contact | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmedName = name.trim()
  const canSave = step === 'find' ? picked !== null : trimmedName.length > 0

  async function save() {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      if (step === 'find' && picked) {
        const contact = await peopleApi.addLinkedContact(picked.username, trimmedName || undefined)
        onAdded?.(contact)
        onClose()
        return
      }
      const contact = await peopleApi.createContact(trimmedName)
      onAdded?.(contact)
      setAdded(contact)
      setStep('invite')
      setSaving(false)
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t add that person. Try again.'))
      setSaving(false)
    }
  }

  if (step === 'invite' && added) {
    return (
      <Modal open onClose={onClose} title={`Invite ${added.displayName} to Frugal`} size="sm">
        <div className="rename-sheet">
          <p className="add-person-hint">
            {added.displayName} is in your People. Send them this link: they’ll see what you split with them, and once they join, it stays in sync for both of you.
          </p>
          <InviteLinkPanel contactId={added.id} name={added.displayName} />
          <div className="action-menu-confirm">
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      </Modal>
    )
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
        {step === 'find' ? (
          <>
            <p className="add-person-hint">Find them on Frugal, and the costs you split with each other stay in sync once they accept. Payments stay in each person’s own books.</p>
            <div className="form-field">
              <span className="form-field-label">Their email or username</span>
              <FrugalUserSearch
                selected={picked}
                onSelect={setPicked}
                autoFocus
                onNotOnFrugal={(query) => {
                  setName(nameHint(query))
                  setError(null)
                  setStep('name')
                }}
              />
            </div>
            {picked ? (
              <label>
                Name in your People (optional)
                <input type="text" value={name} maxLength={80} placeholder={picked.displayName} onChange={(e) => setName(e.target.value)} />
              </label>
            ) : (
              <button type="button" className="text-button add-person-fallback" onClick={() => setStep('name')}>
                They’re not on Frugal yet
              </button>
            )}
          </>
        ) : (
          <>
            <div className="add-person-not-on">
              <span className="add-person-not-on-title">Not on Frugal yet</span>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setStep('find')
                  setName('')
                  setError(null)
                }}
              >
                Search Frugal instead
              </button>
            </div>
            <label>
              Name
              <input type="text" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
            </label>
            <p className="add-person-hint">You can split costs with them straight away. Next, you’ll get a link to invite them: they see what you split and can join in a minute.</p>
          </>
        )}
        {error && <Alert variant="error">{error}</Alert>}
        <div className="action-menu-confirm">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" loading={saving} disabled={!canSave}>
            {step === 'find' ? 'Send request' : 'Add and invite'}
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
