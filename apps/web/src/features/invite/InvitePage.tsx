import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { InvitePreview } from 'shared-types'
import { ApiError, apiClient } from '../../lib/apiClient'
import { API_KEY } from '../../lib/queryClient'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../auth/useAuth'
import { apiErrorMessage, peopleApi } from '../../hooks/usePeople'
import { LoadingState } from '../../components/Spinner'
import { forgetPendingInvite, pendingInviteToken, rememberPendingInvite } from './pendingInvite'
import { InviteLanding, InviteUnavailable } from './InviteLanding'

/**
 * /invite/<token>: where someone who isn't on Frugal lands from a link a
 * Frugal user shared with them. Public. It shows who invited them and what
 * was split with them, then a short sign-up (or log in). Once there's a
 * session from this page, the invite is redeemed straight away: the two are
 * connected, and they land on the inviter's page with those costs in sync.
 * Someone already signed in confirms with one button instead.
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
  const [redeeming, setRedeeming] = useState(false)
  const [redeemError, setRedeemError] = useState<string | null>(null)
  const started = useRef(false)

  const redeem = useCallback(async () => {
    if (started.current) return
    started.current = true
    setRedeeming(true)
    setRedeemError(null)
    try {
      const { contactId } = await peopleApi.acceptInvite(token)
      forgetPendingInvite()
      navigate(`/people?selected=${contactId}&welcome=invite`, { replace: true })
    } catch (err) {
      forgetPendingInvite()
      started.current = false
      setRedeeming(false)
      setRedeemError(err instanceof ApiError && err.status === 404 ? 'This invite link doesn’t work anymore. Ask for a new one.' : apiErrorMessage(err, 'We couldn’t connect you. Try again.'))
    }
  }, [token, navigate])

  // Signed in from this page (or back from confirming their email): finish joining.
  useEffect(() => {
    if (session && pendingInviteToken() === token && preview.data?.status === 'open') void redeem()
  }, [session, token, preview.data?.status, redeem])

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
        title={data.status === 'used' ? 'This invite has already been used' : 'This invite link was replaced'}
        description={
          data.status === 'used'
            ? `If that was you, ${data.inviterName} is in your People already. Otherwise, ask ${data.inviterName} for a new link.`
            : `${data.inviterName} made a new link. Ask them to send it again.`
        }
        signedIn={!!session}
      />
    )
  }

  return (
    <InviteLanding
      preview={data}
      signedInAs={session ? (session.user.email ?? 'your account') : null}
      redeeming={redeeming}
      error={redeemError}
      onAccept={() => void redeem()}
      onBeforeAuth={() => rememberPendingInvite(token)}
      onSignOut={() => void supabase.auth.signOut()}
      emailRedirectTo={`${window.location.origin}/invite/${token}`}
    />
  )
}
