function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}

/**
 * A person's initials in a neutral circle: the Avatar fallback, since
 * contacts have no photos. Neutral on purpose: colour is for categories,
 * money and status, not people.
 */
export function PersonInitials({ name, size = 'md' }: { name: string; size?: 'md' | 'lg' }) {
  return (
    <span className={`avatar avatar-fallback person-initials${size === 'lg' ? ' is-lg' : ''}`} aria-hidden="true">
      {initialsOf(name)}
    </span>
  )
}
