import { useEffect, useMemo, useState } from 'react'
import type { AccountSummary, AccountType, CreateAccountInput } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { ACCOUNT_TYPE_OPTIONS } from '../../lib/accountTypes'
import { FieldSelect } from '../../components/FieldSelect'
import { FieldDatePicker } from '../../components/FieldDatePicker'
import { useCurrencies } from '../../hooks/useCurrencies'
import { AccountAppearanceEditor, MAX_ACCOUNT_IMAGE_BYTES } from './AccountAppearanceEditor'

interface AccountFormProps {
  open: boolean
  onClose: () => void
  createAccount: (input: CreateAccountInput) => Promise<AccountSummary>
  uploadCardImage: (accountId: string, file: File) => Promise<void>
  /** Pre-selected card colour — the next one in the palette. */
  defaultCardColor: string
  onCreated: (accountId: string) => void
}

export function AccountForm({ open, onClose, createAccount, uploadCardImage, defaultCardColor, onCreated }: AccountFormProps) {
  const { options: currencyOptions } = useCurrencies()
  const [name, setName] = useState('')
  const [type, setType] = useState<AccountType>('checking')
  const [institution, setInstitution] = useState('')
  const [currencyCode, setCurrencyCode] = useState('USD')
  const [startingBalance, setStartingBalance] = useState('0')
  const [balanceAsOf, setBalanceAsOf] = useState(new Date().toISOString().slice(0, 10))
  const [cardColor, setCardColor] = useState(defaultCardColor)
  const [cardPhoto, setCardPhoto] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cardPhotoUrl = useMemo(() => (cardPhoto ? URL.createObjectURL(cardPhoto) : null), [cardPhoto])
  useEffect(() => () => {
    if (cardPhotoUrl) URL.revokeObjectURL(cardPhotoUrl)
  }, [cardPhotoUrl])

  function handlePhotoSelected(file: File) {
    if (file.size > MAX_ACCOUNT_IMAGE_BYTES) {
      setError('Logo must be 5 MB or smaller')
      return
    }
    setError(null)
    setCardPhoto(file)
  }

  async function handleSubmit() {
    setError(null)
    const balance = Number(startingBalance)
    if (!name.trim()) {
      setError('Enter an account name')
      return
    }
    if (!Number.isFinite(balance)) {
      setError('Enter a valid starting balance')
      return
    }
    setSubmitting(true)
    try {
      const input: CreateAccountInput = { name, type, institution: institution || null, currencyCode, startingBalance: balance, balanceAsOf, cardColor }
      const account = await createAccount(input)
      if (cardPhoto) {
        try {
          await uploadCardImage(account.id, cardPhoto)
        } catch {
          // The account exists either way — the photo can be added again from its settings.
        }
      }
      onCreated(account.id)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t create account. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="New account">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <label>
          Name
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. CIBC Costco" />
        </label>
        <div className="field-row">
          <label>
            Type
            <FieldSelect<AccountType> value={type} options={ACCOUNT_TYPE_OPTIONS} onChange={setType} />
          </label>
          <label>
            Currency
            <FieldSelect value={currencyCode} options={currencyOptions} onChange={setCurrencyCode} />
          </label>
        </div>
        <label>
          Institution (optional)
          <input type="text" value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="e.g. CIBC" />
        </label>
        <div className="field-row">
          <label>
            Current balance
            <input type="number" step="0.01" value={startingBalance} onChange={(e) => setStartingBalance(e.target.value)} />
          </label>
          <label>
            Balance date
            <FieldDatePicker required value={balanceAsOf} onChange={setBalanceAsOf} />
          </label>
        </div>
        <AccountAppearanceEditor
          name={name}
          type={type}
          color={cardColor}
          imageUrl={cardPhotoUrl}
          busy={submitting}
          onColorChange={setCardColor}
          onImageSelected={handlePhotoSelected}
          onRemoveImage={() => setCardPhoto(null)}
        />

        {error && <Alert variant="error">{error}</Alert>}
        <div className="sheet-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} loading={submitting}>
            Create
          </Button>
        </div>
      </div>
    </Modal>
  )
}
