interface SpinnerProps {
  /** Diameter in px. */
  size?: number
  /** inherit: draws in the current text colour (inside buttons). */
  tone?: 'muted' | 'inherit'
}

/** An indeterminate activity indicator. Decorative: pair it with text or use LoadingState. */
export function Spinner({ size = 20, tone = 'muted' }: SpinnerProps) {
  return <span className={`spinner${tone === 'inherit' ? ' spinner--inherit' : ''}`} style={{ width: size, height: size }} aria-hidden="true" />
}

interface LoadingStateProps {
  /** What is loading, read by screen readers and shown under the spinner. */
  label?: string
  /** Fill the viewport (route-level loading) instead of a block in the page. */
  fullscreen?: boolean
}

/** A centred spinner with a short label, announced politely to assistive tech. */
export function LoadingState({ label = 'Loading…', fullscreen = false }: LoadingStateProps) {
  return (
    <div className={['loading-state', fullscreen && 'loading-state--fullscreen'].filter(Boolean).join(' ')} role="status">
      <Spinner size={24} />
      <span>{label}</span>
    </div>
  )
}
