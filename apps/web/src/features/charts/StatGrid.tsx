import { Stat, StatGroup, type StatTone } from '../../components/Stat'

export interface StatTileItem {
  key: string
  /** Small muted label above the value, e.g. "Total expense". */
  label: string
  /** Large primary value, e.g. "$4,200" or "+23%". */
  value: string
  /** How the value reads (see Stat). */
  tone?: StatTone
}

/** A row of stat tiles from plain data. */
export function StatTiles({ items }: { items: StatTileItem[] }) {
  return (
    <StatGroup>
      {items.map(({ key, label, value, tone }) => (
        <Stat key={key} label={label} value={value} tone={tone} />
      ))}
    </StatGroup>
  )
}
