import type { Meta, StoryObj } from '@storybook/react-vite'
import { eachDayOfInterval, format, parseISO } from 'date-fns'
import type { NetWorth, NetWorthSeries } from 'shared-types'
import { HomeScreen } from './HomeScreen'
import { withApiData } from '../../stories/apiData'
import { getPresetRange } from '../../lib/dateRangePresets'
import { accountSummaries, peopleSummary, groupSummaries } from '../../stories/fixtures'

/**
 * Home: net worth across the top (its range picker in the card; the eye is
 * in the page header, as on every screen with balances), Accounts and People
 * side by side under it. Net worth always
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
// Daily points, like the API returns for six months: paydays twice a month, rent on the 1st, small spending between.
const series: NetWorthSeries = {
  granularity: 'daily',
  homeCurrencyCode: 'USD',
  points: eachDayOfInterval({ start: parseISO(range.from!), end: parseISO(range.to!) }).reduce<NetWorthSeries['points']>((points, day) => {
    const previous = points.at(-1)?.total ?? 29000
    const date = day.getDate()
    const change = (date === 1 ? -1800 : 0) + (date === 15 || date === 28 ? 2100 : 0) - 35 - (date % 7) * 9
    points.push({ bucketStart: format(day, 'yyyy-MM-dd'), bucketLabel: format(day, 'MMM d, yyyy'), total: Math.round((previous + change) * 100) / 100 })
    return points
  }, []),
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
