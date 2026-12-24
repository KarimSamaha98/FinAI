import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { ExpenseGroupInvitePreview } from 'shared-types'
import { ApiError, apiClient } from '../../lib/apiClient'
import { API_KEY } from '../../lib/queryClient'
import { supabase } from '../../lib/supabaseClient'
import { browserCountry, defaultCurrencyFor } from '../../lib/countries'
import { useAuth } from '../auth/useAuth'
import { AuthForm, type AuthMode } from '../auth/AuthForm'
import { BrandLockup } from '../../components/BrandMark'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Spinner, LoadingState } from '../../components/Spinner'
import { PeopleIcon } from '../../components/icons'
import { InviteUnavailable } from '../invite/InviteLanding'
import { PersonInitials } from '../people/PersonInitials'
import { expenseGroupsApi } from '../../hooks/useExpenseGroups'
import { apiErrorMessage } from '../../hooks/usePeople'
import { moneyText } from './groupText'

/** Who the person joining is: one of the members not on Frugal yet, or someone new (by name). */
export type JoinAs = { memberId: string } | { name: string } | null

/**
 * /join/<token>: where someone lands from a group's link. Public. They see
 * the group (its name, who's in it, how much it has tracked), say which
 * member they are (or join as someone new), then sign up or log in. Joining
 * only happens when they act on this page, like contact invites.
 */
export function JoinGroupPage() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const { session, loading: authLoading } = useAuth()
  const preview = useQuery({
    queryKey: [API_KEY, `/group-invites/${token}`],
    queryFn: () => apiClient.get<ExpenseGroupInvitePreview>(`/group-invites/${token}`),
    retry: false,
    staleTime: 60_000,
  })
  const [as, setAs] = useState<JoinAs>(null)
  const [authenticating, setAuthenticating] = useState(false)
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)
  // The choice, for the moment sign-up finishes (state may be a render behind).
  const asRef = useRef<JoinAs>(null)
  const choose = (next: JoinAs) => {
    asRef.current = next
    setAs(next)
  }

  async function join() {
    const choice = asRef.current
    if (started.current || !choice) return
    started.current = true
    setJoining(true)
    setError(null)
    try {
      const { groupId } = await expenseGroupsApi.join(token, 'memberId' in choice ? { memberId: choice.memberId } : { displayName: choice.name.trim() })
      navigate(`/shared?group=${groupId}`, { replace: true })
    } catch (err) {
      started.current = false
      setJoining(false)
      setError(apiErrorMessage(err, 'We couldn’t add you to the group. Try again.'))
    }
  }

  if (authLoading || preview.isPending) return <LoadingState fullscreen />
  if (preview.isError || !preview.data) {
    const gone = preview.error instanceof ApiError && preview.error.status === 404
    return (
      <InviteUnavailable
        title={gone ? 'This group link doesn’t work' : 'We couldn’t open this group'}
        description={gone ? 'It may have been replaced, or the group archived. Ask whoever sent it for the new link.' : (preview.error?.message ?? 'Try again in a moment.')}
        signedIn={!!session}
      />
    )
  }

  return (
    <JoinGroupLanding
      preview={preview.data}
      signedInAs={session && !authenticating ? (session.user.email ?? 'your account') : null}
      as={as}
      onAsChange={choose}
      joining={joining}
      error={error}
      onJoin={() => void join()}
      onSubmittingChange={setAuthenticating}
      onSignOut={() => void supabase.auth.signOut()}
      emailRedirectTo={`${window.location.origin}/join/${token}`}
    />
  )
}

interface JoinGroupLandingProps {
  preview: ExpenseGroupInvitePreview
  /** The signed-in email (null: nobody, or signing in on this page right now). */
  signedInAs: string | null
  as: JoinAs
  onAsChange: (as: JoinAs) => void
  joining: boolean
  error: string | null
  /** Join now (signed in), or once sign-up / log-in finishes. */
  onJoin: () => void
  onSubmittingChange?: (submitting: boolean) => void
  onSignOut: () => void
  emailRedirectTo?: string
}

/** The join page, without the data loading (Storybook shows it). */
export function JoinGroupLanding({ preview, signedInAs, as, onAsChange, joining, error, onJoin, onSubmittingChange, onSignOut, emailRedirectTo }: JoinGroupLandingProps) {
  const [mode, setMode] = useState<AuthMode>('signup')
  const [newName, setNewName] = useState('')
  const open = preview.members.filter((m) => !m.onFrugal)
  const country = browserCountry()
  const chosen = as !== null && ('memberId' in as || as.name.trim().length > 0)
  const chosenName = as === null ? '' : 'memberId' in as ? (preview.members.find((m) => m.id === as.memberId)?.displayName ?? '') : as.name

  return (
    <div className="auth-shell invite-shell">
      <BrandLockup size="md" />
      <div className="auth-panel invite-panel">
        <div className="invite-hero">
          <span className="avatar avatar-fallback person-initials is-lg group-tile" aria-hidden="true">
            <PeopleIcon />
          </span>
          <div className="person-hero-text">
            <h1 className="invite-hero-title">Join {preview.groupName}</h1>
            <span className="person-hero-handle">
              {preview.invitedBy} shared this group
              {preview.entryCount > 0 && ` · ${preview.entryCount} ${preview.entryCount === 1 ? 'transaction' : 'transactions'}, ${moneyText(preview.totalSpent)} so far`}
            </span>
          </div>
        </div>

        <fieldset className="join-choice" disabled={joining}>
          <legend className="invite-join-title">Which one are you?</legend>
          <ul className="join-choice-list">
            {preview.members.map((m) => (
              <li key={m.id}>
                <label className={`join-choice-row${m.onFrugal ? ' is-taken' : ''}`}>
                  <input
                    type="radio"
                    name="join-as"
                    disabled={m.onFrugal}
                    checked={!!as && 'memberId' in as && as.memberId === m.id}
                    onChange={() => onAsChange({ memberId: m.id })}
                  />
                  <PersonInitials name={m.displayName} />
                  <span className="join-choice-name">
                    {m.displayName}
                    {m.onFrugal && <span className="group-member-meta">Already joined</span>}
                  </span>
                </label>
              </li>
            ))}
            <li>
              <label className="join-choice-row">
                <input type="radio" name="join-as" checked={!!as && 'name' in as} onChange={() => onAsChange({ name: newName })} />
                <span className="join-choice-name">
                  {open.length ? 'I’m not on the list' : 'Join as someone new'}
                  {as && 'name' in as && (
                    <input
                      type="text"
                      maxLength={80}
                      value={newName}
                      placeholder="Your name"
                      aria-label="Your name"
                      autoFocus
                      onChange={(e) => {
                        setNewName(e.target.value)
                        onAsChange({ name: e.target.value })
                      }}
                    />
                  )}
                </span>
              </label>
            </li>
          </ul>
        </fieldset>

        {error && <Alert variant="error">{error}</Alert>}

        {joining ? (
          <div className="invite-redeeming" role="status">
            <Spinner /> Adding you to {preview.groupName}…
          </div>
        ) : signedInAs ? (
          <div className="invite-signed-in">
            <Button variant="primary" className="btn-block" disabled={!chosen} onClick={onJoin}>
              Join as {chosenName || '…'} with {signedInAs}
            </Button>
            <Button variant="secondary" className="btn-block" onClick={onSignOut}>
              Use a different account
            </Button>
          </div>
        ) : chosen ? (
          <div className="invite-join">
            <h2 className="invite-join-title">{mode === 'signup' ? 'Create your free account' : 'Log in to join'}</h2>
            <AuthForm
              key={mode}
              mode={mode}
              initialName={chosenName}
              initialCountry={country}
              initialCurrency={defaultCurrencyFor(country) ?? preview.totalSpent[0]?.currencyCode}
              emailRedirectTo={emailRedirectTo}
              confirmationHint="then open the group’s link again"
              submitLabel={mode === 'signup' ? 'Create account and join' : 'Log in and join'}
              onAuthenticated={onJoin}
              onSubmittingChange={onSubmittingChange}
            />
          </div>
        ) : (
          <p className="auth-subtitle">Pick your name to join. Everyone in the group sees the same transactions and who owes whom.</p>
        )}
      </div>
      {!signedInAs && chosen && !joining && (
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
