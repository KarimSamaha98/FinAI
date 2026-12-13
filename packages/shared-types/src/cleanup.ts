import { z } from "zod";
import { CurrencyCodeSchema } from "./currency.js";

/**
 * Bulk clean-up of transactions: grouping uncategorized rows by merchant, and
 * finding duplicates. Shared so the web groups rows the same way the API
 * (and its tests) describe them.
 */

/** Province / state / country codes a card export appends to a merchant ("… GUELPH ON"). */
const REGION_CODES = new Set([
  "on", "qc", "bc", "ab", "mb", "sk", "ns", "nb", "nl", "pe", "yt", "nt", "nu",
  "ca", "can", "us", "usa",
]);

/**
 * A merchant's grouping key, built from a bank description: case, accents,
 * punctuation, store and reference numbers, and a trailing ", CITY" or
 * province code are ignored, so "TIM HORTONS #4123", "Tim Hortons" and
 * "TIM HORTONS, KITCHENER ON" all become "tim hortons". Falls back to the
 * trimmed, lower-cased description when nothing else is left.
 */
export function merchantKey(description: string): string {
  const fallback = description.trim().toLowerCase();
  let text = description.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  // A short tail after the last comma is a place: "MERCHANT, CITY", "MERCHANT, CITY ON",
  // or "MERCHANT CITY, ON" — where the tail is just a province, the word before it is the city.
  const comma = text.lastIndexOf(",");
  if (comma > 0) {
    const tail = text.slice(comma + 1).trim().split(/\s+/).filter(Boolean);
    if (tail.length === 1 && REGION_CODES.has(tail[0].replace(/\./g, ""))) {
      text = text.slice(0, comma).replace(/\s*\S+\s*$/, "");
    } else if (tail.length > 0 && tail.length <= 3) {
      text = text.slice(0, comma);
    }
  }

  text = text.replace(/['’`]/g, "").replace(/[^a-z0-9&]+/g, " ");
  const tokens = text.split(" ").filter((token) => token.length > 0 && !/\d/.test(token));
  while (tokens.length > 1 && REGION_CODES.has(tokens[tokens.length - 1])) tokens.pop();

  return tokens.join(" ") || fallback;
}

/**
 * Descriptions that say how money moved rather than who it went to (e-transfers,
 * deposits, interest…). The same description can mean different things, so the
 * clean-up page offers these split by amount first: $1,200 every month is
 * probably rent; $40 once is probably a friend.
 */
export function isGenericDescription(key: string): boolean {
  return /\b(e transfer|etransfer|interac|transfer|deposit|withdrawal|withdraw|payment|interest|cheque|atm|fee|fees)\b/.test(key);
}

/** One transaction in a duplicate set. */
export const DuplicateTransactionSchema = z.object({
  id: z.string().uuid(),
  categoryId: z.string().uuid().nullable(),
  importRunId: z.string().uuid().nullable(),
  createdAt: z.string().datetime(),
  /** In a link/transfer, or shared with people: deleting it would undo that too, so it's kept over plain copies. */
  isLinked: z.boolean(),
});
export type DuplicateTransaction = z.infer<typeof DuplicateTransactionSchema>;

/**
 * Two or more transactions on the same account with the same date, amount and
 * description (case and spacing ignored). Not necessarily a mistake: two
 * transit fares in a day look exactly like this.
 */
export const DuplicateSetSchema = z.object({
  key: z.string(),
  accountId: z.string().uuid().nullable(),
  date: z.string().date(),
  amount: z.number(),
  currencyCode: CurrencyCodeSchema,
  description: z.string(),
  /** The copy to keep first: categorized, then linked/shared, then the oldest. */
  transactions: z.array(DuplicateTransactionSchema).min(2),
});
export type DuplicateSet = z.infer<typeof DuplicateSetSchema>;

/** "Not duplicates": these transactions stop being offered as a duplicate set. */
export const DismissDuplicatesInputSchema = z.object({
  transactionIds: z.array(z.string().uuid()).min(1).max(1000),
});
export type DismissDuplicatesInput = z.infer<typeof DismissDuplicatesInputSchema>;

/** Permanently delete several transactions at once (e.g. the extra copies of duplicates). */
export const DeleteTransactionsInputSchema = z.object({
  transactionIds: z.array(z.string().uuid()).min(1).max(1000),
});
export type DeleteTransactionsInput = z.infer<typeof DeleteTransactionsInputSchema>;
