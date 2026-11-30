import { CARD_COLOR_PALETTE, type AccountType } from 'shared-types'
import { AccountMark } from './AccountMark'

interface AccountColorPickerProps {
  name: string
  type: AccountType
  color: string
  disabled?: boolean
  onChange: (color: string) => void
}

/**
 * Picks the colour that marks an account in tiles, pickers and transaction
 * rows, with a live preview of the mark. Eight distinct defaults plus a custom
 * colour. Shared by "New account" and account settings.
 */
export function AccountColorPicker({ name, type, color, disabled, onChange }: AccountColorPickerProps) {
  const isCustomColor = !(CARD_COLOR_PALETTE as readonly string[]).includes(color)

  return (
    <fieldset className="account-color-picker" disabled={disabled}>
      <legend className="field-label">Colour</legend>
      <div className="account-color-picker-row">
        <span className="account-color-picker-preview">
          <AccountMark type={type} color={color} size="md" />
          <span>{name || 'Account name'}</span>
        </span>
        <div className="swatches">
          {CARD_COLOR_PALETTE.map((swatch) => (
            <button
              key={swatch}
              type="button"
              className={`swatch${swatch === color ? ' is-selected' : ''}`}
              style={{ background: swatch }}
              aria-label={`Colour ${swatch}`}
              aria-pressed={swatch === color}
              onClick={() => onChange(swatch)}
            />
          ))}
          <label className={`swatch swatch--custom${isCustomColor ? ' is-selected' : ''}`} style={isCustomColor ? { background: color } : undefined} title="Custom colour">
            <span aria-hidden="true">{isCustomColor ? '' : '+'}</span>
            <input type="color" aria-label="Custom colour" className="visually-hidden" value={color} onChange={(e) => onChange(e.target.value)} />
          </label>
        </div>
      </div>
    </fieldset>
  )
}
