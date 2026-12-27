import type { Meta, StoryObj } from '@storybook/react-vite'
import { AccountsCue } from './AccountsCue'

/**
 * The one "in whose accounts" cue in Shared, on every card (Transactions, a
 * person's page, a group) and under every popup's title (`RecordView`):
 *
 * The same four labels for a person and a group, always an icon and the label:
 * - **Not in anyone's accounts yet**: muted broken link;
 * - **Only in your accounts** / **Only in Sam's accounts**: muted link;
 * - **In both accounts** (*In everyone's accounts* with three or more): the
 *   link in the accent.
 *
 * It shows on anything someone can still link: every payment (both sides)
 * and a group cost you paid (your side: *In your accounts* once linked).
 * Splits are made from the payer's transaction, so they carry no cue.
 * Someone not on Frugal can't link, so they never hold it back.
 */
const meta = {
  title: 'Components/Accounts cue',
  component: AccountsCue,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof AccountsCue>

export default meta
type Story = StoryObj<typeof meta>

const you = (linked: boolean) => ({ name: 'You', you: true, status: linked ? ('in' as const) : ('not-yet' as const) })
const sam = (linked: boolean) => ({ name: 'Sam', you: false, status: linked ? ('in' as const) : ('not-yet' as const) })

export const NoOne: Story = { args: { sides: [you(false), sam(false)] } }
export const OnlyYou: Story = { args: { sides: [you(true), sam(false)] } }
export const OnlyThem: Story = { args: { sides: [you(false), sam(true)] } }
export const Both: Story = { args: { sides: [you(true), sam(true)] } }
/** Sam isn't on Frugal and you haven't linked yours: no one has. */
export const NotOnFrugal: Story = { args: { sides: [you(false), { name: 'Sam', you: false, status: 'off-frugal' }] } }
/** Sam isn't on Frugal: your transaction alone makes it "In both accounts". */
export const NotOnFrugalLinked: Story = { args: { sides: [you(true), { name: 'Sam', you: false, status: 'off-frugal' }] } }
/** A group cost you paid, with your transaction on it. */
export const GroupCostLinked: Story = { args: { sides: [you(true)] } }
