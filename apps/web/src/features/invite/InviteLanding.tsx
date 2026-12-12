import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { InvitePreview } from 'shared-types'
import { BrandLockup } from '../../components/BrandMark'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { Spinner } from '../../components/Spinner'
import { Stepper } from '../../components/Stepper'
import { ChevronLeftIcon, InfoIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { browserCountry, defaultCurrencyFor } from '../../lib/countries'
import { AuthForm, type AuthMode } from '../auth/AuthForm'
import { PersonInitials } from '../people/PersonInitials'

export type InviteStep = 'shared' | 'account'

/** Who's looking: no one signed in, someone signed in, or the inviter themselves. */
export type InviteViewer = { kind: 'guest' } | { kind: 'member'; email: string } | { kind: 'inviter'; email: string }

const STEPS = ['What’s shared', 'Your account']

interface InviteLandingProps {
  preview: InvitePreview
  viewer: InviteViewer
  step: InviteStep
  onStepChange: (step: InviteStep) => void
  /** Connecting them right now. */
  redeeming: boolean
  error: string | null
  /** "Continue as …" (signed in already), or "Try again". */
  onConnect: () => void
  /** Signed in or up from the form: connect now. */
  onAuthenticated: () => void
  onSubmittingChange?: (submitting: boolean) => void
  onSignOut: () => void
  emailRedirectTo?: string
  /** Step 2 starts on log in instead of sign-up (stories). */
  initialMode?: AuthMode
}

/** The currency most of the shared costs are in (to pre-fill the home currency). */
function sharedCurrency(preview: InvitePreview): string {
  return preview.yourShare[0]?.currencyCode ?? preview.items[0]?.currencyCode ?? ''
}

function shareText(preview: InvitePreview): string {
  return preview.yourShare.map((s) => formatCurrency(Math.abs(s.amount), s.currencyCode)).join(' + ')
}

function costsText(count: number): string {
  return count === 1 ? 'a cost' : `${count} costs`
}

/**
 * The invite page, in two steps.
 *
 * 1. What's shared: who invited them and every cost split with them (their
 *    part of each, and their share), so it's clear the invite holds
 *    something of theirs; then "Sign up to keep these" (or log in).
 * 2. Your account: a short sign-up (name already filled in, country and
 *    currency guessed) with log in one click away; or, already signed in,
 *    "Continue as …" / "Use a different account".
 *
 * The inviter opening their own link sees step 1 as the invitee will, with
 * a note instead of the way forward.
 */
export function InviteLanding(props: InviteLandingProps) {
  const { preview, viewer, step, onStepChange, initialMode = 'signup' } = props
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const goToAccount = (next: AuthMode) => {
    setMode(next)
    onStepChange('account')
  }

  return (
    <div className="auth-shell invite-shell">
      <BrandLockup size="md" />
      <div className="auth-panel invite-panel">
        {viewer.kind !== 'inviter' && <Stepper steps={STEPS} current={step === 'shared' ? 0 : 1} aria-label="Joining Frugal" />}
        {step === 'shared' || viewer.kind === 'inviter' ? (
          <SharedStep preview={preview} viewer={viewer} onSignUp={() => goToAccount('signup')} />
        ) : (
          <AccountStep {...props} mode={mode} onBack={() => onStepChange('shared')} />
        )}
      </div>
      {step === 'shared' && viewer.kind === 'guest' && (
        <p className="auth-switch-line">
          Already on Frugal?{' '}
          <button type="button" className="text-button" onClick={() => goToAccount('login')}>
            Log in to add these
          </button>
        </p>
      )}
      {step === 'account' && viewer.kind === 'guest' && !props.redeeming && (
        <p className="auth-switch-line">
          {mode === 'signup' ? 'Already on Frugal? ' : 'New to Frugal? '}
          <button type="button" className="text-button" onClick={() => setMode(mode === 'signup' ? 'login' : 'signup')}>
            {mode === 'signup' ? 'Log in' : 'Create an account'}
          </button>
        </p>
      )}
    </div>
  )
}

/** Step 1: who invited them, and everything split with them. */
function SharedStep({ preview, viewer, onSignUp }: { preview: InvitePreview; viewer: InviteViewer; onSignUp: () => void }) {
  const { inviterName, totalCount } = preview
  return (
    <>
      <div className="invite-from">
        <PersonInitials name={inviterName} size="lg" />
        <div className="auth-heading">
          <h1 className="auth-title">{totalCount > 0 ? `${inviterName} shared ${costsText(totalCount)} with you` : `${inviterName} invited you to Frugal`}</h1>
          <p className="auth-subtitle">
            {totalCount > 0
              ? `Here’s everything ${inviterName} split with you on Frugal. Join to keep ${totalCount === 1 ? 'it' : 'them'} and track who owes what, together.`
              : `${inviterName} wants to keep track of the costs you share. Join to see them as they come in.`}
          </p>
        </div>
      </div>

      {totalCount > 0 && <SharedWithYou preview={preview} />}

      {viewer.kind === 'inviter' ? (
        <div className="invite-owner">
          <Alert variant="info">
            This is your invite for {preview.contactName || 'them'}, as they’ll see it. You’re signed in as {viewer.email}, so it can’t be used here: send them the link, or open it in a
            private window to try it.
          </Alert>
          <Link to="/people" className="btn btn-secondary">
            Back to People
          </Link>
        </div>
      ) : (
        <>
          <ul className="invite-promises">
            <li>Joining connects you with {inviterName}: costs either of you split show up for both of you.</li>
            <li>Your own accounts and spending stay private. Bring them in later to budget and see where your money goes.</li>
          </ul>
          <Button variant="primary" className="btn-block" onClick={onSignUp}>
            {viewer.kind === 'member' ? 'Continue' : totalCount > 0 ? `Sign up to keep ${totalCount === 1 ? 'it' : 'these'}` : 'Sign up'}
          </Button>
        </>
      )}
    </>
  )
}

/** Step 2: sign up (or log in), or continue as whoever is signed in. */
function AccountStep({
  preview,
  viewer,
  mode,
  redeeming,
  error,
  onConnect,
  onAuthenticated,
  onSubmittingChange,
  onSignOut,
  emailRedirectTo,
  onBack,
}: InviteLandingProps & { mode: AuthMode; onBack: () => void }) {
  const country = browserCountry()
  const { inviterName, totalCount } = preview
  const isSignup = mode === 'signup'

  return (
    <>
      <div className="invite-account-head">
        <button type="button" className="text-button invite-back" onClick={onBack} disabled={redeeming}>
          <ChevronLeftIcon /> What’s shared
        </button>
        <div className="invite-summary">
          <PersonInitials name={inviterName} />
          <span className="invite-summary-text">
            <strong>{totalCount > 0 ? `${costsText(totalCount)} from ${inviterName}` : `Invited by ${inviterName}`}</strong>
            {preview.yourShare.length > 0 && <span>Your share {shareText(preview)}</span>}
          </span>
        </div>
      </div>

      {redeeming ? (
        <div className="invite-redeeming" role="status">
          <Spinner /> Connecting you with {inviterName}…
        </div>
      ) : viewer.kind === 'member' ? (
        <div className="invite-signed-in">
          <h1 className="invite-join-title">You’re signed in</h1>
          <p className="auth-subtitle">Add these to {viewer.email}, or switch to another account first.</p>
          {error && <Alert variant="error">{error}</Alert>}
          <Button variant="primary" className="btn-block" onClick={onConnect}>
            Continue as {viewer.email}
          </Button>
          <Button variant="secondary" className="btn-block" onClick={onSignOut}>
            Use a different account
          </Button>
        </div>
      ) : (
        <div className="invite-join">
          <h1 className="invite-join-title">{isSignup ? 'Create your free account' : 'Log in to add these'}</h1>
          {error && (
            <Alert variant="error">
              {error}{' '}
              <button type="button" className="text-button" onClick={onConnect}>
                Try again
              </button>
            </Alert>
          )}
          <AuthForm
            key={mode}
            mode={mode}
            initialName={preview.contactName}
            initialCountry={country}
            initialCurrency={defaultCurrencyFor(country) ?? sharedCurrency(preview)}
            emailRedirectTo={emailRedirectTo}
            confirmationHint="then open this invite link again"
            submitLabel={isSignup ? 'Create account and add these' : 'Log in and add these'}
            onAuthenticated={onAuthenticated}
            onSubmittingChange={onSubmittingChange}
          />
        </div>
      )}
    </>
  )
}

/** Every cost split with them: description and date, their part (and the total); then their share per currency. */
export function SharedWithYou({ preview }: { preview: InvitePreview }) {
  const more = preview.totalCount - preview.items.length
  return (
    <section className="invite-shared" aria-label="Shared with you">
      <h2 className="invite-shared-title">Shared with you</h2>
      <ul className="invite-shared-list">
        {preview.items.map((item, index) => (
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
      {more > 0 && <p className="invite-shared-more">and {more === 1 ? 'one older cost' : `${more} older costs`}, all there once you join</p>}
      {preview.yourShare.length > 0 && (
        <div className="invite-shared-total">
          <span>Your share</span>
          <span className="mono">{shareText(preview)}</span>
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
