import type { Meta, StoryObj } from '@storybook/react-vite'
import { EmptyState } from './EmptyState'
import { LoadingState, Spinner } from './Spinner'
import { Skeleton, SkeletonList } from './Skeleton'
import { Button } from './Button'
import { Card } from './Card'
import { InfoIcon, SearchIcon, TransactionIcon } from './icons'

/**
 * Every region that loads data has three states: loading, empty, error.
 * Prefer a Skeleton shaped like the content (no layout jump when it arrives);
 * use LoadingState when the shape is unknown. EmptyState always says why it's
 * empty and offers the next step.
 */
const meta = {
  title: 'Components/Feedback',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

export const Loading: Story = {
  render: () => (
    <div className="sb-stack">
      <div className="sb-row">
        <Spinner />
        <Spinner size={28} />
      </div>
      <Card>
        <LoadingState label="Loading categories…" />
      </Card>
    </div>
  ),
}

export const Skeletons: Story = {
  render: () => (
    <div className="sb-stack" style={{ maxWidth: 640 }}>
      <Card className="stack">
        <Skeleton width="9rem" height="0.8rem" />
        <Skeleton width="16rem" height="2.6rem" />
        <Skeleton shape="block" height={160} />
      </Card>
      <SkeletonList rows={4} />
    </div>
  ),
}

export const Empty: Story = {
  render: () => (
    <Card style={{ maxWidth: 640 }}>
      <EmptyState
        icon={<TransactionIcon />}
        title="No transactions in this range"
        description="Try a longer date range, or add a transaction or import a bank export."
        action={<Button variant="tinted">Add transaction</Button>}
      />
    </Card>
  ),
}

export const NoMatches: Story = {
  render: () => (
    <Card style={{ maxWidth: 640 }}>
      <EmptyState icon={<SearchIcon />} title="No matches" description="No transactions match your search or filters." />
    </Card>
  ),
}

export const Error: Story = {
  render: () => (
    <Card style={{ maxWidth: 640 }}>
      <EmptyState
        tone="error"
        icon={<InfoIcon />}
        title="Fetching data failed"
        description="We couldn’t fetch exchange rates, so your balances and net worth can’t be shown right now."
        action={<Button variant="primary">Try again</Button>}
      />
    </Card>
  ),
}
