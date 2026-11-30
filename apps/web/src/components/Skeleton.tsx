import type { CSSProperties } from 'react'

interface SkeletonProps {
  width?: CSSProperties['width']
  height?: CSSProperties['height']
  /** 'text' is a line of body copy; 'block' a tile or chart; 'circle' an icon or avatar. */
  shape?: 'text' | 'block' | 'circle'
  className?: string
}

/**
 * A placeholder that holds the space of content still loading, with a soft
 * shimmer (static under Reduce Motion). Hidden from assistive tech: announce
 * loading once with LoadingState or aria-busy on the container.
 */
export function Skeleton({ width, height, shape = 'text', className }: SkeletonProps) {
  return (
    <span
      className={['skeleton', `skeleton--${shape}`, className].filter(Boolean).join(' ')}
      style={{ width, height }}
      aria-hidden="true"
    />
  )
}

/** A stack of skeleton rows shaped like the transaction list. */
export function SkeletonList({ rows = 6 }: { rows?: number }) {
  return (
    <div className="skeleton-list" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton-list-row">
          <Skeleton shape="block" width={36} height={36} />
          <div className="skeleton-list-text">
            <Skeleton width={`${50 + ((i * 17) % 35)}%`} />
            <Skeleton width="30%" height="0.7rem" />
          </div>
          <Skeleton width={72} />
        </div>
      ))}
    </div>
  )
}
