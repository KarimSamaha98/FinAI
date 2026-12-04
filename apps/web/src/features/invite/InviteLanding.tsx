import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { InvitePreview } from 'shared-types'
import { BrandLockup } from '../../components/BrandMark'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { Spinner } from '../../components/Spinner'
import { InfoIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { defaultCurrencyFor } from '../../lib/countries'
import { AuthForm, browserCountry, type AuthMode } from '../auth/AuthForm'
import { PersonInitials } from '../people/PersonInitials'

/** How many shared costs the page lists before "and N more". */
const SHOWN = 4

interface InviteLandingProps {
  preview: InvitePreview
  /** Who's signed in (an email), or null: then the page offers sign-up / log in. */
  signedInAs: string | null
  /** Connecting them right now (after sign-up, or after "Connect"). */
  redeeming: boolean
  error: string | null
  onAccept: () => void
  /** Just before signing in or up from this page. */
  onBeforeAuth: () => void
  onSignOut: () => void
  emailRedirectTo?: string
  /** Start on log in instead of sign-up (stories). */
  initialMode?: AuthMode
}

/** The currency most of the shared costs are in (to pre-fill the home currency). */
function sharedCurrency(preview: InvitePreview): string {
  return preview.yourShare[0]?.currencyCode ?? preview.items[0]?.currencyCode ?? ''
}

/**
 * The invite page's content: who invited them and what was split with them
 * (a well of up to four costs, their part of each, and their share), then
 * either a short sign-up (name already filled in with what the inviter calls
 * them, country and currency guessed) with log in one click away, or, for
 * someone already signed in, one button to connect.
 */
export function InviteLanding({ preview, signedInAs, redeeming, error, onAccept, onBeforeAuth, onSignOut, emailRedirectTo, initialMode = 'signup' }: InviteLandingProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const { inviterName, items } = preview
  const count = items.length
  const isSignup = mode === 'signup'
  const country = browserCountry()

  return (
    <div className="auth-shell invite-shell">
      <BrandLockup size="md" />
      <div className="auth-panel auth-panel-wide invite-panel">
        <div className="invite-from">
          <PersonInitials name={inviterName} size="lg" />
          <div className="auth-heading">
            <h1 className="auth-title">{inviterName} invited you to Frugal</h1>
            <p className="auth-subtitle">
              {count > 0
                ? `${inviterName} split ${count === 1 ? 'a cost' : `${count} costs`} with you. Join to see ${count === 1 ? 'it' : 'them'} and keep track of who owes what, together.`
                : `${inviterName} wants to keep track of the costs you share. Join to see them as they come in.`}
            </p>
          </div>
        </div>

        {count > 0 && <SharedWithYou preview={preview} />}

        <ul className="invite-promises">
          <li>You and {inviterName} are connected: costs either of you split show up for both of you.</li>
          <li>Your own accounts and spending stay private. Bring them in later to budget and see where your money goes.</li>
        </ul>

        {redeeming ? (
          <div className="invite-redeeming" role="status">
            <Spinner /> Connecting you with {inviterName}…
          </div>
        ) : signedInAs ? (
          <div className="invite-signed-in">
            {error && <Alert variant="error">{error}</Alert>}
            <Button variant="primary" className="btn-block" onClick={onAccept}>
              Connect with {inviterName}
            </Button>
            <p className="field-hint">
              Signed in as {signedInAs}.{' '}
              <button type="button" className="text-button" onClick={onSignOut}>
                Not you? Log out
              </button>
            </p>
          </div>
        ) : (
          <div className="invite-join">
            <h2 className="invite-join-title">{isSignup ? 'Create your free account' : 'Log in to connect'}</h2>
            {error && <Alert variant="error">{error}</Alert>}
            <AuthForm
              key={mode}
              mode={mode}
              initialName={preview.contactName}
              initialCountry={country}
              initialCurrency={defaultCurrencyFor(country) ?? sharedCurrency(preview)}
              emailRedirectTo={emailRedirectTo}
              confirmationHint="then open this invite link again"
              submitLabel={isSignup ? 'Join and see what’s shared' : `Log in and connect`}
              onBeforeSubmit={onBeforeAuth}
            />
          </div>
        )}
      </div>

      {!signedInAs && !redeeming && (
        <p className="auth-switch-line">
          {isSignup ? 'Already on Frugal? ' : 'New to Frugal? '}
          <button type="button" className="text-button" onClick={() => setMode(isSignup ? 'login' : 'signup')}>
            {isSignup ? 'Log in' : 'Create an account'}
          </button>
        </p>
      )}
    </div>
  )
}

/** The costs split with them: description and date, their part (and the total), then their share per currency. */
export function SharedWithYou({ preview }: { preview: InvitePreview }) {
  const shown = preview.items.slice(0, SHOWN)
  const more = preview.items.length - shown.length
  return (
    <section className="invite-shared" aria-label="Shared with you">
      <h2 className="invite-shared-title">Shared with you</h2>
      <ul className="invite-shared-list">
        {shown.map((item, index) => (
          <li key={`${item.date}-${index}`} className="invite-shared-row">
            <span className="invite-shared-text">
              <span className="invite-shared-name">{item.description}</span>
              <span className="invite-shared-meta">
                {formatDate(item.date)} · {formatCurrency(item.total, item.currencyCode)} total
              </span>
            </span>
            <span className="invite-shared-part">
              <span className="invite-shared-label">Your part</span>
              <span className="mono">{formatCurrency(Math.abs(item.yourPart), item.currencyCode)}</span>
            </span>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="invite-shared-more">and {more === 1 ? 'one more' : `${more} more`}</p>}
      {preview.yourShare.length > 0 && (
        <div className="invite-shared-total">
          <span>Your share</span>
          <span className="mono">{preview.yourShare.map((s) => formatCurrency(Math.abs(s.amount), s.currencyCode)).join(' + ')}</span>
        </div>
      )}
    </section>
  )
}

/** A link that can't be used (wrong, replaced or used): why, and the way into the app. */
export function InviteUnavailable({ title, description, signedIn }: { title: string; description: string; signedIn: boolean }) {
  return (
    <div className="auth-shell invite-shell">
      <BrandLockup size="md" />
      <div className="auth-panel">
        <EmptyState
          icon={<InfoIcon />}
          title={title}
          description={description}
          action={
            <Link to={signedIn ? '/people' : '/login'} className="btn btn-primary">
              {signedIn ? 'Go to People' : 'Log in to Frugal'}
            </Link>
          }
        />
      </div>
    </div>
  )
}
