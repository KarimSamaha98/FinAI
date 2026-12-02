import type { ReactNode } from 'react'
import { Stat, StatGroup, type StatTone } from '../../components/Stat'

export interface StatTileItem {
  key: string
  /** Small muted label above the value, e.g. "Spent". */
  label: string
  /** Large primary value, e.g. "$4,200" or "+23%". */
  value: string
  /** How the value reads (see Stat). */
  tone?: StatTone
  /** Small line under the value: a StatDelta or a few words. */
  caption?: ReactNode
}

/** A row of stat tiles from plain data. */
export function StatTiles({ items, columns }: { items: StatTileItem[]; columns?: 2 | 4 }) {
  return (
    <StatGroup columns={columns}>
      {items.map(({ key, label, value, tone, caption }) => (
        <Stat key={key} label={label} value={value} tone={tone} caption={caption} />
      ))}
    </StatGroup>
  )
}
