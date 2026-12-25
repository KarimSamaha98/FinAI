import type { PaymentRecord } from 'shared-types'

/** A payment's form values, the same in a group and with a person (PaymentFields). */
export interface PaymentValues {
  amount: string
  currencyCode: string
  /** Who paid (a group member id, or 'you' / 'them' with a person). */
  from: string
  /** Who got it. */
  to: string
  note: string
  date: string
}

/** Whether the fields make a payment: an amount above zero, a currency, a date, and two different people. */
export function paymentValid(values: PaymentValues): boolean {
  return Number(values.amount) > 0 && !!values.currencyCode && !!values.date && !!values.from && !!values.to && values.from !== values.to
}

/** The form's values for a payment with a person ('you' / 'them' as from and to). */
export function personPaymentValues(payment: Pick<PaymentRecord, 'theyPaid' | 'amount' | 'currencyCode' | 'date' | 'description'>): PaymentValues {
  return {
    amount: payment.amount ? String(payment.amount) : '',
    currencyCode: payment.currencyCode,
    from: payment.theyPaid ? 'them' : 'you',
    to: payment.theyPaid ? 'you' : 'them',
    note: payment.description === 'Payment' ? '' : payment.description,
    date: payment.date,
  }
}

/** The two parties of a payment with a person. */
export function personParties(name: string) {
  return [
    { value: 'them', label: name },
    { value: 'you', label: 'You' },
  ]
}

/** The API input from the form. */
export function personPaymentInput(values: PaymentValues) {
  return { theyPaid: values.from === 'them', amount: Number(values.amount), currencyCode: values.currencyCode, date: values.date, description: values.note.trim() }
}
