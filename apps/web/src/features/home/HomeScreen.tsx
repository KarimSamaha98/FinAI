import { Link } from 'react-router-dom'
import type { AccountType, NetWorthAccount } from 'shared-types'
import { DateRangePresetPicker } from '../../components/DateRangePresetPicker'
import { rangeFromParams, rangeToParams, type DateRangePreset } from '../../lib/dateRangePresets'
import { useUrlState } from '../../hooks/useUrlState'
import { useScrollRestoreWhenReady } from '../../hooks/useScrollRestoreWhenReady'
import { formatCurrency, maskedCurrency } from '../../lib/formatCurrency'
import { usePrivacy } from '../../context/PrivacyContext'
import { PrivateAmount } from '../../components/PrivateAmount'
import { PrivacyToggle } from '../../components/PrivacyToggle'
import { PeopleCard } from '../people/PeopleCard'
import { formatDate } from '../../lib/formatDate'
import { AccountMark } from '../accounts/AccountMark'
import { Card } from '../../components/Card'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Page } from '../../components/Page'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState } from '../../components/EmptyState'
import { Skeleton } from '../../components/Skeleton'
import { ChevronRightIcon, InfoIcon, TransactionIcon } from '../../components/icons'
import { isFxUnavailable } from '../../lib/apiClient'
import { useNetWorth } from '../../hooks/useNetWorth'
import { useNetWorthSeries } from '../../hooks/useNetWorthSeries'
import { NetWorthChart } from './NetWorthChart'

const HOME_DEFAULT_RANGE: DateRangePreset = '6m'

/** Account groups, in display order. Pure groupings, no subtotals. */
const HOME_BUCKETS: { type: AccountType; label: string }[] = [
  { type: 'checking', label: 'Checking' },
  { type: 'credit', label: 'Credit' },
  { type: 'investment', label: 'Investment' },
  { type: 'cash', label: 'Cash' },
  { type: 'other', label: 'Other' },
]

/**
 * Balances are stocks, not flows, so they stay in the label color; only a
 * negative balance (money owed) turns red. Teal/coral are kept for money
 * moving in and out, on the Transactions and Insights screens.
 */
function balanceClass(amount: number): string {
  return amount < 0 ? 'is-negative' : ''
}

function AccountRow({ account }: { account: NetWorthAccount }) {
  return (
    <Link to={`/accounts?selected=${account.id}`} className="home-account-row">
      <AccountMark type={account.type} />
      <span className="home-account-text">
        <span className="home-account-name">{account.name}</span>
        {account.institution && <span className="home-account-institution">{account.institution}</span>}
      </span>
      <PrivateAmount amount={account.balance} currencyCode={account.currencyCode} className={`mono home-account-balance ${balanceClass(account.balance)}`} />
      <span className="home-account-chevron">
        <ChevronRightIcon />
      </span>
    </Link>
  )
}

function HomeSkeleton() {
  return (
    <div className="home-grid" aria-hidden="true">
      <Card className="home-hero">
        <Skeleton width="9rem" height="0.8rem" />
        <Skeleton width="16rem" height="2.6rem" />
        <Skeleton shape="block" height={260} />
      </Card>
      <Card className="stack">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} height="2.25rem" shape="block" />
        ))}
      </Card>
    </div>
  )
}

/** "Includes CA$242 owed to you" (or "you owe"): the net balance with people the total counts. Amounts hide in privacy mode. */
function PeopleNote({ balance, included, currencyCode }: { balance: number; included: boolean; currencyCode: string }) {
  const { hidden } = usePrivacy()
  if (balance === 0) return null
  const amount = hidden ? maskedCurrency(currencyCode) : formatCurrency(Math.abs(balance), currencyCode)
  const part = balance > 0 ? `${amount} owed to you` : `${amount} you owe`
  return <span className="home-hero-people">{included ? `Includes ${part}` : `Not counting ${part}`}</span>
}

export function HomeScreen() {
  // The chart's range lives in the URL (?range= or ?from=&to=), so Back and reload keep it.
  const [params, updateParams] = useUrlState()
  const rangeSelection = rangeFromParams(params, HOME_DEFAULT_RANGE)
  const { netWorth, loading, error, refresh } = useNetWorth()
  const { series, loading: seriesLoading, error: seriesError, refresh: refreshSeries } = useNetWorthSeries(rangeSelection.range)
  useScrollRestoreWhenReady(!loading && !seriesLoading)

  // A failed exchange-rate fetch means the totals can't be computed: show a
  // retry screen instead of misleading partial numbers.
  if (isFxUnavailable(error) || isFxUnavailable(seriesError)) {
    return (
      <Page width="wide">
        <PageHeader title="Home" />
        <Card>
          <EmptyState
            tone="error"
            icon={<InfoIcon />}
            title="Fetching data failed"
            description="We couldn’t fetch exchange rates, so your balances and net worth can’t be shown right now."
            action={
              <Button
                variant="primary"
                onClick={() => {
                  refresh()
                  refreshSeries()
                }}
              >
                Try again
              </Button>
            }
          />
        </Card>
      </Page>
    )
  }

  const hasAccounts = !!netWorth && netWorth.accounts.length > 0

  return (
    <Page width="wide">
      <PageHeader title="Home" />
      {error && <Alert variant="error">{error}</Alert>}
      {loading && <HomeSkeleton />}

      {!loading && netWorth && hasAccounts && (
        <div className="home-grid">
          <Card className="home-hero">
            <div className="home-hero-head">
              <div className="home-hero-figure">
                <span className="home-hero-label">
                  Net worth
                  <PrivacyToggle />
                </span>
                <PrivateAmount amount={netWorth.total} currencyCode={netWorth.homeCurrencyCode} className={`mono home-hero-amount ${balanceClass(netWorth.total)}`} />
                <span className="home-hero-asof">as of {formatDate(netWorth.asOf)}</span>
                <PeopleNote balance={netWorth.peopleBalance} included={netWorth.peopleIncluded} currencyCode={netWorth.homeCurrencyCode} />
              </div>
              <DateRangePresetPicker value={rangeSelection} onChange={(next) => updateParams(rangeToParams(next, HOME_DEFAULT_RANGE))} />
            </div>
            {seriesError && <Alert variant="error">{seriesError}</Alert>}
            <div className="home-hero-chart" aria-busy={seriesLoading}>
              {seriesLoading && <Skeleton shape="block" height={260} />}
              {!seriesLoading && series && (
                <NetWorthChart points={series.points} granularity={series.granularity} currencyCode={series.homeCurrencyCode} />
              )}
            </div>
          </Card>

          <Card title="Accounts" flush className="home-accounts">
            {HOME_BUCKETS.map(({ type, label }) => {
              const bucketAccounts = netWorth.accounts.filter((a) => a.type === type)
              if (bucketAccounts.length === 0) return null
              return (
                <section key={type} className="home-bucket" aria-label={label}>
                  <h3 className="home-bucket-label">{label}</h3>
                  {bucketAccounts.map((account) => (
                    <AccountRow key={account.id} account={account} />
                  ))}
                </section>
              )
            })}
          </Card>

          <PeopleCard />
        </div>
      )}

      {!loading && netWorth && !hasAccounts && (
        <Card>
          <EmptyState
            icon={<TransactionIcon />}
            title="Add your first account"
            description="Add a bank account, card or wallet and Frugal AI will track its balance and your net worth here."
            action={
              <Link to="/accounts" className="btn btn-primary">
                Add an account
              </Link>
            }
          />
        </Card>
      )}
    </Page>
  )
}
