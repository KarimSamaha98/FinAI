import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { type CommitImportRunResult, type CreateImportProfileInput, type ParseWithProfileResult } from 'shared-types'
import { apiClient } from '../../lib/apiClient'
import { invalidateApi } from '../../lib/queryClient'
import { useCategories } from '../../hooks/useCategories'
import { useImportProfiles } from '../../hooks/useImportProfiles'
import { useAccounts } from '../../hooks/useAccounts'
import { ProfileWizard } from './ProfileWizard'
import { UploadDropzone } from './UploadDropzone'
import { ChooseAccountStep } from './ChooseAccountStep'
import { AccountForm } from '../accounts/AccountForm'
import { CategorizationDeck, type CategorizedRow } from './CategorizationDeck'
import { ImportReview } from './ImportReview'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { PageHeader } from '../../components/PageHeader'
import { Page } from '../../components/Page'
import { LoadingState } from '../../components/Spinner'
import { Stepper } from '../../components/Stepper'

/** rowIndex → category suggested from an earlier transaction with the same name. */
function suggestedChoices(parseResult: ParseWithProfileResult): Record<number, string | null> {
  return Object.fromEntries(parseResult.rows.map((row) => [row.rowIndex, row.suggestedCategoryId]))
}

/**
 * How the page was opened:
 * - from the Add transactions dialog, which has already uploaded the file;
 * - from an account's "Add CSV profile" button, which names the account to
 *   set up, so the file is uploaded here and the account question is skipped.
 */
export type ImportLocationState =
  | {
      uploadedFileId: string
      fileName: string
      /** Pre-selects the account question (e.g. the one card selected on the Transaction page). */
      accountId?: string | null
    }
  | { setupAccountId: string }

interface UploadedFile {
  uploadedFileId: string
  fileName: string
}

type Step =
  | { name: 'upload' }
  | ({ name: 'choose-account' } & UploadedFile)
  | ({ name: 'build-profile'; accountId: string } & UploadedFile)
  | { name: 'categorize'; accountId: string; parseResult: ParseWithProfileResult }
  | { name: 'review'; accountId: string; parseResult: ParseWithProfileResult; choices: Record<number, string | null> }

const STEP_LABELS = ['Upload', 'Account', 'Columns', 'Categorize', 'Review']
const STEP_INDEX: Record<Step['name'], number> = {
  upload: 0,
  'choose-account': 1,
  'build-profile': 2,
  categorize: 3,
  review: 4,
}

/**
 * Reached from the Add transactions dialog (which uploads the file first), or
 * directly at /import with an upload step. Then: "which account is this for?",
 * profile setup if that account has none, and the categorization deck.
 */
export function ImportWizardPage() {
  const handoff = (useLocation().state as ImportLocationState | null) ?? null
  const uploadedHandoff = handoff && 'uploadedFileId' in handoff ? handoff : null
  const setupAccountId = handoff && 'setupAccountId' in handoff ? handoff.setupAccountId : null
  const navigate = useNavigate()
  const { activeCategories } = useCategories()
  const { profiles, loading: profilesLoading, createProfile } = useImportProfiles()
  const { accounts, createAccount } = useAccounts()
  const [showAccountForm, setShowAccountForm] = useState(false)
  const [step, setStep] = useState<Step>(() =>
    uploadedHandoff ? { name: 'choose-account', uploadedFileId: uploadedHandoff.uploadedFileId, fileName: uploadedHandoff.fileName } : { name: 'upload' },
  )
  const [chosenAccountId, setChosenAccountId] = useState<string | null>(uploadedHandoff?.accountId ?? setupAccountId)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [skippedNote, setSkippedNote] = useState<string | null>(null)
  const [committing, setCommitting] = useState(false)
  const [commitWarning, setCommitWarning] = useState<string | null>(null)
  const [commitAccountId, setCommitAccountId] = useState<string | null>(null)

  const profileFor = (accountId: string) => profiles.find((p) => p.accountId === accountId) ?? null
  const accountOf = (accountId: string) => accounts.find((a) => a.id === accountId) ?? null

  async function parseWithProfile(accountId: string, uploadedFileId: string, importProfileId: string) {
    setError(null)
    try {
      const parseResult = await apiClient.post<ParseWithProfileResult>('/import-runs/parse', { uploadedFileId, importProfileId })
      setSkippedNote(parseResult.skippedDuplicateCount > 0 ? `Skipped ${parseResult.skippedDuplicateCount} rows that are already in your transactions.` : null)
      // Rows whose name matches an earlier categorized transaction arrive with
      // that category; the deck only asks about the rest, then everything is reviewed.
      if (parseResult.rows.length > 0 && parseResult.rows.every((row) => row.suggestedCategoryId)) {
        setStep({ name: 'review', accountId, parseResult, choices: suggestedChoices(parseResult) })
      } else {
        setStep({ name: 'categorize', accountId, parseResult })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t read this file. Try again.')
    }
  }

  /** Reads the file with the account's profile, or asks to set one up. */
  async function continueWithAccount(accountId: string, file: UploadedFile) {
    const profile = profileFor(accountId)
    if (profile) await parseWithProfile(accountId, file.uploadedFileId, profile.id)
    // First import into this account: match the file's columns (the Columns step explains why).
    else setStep({ name: 'build-profile', accountId, uploadedFileId: file.uploadedFileId, fileName: file.fileName })
  }

  async function handleFileSelected(file: File) {
    setError(null)
    setUploading(true)
    try {
      const uploaded = await apiClient.upload<{ id: string }>('/import-runs/upload', file)
      const uploadedFile = { uploadedFileId: uploaded.id, fileName: file.name }
      if (setupAccountId) await continueWithAccount(setupAccountId, uploadedFile)
      else setStep({ name: 'choose-account', ...uploadedFile })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t upload file. Try again.')
    } finally {
      setUploading(false)
    }
  }

  async function handleCreateProfile(accountId: string, uploadedFileId: string, input: CreateImportProfileInput) {
    const profile = await createProfile(input)
    await parseWithProfile(accountId, uploadedFileId, profile.id)
  }

  function handleCategorizationDone(accountId: string, parseResult: ParseWithProfileResult, categorized: CategorizedRow[]) {
    const choices = suggestedChoices(parseResult)
    for (const { rowIndex, categoryId } of categorized) choices[rowIndex] = categoryId
    setStep({ name: 'review', accountId, parseResult, choices })
    window.scrollTo({ top: 0 })
  }

  async function handleCommit(accountId: string, parseResult: ParseWithProfileResult, choices: Record<number, string | null>) {
    setError(null)
    setCommitting(true)
    try {
      const rows = parseResult.rows.map((row) => ({ rowIndex: row.rowIndex, categoryId: choices[row.rowIndex] ?? null }))
      const result = await apiClient.post<CommitImportRunResult>('/import-runs/commit', { importRunId: parseResult.importRunId, rows })
      // New transactions move balances, net worth, Insights and the ledger:
      // refresh every cached read so the account page shows them straight away.
      await invalidateApi()
      if (result.warnings.length > 0) {
        const total = result.warnings.reduce((sum, warning) => sum + warning.rowCount, 0)
        const detail = result.warnings.map((warning) => `${warning.rowCount} in ${warning.currencyCode}`).join(', ')
        setCommitWarning(
          `Imported ${result.importedCount} transactions, but ${total} couldn't be converted (no exchange rate: ${detail}). ` +
            'Their exchange rate and converted value are empty — they fill in automatically the next time you log in.',
        )
        setCommitAccountId(accountId)
        return
      }
      navigate(`/accounts?selected=${accountId}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t import the transactions. Try again.')
    } finally {
      setCommitting(false)
    }
  }

  // Back leaves the import for the Transaction page, keeping the card that was selected there.
  const returnAccountId = setupAccountId ?? uploadedHandoff?.accountId ?? null
  const autoCount = step.name === 'categorize' ? step.parseResult.rows.filter((row) => row.suggestedCategoryId).length : 0

  function stepDescription(): string {
    switch (step.name) {
      case 'upload':
        return setupAccountId
          ? `Upload any CSV export from ${accountOf(setupAccountId)?.name ?? 'this account'}’s bank. You’ll match its columns once; future imports reuse it.`
          : 'Upload a CSV or Excel export from your bank.'
      case 'choose-account':
        return `Which account are the transactions in ${step.fileName} from?`
      case 'build-profile':
        return `First import into ${accountOf(step.accountId)?.name ?? 'this account'}: match ${step.fileName}’s columns once, and future imports from this bank are automatic.`
      case 'categorize':
        return 'Pick a category for each new transaction, or skip and do it later.'
      case 'review':
        return 'Check the categories, then import.'
    }
  }

  return (
    <Page className="import-page" width={step.name === 'build-profile' || step.name === 'review' ? 'default' : 'narrow'}>
      <PageHeader
        title={setupAccountId ? `Set up imports for ${accountOf(setupAccountId)?.name ?? 'this account'}` : 'Import transactions'}
        description={stepDescription()}
        backTo={returnAccountId ? `/accounts?selected=${returnAccountId}` : '/accounts'}
        backAlways
      />
      <Stepper steps={STEP_LABELS} current={STEP_INDEX[step.name]} aria-label="Import progress" />
      {error && <Alert variant="error">{error}</Alert>}
      {commitWarning && (
        <Alert variant="error">
          <p>{commitWarning}</p>
          <Button onClick={() => commitAccountId && navigate(`/accounts?selected=${commitAccountId}`)}>Continue</Button>
        </Alert>
      )}

      {step.name === 'upload' && profilesLoading && <LoadingState />}

      {step.name === 'upload' && !profilesLoading && (
        <UploadDropzone uploading={uploading} onFile={handleFileSelected} />
      )}

      {step.name === 'choose-account' && (
        <ChooseAccountStep
          fileName={step.fileName}
          accounts={accounts}
          accountIdsWithProfile={new Set(profiles.map((p) => p.accountId).filter((id): id is string => !!id))}
          selectedId={chosenAccountId}
          onSelect={setChosenAccountId}
          onAddAccount={() => setShowAccountForm(true)}
          onContinue={(accountId) => continueWithAccount(accountId, step)}
        />
      )}

      {step.name === 'choose-account' && showAccountForm && (
        <AccountForm
          open={showAccountForm}
          onClose={() => setShowAccountForm(false)}
          createAccount={createAccount}
          // A brand-new account has no CSV profile, so go straight to setting one up with this file.
          onCreated={(accountId) => {
            setChosenAccountId(accountId)
            setStep({ name: 'build-profile', accountId, uploadedFileId: step.uploadedFileId, fileName: step.fileName })
          }}
        />
      )}

      {step.name === 'build-profile' && (
        <ProfileWizard
          accountId={step.accountId}
          account={accountOf(step.accountId)}
          accountCurrency={accountOf(step.accountId)?.currencyCode ?? 'USD'}
          defaultName={`${accountOf(step.accountId)?.name ?? 'Bank'} CSV`}
          uploadedFileId={step.uploadedFileId}
          onCreated={(input) => handleCreateProfile(step.accountId, step.uploadedFileId, input)}
          onCancel={() =>
            setupAccountId ? setStep({ name: 'upload' }) : setStep({ name: 'choose-account', uploadedFileId: step.uploadedFileId, fileName: step.fileName })
          }
        />
      )}

      {step.name === 'categorize' && (
        <div className="stack">
          {skippedNote && <p className="wizard-hint">{skippedNote}</p>}
          {autoCount > 0 && (
            <p className="wizard-hint">
              {autoCount === 1 ? '1 transaction was' : `${autoCount} transactions were`} categorized automatically from earlier ones with the same name.
              You’ll see every row before importing.
            </p>
          )}
          <CategorizationDeck
            rows={step.parseResult.rows.filter((row) => !row.suggestedCategoryId)}
            categories={activeCategories}
            onDone={(categorized) => handleCategorizationDone(step.accountId, step.parseResult, categorized)}
          />
        </div>
      )}

      {step.name === 'review' && (
        <>
          <ImportReview
            rows={step.parseResult.rows}
            skippedDuplicates={step.parseResult.skippedDuplicateCount}
            categories={activeCategories}
            choices={step.choices}
            onChange={(rowIndex, categoryId) => setStep({ ...step, choices: { ...step.choices, [rowIndex]: categoryId } })}
            onConfirm={() => handleCommit(step.accountId, step.parseResult, step.choices)}
            committing={committing}
          />
        </>
      )}
    </Page>
  )
}
