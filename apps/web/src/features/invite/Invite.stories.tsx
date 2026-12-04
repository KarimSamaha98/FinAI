import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import type { FrugalUserMatch } from 'shared-types'
import { InviteLanding, InviteUnavailable, SharedWithYou } from './InviteLanding'
import { InviteLinkPanel } from './InviteLinkPanel'
import { InviteCard } from './InviteCard'
import { WelcomeCard } from './WelcomeCard'
import { SplitInvites } from './SplitInvites'
import { AddPersonSheet } from '../people/AddPersonSheet'
import { FrugalUserSearch } from '../people/FrugalUserSearch'
import { ContactPicker } from '../people/ContactPicker'
import { PersonDetail } from '../people/PersonDetail'
import { WizardModal } from '../../components/WizardModal'
import { WizardStep } from '../../components/WizardFooter'
import { withApiData } from '../../stories/apiData'
import { accountSummaries, categories, contacts, invitedSam, linkedSam, linkedSamDetail, peopleSummary, samDetail, samInvite, samInvitePreview } from '../../stories/fixtures'

/**
 * Inviting people to Frugal through the costs you split with them.
 *
 * Finding someone on Frugal comes first; "Not on Frugal yet" is the search's
 * last option. Someone added by name can be sent an invite link (after
 * adding them, after saving a split with them, or from their page). The
 * link opens a public page: who invited them, what was split with them,
 * then a short sign-up. Joining connects the two at once, and they land on
 * the inviter's page with those costs in sync and a welcome card.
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
  '/inbox': [],
  [inviteKey(sam.id)]: samInvite,
  [inviteKey(contacts[1].id)]: { ...samInvite, token: 'Vb7nQ2xLk9PsT4mW1cZr8hYe3uJa6dFg' },
}
const noop = () => {}
const landing = { signedInAs: null, redeeming: false, error: null, onAccept: noop, onBeforeAuth: noop, onSignOut: noop }

// ── The invitee ───────────────────────────────────────────────────────────

/** The invite page, signed out: who invited them, what was split with them, and a sign-up with their name already in. */
export const InvitePage: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <InviteLanding preview={samInvitePreview} {...landing} />,
}

/** "Already on Frugal? Log in": the same page with log in. Logging in connects them too. */
export const InvitePageLogIn: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <InviteLanding preview={samInvitePreview} {...landing} initialMode="login" />,
}

/** Opened while signed in: one button to connect. */
export const InvitePageSignedIn: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <InviteLanding preview={samInvitePreview} {...landing} signedInAs="sam@example.com" />,
}

/** Right after sign-up: connecting, then off to the inviter's page. */
export const Connecting: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <InviteLanding preview={samInvitePreview} {...landing} signedInAs="sam@example.com" redeeming />,
}

/** Nothing split yet: the invite still works. */
export const InvitePageNothingShared: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [withApiData(base)],
  render: () => <InviteLanding preview={{ ...samInvitePreview, items: [], yourShare: [] }} {...landing} />,
}

/** A used (or replaced) link says so and leads into the app. */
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

/** The well of shared costs on its own: up to four, then "and N more", then their share. */
export const SharedWithYouList: Story = {
  render: () => (
    <div style={{ maxWidth: 420 }}>
      <SharedWithYou
        preview={{
          ...samInvitePreview,
          items: [...samInvitePreview.items, { date: '2026-11-02', description: 'Groceries', currencyCode: 'USD', total: 40, yourPart: 20 }, { date: '2026-10-28', description: 'Gas', currencyCode: 'USD', total: 50, yourPart: 25 }],
          yourShare: [{ currencyCode: 'USD', amount: 152 }],
        }}
      />
    </div>
  ),
}

/** Where they land: the inviter's page, connected, with the welcome card on top. */
export const Welcome: Story = {
  decorators: [withApiData({ ...base, '/contacts': [linkedSam, ...contacts.slice(1)], [`/people/${sam.id}`]: linkedSamDetail })],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <PersonDetail contactId={sam.id} onBack={noop} welcome onDismissWelcome={noop} />
    </div>
  ),
}

/** The welcome card on its own: connected, and what else Frugal does. */
export const WelcomeCardOnly: Story = {
  render: () => (
    <div style={{ maxWidth: 640 }}>
      <WelcomeCard inviterName="Demo User" onDismiss={noop} />
    </div>
  ),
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
          currencyCode="USD"
        />
      </WizardStep>
    </WizardModal>
  ),
}

/** The link, Copy link, and Share… where the device has a share sheet. */
export const LinkPanel: Story = {
  decorators: [withApiData(base)],
  render: () => (
    <div style={{ maxWidth: 480 }}>
      <InviteLinkPanel contactId={sam.id} name="Sam Lee" cost={{ description: 'Dinner at Lucia', part: '$30.00' }} />
    </div>
  ),
}

/** On the page of someone not on Frugal yet: no link until asked for. */
export const PersonPageInvite: Story = {
  decorators: [withApiData({ ...base, [`/people/${sam.id}`]: samDetail })],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <PersonDetail contactId={sam.id} onBack={noop} />
    </div>
  ),
}

/** The invite card once there's a link: copy or share it, or make a new one. */
export const InviteCardWithLink: Story = {
  decorators: [withApiData(base)],
  render: () => (
    <div style={{ maxWidth: 640 }}>
      <InviteCard contact={invitedSam} />
    </div>
  ),
}
