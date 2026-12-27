import type { Meta, StoryObj } from '@storybook/react-vite'
import { AccountsCue } from './AccountsCue'

/**
 * The one "in whose accounts" cue in Shared, on every card (Transactions, a
 * person's page, a group) and under every popup's title (`RecordView`):
 *
 * - **No one linked**: plain muted text;
 * - **One side linked**: a muted link icon;
 * - **Everyone linked**: the link icon in the accent.
 *
 * It shows on anything someone can still link: every payment (both sides)
 * and a group cost you paid (your side). Splits are made from the payer's
 * transaction, so they carry no cue. People not on Frugal don't count.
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
/** Sam isn't on Frugal: only your side counts. */
export const NotOnFrugal: Story = { args: { sides: [you(false), { name: 'Sam', you: false, status: 'off-frugal' }] } }
