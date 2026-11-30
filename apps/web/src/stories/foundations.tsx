/**
 * Specimen components for the Foundations docs pages. They read the live CSS
 * custom properties, so the docs can never drift from the app.
 */
import type { CSSProperties, ReactNode } from 'react'
import * as Icons from '../components/icons'
import { CategoryIcon } from '../components/categoryIcons'
import { BrandMark } from '../components/BrandMark'
import { CATEGORY_ICON_KEYS, DEFAULT_CATEGORY_ICON } from '../lib/categoryIconKeys'

export interface TokenSpec {
  token: string
  use: string
}

/** One swatch per token, its light and dark values side by side. */
export function ColorSwatches({ tokens }: { tokens: TokenSpec[] }) {
  return (
    <div className="sb-swatches">
      {tokens.map(({ token, use }) => (
        <div key={token} className="sb-swatch">
          <div className="sb-swatch-chips">
            {(['light', 'dark'] as const).map((scheme) => (
              <div
                key={scheme}
                className="sb-swatch-chip"
                style={{ colorScheme: scheme, background: `var(${token})`, color: scheme === 'light' ? '#0006' : '#fff9' } as CSSProperties}
              >
                {scheme}
              </div>
            ))}
          </div>
          <div className="sb-swatch-meta">
            <code>{token}</code>
            <span>{use}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

const TYPE_STYLES = [
  ['--type-large-title', 'Page title', 'PageHeader title (26px, Figtree)'],
  ['--type-title-1', 'Title 1', 'Auth titles, balance figures'],
  ['--type-title-2', 'Title 2', 'Stat values'],
  ['--type-title-3', 'Title 3', 'Dialog titles, Insights period sentence'],
  ['--type-headline', 'Headline', 'Card titles, amounts in lists'],
  ['--type-body', 'Body', 'Default text, form fields (14px)'],
  ['--type-callout', 'Callout', 'Buttons, menu items, list rows'],
  ['--type-subhead', 'Subhead', 'Field labels, descriptions, filters'],
  ['--type-footnote', 'Footnote', 'Card descriptions, hints, meta'],
  ['--type-caption-1', 'Caption 1', 'Chips, tooltip titles'],
  ['--type-caption-2', 'Caption 2', 'Smallest labels (date month)'],
] as const

export function TypeScale() {
  return (
    <div className="sb-stack" style={{ margin: '1rem 0 2rem' }}>
      {TYPE_STYLES.map(([token, name, use]) => (
        <div key={token} style={{ display: 'grid', gridTemplateColumns: '12rem 1fr', gap: '1rem', alignItems: 'baseline' }}>
          <div>
            <div className="sb-label">{token}</div>
            <div style={{ font: 'var(--type-caption-1)', color: 'var(--text-muted)' }}>{use}</div>
          </div>
          <div style={{ font: `var(${token})`, color: 'var(--text)' }}>{name}: Where your money went</div>
        </div>
      ))}
    </div>
  )
}

export function SpaceScale() {
  return (
    <div className="sb-stack" style={{ margin: '1rem 0 2rem', gap: '0.5rem' }}>
      {[1, 2, 3, 4, 5, 6, 7].map((n) => (
        <div key={n} className="sb-row">
          <span className="sb-label" style={{ width: '6rem' }}>--space-{n}</span>
          <span style={{ width: `var(--space-${n})`, height: '0.75rem', background: 'var(--accent)', borderRadius: 3 }} />
        </div>
      ))}
    </div>
  )
}

export function RadiusScale() {
  return (
    <div className="sb-row" style={{ margin: '1rem 0 2rem', gap: '1rem' }}>
      {['xs', 'sm', 'md', 'lg', 'xl', 'sheet', 'full'].map((r) => (
        <div key={r} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem' }}>
          <span style={{ width: 72, height: 72, borderRadius: `var(--radius-${r})`, background: 'var(--surface)', boxShadow: 'inset 0 0 0 1.5px var(--accent)' }} />
          <span className="sb-label">--radius-{r}</span>
        </div>
      ))}
    </div>
  )
}

export function ElevationScale() {
  return (
    <div className="sb-row" style={{ margin: '1rem 0 2rem', gap: '1.5rem', padding: '1.5rem', background: 'var(--bg)', borderRadius: 'var(--radius-lg)' }}>
      {['xs', 'sm', 'md'].map((e) => (
        <div key={e} style={{ width: 140, height: 90, borderRadius: 'var(--radius-lg)', background: 'var(--surface-raised)', boxShadow: `var(--shadow-${e})`, display: 'grid', placeItems: 'center' }}>
          <span className="sb-label">--shadow-{e}</span>
        </div>
      ))}
      <div style={{ width: 140, height: 90, borderRadius: 'var(--radius-lg)', background: 'var(--overlay-bg)', border: '1px solid var(--overlay-border)', boxShadow: 'var(--overlay-shadow)', display: 'grid', placeItems: 'center' }}>
        <span className="sb-label">overlay</span>
      </div>
    </div>
  )
}

function IconTile({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem', width: '6.5rem', padding: '0.75rem 0.25rem', borderRadius: 'var(--radius-md)', background: 'var(--surface)', color: 'var(--text)' }}>
      {children}
      <span className="sb-label" style={{ textAlign: 'center', fontSize: '0.65rem' }}>{name}</span>
    </div>
  )
}

/** Every app-chrome icon exported from components/icons. */
export function AppIconGallery() {
  const entries = Object.entries(Icons).filter(([, v]) => typeof v === 'function') as [string, () => ReactNode][]
  return (
    <div className="sb-row" style={{ margin: '1rem 0 2rem' }}>
      {entries.map(([name, Icon]) => (
        <IconTile key={name} name={name}>
          <Icon />
        </IconTile>
      ))}
    </div>
  )
}

/** Every category icon a user can pick. */
export function CategoryIconGallery() {
  return (
    <div className="sb-row" style={{ margin: '1rem 0 2rem' }}>
      {[{ key: DEFAULT_CATEGORY_ICON, label: 'Uncategorized' }, ...CATEGORY_ICON_KEYS].map(({ key, label }) => (
        <IconTile key={key} name={`${key} · ${label}`}>
          <CategoryIcon name={key} size={20} />
        </IconTile>
      ))}
    </div>
  )
}

/** A box that animates on hover with the given easing, to feel the curves. */
export function MotionDemo({ easing, duration }: { easing: string; duration: string }) {
  return (
    <div className="sb-motion" style={{ margin: '0.5rem 0 1.5rem' }}>
      <div className="sb-motion-track">
        <span className="sb-motion-dot" style={{ transitionTimingFunction: `var(${easing})`, transitionDuration: `var(${duration})` }} />
      </div>
      <span className="sb-label">
        {easing} · {duration} (hover the track)
      </span>
    </div>
  )
}

/** The brand mark at the sizes it ships at, on light and dark. */
export function BrandSpecimen() {
  const sizes = [16, 28, 36, 64, 128]
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', margin: '1rem 0 2rem' }}>
      {(['light', 'dark'] as const).map((scheme) => (
        <div key={scheme} style={{ colorScheme: scheme, background: 'var(--surface)', border: '1px solid var(--separator)', borderRadius: 'var(--radius-lg)', padding: '1.25rem' }}>
          <div className="sb-row" style={{ alignItems: 'flex-end', gap: '1.25rem' }}>
            {sizes.map((size) => (
              <div key={size} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem' }}>
                <BrandMark size={size} />
                <span className="sb-label">{size}px</span>
              </div>
            ))}
          </div>
          <div className="app-logo" style={{ marginTop: '1rem', paddingLeft: 0 }}>
            <BrandMark size={28} className="app-logo-mark" />
            Frugal AI
          </div>
        </div>
      ))}
    </div>
  )
}
