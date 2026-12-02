import { useState } from 'react'
import type { InsightMode } from 'shared-types'
import { useDropdown } from '../hooks/useDropdown'
import { formatPeriod, shiftPeriod } from '../lib/period'
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from './icons'
import { IconButton } from './IconButton'
import { SegmentedControl } from './SegmentedControl'

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const YEARS_PER_PAGE = 12

interface PeriodPickerProps {
  mode: InsightMode
  /** 'yyyy-MM' in monthly mode, 'yyyy' in yearly mode. */
  period: string
  onModeChange: (mode: InsightMode) => void
  onPeriodChange: (period: string) => void
  /** Latest selectable period, same format as `period` (usually the current month or year). */
  max?: string
}

/** The month/year grid inside the period menu, with its own paging. */
function PeriodGrid({ mode, period, max, onPick }: { mode: InsightMode; period: string; max?: string; onPick: (p: string) => void }) {
  const selectedYear = Number(period.slice(0, 4))
  // Monthly: the page is one year. Yearly: a page of 12 years ending at the selected one.
  const [pageStart, setPageStart] = useState(() => (mode === 'monthly' ? selectedYear : selectedYear - YEARS_PER_PAGE + 1))
  const step = mode === 'monthly' ? 1 : YEARS_PER_PAGE
  const maxYear = max ? Number(max.slice(0, 4)) : Infinity
  const pageEnd = mode === 'monthly' ? pageStart : pageStart + YEARS_PER_PAGE - 1

  const cells =
    mode === 'monthly'
      ? MONTH_NAMES.map((name, i) => ({ value: `${pageStart}-${String(i + 1).padStart(2, '0')}`, label: name }))
      : Array.from({ length: YEARS_PER_PAGE }, (_, i) => ({ value: String(pageStart + i), label: String(pageStart + i) }))

  return (
    <div className="period-grid">
      <div className="period-grid-head">
        <IconButton
          variant="plain"
          size="small"
          icon={<ChevronLeftIcon />}
          label={mode === 'monthly' ? 'Previous year' : 'Earlier years'}
          onClick={() => setPageStart((y) => y - step)}
        />
        <span className="period-grid-title">{mode === 'monthly' ? pageStart : `${pageStart} – ${pageEnd}`}</span>
        <IconButton
          variant="plain"
          size="small"
          icon={<ChevronRightIcon />}
          label={mode === 'monthly' ? 'Next year' : 'Later years'}
          onClick={() => setPageStart((y) => y + step)}
          disabled={pageEnd >= maxYear}
        />
      </div>
      <div className="period-grid-cells" role="listbox" aria-label={mode === 'monthly' ? 'Month' : 'Year'}>
        {cells.map((cell) => {
          const selected = cell.value === period
          return (
            <button
              key={cell.value}
              type="button"
              role="option"
              aria-selected={selected}
              className={`period-grid-cell${selected ? ' is-selected' : ''}`}
              disabled={max !== undefined && cell.value > max}
              onClick={() => onPick(cell.value)}
            >
              {cell.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Picks the reporting period: a Month | Year switch, then previous / pick /
 * next. Lives in a PageHeader's actions on report screens such as Insights.
 */
export function PeriodPicker({ mode, period, onModeChange, onPeriodChange, max }: PeriodPickerProps) {
  const { open, setOpen, close, alignEnd, rootRef, triggerRef, panelRef } = useDropdown()
  const unit = mode === 'monthly' ? 'month' : 'year'
  const next = shiftPeriod(mode, period, 1)

  return (
    <div className="period-picker">
      <SegmentedControl
        value={mode}
        options={[
          { value: 'monthly', label: 'Month' },
          { value: 'yearly', label: 'Year' },
        ]}
        onChange={onModeChange}
        ariaLabel="Report by month or year"
      />
      <div className="period-picker-nav">
        <IconButton
          variant="plain"
          size="small"
          icon={<ChevronLeftIcon />}
          label={`Previous ${unit}`}
          onClick={() => onPeriodChange(shiftPeriod(mode, period, -1))}
        />
        <div className="dropdown" ref={rootRef}>
          <button
            ref={triggerRef}
            type="button"
            className="dropdown-trigger period-picker-trigger"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-label={`Period: ${formatPeriod(mode, period)}`}
            onClick={() => setOpen((o) => !o)}
          >
            {formatPeriod(mode, period)}
            <span className="dropdown-trigger-chevron" aria-hidden="true">
              <ChevronDownIcon />
            </span>
          </button>
          {open && (
            <div ref={panelRef} className={`dropdown-panel period-picker-panel${alignEnd ? ' is-align-end' : ''}`}>
              <PeriodGrid
                mode={mode}
                period={period}
                max={max}
                onPick={(p) => {
                  onPeriodChange(p)
                  close()
                }}
              />
            </div>
          )}
        </div>
        <IconButton
          variant="plain"
          size="small"
          icon={<ChevronRightIcon />}
          label={`Next ${unit}`}
          onClick={() => onPeriodChange(next)}
          disabled={max !== undefined && next > max}
        />
      </div>
    </div>
  )
}
