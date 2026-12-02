import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { InsightMode } from 'shared-types'
import { PeriodPicker } from './PeriodPicker'
import { Page } from './Page'
import { PageHeader } from './PageHeader'

const meta = {
  title: 'Components/PeriodPicker',
  parameters: {
    docs: {
      description: {
        component:
          'Picks the period a report covers: a **Month | Year** switch, then previous / pick / next. The trigger opens a month (or year) grid with its own paging. Pass `max` to stop at the current period; later cells and the next arrow disable. Put it in the `PageHeader` actions of a report screen.',
      },
    },
  },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function Demo({ initialMode = 'monthly', initialPeriod = '2026-11', max }: { initialMode?: InsightMode; initialPeriod?: string; max?: { monthly: string; yearly: string } }) {
  const [mode, setMode] = useState<InsightMode>(initialMode)
  const [period, setPeriod] = useState(initialPeriod)
  return (
    <PeriodPicker
      mode={mode}
      period={period}
      max={max?.[mode]}
      onModeChange={(m) => {
        setMode(m)
        setPeriod(m === 'monthly' ? '2026-11' : '2026')
      }}
      onPeriodChange={setPeriod}
    />
  )
}

export const Monthly: Story = { render: () => <Demo /> }
export const Yearly: Story = { render: () => <Demo initialMode="yearly" initialPeriod="2025" /> }
export const AtTheLatestPeriod: Story = {
  render: () => <Demo initialPeriod="2026-12" max={{ monthly: '2026-12', yearly: '2026' }} />,
}
export const InAPageHeader: Story = {
  render: () => (
    <Page width="wide">
      <PageHeader title="Insights" description="Where your money came from and where it went." actions={<Demo />} />
    </Page>
  ),
}
