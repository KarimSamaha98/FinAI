import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { SelectDropdown } from './SelectDropdown'
import { MultiSelectDropdown } from './MultiSelectDropdown'
import { DatePickerDropdown } from './DatePickerDropdown'
import { SortControl } from './SortControl'
import { SearchInput } from './SearchInput'
import { CategoryIcon } from './categoryIcons'
import { categories } from '../stories/fixtures'
import type { SortDirection, SortField } from '../lib/transactionSort'

/**
 * Filter-bar controls: compact outlined buttons reading "Label  Choice" (label
 * muted), opening a solid popover. Use these above lists; inside forms use the
 * Field* controls.
 */
const meta = {
  title: 'Components/Filter controls',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function Select() {
  const [view, setView] = useState<'real' | 'nominal'>('real')
  return (
    <SelectDropdown
      label="View"
      value={view}
      onChange={setView}
      options={[
        { value: 'real', label: 'Real' },
        { value: 'nominal', label: 'Nominal' },
      ]}
    />
  )
}

function Multi() {
  const [ids, setIds] = useState<string[]>([])
  return (
    <MultiSelectDropdown
      label="Category"
      selectedIds={ids}
      onChange={setIds}
      options={categories.map((c) => ({ id: c.id, label: c.name, icon: <CategoryIcon name={c.icon} /> }))}
    />
  )
}

function DateFilter() {
  const [value, setValue] = useState<string | undefined>('2026-11-01')
  return <DatePickerDropdown label="From" value={value} onChange={setValue} />
}

function SortDemo() {
  const [field, setField] = useState<SortField>('date')
  const [direction, setDirection] = useState<SortDirection>('desc')
  return <SortControl field={field} direction={direction} onFieldChange={setField} onDirectionChange={setDirection} />
}

export const SingleSelect: Story = { render: () => <Select /> }
export const MultiSelect: Story = { render: () => <Multi /> }
export const DatePicker: Story = { render: () => <DateFilter /> }
export const Sort: Story = { render: () => <SortDemo /> }

function Bar() {
  const [search, setSearch] = useState('')
  return (
    <div className="filter-bar">
      <DateFilter />
      <Multi />
      <Select />
      <SortDemo />
      <SearchInput value={search} onChange={setSearch} aria-label="Search transactions" />
    </div>
  )
}

/** The Transactions filter bar, assembled. */
export const FilterBar: Story = { render: () => <Bar /> }
