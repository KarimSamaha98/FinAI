import { CARD_COLOR_PALETTE, type AccountType } from 'shared-types'
import { AccountMark } from './AccountMark'

export const MAX_ACCOUNT_IMAGE_BYTES = 5 * 1024 * 1024
const IMAGE_TYPES = 'image/png,image/jpeg,image/webp'

interface AccountAppearanceEditorProps {
  name: string
  type: AccountType
  color: string
  /** Uploaded logo URL or a local preview; shown in place of the type icon. */
  imageUrl: string | null
  busy?: boolean
  onColorChange: (color: string) => void
  onImageSelected: (file: File) => void
  onRemoveImage: () => void
}

/**
 * How an account is marked in lists and pickers: a colour (a quiet tint behind
 * its icon) and, optionally, a logo image (e.g. the bank's logo). Shared by
 * "New account" and account settings.
 */
export function AccountAppearanceEditor({ name, type, color, imageUrl, busy, onColorChange, onImageSelected, onRemoveImage }: AccountAppearanceEditorProps) {
  const isCustomColor = !(CARD_COLOR_PALETTE as readonly string[]).includes(color)

  return (
    <div className="account-appearance">
      <div className="account-appearance-preview">
        <AccountMark type={type} color={color} imageUrl={imageUrl} size="lg" />
        <span className="account-appearance-name">{name || 'Account name'}</span>
      </div>

      <fieldset className="account-appearance-colors" disabled={busy}>
        <legend className="field-label">Colour</legend>
        <div className="swatches">
          {CARD_COLOR_PALETTE.map((swatch) => (
            <button
              key={swatch}
              type="button"
              className={`swatch${swatch === color ? ' is-selected' : ''}`}
              style={{ background: swatch }}
              aria-label={`Colour ${swatch}`}
              aria-pressed={swatch === color}
              onClick={() => onColorChange(swatch)}
            />
          ))}
          <label className={`swatch swatch--custom${isCustomColor ? ' is-selected' : ''}`} style={isCustomColor ? { background: color } : undefined} title="Custom colour">
            <span aria-hidden="true">{isCustomColor ? '' : '+'}</span>
            <input type="color" aria-label="Custom colour" className="visually-hidden" value={color} onChange={(e) => onColorChange(e.target.value)} />
          </label>
        </div>
      </fieldset>

      <div className="field-group">
        <span className="field-label">Logo (optional)</span>
        <div className="cluster">
          <label className={`btn btn-secondary btn-sm${busy ? ' is-disabled' : ''}`}>
            {imageUrl ? 'Replace logo' : 'Upload logo'}
            <input
              type="file"
              accept={IMAGE_TYPES}
              className="visually-hidden"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) onImageSelected(file)
                e.target.value = ''
              }}
            />
          </label>
          {imageUrl && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onRemoveImage}>
              Remove
            </button>
          )}
          <span className="field-hint">PNG, JPG or WebP, up to 5 MB.</span>
        </div>
      </div>
    </div>
  )
}
