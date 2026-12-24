import type { Meta, StoryObj } from '@storybook/react-vite'
import type { NetWorth, NetWorthSeries } from 'shared-types'
import { HomeScreen } from './HomeScreen'
import { withApiData } from '../../stories/apiData'
import { getPresetRange } from '../../lib/dateRangePresets'
import { accountSummaries, peopleSummary, groupSummaries } from '../../stories/fixtures'

/**
 * Home: net worth across the top (the eye and the range picker are its
 * toolbar), Accounts and People side by side under it. Net worth always
 * counts what people owe you and what you owe them.
 */
const meta = {
  title: 'Patterns/Home',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const netWorth: NetWorth = {
  asOf: '2026-11-30',
  homeCurrencyCode: 'USD',
  total: 33198.57,
  accounts: accountSummaries.map((a) => ({ id: a.id, name: a.name, institution: a.institution, type: a.type, currencyCode: a.currencyCode, balance: a.balance })),
}

const range = getPresetRange('6m')
const months = ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']
const series: NetWorthSeries = {
  granularity: 'monthly',
  homeCurrencyCode: 'USD',
  points: months.map((m, i) => ({ bucketStart: `2026-${String(i + 6).padStart(2, '0')}-01`, bucketLabel: m, total: 29000 + i * 800 + (i % 2) * 400 })),
}

export const Default: Story = {
  decorators: [
    withApiData({
      '/accounts/net-worth': netWorth,
      [`/accounts/net-worth-series?${new URLSearchParams({ from: range.from!, to: range.to! })}`]: series,
      '/people': peopleSummary,
      '/expense-groups': groupSummaries,
    }),
  ],
  render: () => <HomeScreen />,
}
