import type { Meta, StoryObj } from '@storybook/react-vite'
import { AccountsCue, LinkCue } from './AccountsCue'

/**
 * The one "in whose accounts" cue in Shared, under every popup's title
 * (`RecordView`). Cards don't carry it: their only cue is `LinkCue` (last
 * story), when the user can link their own transaction.
 *
 * Every popup carries it, with the same labels for a person and a group,
 * always an icon and the label:
 * - **Not in anyone's accounts yet**: muted broken link;
 * - **Only in your accounts** / **Only in Sam's accounts**: muted link;
 * - **In both accounts** (*In everyone's accounts* with three or more): the
 *   link in the accent.
 *
 * A payment counts both sides. A cost counts only whoever paid it (only the
 * payer can put a transaction behind it): *In your accounts* / *In Priya's
 * accounts* once it's there; a split is made from the payer's transaction,
 * so it always is. Someone not on Frugal can't link, so they never hold it
 * back; with everyone just a name it's *Not in anyone's accounts yet*.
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
/** A cost you paid (a split you made, or a group cost with your transaction on it). */
export const YourCost: Story = { args: { sides: [you(true)] } }
/** A cost someone else paid, with their transaction behind it (their split with you, a group cost). */
export const TheirCost: Story = { args: { sides: [{ name: 'Priya', you: false, status: 'in' }] } }
/** A group cost Priya paid, without her transaction yet. */
export const TheirCostNotLinked: Story = { args: { sides: [{ name: 'Priya', you: false, status: 'not-yet' }] } }
/** A payment between two members who are just names: no one can link it. */
export const NoOneOnFrugal: Story = {
  args: {
    sides: [
      { name: 'Ana', you: false, status: 'off-frugal' },
      { name: 'Ben', you: false, status: 'off-frugal' },
    ],
  },
}

/** The only cue on a card: you can put your transaction behind it and haven't yet. */
export const OnACard: Story = { args: { sides: [you(false), sam(true)] }, render: () => <LinkCue /> }
