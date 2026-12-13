import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { InvitePreview, Profile } from 'shared-types'
import { ApiError, apiClient } from '../../lib/apiClient'
import { API_KEY } from '../../lib/queryClient'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../auth/useAuth'
import { useApiQuery } from '../../hooks/useApiQuery'
import { apiErrorMessage, peopleApi } from '../../hooks/usePeople'
import { LoadingState } from '../../components/Spinner'
import { InviteLanding, InviteUnavailable, type InviteStep, type InviteViewer } from './InviteLanding'

/**
 * /invite/<token>: where someone who isn't on Frugal lands from a link a
 * Frugal user shared with them. Public. Two steps: what's shared (every
 * cost split with them), then their account (sign up, or log in).
 *
 * It connects them only when they act on this page: right after signing up
 * or logging in here, or with "Continue as …" when the browser is already
 * signed in (sessions are per browser, so another tab's login shows up here
 * too, but it's never used without asking). Nothing is remembered between
 * tabs. The inviter opening their own link sees what the invitee will see.
 */
export function InvitePage() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const { session, loading: authLoading } = useAuth()
  const preview = useQuery({
    queryKey: [API_KEY, `/invites/${token}`],
    queryFn: () => apiClient.get<InvitePreview>(`/invites/${token}`),
    retry: false,
    staleTime: 60_000,
  })
  // Who's signed in here (to tell the inviter apart from anyone else).
  const { data: profile } = useApiQuery<Profile>(session ? '/users/me' : null)
  const [step, setStep] = useState<InviteStep>('shared')
  // While the form signs them in, keep showing it (the session arrives before it's done).
  const [authenticating, setAuthenticating] = useState(false)
  const [redeeming, setRedeeming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  async function redeem() {
    if (started.current) return
    started.current = true
    setRedeeming(true)
    setError(null)
    try {
      const { contactId } = await peopleApi.acceptInvite(token)
      navigate(`/people?selected=${contactId}`, { replace: true })
    } catch (err) {
      started.current = false
      setRedeeming(false)
      setError(err instanceof ApiError && err.status === 404 ? 'This invite link doesn’t work anymore. Ask for a new one.' : apiErrorMessage(err, 'We couldn’t connect you. Try again.'))
    }
  }

  if (authLoading || preview.isPending) return <LoadingState fullscreen />

  if (preview.isError || !preview.data) {
    const gone = preview.error instanceof ApiError && preview.error.status === 404
    return (
      <InviteUnavailable
        title={gone ? 'This invite link doesn’t work' : 'We couldn’t open this invite'}
        description={gone ? 'Check you copied all of it, or ask the person who sent it for a new one.' : preview.error?.message ?? 'Try again in a moment.'}
        signedIn={!!session}
      />
    )
  }

  const data = preview.data
  if (data.status !== 'open') {
    return (
      <InviteUnavailable
        title={data.status === 'used' ? 'This invite has already been used' : data.status === 'expired' ? 'This invite link has expired' : 'This invite link was replaced'}
        description={
          data.status === 'used'
            ? `If that was you, ${data.inviterName} is in your People already. Otherwise, ask ${data.inviterName} for a new link.`
            : data.status === 'expired'
              ? `Invite links work for 30 days. Ask ${data.inviterName} to send you a new one.`
              : `${data.inviterName} made a new link. Ask them to send it again.`
        }
        signedIn={!!session}
      />
    )
  }

  const email = session?.user.email ?? 'your account'
  const viewer: InviteViewer =
    !session || authenticating
      ? { kind: 'guest' }
      : profile && profile.username === data.inviterUsername
        ? { kind: 'inviter', email }
        : { kind: 'member', email }

  return (
    <InviteLanding
      preview={data}
      viewer={viewer}
      step={step}
      onStepChange={setStep}
      redeeming={redeeming}
      error={error}
      onConnect={() => void redeem()}
      onAuthenticated={() => void redeem()}
      onSubmittingChange={setAuthenticating}
      onSignOut={() => {
        setError(null)
        void supabase.auth.signOut()
      }}
      emailRedirectTo={`${window.location.origin}/invite/${token}`}
    />
  )
}
