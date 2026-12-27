import { z } from "zod";
import { CurrencyCodeSchema } from "./currency.js";

/**
 * Canonical internal amount sign convention (applies everywhere downstream
 * of ingestion, manual or imported): negative = money out (expense),
 * positive = money in (income). Every input path converts into this form
 * at write time so charts/aggregates/reconciliation sums are plain SUM(amount).
 */
export const TransactionSourceTypeSchema = z.enum(["manual", "import"]);
export type TransactionSourceType = z.infer<typeof TransactionSourceTypeSchema>;

/** Whether a transaction's home-currency value was inferred or set by the user. */
export const RateSourceSchema = z.enum(["auto", "manual"]);
export type RateSource = z.infer<typeof RateSourceSchema>;

export const TransactionSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  date: z.string().date(),
  amount: z.number(),
  currencyCode: CurrencyCodeSchema,
  description: z.string(),
  categoryId: z.string().uuid().nullable(),
  accountId: z.string().uuid().nullable(),
  sourceType: TransactionSourceTypeSchema,
  importProfileId: z.string().uuid().nullable(),
  importRunId: z.string().uuid().nullable(),
  /** currency_code → home rate; null until a rate could be resolved. 1 when the currencies match. */
  exchangeRate: z.number().nullable(),
  /** amount × exchangeRate in the home currency (signed like amount); null when no rate. */
  convertedValue: z.number().nullable(),
  rateSource: RateSourceSchema,
  /** When the user flagged it as needing attention (to act on later); null = not flagged. */
  flaggedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Transaction = z.infer<typeof TransactionSchema>;

// accountId is required on manual creation (every newly-tracked transaction
// belongs to a real account) even though it's nullable on the base schema to
// accommodate pre-accounts legacy rows — see UpdateTransactionInputSchema.
// fxRateOverride is the user's optional explicit currency_code → home rate;
// when omitted the auto (market, on the transaction date) rate is used.
export const CreateTransactionInputSchema = TransactionSchema.pick({
  date: true,
  amount: true,
  currencyCode: true,
  description: true,
  categoryId: true,
}).extend({
  accountId: z.string().uuid(),
  fxRateOverride: z.number().positive().nullable().optional(),
});
export type CreateTransactionInput = z.infer<typeof CreateTransactionInputSchema>;

export const UpdateTransactionInputSchema = CreateTransactionInputSchema.partial().extend({
  id: z.string().uuid(),
});
export type UpdateTransactionInput = z.infer<typeof UpdateTransactionInputSchema>;

/** Bulk category assignment — used to categorize several existing transactions at once. */
export const CategorizeTransactionsInputSchema = z.object({
  assignments: z
    .array(
      z.object({
        transactionId: z.string().uuid(),
        // null clears the category (used to undo a bulk categorize).
        categoryId: z.string().uuid().nullable(),
      }),
    )
    .min(1)
    .max(1000),
});
export type CategorizeTransactionsInput = z.infer<typeof CategorizeTransactionsInputSchema>;

/** Flag several transactions as needing attention, or clear their flags ("Mark as done"). */
export const FlagTransactionsInputSchema = z.object({
  transactionIds: z.array(z.string().uuid()).min(1).max(1000),
  flagged: z.boolean(),
});
export type FlagTransactionsInput = z.infer<typeof FlagTransactionsInputSchema>;

export const TransactionViewSchema = z.enum(["nominal", "real"]);
export type TransactionView = z.infer<typeof TransactionViewSchema>;

export const DateRangeFilterSchema = z.object({
  from: z.string().date().optional(),
  to: z.string().date().optional(),
});
export type DateRangeFilter = z.infer<typeof DateRangeFilterSchema>;

export const TransactionListQuerySchema = z.object({
  dateRange: DateRangeFilterSchema.optional(),
  categoryIds: z.array(z.string().uuid()).optional(),
  accountIds: z.array(z.string().uuid()).optional(),
  view: TransactionViewSchema.default("nominal"),
});
export type TransactionListQuery = z.infer<typeof TransactionListQuerySchema>;

/**
 * A row as displayed to the user in "real" view: either a passthrough of a
 * plain transaction, a net row synthesized from a reconciliation group, or a
 * virtual monthly portion synthesized from a month-split. Never persisted.
 */
export const DisplayRowKindSchema = z.enum(["plain", "reconciliation_net", "month_split_portion"]);
export type DisplayRowKind = z.infer<typeof DisplayRowKindSchema>;

/**
 * The people on a row, for the ledger's subline ("With Sam and Alex",
 * "From Sam", "To Sam"):
 * - split: money out shared with them;
 * - payment: a reimbursement — money in from them (they paid the user back)
 *   or money out to them (the user paid them back).
 */
export const DisplayRowPeopleSchema = z.object({
  role: z.enum(["split", "payment"]),
  /** The people involved, by display name, and their contact ids (same order). */
  names: z.array(z.string()),
  contactIds: z.array(z.string().uuid()),
});
export type DisplayRowPeople = z.infer<typeof DisplayRowPeopleSchema>;

/**
 * A row whose transaction is attached to an entry in a group (a trip, an
 * event; see expense-groups.ts): the group and the entry, and whether it's an
 * expense the user paid or a payment between members.
 */
export const DisplayRowGroupSchema = z.object({
  groupId: z.string().uuid(),
  groupName: z.string(),
  entryId: z.string().uuid(),
  entryKind: z.enum(["cost", "payment"]),
});
export type DisplayRowGroup = z.infer<typeof DisplayRowGroupSchema>;

/**
 * A transfer row's two sides, for the ledger's subline ("Chequing → Visa").
 * With several transactions, the biggest out and the biggest in.
 */
export const DisplayRowTransferSchema = z.object({
  fromAccountId: z.string().uuid().nullable(),
  toAccountId: z.string().uuid().nullable(),
  /** Magnitudes, each in its own currency. */
  sent: z.number(),
  sentCurrencyCode: CurrencyCodeSchema,
  received: z.number(),
  receivedCurrencyCode: CurrencyCodeSchema,
});
export type DisplayRowTransfer = z.infer<typeof DisplayRowTransferSchema>;

export const DisplayRowSchema = z.object({
  kind: DisplayRowKindSchema,
  date: z.string().date(),
  amount: z.number(),
  currencyCode: CurrencyCodeSchema,
  description: z.string(),
  categoryId: z.string().uuid().nullable(),
  // Every account touched by this row (usually one; a reconciliation_net row
  // spanning multiple accounts lists them all). Filtering by account still
  // keys off the anchor transaction only, mirroring the existing anchor-based
  // category filtering — see ReportingQueryService.
  accountIds: z.array(z.string().uuid()),
  // The account of the anchor transaction (largest absolute amount in a
  // reconciliation group; the row's own transaction otherwise). The row is
  // represented by this account wherever a single one is shown.
  anchorAccountId: z.string().uuid().nullable(),
  sourceTransactionIds: z.array(z.string().uuid()),
  reconciliationGroupId: z.string().uuid().nullable(),
  monthSplitId: z.string().uuid().nullable(),
  // Home-currency value materialized on the underlying transaction(s):
  // plain = the transaction's converted_value, reconciliation_net = Σ members',
  // month_split_portion = converted_value / num_months. Null when no rate.
  convertedValue: z.number().nullable(),
  rateSource: RateSourceSchema,
  // "Needs attention": any underlying transaction is flagged (a group's
  // member, a split portion's original).
  flagged: z.boolean(),
  // The people on a row (null when none): money out shared with them, or
  // money in from them. In the real view the amount is already net of their
  // shares (a dinner split three ways shows the user's third; a
  // reimbursement received nets to 0: hidden from Insights, shown in the
  // Transactions list with fullAmount).
  people: DisplayRowPeopleSchema.nullable(),
  // A transfer between the user's own accounts (real-view group rows only;
  // null otherwise). Its amount is what's left: an FX difference or a fee,
  // usually 0.
  transfer: DisplayRowTransferSchema.nullable(),
  // The group entry this row's transaction is attached to (null when none).
  // In the real view the amount is already the user's part (their own part of
  // an expense they paid; all of a payment they made; a payment they received
  // nets to 0 and is hidden).
  group: DisplayRowGroupSchema.nullable(),
  // Real view only: the transaction's own amount when the row shows less of
  // it (the user's part of a split; 0 for a reimbursement received or a cost
  // paid wholly for others). Null when the row is the whole transaction.
  fullAmount: z.number().nullable(),
});
export type DisplayRow = z.infer<typeof DisplayRowSchema>;
