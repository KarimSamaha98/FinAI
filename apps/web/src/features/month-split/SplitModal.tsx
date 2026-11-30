import { useState } from 'react'
import type { MonthSplit, Transaction } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { FieldSelect } from '../../components/FieldSelect'
import { formatCurrency } from '../../lib/formatCurrency'

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

interface SplitModalProps {
  open: boolean
  onClose: () => void
  transaction: Transaction
  existingSplit: MonthSplit | null
  onCreate?: (transactionId: string, startMonth: string, numMonths: number) => Promise<void>
  onUpdate: (id: string, startMonth: string, numMonths: number) => Promise<void>
}

function monthYearFromDate(date: string): { month: number; year: number } {
  const [year, month] = date.split('-').map(Number)
  return { month, year }
}

function toStartMonthString(month: number, year: number): string {
  return `${year}-${String(month).padStart(2, '0')}-01`
}

function addMonths(month: number, year: number, offset: number): { month: number; year: number } {
  const total = year * 12 + (month - 1) + offset
  return { year: Math.floor(total / 12), month: (total % 12) + 1 }
}

function monthCount(startMonth: number, startYear: number, endMonth: number, endYear: number): number {
  return endYear * 12 + (endMonth - 1) - (startYear * 12 + (startMonth - 1)) + 1
}

export function SplitModal({ open, onClose, transaction, existingSplit, onCreate, onUpdate }: SplitModalProps) {
  const transactionYear = monthYearFromDate(transaction.date).year
  const initialStart = existingSplit ? monthYearFromDate(existingSplit.startMonth) : { month: 1, year: transactionYear }
  const initialEnd = existingSplit
    ? addMonths(initialStart.month, initialStart.year, existingSplit.numMonths - 1)
    : { month: 12, year: transactionYear }

  const [startMonth, setStartMonth] = useState(initialStart.month)
  const [startYear, setStartYear] = useState(initialStart.year)
  const [endMonth, setEndMonth] = useState(initialEnd.month)
  const [endYear, setEndYear] = useState(initialEnd.year)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const years = Array.from({ length: 11 }, (_, i) => transactionYear - 5 + i)
  const monthOptions = MONTH_NAMES.map((name, i) => ({ value: String(i + 1), label: name }))
  const yearOptions = years.map((y) => ({ value: String(y), label: String(y) }))
  const count = monthCount(startMonth, startYear, endMonth, endYear)

  async function handleSubmit() {
    setError(null)
    if (count < 2 || count > 60) {
      setError(`Range must cover 2–60 months (currently ${count}).`)
      return
    }
    setSubmitting(true)
    try {
      const startMonthStr = toStartMonthString(startMonth, startYear)
      if (existingSplit) {
        await onUpdate(existingSplit.id, startMonthStr, count)
      } else if (onCreate) {
        await onCreate(transaction.id, startMonthStr, count)
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t save this split. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const valid = count >= 2 && count <= 60

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={existingSplit ? 'Edit split' : 'Split across months'}
      description={`Spread ${transaction.description || 'this transaction'} (${formatCurrency(transaction.amount, transaction.currencyCode)}) evenly over several months in Insights, e.g. an annual bill. The transaction itself isn’t changed.`}
    >
      <div className="field-group">
        <span className="field-label">From</span>
        <div className="field-row">
          <FieldSelect aria-label="Start month" value={String(startMonth)} options={monthOptions} searchable={false} onChange={(v) => setStartMonth(Number(v))} />
          <FieldSelect aria-label="Start year" value={String(startYear)} options={yearOptions} searchable={false} onChange={(v) => setStartYear(Number(v))} />
        </div>
      </div>
      <div className="field-group">
        <span className="field-label">To</span>
        <div className="field-row">
          <FieldSelect aria-label="End month" value={String(endMonth)} options={monthOptions} searchable={false} onChange={(v) => setEndMonth(Number(v))} />
          <FieldSelect aria-label="End year" value={String(endYear)} options={yearOptions} searchable={false} onChange={(v) => setEndYear(Number(v))} />
        </div>
      </div>

      <div className={`split-summary${valid ? '' : ' is-invalid'}`} aria-live="polite">
        {valid ? (
          <>
            <span className="mono split-summary-amount">{formatCurrency(transaction.amount / count, transaction.currencyCode)}</span>
            <span>a month, for {count} months</span>
          </>
        ) : (
          <span>Choose a range of 2 to 60 months{count > 0 ? ` (this is ${count})` : ''}.</span>
        )}
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <div className="sheet-actions">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" onClick={handleSubmit} loading={submitting} disabled={!valid}>
          {existingSplit ? 'Save split' : 'Split transaction'}
        </Button>
      </div>
    </Modal>
  )
}
