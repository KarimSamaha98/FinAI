import { useRef, type KeyboardEvent, type ReactNode } from 'react'

export interface TabItem<T extends string> {
  value: T
  label: string
}

interface TabsProps<T extends string> {
  value: T
  tabs: TabItem<T>[]
  onChange: (value: T) => void
  /** Names the tab list for screen readers. */
  ariaLabel: string
  /** Prefix for the tab and panel ids (unique on the page). */
  idBase: string
  className?: string
}

/**
 * Switches one area of a screen between views (a group's Expenses /
 * Balances / Totals). Unlike SegmentedControl, which changes how the same
 * data is shown, each tab is its own panel: wrap it in <TabPanel>.
 * Arrow keys, Home and End move between tabs.
 */
export function Tabs<T extends string>({ value, tabs, onChange, ariaLabel, idBase, className }: TabsProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = tabs.length - 1
    const next =
      event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
      : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : null
    if (next === null) return
    event.preventDefault()
    onChange(tabs[next].value)
    refs.current[next]?.focus()
  }
  return (
    <div role="tablist" aria-label={ariaLabel} className={['tabs', className].filter(Boolean).join(' ')}>
      {tabs.map((tab, index) => {
        const selected = tab.value === value
        return (
          <button
            key={tab.value}
            ref={(el) => {
              refs.current[index] = el
            }}
            type="button"
            role="tab"
            id={`${idBase}-tab-${tab.value}`}
            aria-selected={selected}
            aria-controls={`${idBase}-panel-${tab.value}`}
            tabIndex={selected ? 0 : -1}
            className={`tab${selected ? ' is-selected' : ''}`}
            onClick={() => onChange(tab.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

interface TabPanelProps {
  idBase: string
  value: string
  children: ReactNode
  className?: string
}

/** The selected tab's content. */
export function TabPanel({ idBase, value, children, className }: TabPanelProps) {
  return (
    <div role="tabpanel" id={`${idBase}-panel-${value}`} aria-labelledby={`${idBase}-tab-${value}`} className={['tab-panel', className].filter(Boolean).join(' ')}>
      {children}
    </div>
  )
}
