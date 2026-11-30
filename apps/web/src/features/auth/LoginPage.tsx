import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import { apiClient } from '../../lib/apiClient'
import { defaultCurrencyFor, listCountries } from '../../lib/countries'
import { useAuth } from './useAuth'
import { useCurrencies } from '../../hooks/useCurrencies'
import { Alert } from '../../components/Alert'
import { FieldSelect } from '../../components/FieldSelect'
import { Button } from '../../components/Button'
import { Avatar } from '../../components/Avatar'
import { BrandMark } from '../../components/BrandMark'

type Mode = 'login' | 'signup'

const MAX_PHOTO_BYTES = 5 * 1024 * 1024
const PHOTO_TYPES = 'image/png,image/jpeg,image/webp,image/gif'

function ProfilePhotoField({ file, name, onChange }: { file: File | null; name: string; onChange: (file: File | null) => void }) {
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  return (
    <div className="field-group">
      <span className="field-label">Profile photo (optional)</span>
      <div className="auth-photo-row">
        <Avatar url={previewUrl} name={name || null} size={40} />
        <label className="btn btn-secondary btn-sm">
          {file ? 'Change' : 'Choose image'}
          <input
            type="file"
            accept={PHOTO_TYPES}
            className="visually-hidden"
            onChange={(e) => {
              onChange(e.target.files?.[0] ?? null)
              e.target.value = ''
            }}
          />
        </label>
        {file && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>
            Remove
          </button>
        )}
      </div>
    </div>
  )
}

export function LoginPage() {
  const { session, loading } = useAuth()
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [countryCode, setCountryCode] = useState('')
  const [currencyCode, setCurrencyCode] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [confirmationSent, setConfirmationSent] = useState(false)

  const countryOptions = useMemo(() => listCountries().map((c) => ({ value: c.code, label: c.name })), [])
  const { options: currencyOptions } = useCurrencies()

  // Sign-up gets a session immediately when email confirmation is off; hold the
  // redirect until the profile photo has finished uploading with it.
  if (!loading && session && !submitting) {
    return <Navigate to="/" replace />
  }

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    setConfirmationSent(false)
  }

  function handleCountryChange(code: string) {
    setCountryCode(code)
    if (!currencyCode) setCurrencyCode(defaultCurrencyFor(code) ?? '')
  }

  function handlePhotoChange(file: File | null) {
    if (file && file.size > MAX_PHOTO_BYTES) {
      setError('Profile photo must be 5 MB or smaller')
      return
    }
    setError(null)
    setPhoto(file)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      if (mode === 'login') {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
        if (signInError) throw signInError
        return
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        // Copied into the profiles row by the handle_new_user trigger.
        options: { data: { display_name: name.trim(), country_code: countryCode, home_currency_code: currencyCode } },
      })
      if (signUpError) throw signUpError
      if (!data.session) {
        setConfirmationSent(true)
        return
      }
      if (photo) {
        try {
          await apiClient.upload('/users/me/avatar', photo)
        } catch {
          // The account exists either way — the photo can be added again from Settings.
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const isSignup = mode === 'signup'

  return (
    <div className="auth-shell">
      <div className="auth-brand">
        <BrandMark size={36} className="auth-brand-icon" />
        <span>Frugal AI</span>
      </div>
      <div className={`auth-panel${isSignup ? ' auth-panel-wide' : ''}`}>
        <div className="auth-heading">
          <h1 className="auth-title">{isSignup ? 'Create your account' : 'Log in'}</h1>
          <p className="auth-subtitle">{isSignup ? 'Track every account and see where your money goes.' : 'Welcome back. Log in to see where your money went.'}</p>
        </div>

        {confirmationSent ? (
          <Alert variant="success">
            Check your email to confirm your account, then log in.
            {photo && ' You can add your profile photo from Settings once you’re in.'}
          </Alert>
        ) : (
          <form onSubmit={handleSubmit} className="form-stack">
            {isSignup && (
              <label>
                Name
                <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </label>
            )}
            <label>
              Email
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
            </label>
            <label>
              Password
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
              />
              {isSignup && <span className="field-hint">At least 8 characters.</span>}
            </label>
            {isSignup && (
              <div className="field-row">
                <label>
                  Country
                  <FieldSelect aria-label="Country" placeholder="Choose…" required value={countryCode} options={countryOptions} onChange={handleCountryChange} />
                </label>
                <label>
                  Home currency
                  <FieldSelect aria-label="Home currency" placeholder="Choose…" required value={currencyCode} options={currencyOptions} onChange={setCurrencyCode} />
                </label>
              </div>
            )}
            {isSignup && <ProfilePhotoField file={photo} name={name} onChange={handlePhotoChange} />}
            {error && <Alert variant="error">{error}</Alert>}
            <Button type="submit" variant="primary" className="btn-block" loading={submitting}>
              {isSignup ? 'Create account' : 'Log in'}
            </Button>
          </form>
        )}
      </div>

      <p className="auth-switch-line">
        {isSignup ? 'Already have an account? ' : 'New to Frugal AI? '}
        <button type="button" className="text-button" onClick={() => switchMode(isSignup ? 'login' : 'signup')}>
          {isSignup ? 'Log in' : 'Create an account'}
        </button>
      </p>
    </div>
  )
}
