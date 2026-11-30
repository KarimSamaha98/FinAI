import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { FieldSelect } from './FieldSelect'
import { FieldDatePicker } from './FieldDatePicker'
import { SuggestInput } from './SuggestInput'
import { Button } from './Button'
import { Card } from './Card'
import { CategoryIcon } from './categoryIcons'
import { categories } from '../stories/fixtures'

/**
 * Form fields share one look: a filled field (tertiary fill), no border, 44px
 * tall, the tint focus ring. No native <select> or date input: FieldSelect,
 * FieldDatePicker and SuggestInput open our own panels so they match in every
 * browser and theme. Labels wrap their field (`<label>Name <input/></label>`).
 */
const meta = {
  title: 'Components/Form fields',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function Form() {
  const [category, setCategory] = useState('')
  const [date, setDate] = useState('2026-11-28')
  const [payee, setPayee] = useState('')
  return (
    <Card title="New transaction" style={{ maxWidth: 480 }}>
      <form className="form-stack" onSubmit={(e) => e.preventDefault()}>
        <label>
          Description
          <SuggestInput value={payee} onChange={setPayee} suggestions={['Whole Foods', 'Blue Bottle', 'Amazon', 'Uber']} placeholder="e.g. Whole Foods" />
        </label>
        <div className="field-row">
          <label>
            Amount
            <input type="number" step="0.01" placeholder="0.00" />
          </label>
          <label>
            Date
            <FieldDatePicker value={date} onChange={setDate} required />
          </label>
        </div>
        <label>
          Category
          <FieldSelect
            value={category}
            onChange={setCategory}
            placeholder="Uncategorized"
            options={categories.map((c) => ({ value: c.id, label: c.name, icon: <CategoryIcon name={c.icon} /> }))}
          />
        </label>
        <label>
          Notes
          <textarea placeholder="Optional" />
        </label>
        <label style={{ flexDirection: 'row', alignItems: 'center', gap: '0.5rem' }}>
          <input type="checkbox" defaultChecked /> Checkbox (round selection mark)
        </label>
        <div className="sheet-actions">
          <Button>Cancel</Button>
          <Button variant="primary" type="submit">
            Save
          </Button>
        </div>
      </form>
    </Card>
  )
}

export const AllFields: Story = { render: () => <Form /> }

function Select({ disabled }: { disabled?: boolean }) {
  const [value, setValue] = useState('USD')
  return (
    <label style={{ maxWidth: 320 }}>
      Currency
      <FieldSelect
        value={value}
        onChange={setValue}
        disabled={disabled}
        options={[
          { value: 'USD', label: 'USD — US Dollar' },
          { value: 'EUR', label: 'EUR — Euro' },
          { value: 'GBP', label: 'GBP — British Pound' },
          { value: 'CAD', label: 'CAD — Canadian Dollar' },
        ]}
      />
    </label>
  )
}

export const SelectField: Story = { render: () => <Select /> }
export const DisabledSelect: Story = { render: () => <Select disabled /> }

function DateField() {
  const [value, setValue] = useState('')
  return (
    <label style={{ maxWidth: 320 }}>
      Balance as of
      <FieldDatePicker value={value} onChange={setValue} />
    </label>
  )
}

export const DateFieldEmpty: Story = { render: () => <DateField /> }

export const TextInputs: Story = {
  render: () => (
    <div className="form-stack" style={{ maxWidth: 320 }}>
      <label>
        Name
        <input type="text" defaultValue="Everyday Checking" />
      </label>
      <label>
        Institution
        <input type="text" placeholder="e.g. Chase" />
      </label>
      <label>
        Disabled
        <input type="text" defaultValue="Locked" disabled />
      </label>
    </div>
  ),
}
