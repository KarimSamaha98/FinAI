import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from './useAuth'
import { BrandLockup } from '../../components/BrandMark'
import { AuthForm, type AuthMode } from './AuthForm'
import { pendingInviteToken } from '../invite/pendingInvite'

export function LoginPage() {
  const { session, loading } = useAuth()
  const [mode, setMode] = useState<AuthMode>('login')
  const [submitting, setSubmitting] = useState(false)

  // Sign-up gets a session immediately when email confirmation is off; hold the
  // redirect until the profile photo has finished uploading with it. Someone
  // who signed up from an invite (and had to confirm their email first) goes
  // back to it, so it's redeemed.
  if (!loading && session && !submitting) {
    const invite = pendingInviteToken()
    return <Navigate to={invite ? `/invite/${invite}` : '/'} replace />
  }

  const isSignup = mode === 'signup'

  return (
    <div className="auth-shell">
      <BrandLockup size="md" />
      <div className={`auth-panel${isSignup ? ' auth-panel-wide' : ''}`}>
        <div className="auth-heading">
          <h1 className="auth-title">{isSignup ? 'Create your account' : 'Log in'}</h1>
          <p className="auth-subtitle">{isSignup ? 'Track every account and see where your money goes.' : 'Welcome back. Log in to see where your money went.'}</p>
        </div>
        <AuthForm mode={mode} showPhoto onSubmittingChange={setSubmitting} />
      </div>

      <p className="auth-switch-line">
        {isSignup ? 'Already have an account? ' : 'New to Frugal AI? '}
        <button type="button" className="text-button" onClick={() => setMode(isSignup ? 'login' : 'signup')}>
          {isSignup ? 'Log in' : 'Create an account'}
        </button>
      </p>
    </div>
  )
}
