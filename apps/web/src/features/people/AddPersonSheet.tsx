import { useState } from 'react'
import type { Contact } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { SegmentedControl } from '../../components/SegmentedControl'
import { apiErrorMessage, looksLikeEmail, peopleApi } from '../../hooks/usePeople'

type Kind = 'frugal' | 'name'

interface AddPersonSheetProps {
  onClose: () => void
  /** Called with the new person (e.g. to select them). */
  onAdded?: (contact: Contact) => void
  /** Which kind to start on. */
  initialKind?: Kind
}

/**
 * Add a person: another Frugal user (by the email they sign in with), or
 * just a name. A Frugal user gets you as a person too, and from then on you
 * both see the same balance: what either of you splits shows up for the
 * other straight away. A name stays yours alone.
 */
export function AddPersonSheet({ onClose, onAdded, initialKind = 'frugal' }: AddPersonSheetProps) {
  const [kind, setKind] = useState<Kind>(initialKind)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmedName = name.trim()
  const canSave = kind === 'frugal' ? looksLikeEmail(email) : trimmedName.length > 0

  async function save() {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      const contact = kind === 'frugal' ? await peopleApi.addLinkedContact(email.trim(), trimmedName || undefined) : await peopleApi.createContact(trimmedName)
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
              You’ll both see the same balance. What either of you splits with the other shows up for both of you, no messages needed.
            </p>
            <label>
              Their email on Frugal
              <input type="email" value={email} maxLength={320} autoFocus autoComplete="off" placeholder="name@example.com" onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label>
              Name (optional)
              <input type="text" value={name} maxLength={80} placeholder="Their name on Frugal" onChange={(e) => setName(e.target.value)} />
            </label>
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
            Add person
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * Link an existing person to their Frugal account. Their history with you
 * becomes part of a balance you both see, so the sheet says so first.
 */
export function LinkPersonSheet({ contactId, name, onClose }: { contactId: string; name: string; onClose: () => void }) {
  const [email, setEmail] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!looksLikeEmail(email)) return
    setSaving(true)
    setError(null)
    try {
      await peopleApi.linkContact(contactId, email.trim())
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t link them. Try again.'))
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Link ${name} to Frugal`} size="sm">
      <form
        className="rename-sheet"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <p className="add-person-hint">
          {name} will see what you’ve shared with them (each transaction’s date, description and total, and their share), and you’ll see what they share with you. You’ll both
          see the same balance.
        </p>
        <label>
          Their email on Frugal
          <input type="email" value={email} maxLength={320} autoFocus autoComplete="off" placeholder="name@example.com" onChange={(e) => setEmail(e.target.value)} />
        </label>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="action-menu-confirm">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" loading={saving} disabled={!looksLikeEmail(email)}>
            Link
          </Button>
        </div>
      </form>
    </Modal>
  )
}
