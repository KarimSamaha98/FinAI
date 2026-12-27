import { z } from "zod";
import { CurrencyCodeSchema } from "./currency.js";

/**
 * Groups: a trip or an event ("Paris Trip", "Roadtrip 2026") that several
 * people keep one tab for, like Splitwise or Tricount. See docs/expense-groups.md.
 *
 * A group is shared: every member who is on Frugal sees the same members and
 * the same ledger. A member is either a Frugal user or just a name (someone
 * not on Frugal yet, who can join later through the group's link and take
 * that name over).
 *
 * The ledger has two kinds of entry, each paid by one member:
 * - cost: an expense, split into parts between members (the payer's own part
 *   included); Σ parts = amount;
 * - payment: one member paying another back (one part: the receiver).
 *
 *   a member's net in the group = Σ what they paid − Σ their parts
 *   (+: the group owes them; −: they owe the group)
 *
 * Nets are per currency. "Settle up" suggests the fewest payments that bring
 * every net to zero (settleSuggestions).
 *
 * A group is not the user's books: only the user's own transactions are. A
 * user can attach one of their transactions to an entry they paid (or a
 * payment they received). In the real view (and Insights), an attached cost
 * counts only the user's part, a payment they made counts in full and one
 * they received counts nothing (entryUserPart), like sharing with people.
 * Net worth counts the user's net in each group.
 */

// ── Groups and members ─────────────────────────────────────────────────────

export const ExpenseGroupMemberSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string(),
  /** This member is the signed-in user. */
  isYou: z.boolean(),
  /** A Frugal user (false: just a name, who can join through the group's link). */
  onFrugal: z.boolean(),
  /** Their Frugal username, when on Frugal. */
  username: z.string().nullable(),
});
export type ExpenseGroupMember = z.infer<typeof ExpenseGroupMemberSchema>;

/** An amount in one currency. */
export const MoneySchema = z.object({ currencyCode: CurrencyCodeSchema, amount: z.number() });
export type Money = z.infer<typeof MoneySchema>;

/** A group in the user's list (GET /expense-groups). */
export const ExpenseGroupSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  /** New expenses default to it. */
  currencyCode: CurrencyCodeSchema,
  memberCount: z.number().int(),
  /** Names of the other members, for a subline. */
  otherNames: z.array(z.string()),
  /** The user's net per currency (+: the group owes them), non-zero only. */
  yourNet: z.array(MoneySchema),
  /** yourNet converted to the home currency at today's rate. */
  yourNetHome: z.number(),
  homeCurrencyCode: CurrencyCodeSchema,
  /** Σ costs per currency. */
  totalSpent: z.array(MoneySchema),
  entryCount: z.number().int(),
  /** The newest entry's date (or when it was made). */
  lastActivity: z.string(),
  archived: z.boolean(),
});
export type ExpenseGroupSummary = z.infer<typeof ExpenseGroupSummarySchema>;

export const ExpenseGroupEntryKindSchema = z.enum(["cost", "payment"]);
export type ExpenseGroupEntryKind = z.infer<typeof ExpenseGroupEntryKindSchema>;

export const ExpenseGroupEntrySchema = z.object({
  id: z.string().uuid(),
  kind: ExpenseGroupEntryKindSchema,
  date: z.string().date(),
  description: z.string(),
  currencyCode: CurrencyCodeSchema,
  /** The whole amount (positive). */
  amount: z.number(),
  paidBy: z.string().uuid(),
  /** Each member's part (a payment: one, the receiver). Positive. */
  parts: z.array(z.object({ memberId: z.string().uuid(), amount: z.number() })),
  /** Who recorded it (a member id; null: they left Frugal). */
  recordedBy: z.string().uuid().nullable(),
  /** Only whoever recorded an entry can change or delete it. */
  recordedByYou: z.boolean(),
  /** The user's own transaction attached to it, if any. */
  yourTransactionId: z.string().uuid().nullable(),
  /** That transaction, to show (only the user's own: other members' stay private, see inAccountsOf). */
  yourTransaction: z
    .object({ id: z.string().uuid(), date: z.string().date(), description: z.string(), accountName: z.string().nullable() })
    .nullable(),
  /** Members who attached one of their transactions to it ("in their accounts"). */
  inAccountsOf: z.array(z.string().uuid()),
});
export type ExpenseGroupEntry = z.infer<typeof ExpenseGroupEntrySchema>;

/** A suggested payment to settle the group: `from` pays `to`. */
export const SettleSuggestionSchema = z.object({
  from: z.string().uuid(),
  to: z.string().uuid(),
  currencyCode: CurrencyCodeSchema,
  amount: z.number(),
});
export type SettleSuggestion = z.infer<typeof SettleSuggestionSchema>;

export const ExpenseGroupDetailSchema = z.object({
  group: ExpenseGroupSummarySchema,
  members: z.array(
    ExpenseGroupMemberSchema.extend({
      /** Their net per currency (+: the group owes them), non-zero only. */
      net: z.array(MoneySchema),
      /** Σ their parts of costs per currency: what the trip cost them. */
      spent: z.array(MoneySchema),
    }),
  ),
  /** The fewest payments that settle everyone, per currency. */
  suggestions: z.array(SettleSuggestionSchema),
  /** Newest first. */
  entries: z.array(ExpenseGroupEntrySchema),
  /** Who opened the group (a member id). */
  createdBy: z.string().uuid().nullable(),
});
export type ExpenseGroupDetail = z.infer<typeof ExpenseGroupDetailSchema>;

/** A member to add: one of the user's People (a connected one joins as themself), or a new name. */
export const NewMemberInputSchema = z.union([
  z.object({ contactId: z.string().uuid() }),
  z.object({ displayName: z.string().trim().min(1).max(80) }),
]);
export type NewMemberInput = z.infer<typeof NewMemberInputSchema>;

export const CreateExpenseGroupInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  currencyCode: CurrencyCodeSchema,
  members: z.array(NewMemberInputSchema).max(50).default([]),
});
export type CreateExpenseGroupInput = z.input<typeof CreateExpenseGroupInputSchema>;
export type CreateExpenseGroupData = z.output<typeof CreateExpenseGroupInputSchema>;

export const UpdateExpenseGroupInputSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  currencyCode: CurrencyCodeSchema.optional(),
  archived: z.boolean().optional(),
});
export type UpdateExpenseGroupInput = z.infer<typeof UpdateExpenseGroupInputSchema>;

export const RenameMemberInputSchema = z.object({ displayName: z.string().trim().min(1).max(80) });
export type RenameMemberInput = z.infer<typeof RenameMemberInputSchema>;

/**
 * An expense or a payment. Parts are magnitudes: a cost's add up to its
 * amount (the payer's own part included); a payment has one, the receiver's,
 * equal to the amount. transactionId: the user's own transaction for it (they
 * must be the payer, or a payment's receiver); its amount and currency must
 * be the entry's.
 */
export const SaveExpenseGroupEntryInputSchema = z.object({
  kind: ExpenseGroupEntryKindSchema,
  date: z.string().date(),
  description: z.string().trim().max(200).default(""),
  currencyCode: CurrencyCodeSchema,
  amount: z.number().positive(),
  paidBy: z.string().uuid(),
  parts: z.array(z.object({ memberId: z.string().uuid(), amount: z.number().positive() })).min(1).max(50),
  transactionId: z.string().uuid().nullable().optional(),
});
export type SaveExpenseGroupEntryInput = z.input<typeof SaveExpenseGroupEntryInputSchema>;
export type SaveExpenseGroupEntryData = z.output<typeof SaveExpenseGroupEntryInputSchema>;

export const LinkEntryTransactionInputSchema = z.object({ transactionId: z.string().uuid() });
export type LinkEntryTransactionInput = z.infer<typeof LinkEntryTransactionInputSchema>;

/** The group's join link (POST /expense-groups/:id/invite). */
export const ExpenseGroupInviteSchema = z.object({ token: z.string() });
export type ExpenseGroupInvite = z.infer<typeof ExpenseGroupInviteSchema>;

/**
 * What the public join page shows (GET /group-invites/:token): the group,
 * who shared the link, its members (so the person can say which one they
 * are), and how much it's tracked so far. Never the entries.
 */
export const ExpenseGroupInvitePreviewSchema = z.object({
  groupName: z.string(),
  invitedBy: z.string(),
  members: z.array(z.object({ id: z.string().uuid(), displayName: z.string(), onFrugal: z.boolean() })),
  entryCount: z.number().int(),
  totalSpent: z.array(MoneySchema),
});
export type ExpenseGroupInvitePreview = z.infer<typeof ExpenseGroupInvitePreviewSchema>;

/** Join a group from its link: as one of its members not on Frugal yet (memberId), or as a new member (displayName). */
export const JoinExpenseGroupInputSchema = z.object({
  memberId: z.string().uuid().optional(),
  displayName: z.string().trim().min(1).max(80).optional(),
});
export type JoinExpenseGroupInput = z.infer<typeof JoinExpenseGroupInputSchema>;

export const JoinExpenseGroupResultSchema = z.object({ groupId: z.string().uuid() });
export type JoinExpenseGroupResult = z.infer<typeof JoinExpenseGroupResultSchema>;

/** A transaction of the user's that could be their side of an entry (or become a new expense). */
export const EntryCandidateSchema = z.object({
  id: z.string().uuid(),
  date: z.string().date(),
  description: z.string(),
  amount: z.number(),
  currencyCode: CurrencyCodeSchema,
  accountId: z.string().uuid().nullable(),
  accountName: z.string().nullable(),
  /** Same amount and currency, within a week. */
  likely: z.boolean(),
});
export type EntryCandidate = z.infer<typeof EntryCandidateSchema>;

// ── Calculations shared by the web and the API ─────────────────────────────

const toCents = (amount: number) => Math.round(amount * 100);
const fromCents = (cents: number) => cents / 100;

/** The parts of an entry the maths needs. */
export interface EntryLike {
  kind: "cost" | "payment";
  currencyCode: string;
  amount: number;
  paidBy: string;
  parts: { memberId: string; amount: number }[];
}

/**
 * Each member's net per currency, in cents: Σ paid − Σ parts (+: the group
 * owes them). Members with nothing in a currency are absent from it.
 */
export function memberNets(entries: EntryLike[]): Map<string, Map<string, number>> {
  const byCurrency = new Map<string, Map<string, number>>();
  for (const entry of entries) {
    const nets = byCurrency.get(entry.currencyCode) ?? new Map<string, number>();
    nets.set(entry.paidBy, (nets.get(entry.paidBy) ?? 0) + toCents(entry.amount));
    for (const part of entry.parts) nets.set(part.memberId, (nets.get(part.memberId) ?? 0) - toCents(part.amount));
    byCurrency.set(entry.currencyCode, nets);
  }
  return byCurrency;
}

/** One member's net per currency (+: the group owes them), non-zero only. */
export function netOf(entries: EntryLike[], memberId: string): Money[] {
  const result: Money[] = [];
  for (const [currencyCode, nets] of memberNets(entries)) {
    const cents = nets.get(memberId) ?? 0;
    if (cents !== 0) result.push({ currencyCode, amount: fromCents(cents) });
  }
  return result.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}

/** Σ a member's parts of costs per currency (what the group cost them), non-zero only. */
export function spentBy(entries: EntryLike[], memberId: string): Money[] {
  const byCurrency = new Map<string, number>();
  for (const entry of entries) {
    if (entry.kind !== "cost") continue;
    for (const part of entry.parts) {
      if (part.memberId === memberId) byCurrency.set(entry.currencyCode, (byCurrency.get(entry.currencyCode) ?? 0) + toCents(part.amount));
    }
  }
  return [...byCurrency].filter(([, c]) => c !== 0).map(([currencyCode, c]) => ({ currencyCode, amount: fromCents(c) }));
}

/** Σ costs per currency. */
export function totalSpent(entries: EntryLike[]): Money[] {
  const byCurrency = new Map<string, number>();
  for (const entry of entries) {
    if (entry.kind === "cost") byCurrency.set(entry.currencyCode, (byCurrency.get(entry.currencyCode) ?? 0) + toCents(entry.amount));
  }
  return [...byCurrency].map(([currencyCode, c]) => ({ currencyCode, amount: fromCents(c) })).sort((a, b) => b.amount - a.amount);
}

/**
 * The fewest payments (in practice) that bring every net to zero, per
 * currency: the biggest debtor pays the biggest creditor, repeatedly. At most
 * members − 1 payments per currency. Deterministic (ties by member id).
 */
export function settleSuggestions(entries: EntryLike[]): SettleSuggestion[] {
  const result: SettleSuggestion[] = [];
  const currencies = [...memberNets(entries)].sort(([a], [b]) => a.localeCompare(b));
  for (const [currencyCode, nets] of currencies) {
    const creditors = [...nets].filter(([, c]) => c > 0).map(([id, c]) => ({ id, c }));
    const debtors = [...nets].filter(([, c]) => c < 0).map(([id, c]) => ({ id, c: -c }));
    const order = (a: { id: string; c: number }, b: { id: string; c: number }) => b.c - a.c || a.id.localeCompare(b.id);
    while (creditors.length && debtors.length) {
      creditors.sort(order);
      debtors.sort(order);
      const creditor = creditors[0];
      const debtor = debtors[0];
      const pay = Math.min(creditor.c, debtor.c);
      result.push({ from: debtor.id, to: creditor.id, currencyCode, amount: fromCents(pay) });
      creditor.c -= pay;
      debtor.c -= pay;
      if (creditor.c === 0) creditors.shift();
      if (debtor.c === 0) debtors.shift();
    }
  }
  return result;
}

/**
 * How one entry moves a member's net, in cents (+: the group owes them more).
 * The user's net worth counts this, on the entry's date.
 */
export function entryEffect(entry: EntryLike, memberId: string): number {
  const paid = entry.paidBy === memberId ? toCents(entry.amount) : 0;
  const owed = entry.parts.filter((p) => p.memberId === memberId).reduce((sum, p) => sum + toCents(p.amount), 0);
  return paid - owed;
}

/**
 * The user's part of their own transaction attached to an entry, signed like
 * the transaction: what the real view (and Insights) counts as theirs.
 * - a cost they paid: only their own part (the others' parts come off);
 * - a payment they made: all of it (paying someone back is their spending);
 * - a payment they received: nothing (it's the payer's money; hidden).
 */
export function entryUserPart(transactionAmount: number, entry: EntryLike, memberId: string): number {
  if (entry.kind === "payment") return transactionAmount < 0 ? transactionAmount : 0;
  const mine = entry.parts.filter((p) => p.memberId === memberId).reduce((sum, p) => sum + toCents(p.amount), 0);
  return mine === 0 ? 0 : fromCents(Math.sign(transactionAmount) * mine);
}

/** Why an entry can't be saved (null: it can). */
export type EntryProblem = null | "no_parts" | "not_a_member" | "duplicate_member" | "parts_mismatch" | "payment_shape" | "self_payment";

export function entryProblem(entry: EntryLike, memberIds: string[]): EntryProblem {
  const members = new Set(memberIds);
  if (entry.parts.length === 0) return "no_parts";
  if (!members.has(entry.paidBy) || entry.parts.some((p) => !members.has(p.memberId))) return "not_a_member";
  if (new Set(entry.parts.map((p) => p.memberId)).size !== entry.parts.length) return "duplicate_member";
  if (entry.parts.some((p) => toCents(p.amount) <= 0) || toCents(entry.amount) <= 0) return "parts_mismatch";
  const sum = entry.parts.reduce((s, p) => s + toCents(p.amount), 0);
  if (sum !== toCents(entry.amount)) return "parts_mismatch";
  if (entry.kind === "payment") {
    if (entry.parts.length !== 1) return "payment_shape";
    if (entry.parts[0].memberId === entry.paidBy) return "self_payment";
  }
  return null;
}

export interface SplitAmongResult {
  /** Each member's part, in input order (0 for those left out). */
  amounts: number[];
  /** null when usable. */
  problem: null | "nobody" | "over_total" | "under_total" | "percent_not_100";
}

/**
 * Divides `total` (a magnitude) between members, to the cent:
 * - equal: values are weights (1 in, 0 out; more for "shares"); leftover
 *   cents go one by one to the first members in;
 * - amount: values are amounts, which must add up to the total;
 * - percent: values are percentages, which must add up to 100; leftover
 *   cents go one by one to the first members in.
 */
export function splitAmong(total: number, mode: "equal" | "amount" | "percent", values: number[]): SplitAmongResult {
  const totalCents = toCents(Math.abs(total));
  if (mode === "amount") {
    const cents = values.map((v) => Math.max(0, toCents(v)));
    const sum = cents.reduce((a, b) => a + b, 0);
    if (!cents.some((c) => c > 0)) return { amounts: cents.map(fromCents), problem: "nobody" };
    return { amounts: cents.map(fromCents), problem: sum > totalCents ? "over_total" : sum < totalCents ? "under_total" : null };
  }
  const weights = values.map((v) => (v > 0 ? v : 0));
  const weightTotal = weights.reduce((a, b) => a + b, 0);
  if (weightTotal <= 0) return { amounts: values.map(() => 0), problem: "nobody" };
  if (mode === "percent" && Math.abs(weightTotal - 100) > 1e-9) {
    return { amounts: weights.map((w) => fromCents(Math.floor((totalCents * w) / 100))), problem: "percent_not_100" };
  }
  const cents = weights.map((w) => Math.floor((totalCents * w) / weightTotal));
  let leftover = totalCents - cents.reduce((a, b) => a + b, 0);
  for (let i = 0; leftover > 0; i = (i + 1) % cents.length) {
    if (weights[i] > 0) {
      cents[i] += 1;
      leftover -= 1;
    }
  }
  return { amounts: cents.map(fromCents), problem: null };
}
