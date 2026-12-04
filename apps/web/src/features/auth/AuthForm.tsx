import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { apiClient } from '../../lib/apiClient'
import { defaultCurrencyFor, listCountries } from '../../lib/countries'
import { useCurrencies } from '../../hooks/useCurrencies'
import { Alert } from '../../components/Alert'
import { FieldSelect } from '../../components/FieldSelect'
import { Button } from '../../components/Button'
import { Avatar } from '../../components/Avatar'

export type AuthMode = 'login' | 'signup'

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

/** The country in the browser's locale ("en-CA" → "CA"), when it's one we list. */
export function browserCountry(): string {
  const region = (navigator.languages?.[0] ?? navigator.language ?? '').split('-')[1]?.toUpperCase() ?? ''
  return listCountries().some((c) => c.code === region) ? region : ''
}

interface AuthFormProps {
  mode: AuthMode
  /** Sign-up starting values (an invite knows the name and the currency people share in). */
  initialName?: string
  initialCountry?: string
  initialCurrency?: string
  /** Offer a profile photo on sign-up (the plain sign-up page does; the invite page keeps it short). */
  showPhoto?: boolean
  /** Where the email-confirmation link returns to (when confirmation is on). */
  emailRedirectTo?: string
  /** What sign-up's confirmation message adds (e.g. "…then open your invite link again"). */
  confirmationHint?: string
  submitLabel?: string
  /** Just before signing in or up (e.g. remember an invite to redeem once there's a session). */
  onBeforeSubmit?: () => void
  /** True while a submit is in flight, so a page can hold its redirect until the photo is uploaded. */
  onSubmittingChange?: (submitting: boolean) => void
}

/**
 * Log in or sign up with email and password. Sign-up also asks for a name,
 * a country and a home currency (copied into the profile by the
 * handle_new_user trigger). Used by the login page and the invite page.
 */
export function AuthForm({
  mode,
  initialName = '',
  initialCountry = '',
  initialCurrency = '',
  showPhoto = false,
  emailRedirectTo,
  confirmationHint,
  submitLabel,
  onBeforeSubmit,
  onSubmittingChange,
}: AuthFormProps) {
  const [name, setName] = useState(initialName)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [countryCode, setCountryCode] = useState(initialCountry)
  const [currencyCode, setCurrencyCode] = useState(initialCurrency || defaultCurrencyFor(initialCountry) || '')
  const [photo, setPhoto] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmittingState] = useState(false)
  const [confirmationSent, setConfirmationSent] = useState(false)

  const countryOptions = useMemo(() => listCountries().map((c) => ({ value: c.code, label: c.name })), [])
  const { options: currencyOptions } = useCurrencies()
  const isSignup = mode === 'signup'

  function setSubmitting(value: boolean) {
    setSubmittingState(value)
    onSubmittingChange?.(value)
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
    onBeforeSubmit?.()
    try {
      if (!isSignup) {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
        if (signInError) throw signInError
        return
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        // Copied into the profiles row by the handle_new_user trigger.
        options: { data: { display_name: name.trim(), country_code: countryCode, home_currency_code: currencyCode }, ...(emailRedirectTo ? { emailRedirectTo } : {}) },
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

  if (confirmationSent) {
    return (
      <Alert variant="success">
        Check your email to confirm your account{confirmationHint ? `, ${confirmationHint}` : ', then log in'}.
        {photo && ' You can add your profile photo from Settings once you’re in.'}
      </Alert>
    )
  }

  return (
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
      {isSignup && showPhoto && <ProfilePhotoField file={photo} name={name} onChange={handlePhotoChange} />}
      {error && <Alert variant="error">{error}</Alert>}
      <Button type="submit" variant="primary" className="btn-block" loading={submitting}>
        {submitLabel ?? (isSignup ? 'Create account' : 'Log in')}
      </Button>
    </form>
  )
}
