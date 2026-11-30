import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { AccountSummary, Category, CreateTransactionInput } from 'shared-types'
import { apiClient } from '../../lib/apiClient'
import { Modal } from '../../components/Modal'
import { Alert } from '../../components/Alert'
import { SegmentedControl } from '../../components/SegmentedControl'
import { UploadDropzone } from '../import/UploadDropzone'
import type { ImportLocationState } from '../import/ImportWizardPage'
import { TransactionForm } from './TransactionForm'

interface AddTransactionDialogProps {
  open: boolean
  onClose: () => void
  categories: Category[]
  accounts: AccountSummary[]
  /** The one account selected on the Transaction page, if any — fixes the manual form and pre-selects the import's account question. */
  fixedAccountId: string | null
  onCreate: (input: CreateTransactionInput) => Promise<void>
}

/**
 * Two ways to add transactions, as tabs: enter one by hand (default) or import
 * a bank export. Choosing a file uploads it here, then hands over to the
 * import page.
 */
export function AddTransactionDialog({ open, onClose, categories, accounts, fixedAccountId, onCreate }: AddTransactionDialogProps) {
  const navigate = useNavigate()
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<'manual' | 'import'>('manual')

  async function handleFile(file: File) {
    setError(null)
    setUploading(true)
    try {
      const uploaded = await apiClient.upload<{ id: string }>('/import-runs/upload', file)
      const state: ImportLocationState = { uploadedFileId: uploaded.id, fileName: file.name, accountId: fixedAccountId }
      onClose()
      navigate('/import', { state })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t upload file. Try again.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Add transactions">
      <SegmentedControl<'manual' | 'import'>
        className="sheet-tabs"
        ariaLabel="How to add"
        value={mode}
        options={[
          { value: 'manual', label: 'Enter manually' },
          { value: 'import', label: 'Import a file' },
        ]}
        onChange={setMode}
      />

      {mode === 'manual' ? (
        <TransactionForm categories={categories} accounts={accounts} fixedAccountId={fixedAccountId} onSubmit={onCreate} onCancel={onClose} />
      ) : (
        <>
          <p className="muted">Upload a CSV or Excel export from your bank. Next you’ll pick the account, and the first time, match its columns.</p>
          <UploadDropzone compact uploading={uploading} onFile={handleFile} />
          {error && <Alert variant="error">{error}</Alert>}
        </>
      )}
    </Modal>
  )
}
