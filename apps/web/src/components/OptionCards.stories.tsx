import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Badge } from './Badge'

/**
 * Option cards: a radio choice where each option needs a sentence of
 * consequence (Archive vs Delete, which account a file belongs to). Selection
 * is the accent border + ring. Markup: buttons with role="radio" in a
 * role="radiogroup", classes `.option-card` / `.account-choice`.
 */
const meta = {
  title: 'Components/Option cards',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function Demo() {
  const [choice, setChoice] = useState<'archive' | 'remove'>('archive')
  return (
    <div className="option-list" role="radiogroup" aria-label="How to remove it" style={{ maxWidth: 420 }}>
      <button type="button" role="radio" aria-checked={choice === 'archive'} className={`option-card${choice === 'archive' ? ' is-selected' : ''}`} onClick={() => setChoice('archive')}>
        <span className="option-card-title">
          Archive <Badge>Recommended</Badge>
        </span>
        <span className="option-card-detail">Hide it from pickers. Transactions keep it, so your history and Insights don’t change.</span>
      </button>
      <button type="button" role="radio" aria-checked={choice === 'remove'} className={`option-card${choice === 'remove' ? ' is-selected' : ''}`} onClick={() => setChoice('remove')}>
        <span className="option-card-title">Delete permanently</span>
        <span className="option-card-detail">63 transactions become Uncategorized. This can’t be undone.</span>
      </button>
    </div>
  )
}

export const ArchiveOrDelete: Story = { render: () => <Demo /> }
