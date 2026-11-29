import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { SegmentedControl } from './SegmentedControl'

const meta = {
  title: 'Components/SegmentedControl',
  parameters: {
    docs: {
      description: {
        component:
          'A single choice among 2–4 equal options that switch a view in place (Expenses | Income, System | Light | Dark). A gray capsule track with a raised thumb. For choosing from a longer list, use SelectDropdown.',
      },
    },
  },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function Demo({ options, initial, wide }: { options: string[]; initial: string; wide?: boolean }) {
  const [value, setValue] = useState(initial)
  return (
    <SegmentedControl
      ariaLabel="Demo"
      value={value}
      onChange={setValue}
      options={options.map((o) => ({ value: o, label: o }))}
      className={wide ? 'insights-flow-tabs' : undefined}
    />
  )
}

export const TwoOptions: Story = { render: () => <Demo options={['Expenses', 'Income']} initial="Expenses" /> }
export const ThreeOptions: Story = { render: () => <Demo options={['System', 'Light', 'Dark']} initial="System" /> }
export const FullWidth: Story = { render: () => <Demo options={['Expenses', 'Income']} initial="Income" wide /> }
