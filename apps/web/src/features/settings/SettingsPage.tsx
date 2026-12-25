import { useMemo, useState } from 'react'
import { Card } from '../../components/Card'
import { Alert } from '../../components/Alert'
import { Avatar } from '../../components/Avatar'
import { useProfile } from '../../hooks/useProfile'
import { useCurrencies } from '../../hooks/useCurrencies'
import { FieldSelect } from '../../components/FieldSelect'
import { listCountries } from '../../lib/countries'
import { CategoriesSection } from './CategoriesSection'
import { Page, PageColumn } from '../../components/Page'
import { PageHeader } from '../../components/PageHeader'
import { LoadingState } from '../../components/Spinner'
import { AppearanceSection } from './AppearanceSection'

export function SettingsPage() {
  const { profile, loading, error, updateProfile, uploadAvatar } = useProfile()
  const { options: currencyOptions } = useCurrencies()
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [usernameError, setUsernameError] = useState<string | null>(null)
  const [usernameSaved, setUsernameSaved] = useState(false)
  const countryOptions = useMemo(() => [{ value: '', label: 'Not set' }, ...listCountries().map((c) => ({ value: c.code, label: c.name }))], [])

  async function handlePhoto(file: File | undefined) {
    if (!file) return
    setPhotoError(null)
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Profile photo must be 5 MB or smaller')
      return
    }
    setUploading(true)
    try {
      await uploadAvatar(file)
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'We couldn’t upload photo. Try again.')
    } finally {
      setUploading(false)
    }
  }

  /** Saves a new username (lowercase; 3–20 letters, numbers, _ or .); the API says if it's taken. */
  async function saveUsername(value: string) {
    const username = value.trim().replace(/^@/, '').toLowerCase()
    setUsernameSaved(false)
    if (!profile || username === profile.username) return setUsernameError(null)
    if (!/^[a-z0-9_.]{3,20}$/.test(username)) return setUsernameError('Use 3–20 letters, numbers, _ or .')
    try {
      await updateProfile({ username })
      setUsernameError(null)
      setUsernameSaved(true)
    } catch (err) {
      setUsernameError(err instanceof Error && err.message ? err.message : 'We couldn’t save your username. Try again.')
    }
  }

  return (
    <Page width="wide">
      <PageHeader title="Settings" description="Your profile, how Frugal looks and your categories." />
      <PageColumn>
        {error && <Alert variant="error">{error}</Alert>}
        {loading && <LoadingState label="Loading your profile…" />}

        {profile && (
          <Card title="Profile" className="form-stack">
            <div className="settings-avatar-row">
              <Avatar url={profile.avatarUrl} name={profile.displayName} size={72} />
              <label className="btn btn-secondary">
                {uploading ? 'Uploading…' : profile.avatarUrl ? 'Change photo' : 'Add photo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="visually-hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    handlePhoto(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </label>
            </div>
            {photoError && <Alert variant="error">{photoError}</Alert>}
            <label>
              Name
              <input
                type="text"
                maxLength={80}
                defaultValue={profile.displayName ?? ''}
                onBlur={(e) => {
                  const displayName = e.target.value.trim() || null
                  if (displayName !== profile.displayName) updateProfile({ displayName })
                }}
              />
            </label>
            <label>
              Username
              <span className="username-field">
                <span className="username-field-at" aria-hidden="true">
                  @
                </span>
                <input
                  type="text"
                  maxLength={21}
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  defaultValue={profile.username}
                  aria-describedby="username-help"
                  aria-invalid={usernameError ? true : undefined}
                  onBlur={(e) => void saveUsername(e.target.value)}
                />
              </span>
              <span id="username-help" className="field-label">
                {usernameSaved ? 'Saved. ' : ''}People on Frugal can find you by this or by your email, to connect and split costs.
              </span>
            </label>
            {usernameError && <Alert variant="error">{usernameError}</Alert>}
            <label>
              Country
              <FieldSelect value={profile.countryCode ?? ''} options={countryOptions} onChange={(code) => updateProfile({ countryCode: code || null })} />
            </label>
          </Card>
        )}

        {profile && (
          <Card title="Home currency" description="Insights totals and net worth are shown in this currency. Other currencies convert at each day’s rate.">
            <FieldSelect
              value={profile.homeCurrencyCode}
              options={currencyOptions}
              aria-label="Home currency"
              onChange={(homeCurrencyCode) => updateProfile({ homeCurrencyCode })}
            />
          </Card>
        )}

        <AppearanceSection />

        <CategoriesSection />
      </PageColumn>
    </Page>
  )
}
