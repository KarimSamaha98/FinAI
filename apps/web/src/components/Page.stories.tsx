import type { Meta, StoryObj } from '@storybook/react-vite'
import { Page } from './Page'
import { PageHeader } from './PageHeader'
import { Card } from './Card'
import { Button } from './Button'

/**
 * Every routed screen: Page (one of three widths, sections stacked at
 * --space-4) with a PageHeader first. The back button always leads.
 */
const meta = {
  title: 'Components/Page & PageHeader',
  component: PageHeader,
  parameters: { layout: 'fullscreen' },
  args: { title: 'Transactions' },
} satisfies Meta<typeof PageHeader>

export default meta
type Story = StoryObj<typeof meta>

export const WithActions: Story = {
  render: (args) => (
    <Page>
      <PageHeader
        {...args}
        actions={
          <>
            <Button>Add account</Button>
            <Button variant="primary">Add transaction</Button>
          </>
        }
      />
      <Card title="Section" description="Sections stack at one rhythm." />
      <Card title="Another section" />
    </Page>
  ),
}

export const SubPage: Story = {
  args: { title: 'Everyday Checking', description: 'Account settings', backTo: '/accounts' },
  render: (args) => (
    <Page width="narrow">
      <PageHeader {...args} />
      <Card title="Details" />
    </Page>
  ),
}

export const Widths: Story = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {(['narrow', 'default', 'wide'] as const).map((w) => (
        <Page key={w} width={w} style={{ paddingBottom: 0 }}>
          <Card title={`width="${w}"`} description={`max-width: var(--page-${w})`} />
        </Page>
      ))}
    </div>
  ),
}
