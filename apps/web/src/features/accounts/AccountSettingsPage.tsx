import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAccounts } from '../../hooks/useAccounts'
import { useImportProfiles } from '../../hooks/useImportProfiles'
import { Card } from '../../components/Card'
import { Button } from '../../components/Button'
import { PageHeader } from '../../components/PageHeader'
import { Page } from '../../components/Page'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { LoadingState } from '../../components/Spinner'
import { Alert } from '../../components/Alert'
import { ACCOUNT_TYPE_OPTIONS } from '../../lib/accountTypes'
import { FieldSelect } from '../../components/FieldSelect'
import { FieldDatePicker } from '../../components/FieldDatePicker'
import { useCurrencies } from '../../hooks/useCurrencies'
import { AccountAppearanceEditor, MAX_ACCOUNT_IMAGE_BYTES } from './AccountAppearanceEditor'
import { UpdateBalanceModal } from './UpdateBalanceModal'

export function AccountSettingsPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { accounts, updateAccount, deleteAccount, uploadCardImage, removeCardImage } = useAccounts()
  const { profiles, deleteProfile } = useImportProfiles(id)
  const { options: currencyOptions } = useCurrencies()
  const account = accounts.find((a) => a.id === id)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Shown immediately; saved after a short pause so dragging the custom colour picker doesn't fire a request per step.
  const [showUpdateBalance, setShowUpdateBalance] = useState(false)
  const [pendingColor, setPendingColor] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<'archive' | 'delete' | null>(null)
  const colorSave = useRef<{ timer: ReturnType<typeof setTimeout>; save: () => void } | null>(null)
  // Leaving the page mid-pause saves right away rather than dropping the change.
  useEffect(() => () => {
    if (colorSave.current) {
      clearTimeout(colorSave.current.timer)
      colorSave.current.save()
    }
  }, [])

  if (!account) return <LoadingState label="Loading account…" />

  const profile = profiles[0] ?? null

  async function handleField<K extends 'name' | 'type' | 'institution' | 'currencyCode' | 'startingBalance' | 'balanceAsOf'>(
    field: K,
    value: string,
  ) {
    if (!account) return
    setSaving(true)
    setError(null)
    try {
      const parsed = field === 'startingBalance' ? Number(value) : value
      await updateAccount(account.id, { [field]: parsed } as never)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t save. Try again.')
    } finally {
      setSaving(false)
    }
  }

  function handleColorChange(color: string) {
    if (!account) return
    const accountId = account.id
    setPendingColor(color)
    if (colorSave.current) clearTimeout(colorSave.current.timer)
    const save = async () => {
      colorSave.current = null
      try {
        await updateAccount(accountId, { cardColor: color })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'We couldn’t save the colour. Try again.')
      } finally {
        setPendingColor(null)
      }
    }
    colorSave.current = { timer: setTimeout(save, 400), save }
  }

  async function handleCardPhoto(file: File) {
    if (!account) return
    setError(null)
    if (file.size > MAX_ACCOUNT_IMAGE_BYTES) {
      setError('Logo must be 5 MB or smaller')
      return
    }
    setSaving(true)
    try {
      await uploadCardImage(account.id, file)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t upload the logo. Try again.')
    } finally {
      setSaving(false)
    }
  }

  async function handleRemoveCardPhoto() {
    if (!account) return
    setSaving(true)
    setError(null)
    try {
      await removeCardImage(account.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t remove the logo. Try again.')
    } finally {
      setSaving(false)
    }
  }

  async function archive() {
    if (!account) return
    await updateAccount(account.id, { isArchived: true })
    navigate('/accounts')
  }

  async function remove() {
    if (!account) return
    try {
      await deleteAccount(account.id)
    } catch {
      // The API refuses while transactions or an import profile still point at it.
      throw new Error('This account still has transactions or an import profile, so it can’t be deleted. Archive it instead to hide it everywhere.')
    }
    navigate('/accounts')
  }

  return (
    <Page width="narrow">
      <PageHeader title={account.name} description="Account settings" backTo={`/accounts?selected=${account.id}`} />
      {error && <Alert variant="error">{error}</Alert>}

      <Card title="Details" className="form-stack">
        <label>
          Name
          <input type="text" defaultValue={account.name} disabled={saving} onBlur={(e) => handleField('name', e.target.value)} />
        </label>
        <label>
          Type
          <FieldSelect value={account.type} options={ACCOUNT_TYPE_OPTIONS} disabled={saving} onChange={(type) => handleField('type', type)} />
        </label>
        <label>
          Institution
          <input
            type="text"
            defaultValue={account.institution ?? ''}
            disabled={saving}
            onBlur={(e) => handleField('institution', e.target.value)}
          />
        </label>
        <label>
          Currency
          <FieldSelect
            value={account.currencyCode}
            options={currencyOptions}
            disabled={saving}
            onChange={(currencyCode) => handleField('currencyCode', currencyCode)}
          />
        </label>
        <div key={account.balanceUpdatedAt} className="field-row">
          <label>
            Starting balance
            <input
              type="number"
              step="0.01"
              defaultValue={account.startingBalance}
              disabled={saving}
              onBlur={(e) => handleField('startingBalance', e.target.value)}
            />
          </label>
          <label>
            as of
            <FieldDatePicker
              required
              value={account.balanceAsOf}
              disabled={saving}
              onChange={(balanceAsOf) => handleField('balanceAsOf', balanceAsOf)}
            />
          </label>
        </div>
        <div>
          <Button variant="secondary" onClick={() => setShowUpdateBalance(true)}>
            Update balance
          </Button>
        </div>
      </Card>

      {showUpdateBalance && (
        <UpdateBalanceModal
          open={showUpdateBalance}
          onClose={() => setShowUpdateBalance(false)}
          account={account}
          updateAccount={updateAccount}
        />
      )}

      <Card title="Appearance" description="The colour and logo that mark this account in lists and pickers.">
        <AccountAppearanceEditor
          name={account.name}
          type={account.type}
          color={pendingColor ?? account.cardColor}
          imageUrl={account.cardImageUrl}
          busy={saving}
          onColorChange={handleColorChange}
          onImageSelected={handleCardPhoto}
          onRemoveImage={handleRemoveCardPhoto}
        />
      </Card>

      <Card title="Import profile" description="How Frugal AI reads this bank’s CSV files.">
        {profile ? (
          <div className="cluster cluster--between">
            <span>{profile.name}</span>
            <Button variant="danger" onClick={() => deleteProfile(profile.id)}>
              Delete profile
            </Button>
          </div>
        ) : (
          <p className="muted">
            No import profile yet. One is set up the first time you import a CSV for this account from Add Transaction.
          </p>
        )}
      </Card>

      <Card title="Archive or delete">
        <div className="setting-rows">
          <div className="setting-row">
            <div className="setting-row-text">
              <span className="setting-row-title">Archive account</span>
              <span className="setting-row-description">Hide it from lists, pickers and totals. Its transactions stay in your history.</span>
            </div>
            <Button onClick={() => setConfirming('archive')}>Archive</Button>
          </div>
          <div className="setting-row">
            <div className="setting-row-text">
              <span className="setting-row-title">Delete account</span>
              <span className="setting-row-description">Permanently remove it. Only possible once it has no transactions or import profile.</span>
            </div>
            <Button variant="danger" onClick={() => setConfirming('delete')}>
              Delete
            </Button>
          </div>
        </div>
      </Card>

      <ConfirmDialog
        open={confirming === 'archive'}
        onClose={() => setConfirming(null)}
        title={`Archive ${account.name}?`}
        confirmLabel="Archive account"
        tone="primary"
        onConfirm={archive}
      >
        <p>It disappears from lists, pickers and totals. Its transactions stay in your history.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirming === 'delete'}
        onClose={() => setConfirming(null)}
        title={`Delete ${account.name}?`}
        confirmLabel="Delete account"
        onConfirm={remove}
        alternative={{ label: 'Archive instead', onSelect: archive }}
      >
        <p>This permanently removes the account. It can’t be undone.</p>
      </ConfirmDialog>
    </Page>
  )
}
