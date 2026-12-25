import type { Meta, StoryObj } from '@storybook/react-vite'
import { Page, PageColumn } from './Page'
import { PageHeader } from './PageHeader'
import { Card } from './Card'
import { Button } from './Button'
import { withApiData } from '../stories/apiData'

/**
 * Every routed screen: Page (one of three widths, sections stacked at
 * --space-4) with a PageHeader first. The back button always leads; on a
 * screen with balances the Hide/Show eye (`privacyToggle`) is the first action.
 */
const meta = {
  title: 'Components/Page & PageHeader',
  component: PageHeader,
  parameters: { layout: 'fullscreen' },
  // The eye reads the privacy setting.
  decorators: [withApiData({})],
  args: { title: 'Transactions', description: 'Your accounts, their balances and every transaction in them.', privacyToggle: true },
} satisfies Meta<typeof PageHeader>

export default meta
type Story = StoryObj<typeof meta>

export const WithActions: Story = {
  render: (args) => (
    <Page width="wide">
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

/** Settings, Notifications: the header lines up with every other tab; the cards keep a readable width. */
export const NarrowContent: Story = {
  args: { title: 'Settings', description: 'Your profile, how Frugal looks and your categories.', privacyToggle: false },
  render: (args) => (
    <Page width="wide">
      <PageHeader {...args} />
      <PageColumn>
        <Card title="Profile" />
        <Card title="Appearance" />
      </PageColumn>
    </Page>
  ),
}

export const SubPage: Story = {
  args: { title: 'Everyday Checking', description: 'Account settings', backTo: '/accounts', privacyToggle: false },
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
