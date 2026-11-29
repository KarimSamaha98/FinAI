import { useState } from 'react'
import { Card } from '../../components/Card'
import { SegmentedControl } from '../../components/SegmentedControl'
import { getThemePreference, setThemePreference, type ThemePreference } from '../../lib/theme'

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

/** Light / dark / follow the device. Saved on this device only. */
export function AppearanceSection() {
  const [theme, setTheme] = useState<ThemePreference>(getThemePreference)

  return (
    <Card title="Appearance" description="System follows your device’s light or dark setting. Saved on this device.">
      <SegmentedControl
        className="appearance-control"
        ariaLabel="Appearance"
        value={theme}
        options={OPTIONS}
        onChange={(next) => {
          setTheme(next)
          setThemePreference(next)
        }}
      />
    </Card>
  )
}
