import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { SearchInput } from './SearchInput'

const meta = {
  title: 'Components/SearchInput',
  parameters: { docs: { description: { component: 'Capsule search field for filtering a list; grows to fill a filter bar. Shows a clear button once it has a value.' } } },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function Demo({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial)
  return (
    <div className="filter-bar" style={{ maxWidth: 480 }}>
      <SearchInput value={value} onChange={setValue} aria-label="Search transactions" />
    </div>
  )
}

export const Empty: Story = { render: () => <Demo initial="" /> }
export const WithValue: Story = { render: () => <Demo initial="coffee" /> }
