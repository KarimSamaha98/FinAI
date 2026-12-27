import { useEffect, useMemo, useRef, useState } from 'react'
import { detectDataStart, looksLikeTransaction, splitProfileRows, type Account, type AmountMapping, type ColumnRef, type CreateImportProfileInput, type CurrencyMapping, type DisplayRow, type PreviewRawRowsResult, type SignConvention } from 'shared-types'
import { apiClient } from '../../lib/apiClient'
import { useCurrencies } from '../../hooks/useCurrencies'
import { FieldSelect } from '../../components/FieldSelect'
import { SuggestInput } from '../../components/SuggestInput'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Card } from '../../components/Card'
import { SegmentedControl } from '../../components/SegmentedControl'
import { Skeleton } from '../../components/Skeleton'
import { CheckIcon } from '../../components/icons'
import { DATE_FORMAT_PRESETS, detectDateFormat, previewParsedDate } from './date-format-presets'
import { TransactionRow } from '../accounts/TransactionRow'

/** Lines read from the file: enough for a bank's preamble, the column names and the preview rows. */
const SAMPLE_ROW_COUNT = 40
/** Data rows in the mapping table (it scrolls; about five show at once). */
const TABLE_ROW_COUNT = 10
/** Lines offered when choosing where the transactions start. */
const START_PICKER_LINES = 15
const CUSTOM_DATE_FORMAT = 'custom'
/** Profiles read comma-separated files. */
const DELIMITER = ','

type SignMode = SignConvention | 'directional'

/** What a column can hold. Each field maps to at most one column. */
type Field = 'date' | 'description' | 'amount' | 'out' | 'in' | 'currency' | 'direction'
type Mapping = Record<Field, number | null>

const EMPTY_MAPPING: Mapping = { date: null, description: null, amount: null, out: null, in: null, currency: null, direction: null }

const FIELD_LABELS: Record<Field, string> = {
  date: 'Date',
  description: 'Description',
  amount: 'Amount',
  out: 'Money out',
  in: 'Money in',
  currency: 'Currency',
  direction: 'In / out',
}

interface ProfileWizardProps {
  accountId: string
  /** The account being set up: its mark shows on the preview rows. */
  account: Account | null
  accountCurrency: string
  defaultName: string
  uploadedFileId: string
  onCreated: (input: CreateImportProfileInput) => Promise<void>
  onCancel: () => void
}

/** Same rules as the backend's parseAmountCell, for the live sign preview. */
function parseAmount(raw: string | undefined): number | null {
  const stripped = (raw ?? '').replace(/[^0-9.-]/g, '')
  if (!stripped) return null
  const value = Number(stripped)
  return Number.isFinite(value) ? value : null
}

const isNumeric = (raw: string | undefined) => !!raw?.trim() && /^[-+(]?[$€£]?\s?-?[\d,]*\.?\d+\)?$/.test(raw.trim())
const isDate = (raw: string | undefined) => !!raw?.trim() && !!detectDateFormat(raw)

/** Guess which of a direction column's values means money in vs out (e.g. Wise's IN/OUT). */
function guessDirectionValues(values: string[]): { inValue: string; outValue: string } | null {
  if (values.length !== 2) return null
  const isIn = (v: string) => /\b(in|credit|cr|deposit|incoming)\b/i.test(v)
  const isOut = (v: string) => /\b(out|debit|dr|withdrawal|outgoing)\b/i.test(v)
  const [a, b] = values
  if (isIn(a) || isOut(b)) return { inValue: a, outValue: b }
  if (isIn(b) || isOut(a)) return { inValue: b, outValue: a }
  return null
}

/**
 * First-pass guesses from the transaction rows (where they start is
 * detectDataStart's job), so a typical bank export maps itself: the date
 * column, one signed amount or a pair of mutually-exclusive out/in columns,
 * and the wordiest text column as the description. Everything stays editable.
 */
function guessMapping(data: string[][]): { mapping: Mapping; signMode: SignMode | null } {
  const columnCount = Math.max(0, ...data.map((row) => row.length))
  const share = (col: number, test: (raw: string | undefined) => boolean) => {
    const filled = data.filter((row) => row[col]?.trim())
    return filled.length === 0 ? 0 : filled.filter((row) => test(row[col])).length / filled.length
  }

  const mapping: Mapping = { ...EMPTY_MAPPING }
  const columns = Array.from({ length: columnCount }, (_, i) => i)
  mapping.date = columns.find((col) => share(col, isDate) >= 0.8) ?? null

  const numeric = columns.filter((col) => col !== mapping.date && share(col, isNumeric) >= 0.8)
  let signMode: SignMode | null = null
  if (numeric.length >= 2) {
    const [a, b] = numeric
    const exclusive = data.every((row) => !(row[a]?.trim() && row[b]?.trim()))
    if (exclusive) {
      mapping.out = a
      mapping.in = b
    } else mapping.amount = a
  } else if (numeric.length === 1) mapping.amount = numeric[0]
  if (mapping.amount !== null) {
    const col = mapping.amount
    if (data.some((row) => (parseAmount(row[col]) ?? 0) < 0)) signMode = 'positive_is_income'
  }

  const used = new Set(Object.values(mapping).filter((v): v is number => v !== null))
  const textColumns = columns.filter((col) => !used.has(col) && share(col, isNumeric) < 0.5)
  const avgLength = (col: number) => data.reduce((sum, row) => sum + (row[col]?.trim().length ?? 0), 0) / Math.max(1, data.length)
  mapping.description = textColumns.sort((x, y) => avgLength(y) - avgLength(x))[0] ?? null

  return { mapping, signMode }
}

/**
 * Teaches Frugal AI how to read one bank's CSV, on a single screen: the file's
 * first rows with a "what's in this column?" picker over each column (pre-filled
 * by guesses), the few settings that can't be seen in the data (sign
 * convention, date format, currency), and a live preview of the resulting
 * transactions with a checklist of anything still missing.
 */
export function ProfileWizard({ accountId, account, accountCurrency, defaultName, uploadedFileId, onCreated, onCancel }: ProfileWizardProps) {
  const { options: currencyOptions } = useCurrencies()
  const [rawRows, setRawRows] = useState<string[][] | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)

  const [hasHeader, setHasHeader] = useState(false)
  /** Preamble lines before the column names (or the first transaction). */
  const [skipRows, setSkipRows] = useState(0)
  const [editingStart, setEditingStart] = useState(false)
  const [mapping, setMapping] = useState<Mapping>(EMPTY_MAPPING)
  const [currencyMode, setCurrencyMode] = useState<'fixed' | 'column'>('fixed')
  const [fixedCurrency, setFixedCurrency] = useState(accountCurrency || 'USD')
  const [dateFormat, setDateFormat] = useState('yyyy-MM-dd')
  const [dateFormatChoice, setDateFormatChoice] = useState('yyyy-MM-dd')
  const [signMode, setSignMode] = useState<SignMode | null>(null)
  const [inValue, setInValue] = useState('')
  const [outValue, setOutValue] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const guessed = useRef(false)

  useEffect(() => {
    let cancelled = false
    apiClient
      .post<PreviewRawRowsResult>('/import-profiles/preview-raw-rows', { uploadedFileId, delimiter: DELIMITER, hasHeader: false, rowLimit: SAMPLE_ROW_COUNT })
      .then((result) => {
        if (cancelled) return
        setRawRows(result.sampleRows)
        setPreviewError(null)
      })
      .catch((err) => {
        if (!cancelled) setPreviewError(err instanceof Error ? err.message : 'We couldn’t read this file.')
      })
    return () => {
      cancelled = true
    }
  }, [uploadedFileId])

  /** Sets where the transactions start and re-guesses the columns from the rows below it. */
  function applyStart(rows: string[][], nextSkip: number, nextHasHeader: boolean) {
    setSkipRows(nextSkip)
    setHasHeader(nextHasHeader)
    const guess = guessMapping(splitProfileRows(rows, nextSkip, nextHasHeader).dataRows)
    setMapping(guess.mapping)
    setSignMode(guess.signMode)
  }

  // Suggest where the transactions start, and guess the columns, once the sample arrives.
  useEffect(() => {
    if (!rawRows || guessed.current) return
    guessed.current = true
    const start = detectDataStart(rawRows)
    applyStart(rawRows, start.skipRows, start.hasHeader)
  }, [rawRows])

  const { headerRow, dataRows } = useMemo(() => splitProfileRows(rawRows ?? [], skipRows, hasHeader), [rawRows, skipRows, hasHeader])
  /** Zero-based line of the first transaction. */
  const firstTransactionLine = skipRows + (hasHeader ? 1 : 0)
  const columnCount = Math.max(0, ...[...(headerRow ? [headerRow] : []), ...dataRows.slice(0, SAMPLE_ROW_COUNT)].map((row) => row.length))
  const columnName = (index: number) => headerRow?.[index]?.trim() || `Column ${index + 1}`

  const amountMode: 'single' | 'dual' | null = mapping.out !== null || mapping.in !== null ? 'dual' : mapping.amount !== null ? 'single' : null

  /** Puts `field` on `column` (clearing whatever else was there); null clears the column. */
  function assign(column: number, field: Field | null) {
    setMapping((current) => {
      const next = { ...current }
      for (const key of Object.keys(next) as Field[]) if (next[key] === column) next[key] = null
      if (field) {
        next[field] = column
        // A single amount and an out/in pair are alternatives.
        if (field === 'amount') next.out = next.in = null
        if (field === 'out' || field === 'in') next.amount = null
      }
      return next
    })
  }
  const fieldOf = (column: number) => (Object.keys(mapping) as Field[]).find((key) => mapping[key] === column) ?? null

  const columnFieldOptions = (): { value: string; label: string }[] => {
    const fields: Field[] = ['date', 'description', 'amount', 'out', 'in']
    if (currencyMode === 'column') fields.push('currency')
    if (signMode === 'directional') fields.push('direction')
    return [{ value: '', label: 'Don’t import' }, ...fields.map((field) => ({ value: field, label: FIELD_LABELS[field] }))]
  }

  // ── Date format: detect whenever the date column changes ──
  const dateSample = mapping.date !== null ? dataRows.find((row) => row[mapping.date!]?.trim())?.[mapping.date] : undefined
  useEffect(() => {
    if (!dateSample) return
    const detected = detectDateFormat(dateSample)
    if (detected) {
      setDateFormat(detected)
      setDateFormatChoice(detected)
    }
  }, [dateSample])
  const parsedDateSample = dateSample ? previewParsedDate(dateSample, dateFormat) : null

  // ── Direction values: suggest IN/OUT from the column's actual values ──
  const directionValues = useMemo(
    () => (mapping.direction === null ? [] : [...new Set(dataRows.map((row) => row[mapping.direction!]?.trim()).filter((v): v is string => !!v))]),
    [dataRows, mapping.direction],
  )
  useEffect(() => {
    const guess = guessDirectionValues(directionValues)
    setInValue(guess?.inValue ?? '')
    setOutValue(guess?.outValue ?? '')
  }, [directionValues])

  // ── Signed amounts for the preview ──
  function signedAmount(row: string[]): number | null {
    if (amountMode === 'single' && mapping.amount !== null && signMode) {
      const value = parseAmount(row[mapping.amount])
      if (value === null) return null
      if (signMode === 'positive_is_expense') return -value
      if (signMode === 'positive_is_income') return value
      if (mapping.direction === null) return null
      const direction = row[mapping.direction]?.trim()
      if (direction === inValue) return Math.abs(value)
      if (direction === outValue) return -Math.abs(value)
      return null
    }
    if (amountMode === 'dual' && mapping.out !== null && mapping.in !== null) {
      const expense = parseAmount(row[mapping.out])
      const income = parseAmount(row[mapping.in])
      if (expense !== null && expense !== 0) return -Math.abs(expense)
      if (income !== null) return Math.abs(income)
      return null
    }
    return null
  }
  const previewCurrency = (row: string[]) =>
    currencyMode === 'column' && mapping.currency !== null ? row[mapping.currency]?.trim().toUpperCase() || fixedCurrency : fixedCurrency

  // ── What's still missing ──
  const checks: { label: string; ok: boolean }[] = [
    { label: 'Date column', ok: mapping.date !== null && !!parsedDateSample },
    { label: 'Description column', ok: mapping.description !== null },
    {
      label: amountMode === 'dual' ? 'Money out and money in columns' : 'Amount column',
      ok: amountMode === 'single' || (amountMode === 'dual' && mapping.out !== null && mapping.in !== null),
    },
  ]
  if (amountMode === 'single')
    checks.push({
      label: 'How spending is shown',
      ok: !!signMode && (signMode !== 'directional' || (mapping.direction !== null && !!inValue.trim() && !!outValue.trim() && inValue.trim() !== outValue.trim())),
    })
  if (currencyMode === 'column') checks.push({ label: 'Currency column', ok: mapping.currency !== null })
  const ready = checks.every((check) => check.ok)

  const previewTransactions: DisplayRow[] = []
  let skippedPreviewRows = 0
  if (ready) {
    for (const row of dataRows.slice(0, 4)) {
      const amount = signedAmount(row)
      const date = mapping.date !== null && row[mapping.date] ? previewParsedDate(row[mapping.date], dateFormat) : null
      if (amount === null || !date) {
        skippedPreviewRows += 1
        continue
      }
      previewTransactions.push({
        kind: 'plain',
        date,
        amount,
        currencyCode: previewCurrency(row),
        description: (mapping.description !== null && row[mapping.description]?.trim()) || '',
        categoryId: null,
        accountIds: [accountId],
        anchorAccountId: accountId,
        sourceTransactionIds: [],
        reconciliationGroupId: null,
        monthSplitId: null,
        convertedValue: null,
        rateSource: 'auto',
        flagged: false,
        people: null,
        transfer: null,
        group: null,
        fullAmount: null,
      })
    }
  }

  function toRef(index: number): ColumnRef {
    if (!hasHeader) return { type: 'index', value: index }
    const header = headerRow?.[index]?.trim()
    if (!header) throw new Error(`${columnName(index)} has no name in the header row, so it can’t be matched in future files. Turn off “First row has column names” or pick another column.`)
    return { type: 'name', value: header }
  }

  async function handleSave() {
    setError(null)
    try {
      if (!ready || mapping.date === null || mapping.description === null) throw new Error('Finish the items in the checklist first.')
      let amount: AmountMapping
      if (amountMode === 'dual' && mapping.out !== null && mapping.in !== null) {
        amount = { mode: 'dual', expenseColumn: toRef(mapping.out), incomeColumn: toRef(mapping.in) }
      } else if (mapping.amount !== null && signMode === 'directional' && mapping.direction !== null) {
        amount = { mode: 'directional', amountColumn: toRef(mapping.amount), directionColumn: toRef(mapping.direction), inValue: inValue.trim(), outValue: outValue.trim() }
      } else if (mapping.amount !== null && signMode && signMode !== 'directional') {
        amount = { mode: 'single', column: toRef(mapping.amount), signConvention: signMode }
      } else {
        throw new Error('Choose the amount column and how spending is shown.')
      }
      const currency: CurrencyMapping =
        currencyMode === 'column' && mapping.currency !== null ? { mode: 'column', column: toRef(mapping.currency) } : { mode: 'fixed', code: fixedCurrency }

      setSubmitting(true)
      await onCreated({
        accountId,
        // One profile per account, so a generated name is enough to tell them apart.
        name: defaultName,
        hasHeader,
        skipRows,
        delimiter: DELIMITER,
        dateFormat,
        columnMapping: { date: toRef(mapping.date), description: toRef(mapping.description), amount, currency },
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t save this profile. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (previewError) {
    return (
      <div className="stack">
        <Alert variant="error">{previewError}</Alert>
        <div className="wizard-nav">
          <Button onClick={onCancel}>Back</Button>
        </div>
      </div>
    )
  }

  if (!rawRows) {
    return (
      <Card aria-busy="true">
        <div className="stack">
          <Skeleton width="12rem" />
          <Skeleton shape="block" height={180} />
        </div>
      </Card>
    )
  }

  return (
    <div className="mapper">
      <Card
        title={editingStart ? 'Where do the transactions start?' : 'Match the columns'}
        description={
          editingStart
            ? 'Click the line with your first transaction. Lines above it are skipped.'
            : 'Tell us what each column holds. We’ve filled in our best guesses; change any that are wrong.'
        }
        flush
      >
        <DataStartPicker
          rows={rawRows}
          firstTransactionLine={firstTransactionLine}
          hasHeader={hasHeader}
          editing={editingStart}
          onEdit={() => setEditingStart(true)}
          onCancel={() => setEditingStart(false)}
          onPick={(line) => {
            // The line above holds column names unless it's itself a transaction; the summary's checkbox can override.
            const withHeader = line > 0 && !looksLikeTransaction(rawRows[line - 1])
            applyStart(rawRows, withHeader ? line - 1 : line, withHeader)
            setEditingStart(false)
          }}
          onHeaderChange={(withHeader) => applyStart(rawRows, withHeader ? firstTransactionLine - 1 : firstTransactionLine, withHeader)}
        />
        {!editingStart && (
        <div className="mapper-table-scroll">
          <table className="mapper-table">
            <thead>
              <tr>
                {Array.from({ length: columnCount }, (_, column) => {
                  const field = fieldOf(column)
                  return (
                    <th key={column} scope="col" className={field ? 'is-mapped' : undefined}>
                      <FieldSelect
                        value={field ?? ''}
                        placeholder="Don’t import"
                        searchable={false}
                        aria-label={`What ${columnName(column)} holds`}
                        options={columnFieldOptions()}
                        onChange={(value) => assign(column, (value || null) as Field | null)}
                      />
                      <span className="mapper-column-name">{columnName(column)}</span>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {dataRows.slice(0, TABLE_ROW_COUNT).map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {Array.from({ length: columnCount }, (_, column) => (
                    <td key={column} className={fieldOf(column) ? 'is-mapped' : undefined}>
                      {row[column] ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </Card>

      {/* Columns, details and preview wait until the start is chosen. */}
      {!editingStart && (
      <div className="mapper-grid">
        <Card title="Details" description="Things the columns alone can’t tell us.">
          <div className="form-stack">
            {amountMode === 'single' && (
              <div className="field-group">
                <span className="field-label">How is spending shown in the amount column?</span>
                <SegmentedControl<SignMode>
                  className="mapper-segmented"
                  ariaLabel="How spending is shown"
                  value={signMode ?? ('' as SignMode)}
                  options={[
                    { value: 'positive_is_income', label: 'As negative' },
                    { value: 'positive_is_expense', label: 'As positive' },
                    { value: 'directional', label: 'Another column' },
                  ]}
                  onChange={(mode) => {
                    setSignMode(mode)
                    if (mode !== 'directional' && mapping.direction !== null) assign(mapping.direction, null)
                  }}
                />
                {signMode === 'directional' && (
                  <p className="field-hint">
                    {mapping.direction === null ? 'Pick the column that says in or out (set it to “In / out” above).' : 'Which values mean money in and money out?'}
                  </p>
                )}
              </div>
            )}
            {amountMode === 'single' && signMode === 'directional' && mapping.direction !== null && (
              <div className="field-row">
                <label>
                  Money in value
                  <SuggestInput value={inValue} onChange={setInValue} suggestions={directionValues} placeholder="e.g. IN" />
                </label>
                <label>
                  Money out value
                  <SuggestInput value={outValue} onChange={setOutValue} suggestions={directionValues} placeholder="e.g. OUT" />
                </label>
              </div>
            )}

            <div className="field-row">
              <label>
                Date format
                <FieldSelect
                  value={dateFormatChoice}
                  options={[...DATE_FORMAT_PRESETS.map((preset) => ({ value: preset.value, label: preset.label })), { value: CUSTOM_DATE_FORMAT, label: 'Custom…' }]}
                  onChange={(choice) => {
                    setDateFormatChoice(choice)
                    if (choice !== CUSTOM_DATE_FORMAT) setDateFormat(choice)
                  }}
                />
              </label>
              {dateFormatChoice === CUSTOM_DATE_FORMAT && (
                <label>
                  Custom format
                  <input type="text" value={dateFormat} onChange={(e) => setDateFormat(e.target.value)} placeholder="e.g. yyyy-MM-dd" />
                </label>
              )}
            </div>
            {dateSample && (
              <p className={`field-hint${parsedDateSample ? '' : ' is-error'}`}>
                {parsedDateSample ? `“${dateSample}” reads as ${formatIsoForDisplay(parsedDateSample)}.` : `“${dateSample}” doesn’t match this format.`}
              </p>
            )}

            <div className="field-group">
              <span className="field-label">Currency</span>
              <SegmentedControl<'fixed' | 'column'>
                className="mapper-segmented"
                ariaLabel="Currency"
                value={currencyMode}
                options={[
                  { value: 'fixed', label: 'One for the whole file' },
                  { value: 'column', label: 'From a column' },
                ]}
                onChange={(mode) => {
                  setCurrencyMode(mode)
                  if (mode === 'fixed' && mapping.currency !== null) assign(mapping.currency, null)
                }}
              />
            </div>
            {currencyMode === 'fixed' ? (
              <FieldSelect value={fixedCurrency} options={currencyOptions} onChange={setFixedCurrency} aria-label="File currency" />
            ) : (
              <p className="field-hint">Set the column with each row’s currency code to “Currency” above (for example Wise or Revolut exports).</p>
            )}
          </div>
        </Card>

        <Card title="Preview" description="The first transactions, as they’ll be imported.">
          {ready ? (
            <>
              <ul className="txn-list" aria-label="Preview of the first transactions">
                {previewTransactions.map((row, index) => (
                  <TransactionRow key={index} row={row} categories={[]} accounts={account ? [account] : []} />
                ))}
              </ul>
              {skippedPreviewRows > 0 && (
                <p className="field-hint">
                  {skippedPreviewRows} of the first rows {skippedPreviewRows === 1 ? 'has' : 'have'} no amount or date and will be skipped.
                </p>
              )}
            </>
          ) : (
            <ul className="checklist">
              {checks.map((check) => (
                <li key={check.label} className={check.ok ? 'is-done' : undefined}>
                  <span className="checklist-mark" aria-hidden="true">
                    {check.ok && <CheckIcon />}
                  </span>
                  {check.label}
                  <span className="visually-hidden">{check.ok ? ' (done)' : ' (to do)'}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      )}

      {error && <Alert variant="error">{error}</Alert>}

      <div className="wizard-nav">
        <Button variant="secondary" onClick={onCancel}>
          Back
        </Button>
        <Button variant="primary" onClick={handleSave} loading={submitting} disabled={!ready || editingStart}>
          Save and continue
        </Button>
      </div>
    </div>
  )
}

interface DataStartPickerProps {
  rows: string[][]
  firstTransactionLine: number
  hasHeader: boolean
  editing: boolean
  onEdit: () => void
  onCancel: () => void
  /** A line was chosen as the first transaction. */
  onPick: (firstTransactionLine: number) => void
  onHeaderChange: (hasHeader: boolean) => void
}

/**
 * Where the transactions start. Normally a sentence with Edit (and a checkbox
 * for whether the line above holds column names). Editing shows the top of
 * the file in the same table as the column view; clicking a line picks it as
 * the first transaction and returns to the columns.
 */
function DataStartPicker({ rows, firstTransactionLine, hasHeader, editing, onEdit, onCancel, onPick, onHeaderChange }: DataStartPickerProps) {
  const lineNumber = firstTransactionLine + 1
  const summary =
    firstTransactionLine === 0
      ? 'Transactions start on line 1, with no column names.'
      : hasHeader && firstTransactionLine === 1
        ? 'Column names on line 1; transactions start on line 2.'
        : hasHeader
          ? `Skipping ${firstTransactionLine - 1} ${firstTransactionLine - 1 === 1 ? 'line' : 'lines'} at the top. Column names on line ${firstTransactionLine}; transactions start on line ${lineNumber}.`
          : `Skipping ${firstTransactionLine} ${firstTransactionLine === 1 ? 'line' : 'lines'} at the top; transactions start on line ${lineNumber}, with no column names.`

  if (!editing) {
    return (
      <div className="mapper-options data-start">
        <div className="data-start-summary">
          <span>{summary}</span>
          <Button size="sm" variant="ghost" onClick={onEdit}>
            Edit
          </Button>
        </div>
        {firstTransactionLine > 0 && (
          <label className="checkbox-field">
            <input type="checkbox" checked={hasHeader} onChange={(e) => onHeaderChange(e.target.checked)} />
            Line {firstTransactionLine} has the column names
          </label>
        )}
      </div>
    )
  }

  const lines = rows.slice(0, START_PICKER_LINES)
  const width = Math.max(0, ...lines.map((row) => row.length))
  return (
    <>
      <div className="mapper-options data-start">
        <div className="data-start-summary">
          <span>{summary}</span>
          <Button size="sm" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
      <div className="mapper-table-scroll data-start-scroll">
        <table className="mapper-table data-start-table">
          <thead>
            <tr>
              <th scope="col" className="data-start-number">Line</th>
              {Array.from({ length: width }, (_, column) => (
                <th key={column} scope="col">
                  <span className="mapper-column-name">Column {column + 1}</span>
                </th>
              ))}
              <th scope="col" className="data-start-status">
                <span className="visually-hidden">Role</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((row, line) => {
              const role = line === firstTransactionLine ? 'first' : hasHeader && line === firstTransactionLine - 1 ? 'header' : line < firstTransactionLine ? 'skipped' : 'data'
              return (
                <tr key={line} className={`data-start-row is-${role}`} onClick={() => onPick(line)}>
                  <td className="data-start-number">
                    <button type="button" className="data-start-pick" aria-label={`Use line ${line + 1} as the first transaction`} onClick={(e) => { e.stopPropagation(); onPick(line) }}>
                      {line + 1}
                    </button>
                  </td>
                  {Array.from({ length: width }, (_, column) => (
                    <td key={column}>{row[column] ?? ''}</td>
                  ))}
                  <td className="data-start-status">
                    {role === 'first' && <span className="data-start-tag">First transaction</span>}
                    {role === 'header' && <span className="data-start-tag is-muted">Column names</span>}
                    {role === 'skipped' && <span className="data-start-tag is-muted">Skipped</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

function formatIsoForDisplay(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
}
