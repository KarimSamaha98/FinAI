import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import { CategoryIconKeySchema, type InvitePreview, type InvitePreviewItem } from 'shared-types'
import { BrandLockup } from '../../components/BrandMark'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { Spinner } from '../../components/Spinner'
import { Stepper } from '../../components/Stepper'
import { ChevronLeftIcon, InfoIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { CategoryIcon } from '../../components/categoryIcons'
import { TransactionDayHeader } from '../accounts/TransactionRow'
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
 * 1. What's shared, like a person page: who invited them, what they owe
 *    (status and amount), then every cost split with them in full; then
 *    "Sign up to keep these" (or log in).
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

/** Step 1, like a person page: who invited them, what they owe, then every cost in full. */
function SharedStep({ preview, viewer, onSignUp }: { preview: InvitePreview; viewer: InviteViewer; onSignUp: () => void }) {
  const { inviterName, totalCount } = preview
  return (
    <>
      <InviteHero preview={preview} />
      {totalCount > 0 ? (
        <SharedWithYou preview={preview} />
      ) : (
        <p className="auth-subtitle">{inviterName} wants to keep track of the costs you share. Join to see them as they come in.</p>
      )}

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
        <Button variant="primary" className="btn-block" onClick={onSignUp}>
          {viewer.kind === 'member' ? 'Continue' : totalCount > 0 ? `Sign up to keep ${totalCount === 1 ? 'it' : 'these'}` : 'Sign up'}
        </Button>
      )}
    </>
  )
}

/** Their balance with the inviter, from what was split: + they owe the inviter. */
function balanceStatus(preview: InvitePreview): { label: string; tone: 'owe' | 'owed' | 'settled' } | null {
  if (preview.totalCount === 0) return null
  // Splits and reimbursements both count, like the inviter's own balance with them.
  const total = preview.yourShare.reduce((sum, s) => sum + s.amount, 0)
  if (preview.yourShare.length === 0 || total === 0) return { label: 'Settled up', tone: 'settled' }
  return total > 0 ? { label: `You owe ${preview.inviterName}`, tone: 'owe' } : { label: `${preview.inviterName} owes you`, tone: 'owed' }
}

/** Who invited them and what they owe, laid out like the top of a person page. */
function InviteHero({ preview }: { preview: InvitePreview }) {
  const status = balanceStatus(preview)
  return (
    <div className="invite-hero">
      <PersonInitials name={preview.inviterName} size="lg" />
      <div className="person-hero-text">
        <h1 className="invite-hero-title">{preview.inviterName} invited you to Frugal</h1>
        {status && (
          <>
            <span className={`person-status is-${status.tone}`}>{status.label}</span>
            {status.tone !== 'settled' && <span className="mono person-hero-amount">{shareText(preview)}</span>}
          </>
        )}
      </div>
    </div>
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
  const status = balanceStatus(preview)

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
            {status && <span>{status.tone === 'settled' ? status.label : `${status.label} ${shareText(preview)}`}</span>}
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

/**
 * Every cost split with them, in full, the way a person page lists them:
 * day headers, then transaction cards (category tile, description,
 * category, the whole amount, neutral). Their part is in the balance above.
 */
export function SharedWithYou({ preview }: { preview: InvitePreview }) {
  const more = preview.totalCount - preview.items.length
  return (
    <section className="invite-costs" aria-label={`Shared by ${preview.inviterName}`}>
      <ul className="txn-list">
        {preview.items.map((item, index) => (
          <Fragment key={`${item.date}-${index}`}>
            {(index === 0 || preview.items[index - 1].date !== item.date) && <TransactionDayHeader date={item.date} />}
            <InviteCostRow item={item} />
          </Fragment>
        ))}
      </ul>
      {more > 0 && <p className="invite-costs-more">and {more === 1 ? 'one older cost' : `${more} older costs`}, all there once you join</p>}
    </section>
  )
}

/** One shared cost as a display-only transaction card: the inviter's category icon (neutral), and the whole amount. */
function InviteCostRow({ item }: { item: InvitePreviewItem }) {
  const icon = CategoryIconKeySchema.safeParse(item.categoryIcon)
  return (
    <li className="txn-item">
      <div className="txn-row is-static">
        <span className={`txn-category${item.categoryName ? '' : ' is-empty'}`} aria-hidden="true">
          <CategoryIcon name={icon.success ? icon.data : null} size={16} />
        </span>
        <span className="txn-main">
          <span className="txn-title">
            <span className="txn-description">{item.description}</span>
          </span>
          <span className="txn-meta">
            <span className={`txn-meta-category${item.categoryName ? '' : ' is-empty'}`}>{item.categoryName ?? 'Uncategorized'}</span>
          </span>
        </span>
        <span className="txn-amount">{formatCurrency(item.total, item.currencyCode)}</span>
      </div>
    </li>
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
