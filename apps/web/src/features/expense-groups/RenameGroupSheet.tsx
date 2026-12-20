import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { expenseGroupsApi } from '../../hooks/useExpenseGroups'
import { apiErrorMessage } from '../../hooks/usePeople'

/** Rename a group (any member can; everyone sees the new name). */
export function RenameGroupSheet({ groupId, name, onClose }: { groupId: string; name: string; onClose: () => void }) {
  const [value, setValue] = useState(name)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trimmed = value.trim()

  async function save() {
    if (!trimmed || trimmed === name) return onClose()
    setSaving(true)
    setError(null)
    try {
      await expenseGroupsApi.update(groupId, { name: trimmed })
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t rename. Try again.'))
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="Rename group" size="sm">
      <form
        className="rename-sheet"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <label>
          Name
          <input type="text" value={value} maxLength={80} data-autofocus onChange={(e) => setValue(e.target.value)} />
        </label>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="action-menu-confirm">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" loading={saving} disabled={!trimmed}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  )
}
