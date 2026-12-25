import { FieldSelect } from '../../components/FieldSelect'
import { FieldDatePicker } from '../../components/FieldDatePicker'
import { useCurrencies } from '../../hooks/useCurrencies'
import type { PaymentValues } from './payment'

interface PaymentFieldsProps {
  values: PaymentValues
  onChange: (values: PaymentValues) => void
  /** Who can pay or be paid: a group's members, or you and the person. */
  parties: { value: string; label: string }[]
  /** The amount and currency come from the user's transaction. */
  lockMoney?: boolean
  lockFrom?: boolean
  lockTo?: boolean
}

/**
 * The fields of a payment, the same in a group and with a person: amount and
 * currency, from and to, an optional note and the date. With two parties,
 * picking who paid sets who got it.
 */
export function PaymentFields({ values, onChange, parties, lockMoney = false, lockFrom = false, lockTo = false }: PaymentFieldsProps) {
  const { options: currencyOptions } = useCurrencies()
  const set = (patch: Partial<PaymentValues>) => onChange({ ...values, ...patch })
  const setFrom = (from: string) => {
    const other = parties.length === 2 ? parties.find((p) => p.value !== from)?.value : undefined
    set({ from, to: other ?? (values.to === from ? '' : values.to) })
  }
  return (
    <>
      <div className="field-row field-row--amount">
        <label>
          Amount
          <input
            type="text"
            inputMode="decimal"
            required
            value={values.amount}
            placeholder="0.00"
            readOnly={lockMoney}
            data-autofocus
            onChange={(e) => set({ amount: e.target.value })}
          />
        </label>
        <label>
          Currency
          <FieldSelect value={values.currencyCode} options={currencyOptions} onChange={(currencyCode) => set({ currencyCode })} disabled={lockMoney} aria-label="Currency" />
        </label>
      </div>
      <div className="field-row">
        <label>
          From
          <FieldSelect value={values.from} options={parties} onChange={setFrom} required aria-label="Who paid" disabled={lockFrom} />
        </label>
        <label>
          To
          <FieldSelect
            value={values.to}
            options={parties.filter((o) => o.value !== values.from)}
            onChange={(to) => set({ to })}
            required
            aria-label="Who got paid"
            disabled={lockTo || parties.length === 2}
          />
        </label>
      </div>
      <div className="field-row">
        <label>
          Note (optional)
          <input type="text" maxLength={200} value={values.note} placeholder="e.g. Cash, e-transfer" onChange={(e) => set({ note: e.target.value })} />
        </label>
        <label>
          Date
          <FieldDatePicker required value={values.date} onChange={(date) => set({ date })} />
        </label>
      </div>
    </>
  )
}
