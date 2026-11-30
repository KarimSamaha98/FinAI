/** Under the name: paid, or still pending. */
export function personStatusText(share: number, paid: boolean): string {
  const theyOwe = share > 0
  if (paid) return theyOwe ? 'Paid' : 'You paid them'
  return theyOwe ? 'Pending payment' : 'You owe them'
}
