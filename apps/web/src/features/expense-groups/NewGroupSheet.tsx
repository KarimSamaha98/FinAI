import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { FieldSelect } from '../../components/FieldSelect'
import { useCurrencies } from '../../hooks/useCurrencies'
import { useProfile } from '../../hooks/useProfile'
import { expenseGroupsApi } from '../../hooks/useExpenseGroups'
import { apiErrorMessage } from '../../hooks/usePeople'
import { ContactPicker } from '../people/ContactPicker'

/**
 * Opens a group for a trip or an event: a name, the currency most expenses
 * will be in, and who's in it. People connected on Frugal see the group
 * straight away; anyone else is a name until they join through the group's
 * link (Invite, on the group).
 */
export function NewGroupSheet({ onClose, onCreated }: { onClose: () => void; onCreated: (groupId: string) => void }) {
  const { options: currencyOptions } = useCurrencies()
  const { profile } = useProfile()
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState<string | null>(null)
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const currencyCode = currency ?? profile?.homeCurrencyCode ?? ''
  const valid = name.trim().length > 0 && !!currencyCode

  async function save() {
    if (!valid) return
    setSaving(true)
    setError(null)
    try {
      const { id } = await expenseGroupsApi.create({ name: name.trim(), currencyCode, members: memberIds.map((contactId) => ({ contactId })) })
      onCreated(id)
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t create the group. Try again.'))
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="New group" description="A trip or an event you share costs for. Everyone in it sees the same transactions and balances.">
      <form
        className="group-new-form"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className="form-stack">
          <div className="field-row field-row--amount">
            <label>
              Name
              <input type="text" maxLength={80} value={name} placeholder="Paris trip, Roadtrip 2026…" data-autofocus onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Currency
              <FieldSelect value={currencyCode} options={currencyOptions} onChange={setCurrency} aria-label="Currency" />
            </label>
          </div>
          <div className="field-group">
            <span className="field-label">Who’s in it</span>
            <ContactPicker multiple selectedIds={memberIds} onChange={setMemberIds} />
          </div>
        </div>
        <p className="add-person-hint">You’re in it too. People connected with you on Frugal see it right away; anyone else can join with the group’s link.</p>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="sheet-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" loading={saving} disabled={!valid}>
            Create group
          </Button>
        </div>
      </form>
    </Modal>
  )
}
