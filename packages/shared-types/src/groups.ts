import { z } from "zod";
import { CurrencyCodeSchema } from "./currency.js";

/**
 * A group links the user's own transactions, whole, one group per transaction:
 * - link: a purchase and its refund, anything else that nets out (one currency);
 * - transfer: money moving between the user's own accounts (to savings, paying
 *   a credit card): at least one out and one in across two or more accounts,
 *   and the sides can be in different currencies. Its net is in the home
 *   currency: what's left is an FX difference or a fee.
 *
 * Sharing a transaction with people is not a group in the database (see
 * people.ts: shares and their payments); the web shows it as one.
 */

export const GroupKindSchema = z.enum(["link", "transfer"]);
export type GroupKind = z.infer<typeof GroupKindSchema>;

export const GroupMemberSchema = z.object({
  transactionId: z.string().uuid(),
  amount: z.number(),
  /** The transaction's currency: the group's, except across a transfer's sides. */
  currencyCode: CurrencyCodeSchema,
  date: z.string().date(),
  description: z.string(),
  accountId: z.string().uuid().nullable(),
  categoryId: z.string().uuid().nullable(),
});
export type GroupMember = z.infer<typeof GroupMemberSchema>;

export const GroupSchema = z.object({
  id: z.string().uuid(),
  kind: GroupKindSchema,
  label: z.string().nullable(),
  /** The label, or the main transaction's description. */
  description: z.string(),
  currencyCode: CurrencyCodeSchema,
  /** The main transaction's date (a transfer's: the biggest money going out). */
  date: z.string().date(),
  /** The transaction with the largest amount (a transfer's: biggest out); its category and date stand for the group. */
  anchorTransactionId: z.string().uuid(),
  anchorCategoryId: z.string().uuid().nullable(),
  /** In currencyCode. A transfer across currencies: the home-currency difference, in the anchor's currency (null without rates). */
  net: z.number().nullable(),
  members: z.array(GroupMemberSchema),
});
export type Group = z.infer<typeof GroupSchema>;

/** Links the user's own transactions (a purchase and its refund). Saving an existing link with fewer than two unlinks it. */
export const SaveLinkInputSchema = z.object({
  label: z.string().trim().max(200).nullable().default(null),
  transactionIds: z.array(z.string().uuid()).min(1).max(50),
});
export type SaveLinkInput = z.input<typeof SaveLinkInputSchema>;
export type SaveLinkData = z.output<typeof SaveLinkInputSchema>;

/** A transaction that can be linked: not in a group, not shared with people, not split across months. */
export const GroupCandidateSchema = z.object({
  id: z.string().uuid(),
  date: z.string().date(),
  description: z.string(),
  amount: z.number(),
  /** What's free to use, signed like amount (all of it, for groups). */
  available: z.number(),
  currencyCode: CurrencyCodeSchema,
  accountId: z.string().uuid().nullable(),
  accountName: z.string().nullable(),
  categoryId: z.string().uuid().nullable(),
});
export type GroupCandidate = z.infer<typeof GroupCandidateSchema>;

/** Matches transactions as a transfer between the user's own accounts. */
export const SaveTransferInputSchema = z.object({
  label: z.string().trim().max(200).nullable().default(null),
  transactionIds: z.array(z.string().uuid()).min(2).max(10),
});
export type SaveTransferInput = z.input<typeof SaveTransferInputSchema>;
export type SaveTransferData = z.output<typeof SaveTransferInputSchema>;

/** A transaction that could be the other side of a transfer. */
export const TransferCandidateSchema = GroupCandidateSchema.extend({
  /** Same currency and amount, a few days apart: most likely the other side. */
  likely: z.boolean(),
});
export type TransferCandidate = z.infer<typeof TransferCandidateSchema>;

// ── Calculations shared by the web and the API ─────────────────────────────

const toCents = (amount: number) => Math.round(amount * 100);

/** Days apart a transfer's two sides can be and still count as a likely match. */
export const TRANSFER_LIKELY_DAYS = 7;

/**
 * How well `candidate` fits as the other side of a transfer from `source`
 * (lower is better), or null when it can't be: same direction, same account,
 * or no account. Likely matches (same currency and amount, within a week)
 * rank first, then everything else by how close it is in date.
 */
export function transferFit(
  source: { amount: number; currencyCode: string; accountId: string | null; date: string },
  candidate: { amount: number; currencyCode: string; accountId: string | null; date: string },
): { score: number; likely: boolean } | null {
  if (source.amount === 0 || candidate.amount === 0) return null;
  if (Math.sign(source.amount) === Math.sign(candidate.amount)) return null;
  if (!source.accountId || !candidate.accountId || source.accountId === candidate.accountId) return null;
  const days = Math.abs(Date.parse(source.date) - Date.parse(candidate.date)) / 86_400_000;
  const sameCurrency = source.currencyCode === candidate.currencyCode;
  const sameAmount = sameCurrency && toCents(Math.abs(source.amount)) === toCents(Math.abs(candidate.amount));
  const likely = sameAmount && days <= TRANSFER_LIKELY_DAYS;
  return { score: (likely ? 0 : 1000) + days, likely };
}
