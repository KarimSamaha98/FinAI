import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { TabPanel, Tabs } from './Tabs'
import { Card } from './Card'

/**
 * Switches an area of a screen between separate views, each its own panel
 * (a group's Expenses / Balances / Totals). To change how the same data is
 * shown (Expenses | Income), use SegmentedControl instead.
 */
const meta = {
  title: 'Components/Tabs',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function Demo() {
  const [tab, setTab] = useState<'expenses' | 'balances' | 'totals'>('expenses')
  return (
    <div className="stack" style={{ maxWidth: 520 }}>
      <Tabs
        idBase="demo"
        ariaLabel="Group"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'expenses', label: 'Expenses' },
          { value: 'balances', label: 'Balances' },
          { value: 'totals', label: 'Totals' },
        ]}
      />
      <TabPanel idBase="demo" value={tab}>
        <Card>The {tab} panel.</Card>
      </TabPanel>
    </div>
  )
}

export const Default: Story = { render: () => <Demo /> }
