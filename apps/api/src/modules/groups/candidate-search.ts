/**
 * An ILIKE pattern matching `query` anywhere in a description, with LIKE's
 * wildcards (`%`, `_`) and its escape character taken literally. Null for a
 * blank query (no search).
 */
export function containsPattern(query: string | undefined): string | null {
  const term = query?.trim()
  if (!term) return null
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}
