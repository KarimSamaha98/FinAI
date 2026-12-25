import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState, type ComponentProps } from 'react'
import type { FrugalUserMatch } from 'shared-types'
import { InviteLanding, InviteUnavailable, SharedWithYou, type InviteStep } from './InviteLanding'
import { InviteDialog } from './InviteDialog'
import { SplitInvites } from './SplitInvites'
import { AddPersonSheet } from '../people/AddPersonSheet'
import { FrugalUserSearch } from '../people/FrugalUserSearch'
import { ContactPicker } from '../people/ContactPicker'
import { PersonDetail } from '../people/PersonDetail'
import { SharedPage } from '../people/SharedPage'
import { WizardModal } from '../../components/WizardModal'
import { WizardStep } from '../../components/WizardFooter'
import { withApiData } from '../../stories/apiData'
import { accountSummaries, categories, contacts, invitedSam, linkedSam, linkedSamDetail, peopleSummary, samDetail, samInvite, samInvitePreview, samSummary } from '../../stories/fixtures'

/**
 * Inviting people to Frugal through the costs you split with them.
 *
 * Finding someone on Frugal comes first; "Not on Frugal yet" is the search's
 * last option. Someone added by name can be sent an invite (after adding
 * them, after saving a split with them, or with Invite on their page): a
 * short personal message and a link. The link opens a public page in two
 * steps: what's shared (like a person page), then the account. Joining
 * connects the two at once, and they land on the inviter's page with those
 * costs in sync; with no accounts yet, People suggests setting one up.
 */
const meta = {
  title: 'Patterns/Inviting people',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const sam = contacts[0]
const inviteKey = (id: string) => `/contacts/${id}/invite`
const base = {
  '/accounts': accountSummaries,
  '/categories': categories,
  '/contacts': contacts,
  '/people': peopleSummary,
  '/notifications': { items: [], hasMore: false },
  '/expense-groups': [],
  [inviteKey(sam.id)]: samInvite,
  [inviteKey(contacts[1].id)]: { ...samInvite, token: 'Vb7nQ2xLk9PsT4mW1cZr8hYe3uJa6dFg' },
}
const noop = () => {}

/** The invite page with its step state, so stories can click through. */
function Landing(props: Partial<ComponentProps<typeof InviteLanding>> & { startOn?: InviteStep }) {
  const { startOn = 'shared', ...rest } = props
  const [step, setStep] = useState<InviteStep>(startOn)
  return (
    <InviteLanding
      preview={samInvitePreview}
      viewer={{ kind: 'guest' }}
      step={step}
      onStepChange={setStep}
      redeeming={false}
      error={null}
      onConnect={noop}
      onAuthenticated={noop}
      onSignOut={noop}
      {...rest}
    />
  )
}

// ── The invitee ───────────────────────────────────────────────────────────

/** Step 1, what's shared: who invited them and every cost split with them, then "Sign up to keep these". */
export const InvitePage: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <Landing />,
}

/** Step 2, your account: a short sign-up with their name already in; log in is one click away. */
export const InvitePageSignUp: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <Landing startOn="account" />,
}

/** Step 2 after "Already on Frugal? Log in". Logging in adds the costs too. */
export const InvitePageLogIn: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <Landing startOn="account" initialMode="login" />,
}

/** The browser is signed in already (e.g. another tab): never used without asking. */
export const InvitePageSignedIn: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <Landing startOn="account" viewer={{ kind: 'member', email: 'sam@example.com' }} />,
}

/** The inviter opening their own link: what Sam will see, and why it can't be used here. */
export const InviterOwnLink: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <Landing viewer={{ kind: 'inviter', email: 'demo@finai.test' }} />,
}

/** Right after signing up or logging in: connecting, then off to the inviter's page. */
export const Connecting: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <Landing startOn="account" redeeming />,
}

/** Connecting failed (e.g. the account isn't set up on a preview server yet): the reason, and Try again. */
export const ConnectFailed: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <Landing startOn="account" error="Your account isn’t set up on this server yet. Try again in a moment." />,
}

/** Nothing split yet: the invite still works. */
export const InvitePageNothingShared: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <Landing preview={{ ...samInvitePreview, items: [], totalCount: 0, yourShare: [] }} />,
}

/** A used, expired or replaced link says so and leads into the app. */
export const InviteUsed: Story = {
  parameters: { layout: 'fullscreen' },
  render: () => (
    <InviteUnavailable
      title="This invite has already been used"
      description="If that was you, Demo User is in your People already. Otherwise, ask Demo User for a new link."
      signedIn={false}
    />
  ),
}

/** Links work for 30 days: an expired one asks for a new one (pressing Invite again makes it). */
export const InviteExpired: Story = {
  parameters: { layout: 'fullscreen' },
  render: () => <InviteUnavailable title="This invite link has expired" description="Invite links work for 30 days. Ask Demo User to send you a new one." signedIn={false} />,
}

/** The shared costs on their own: transaction cards under day headers, in full (scrolls when long); "and N older costs" past 100. */
export const SharedWithYouList: Story = {
  render: () => (
    <div style={{ maxWidth: 420 }}>
      <SharedWithYou
        preview={{
          ...samInvitePreview,
          items: [...samInvitePreview.items, { date: '2026-11-02', description: 'Groceries', currencyCode: 'USD', total: 40, yourPart: 20, categoryName: 'Groceries', categoryIcon: 'cart', kind: 'split' }, { date: '2026-10-28', description: 'E-transfer from Sam', currencyCode: 'USD', total: 25, yourPart: -25, categoryName: null, categoryIcon: null, kind: 'payment' }],
          totalCount: 140,
          yourShare: [{ currencyCode: 'USD', amount: 152 }],
        }}
      />
    </div>
  ),
}

/** Where they land: the inviter's page, connected. With no accounts yet, People suggests setting one up (a NoticeBox). */
export const Joined: Story = {
  decorators: [withApiData({ ...base, '/accounts': [], '/contacts': [linkedSam, ...contacts.slice(1)], [`/people/${sam.id}`]: linkedSamDetail })],
  parameters: { layout: 'fullscreen' },
  render: () => <SharedPage />,
}

// ── The inviter ───────────────────────────────────────────────────────────

/** Add a person: search Frugal first. Type "sam" to see matches and, last, "Not on Frugal yet". */
export const AddPersonSearch: Story = {
  decorators: [withApiData({ ...base, '/connections/search?q=sam': [] })],
  render: () => <AddPersonSheet onClose={noop} />,
}

/** "Not on Frugal yet": a name, then "Add and invite". */
export const AddPersonByName: Story = {
  decorators: [withApiData(base)],
  render: () => <AddPersonSheet onClose={noop} startByName />,
}

/** The search with no match: "Not on Frugal yet" is the way forward. */
export const SearchNotOnFrugal: Story = {
  decorators: [withApiData({ '/connections/search?q=jamie': [] })],
  render: function Render() {
    const [picked, setPicked] = useState<FrugalUserMatch | null>(null)
    return (
      <div style={{ maxWidth: 380, minHeight: 220 }}>
        <FrugalUserSearch selected={picked} onSelect={setPicked} onNotOnFrugal={noop} />
        <p className="add-person-hint">Type “jamie”.</p>
      </div>
    )
  },
}

/** The split picker: your People, then people on Frugal, then "Add … (not on Frugal yet)". Type "sam". */
export const SplitPicker: Story = {
  decorators: [withApiData({ ...base, '/connections/search?q=sam': [{ username: 'samwise', displayName: 'Sam Wise' }] })],
  render: function Render() {
    const [ids, setIds] = useState<string[]>([])
    return (
      <div style={{ maxWidth: 420 }}>
        <ContactPicker multiple selectedIds={ids} onChange={setIds} />
      </div>
    )
  },
}

/** After saving a split with people not on Frugal: an invite link for each, naming the cost and their part. */
export const AfterSplit: Story = {
  decorators: [withApiData(base)],
  render: () => (
    <WizardModal open title="Split with people" subtitle="Dinner at Lucia · −$90.00" steps={[{ key: 'with', label: 'With' }, { key: 'split', label: 'Split' }, { key: 'invite', label: 'Invite' }]} currentStep="invite" onClose={noop}>
      <WizardStep onSubmit={noop} footer={{ back: null, primary: { label: 'Done' } }}>
        <SplitInvites
          invited={[
            { contactId: sam.id, name: 'Sam Lee', part: 30 },
            { contactId: contacts[1].id, name: 'Priya Patel', part: 30 },
          ]}
          description="Dinner at Lucia"
          total={90}
          currencyCode="USD"
        />
      </WizardStep>
    </WizardModal>
  ),
}

/** On the page of someone not on Frugal yet: an Invite button beside Edit and Settle up (Reset invite link is in Edit once one is out). */
export const PersonPageInvite: Story = {
  decorators: [withApiData({ ...base, [`/people/${sam.id}`]: samDetail })],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <PersonDetail contactId={sam.id} onBack={noop} />
    </div>
  ),
}

/** The Invite dialog from a person's page: the message as it will be sent (what they owe so far; the link a chip), then Copy invite / Share…. */
export const InviteDialogFromPerson: Story = {
  decorators: [withApiData(base)],
  render: () => <InviteDialog contactId={sam.id} name="Sam Lee" balance={{ amount: samSummary.net, currencyCode: 'USD' }} onClose={noop} />,
}

/** The same dialog when you're all settled: no amount in the message. */
export const InviteDialogSettled: Story = {
  decorators: [withApiData(base)],
  render: () => <InviteDialog contactId={invitedSam.id} name="Sam Lee" balance={{ amount: 0, currencyCode: 'USD' }} onClose={noop} />,
}
