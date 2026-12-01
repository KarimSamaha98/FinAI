import { z } from "zod";
import { CurrencyCodeSchema } from "./currency.js";
import { DisplayRowSchema } from "./transaction.js";

/**
 * People: sharing transactions with people, and the balance with each.
 *
 * A transaction shared with people has a share per person: a pending payment
 * request, signed like a balance (+ they owe the user: the transaction was
 * money out; − the user owes them: money in that was partly theirs), until
 * the transaction that pays it is matched. A share is paid whole, by one
 * transaction; one transaction can pay several shares (an e-transfer
 * covering two dinners) as long as they fit inside it.
 *
 *   balance with a person        = Σ their unpaid shares
 *   real view of the transaction = its amount + Σ its shares (the user's part)
 *   real view of a payment       = its amount − Σ the shares it paid
 *
 * Only amounts are stored; equal / amount / percent is the editor's
 * calculator (computeSplit). Letting someone off is removing their unpaid share.
 * The web shows a shared transaction as a group: the transaction, each
 * payment as a real transaction, and what's still owed as pending.
 */

export const SplitModeSchema = z.enum(["equal", "amount", "percent"]);
export type SplitMode = z.infer<typeof SplitModeSchema>;

// ── Contacts ───────────────────────────────────────────────────────────────

export const ContactSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string(),
  createdAt: z.string().datetime(),
});
export type Contact = z.infer<typeof ContactSchema>;

export const CreateContactInputSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
});
export type CreateContactInput = z.infer<typeof CreateContactInputSchema>;

export const UpdateContactInputSchema = CreateContactInputSchema;
export type UpdateContactInput = z.infer<typeof UpdateContactInputSchema>;

// ── Shares and payments ────────────────────────────────────────────────────

/** The transaction that paid a share (in full). */
export const SharePaymentSchema = z.object({
  transactionId: z.string().uuid(),
  date: z.string().date(),
  description: z.string(),
  /** The whole payment transaction's amount (it may pay other shares too). */
  transactionAmount: z.number(),
  accountId: z.string().uuid().nullable(),
});
export type SharePayment = z.infer<typeof SharePaymentSchema>;

/** One person's share of a transaction, and what paid it. */
export const PersonShareSchema = z.object({
  shareId: z.string().uuid(),
  contactId: z.string().uuid(),
  contactName: z.string(),
  /** Signed like a balance: + they owe the user. */
  amount: z.number(),
  /** Null while pending. */
  payment: SharePaymentSchema.nullable(),
  /** Still pending: the amount while unpaid, 0 once paid. */
  outstanding: z.number(),
});
export type PersonShare = z.infer<typeof PersonShareSchema>;

/** A transaction shared with people, as the web shows it: a group. */
export const SplitGroupSchema = z.object({
  transaction: z.object({
    id: z.string().uuid(),
    date: z.string().date(),
    description: z.string(),
    amount: z.number(),
    currencyCode: CurrencyCodeSchema,
    accountId: z.string().uuid().nullable(),
    categoryId: z.string().uuid().nullable(),
  }),
  /** The user's part, signed like the transaction: amount + Σ shares. */
  myShare: z.number(),
  shares: z.array(PersonShareSchema),
});
export type SplitGroup = z.infer<typeof SplitGroupSchema>;

/**
 * Replaces the people a transaction is shared with, and what paid each share.
 * Amounts are magnitudes (the server signs them). No shares = not shared.
 */
export const SaveSplitInputSchema = z.object({
  shares: z
    .array(
      z.object({
        contactId: z.string().uuid(),
        amount: z.number().positive(),
        /** The transaction that paid this share in full; null while pending. */
        paidByTransactionId: z.string().uuid().nullable().default(null),
      }),
    )
    .max(30),
});
export type SaveSplitInput = z.input<typeof SaveSplitInputSchema>;
export type SaveSplitData = z.output<typeof SaveSplitInputSchema>;

// ── Balances ───────────────────────────────────────────────────────────────

export const PersonBalanceSchema = z.object({
  currencyCode: CurrencyCodeSchema,
  /** Signed: positive = they owe the user, negative = the user owes them. */
  amount: z.number(),
});
export type PersonBalance = z.infer<typeof PersonBalanceSchema>;

export const PersonSummarySchema = z.object({
  contact: ContactSchema,
  homeCurrencyCode: CurrencyCodeSchema,
  /** All balances converted at today's rate and netted. */
  net: z.number(),
  /** Non-zero balances per currency. */
  balances: z.array(PersonBalanceSchema),
});
export type PersonSummary = z.infer<typeof PersonSummarySchema>;

export const PeopleSummarySchema = z.object({
  homeCurrencyCode: CurrencyCodeSchema,
  /** People with an open balance, largest first. */
  people: z.array(PersonSummarySchema),
});
export type PeopleSummary = z.infer<typeof PeopleSummarySchema>;

/** A person's share of one transaction, for their page. */
export const PersonShareItemSchema = z.object({
  shareId: z.string().uuid(),
  transactionId: z.string().uuid(),
  date: z.string().date(),
  description: z.string(),
  currencyCode: CurrencyCodeSchema,
  /** Signed like a balance (+ they owe the user). */
  amount: z.number(),
  /** Null while pending. */
  payment: SharePaymentSchema.nullable(),
  /** Still pending: the amount while unpaid, 0 once paid. */
  outstanding: z.number(),
});
export type PersonShareItem = z.infer<typeof PersonShareItemSchema>;

export const PersonDetailSchema = z.object({
  summary: PersonSummarySchema,
  /** Newest first. */
  shares: z.array(PersonShareItemSchema),
  /**
   * Every transaction with them, in full and newest first: each expense
   * shared with them and each payment that paid back their shares.
   */
  transactions: z.array(DisplayRowSchema),
});
export type PersonDetail = z.infer<typeof PersonDetailSchema>;

// ── Settle up ──────────────────────────────────────────────────────────────

/**
 * - forgive: let go of everything still pending with them (their unpaid
 *   shares are removed).
 * - match: an existing transaction pays these shares of theirs, in full.
 * - new: record that payment as a new transaction on an account (for at
 *   least what the shares come to), then match it.
 */
export const SettleUpInputSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("forgive") }),
  z.object({
    method: z.literal("match"),
    transactionId: z.string().uuid(),
    shareIds: z.array(z.string().uuid()).min(1).max(100),
  }),
  z.object({
    method: z.literal("new"),
    accountId: z.string().uuid(),
    amount: z.number().positive(),
    date: z.string().date(),
    description: z.string().trim().min(1).max(200),
    shareIds: z.array(z.string().uuid()).min(1).max(100),
  }),
]);
export type SettleUpInput = z.infer<typeof SettleUpInputSchema>;

/** A transaction that could be a payment: the right direction, with some of it not paying a share yet. */
export const SettleUpCandidateSchema = z.object({
  id: z.string().uuid(),
  date: z.string().date(),
  description: z.string(),
  amount: z.number(),
  /** What's not paying a share yet, signed like amount. */
  available: z.number(),
  currencyCode: CurrencyCodeSchema,
  accountId: z.string().uuid().nullable(),
  accountName: z.string().nullable(),
});
export type SettleUpCandidate = z.infer<typeof SettleUpCandidateSchema>;

// ── Calculations shared by the web and the API ─────────────────────────────

const toCents = (amount: number) => Math.round(amount * 100);
const fromCents = (cents: number) => cents / 100;

/** A shared transaction in the real view: its amount plus what people owe for it (the user's part). */
export function splitNet(transactionAmount: number, shares: number[]): number {
  return fromCents(toCents(transactionAmount) + shares.reduce((sum, s) => sum + toCents(s), 0));
}

/**
 * Whether shares (signed like balances) fit on a transaction: each the
 * opposite sign of the transaction, together no more than its amount.
 */
export function sharesProblem(transactionAmount: number, shares: number[]): null | "zero_amount" | "wrong_sign" | "over_total" {
  if (shares.length === 0) return null;
  if (toCents(transactionAmount) === 0) return "zero_amount";
  if (shares.some((s) => toCents(s) === 0 || Math.sign(s) === Math.sign(transactionAmount))) return "wrong_sign";
  const total = shares.reduce((sum, s) => sum + Math.abs(toCents(s)), 0);
  return total > Math.abs(toCents(transactionAmount)) ? "over_total" : null;
}

/** Whether shares paid by one transaction (magnitudes) fit inside it. */
export function allocationProblem(transactionAmount: number, parts: number[]): null | "over_amount" {
  const total = parts.reduce((sum, p) => sum + toCents(p), 0);
  return total > toCents(Math.abs(transactionAmount)) ? "over_amount" : null;
}

/**
 * Which shares a payment of `available` (a magnitude) covers, in order
 * (oldest first): each is taken whole if it still fits in what's left, so a
 * smaller later one can be taken after a bigger one is skipped.
 */
export function pickSharesInOrder(available: number, owed: number[]): boolean[] {
  let left = toCents(Math.abs(available));
  return owed.map((o) => {
    const need = toCents(Math.abs(o));
    if (need === 0 || need > left) return false;
    left -= need;
    return true;
  });
}

export interface SplitComputation {
  /** The user's portion (what the others don't take). */
  myShare: number;
  /** Each participant's portion, in input order. */
  shares: number[];
  /** null when the split is usable; otherwise why not. */
  problem: null | "over_total" | "zero_share" | "percent_over_100" | "no_shares";
}

/**
 * Divides `total` (a magnitude) between the user and `participants`, to the
 * cent. Everyone else's portion is truncated to the cent and the user absorbs
 * the leftover cents — unless the user takes no part (weight 0, or
 * percentages adding to 100), in which case the leftover cents go to the
 * participants one by one. Typed amounts are used as entered.
 * - equal: each participant weighs 1, the user `myValue` (1 or 0).
 * - amount: participants' values are amounts; the user gets what's left.
 * - percent: participants' values are percentages; the user gets the rest.
 */
export function computeSplit(total: number, mode: SplitMode, participants: number[], options: { myValue?: number } = {}): SplitComputation {
  const totalCents = toCents(Math.abs(total));
  const myValue = options.myValue ?? 1;
  let shareCents: number[];
  let problem: SplitComputation["problem"] = null;
  let userTakesNothing = false;

  if (mode === "amount") {
    shareCents = participants.map((value) => toCents(value));
  } else if (mode === "percent") {
    const percentTotal = participants.reduce((sum, value) => sum + value, 0);
    if (percentTotal > 100 + 1e-9) problem = "percent_over_100";
    userTakesNothing = Math.abs(percentTotal - 100) < 1e-9;
    shareCents = participants.map((value) => Math.floor((totalCents * value) / 100));
  } else {
    const weights = participants.map(() => 1);
    const myWeight = myValue > 0 ? 1 : 0;
    const weightTotal = weights.length + myWeight;
    if (weightTotal <= 0) {
      return { myShare: fromCents(totalCents), shares: participants.map(() => 0), problem: "no_shares" };
    }
    userTakesNothing = myWeight === 0;
    shareCents = weights.map((w) => Math.floor((totalCents * w) / weightTotal));
  }

  if (userTakesNothing && !problem) {
    // Hand the leftover cents to the participants who have a share.
    let leftover = totalCents - shareCents.reduce((sum, c) => sum + c, 0);
    for (let i = 0; leftover > 0 && i < shareCents.length * 2; i++) {
      const index = i % shareCents.length;
      if (shareCents[index] > 0 || participants[index] > 0 || mode === "equal") {
        shareCents[index] += 1;
        leftover -= 1;
      }
    }
  }

  const othersCents = shareCents.reduce((sum, c) => sum + c, 0);
  const myCents = totalCents - othersCents;
  if (!problem && myCents < 0) problem = "over_total";
  if (!problem && shareCents.some((c) => c <= 0)) problem = "zero_share";
  return { myShare: fromCents(myCents), shares: shareCents.map(fromCents), problem };
}

/**
 * A person's share of a group, signed like a balance: the opposite sign of
 * the group's own money. An expense (−) split → they owe the user (+); money
 * in (+) they lent → the user owes them (−).
 */
export function shareAmount(groupTotal: number, portion: number): number {
  const cents = toCents(Math.abs(portion));
  return fromCents(groupTotal < 0 ? cents : -cents);
}
