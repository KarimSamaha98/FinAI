import {
  boolean,
  check,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import type { ColumnMapping } from 'shared-types'

export const currencies = pgTable('currencies', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
  // Nullable: some currencies the provider publishes have no symbol.
  symbol: text('symbol'),
  // The currency's valid period, from the provider's /currencies endpoint.
  startDate: date('start_date'),
  endDate: date('end_date'),
})

export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey(),
  displayName: text('display_name'),
  homeCurrencyCode: text('home_currency_code')
    .notNull()
    .references(() => currencies.code),
  countryCode: text('country_code'),
  avatarPath: text('avatar_path'),
  // Unique handle others find the user by ([a-z0-9_.]{3,20}; see *_linked_people.sql).
  username: text('username').notNull(),
  // Updates (Notifications) up to this time have been seen.
  notificationsSeenAt: timestamp('notifications_seen_at', { withTimezone: true }).notNull().defaultNow(),
  // Whether balances with people (owed to me / I owe) count in net worth.
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id'),
    name: text('name').notNull(),
    // Icon key from the shared-types CategoryIconKey set; null falls back to "tag".
    icon: text('icon'),
    // Soft delete: an archived category is hidden from pickers but stays
    // attached to the transactions that used it. Uniqueness is enforced only
    // among active rows so a name can be reused after archiving.
    isArchived: boolean('is_archived').notNull().default(false),
    // User-chosen display order (Settings → Categories).
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('categories_user_lower_name_key')
      .on(table.userId, sql`lower(${table.name})`)
      .where(sql`${table.isArchived} = false`),
  ],
)

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    name: text('name').notNull(),
    type: text('type', { enum: ['checking', 'credit', 'investment', 'cash', 'other'] }).notNull(),
    institution: text('institution'),
    currencyCode: text('currency_code')
      .notNull()
      .references(() => currencies.code),
    startingBalance: numeric('starting_balance', { precision: 14, scale: 2 }).notNull().default('0'),
    balanceAsOf: date('balance_as_of').notNull(),
    // Bumped only when startingBalance/balanceAsOf actually change (create, or
    // a targeted update) — distinct from the generic updatedAt below, which a
    // plain rename/currency-change also bumps.
    balanceUpdatedAt: timestamp('balance_updated_at', { withTimezone: true }).notNull().defaultNow(),
    isArchived: boolean('is_archived').notNull().default(false),
    cardColor: text('card_color').notNull().default('#1c1c1e'),
    cardImagePath: text('card_image_path'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('accounts_user_lower_name_key').on(table.userId, sql`lower(${table.name})`)],
)

export const importProfiles = pgTable(
  'import_profiles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    accountId: uuid('account_id').references(() => accounts.id),
    name: text('name').notNull(),
    hasHeader: boolean('has_header').notNull(),
    // Lines before the column names / first transaction (bank preambles); blank lines aren't counted.
    skipRows: integer('skip_rows').notNull().default(0),
    delimiter: text('delimiter').notNull().default(','),
    columnMapping: jsonb('column_mapping').notNull().$type<ColumnMapping>(),
    dateFormat: text('date_format').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('import_profiles_account_id_key').on(table.accountId).where(sql`${table.accountId} is not null`)],
)

export const uploadedFiles = pgTable('uploaded_files', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  storagePath: text('storage_path').notNull(),
  originalFilename: text('original_filename').notNull(),
  rowCount: integer('row_count'),
  uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow(),
})

export const importRuns = pgTable('import_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  uploadedFileId: uuid('uploaded_file_id')
    .notNull()
    .references(() => uploadedFiles.id),
  importProfileId: uuid('import_profile_id')
    .notNull()
    .references(() => importProfiles.id),
  status: text('status', { enum: ['pending_review', 'committed', 'cancelled'] }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  committedAt: timestamp('committed_at', { withTimezone: true }),
})

export const transactions = pgTable('transactions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  date: date('date').notNull(),
  // Returned as a string by drizzle/postgres for exact decimal precision; parse with Number() at the service boundary.
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  currencyCode: text('currency_code')
    .notNull()
    .references(() => currencies.code),
  description: text('description').notNull().default(''),
  categoryId: uuid('category_id').references(() => categories.id),
  accountId: uuid('account_id').references(() => accounts.id),
  sourceType: text('source_type', { enum: ['manual', 'import'] }).notNull(),
  importProfileId: uuid('import_profile_id').references(() => importProfiles.id),
  importRunId: uuid('import_run_id').references(() => importRuns.id),
  // Home-currency materialization (see exchange_rates migration): the rate
  // currency_code → home and amount × rate, computed at write time.
  exchangeRate: numeric('exchange_rate', { precision: 18, scale: 8 }),
  convertedValue: numeric('converted_value', { precision: 14, scale: 2 }),
  rateSource: text('rate_source', { enum: ['auto', 'manual'] }).notNull().default('auto'),
  // "Needs attention" flag: when the user flagged it to act on later; null = not flagged.
  flaggedAt: timestamp('flagged_at', { withTimezone: true }),
  // Set when the user marks a duplicate set as "not duplicates" (clean-up page).
  duplicateReviewedAt: timestamp('duplicate_reviewed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

// Groups (see supabase/migrations/*_people_shares_and_transfers.sql): the
// user's own transactions linked together, whole, one group per transaction.
export const transactionGroups = pgTable('transaction_groups', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  label: text('label'),
  /** link: a purchase and its refund, anything that nets out · transfer: money moving between the user's own accounts. */
  kind: text('kind', { enum: ['link', 'transfer'] }).notNull().default('link'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const transactionGroupMembers = pgTable('transaction_group_members', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id')
    .notNull()
    .references(() => transactionGroups.id),
  transactionId: uuid('transaction_id')
    .notNull()
    .unique()
    .references(() => transactions.id),
})

export const monthSplits = pgTable(
  'month_splits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    transactionId: uuid('transaction_id')
      .notNull()
      .unique()
      .references(() => transactions.id),
    startMonth: date('start_month').notNull(),
    numMonths: integer('num_months').notNull(),
  },
  (table) => [check('month_splits_num_months_check', sql`${table.numMonths} >= 2 and ${table.numMonths} <= 60`)],
)



// ── People (see supabase/migrations/*_people_shares_and_transfers.sql) ─────

export const contacts = pgTable('contacts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  displayName: text('display_name').notNull(),
  // The Frugal user this person is (see *_linked_people.sql); null = just a name.
  // Connected while that user's contact links back.
  linkedUserId: uuid('linked_user_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * A person's share of a transaction, signed like a balance (+ they owe the
 * user). A payment can also be recorded in Shared without a transaction
 * (see *_payments_without_transaction.sql): it then has its own date,
 * currency and description, and the user's transaction can be linked later.
 */
export const transactionShares = pgTable('transaction_shares', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  // Null: a payment recorded in Shared, not linked to a transaction (yet).
  transactionId: uuid('transaction_id').references(() => transactions.id),
  contactId: uuid('contact_id')
    .notNull()
    .references(() => contacts.id),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  // split: their part of money the user paid out (syncs to a connected user);
  // payment: settle up / paid back (syncs too; see *_shared_reimbursements.sql).
  kind: text('kind', { enum: ['split', 'payment'] }).notNull().default('split'),
  // On a payment with a connected person: the other person's payment share
  // for the same money (see *_shared_reimbursements.sql). A matched pair counts once.
  counterpartShareId: uuid('counterpart_share_id'),
  // A payment recorded in Shared (all three set, or none): its own date,
  // currency and description, kept when a transaction is linked.
  date: date('date'),
  currencyCode: text('currency_code').references(() => currencies.code),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** A request to connect two users' People (shown in Notifications). Visible to both; see *_linked_people.sql. */
export const connectionRequests = pgTable('connection_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  fromUserId: uuid('from_user_id').notNull(),
  toUserId: uuid('to_user_id').notNull(),
  status: text('status', { enum: ['pending', 'accepted', 'declined', 'cancelled'] }).notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
  // Made when someone joined from the sender's invite link (see *_contact_invites.sql).
  viaInvite: boolean('via_invite').notNull().default(false),
})

/**
 * An invite link for a person who isn't on Frugal yet (/invite/<token>).
 * Owner-only; single use. Previewed and redeemed through the SECURITY DEFINER
 * functions in supabase/migrations/*_contact_invites.sql.
 */
export const contactInvites = pgTable('contact_invites', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  contactId: uuid('contact_id')
    .notNull()
    .references(() => contacts.id),
  token: text('token').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  acceptedBy: uuid('accepted_by'),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
})

// ── Groups: trips and events with a shared tab (see *_expense_groups.sql) ──
//
// Shared between the group's Frugal members (RLS: is_expense_group_member).
// Members write the group and its members; an entry and its parts only by
// whoever recorded it; a link only by its owner.

export const expenseGroups = pgTable('expense_groups', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  currencyCode: text('currency_code')
    .notNull()
    .references(() => currencies.code),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  // The join link (/join/<token>), reusable.
  inviteToken: text('invite_token'),
  inviteCreatedBy: uuid('invite_created_by'),
})

export const expenseGroupMembers = pgTable('expense_group_members', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id')
    .notNull()
    .references(() => expenseGroups.id),
  displayName: text('display_name').notNull(),
  // The Frugal user this member is; null = just a name.
  userId: uuid('user_id'),
  addedBy: uuid('added_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const expenseGroupEntries = pgTable('expense_group_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id')
    .notNull()
    .references(() => expenseGroups.id),
  kind: text('kind', { enum: ['cost', 'payment'] }).notNull(),
  date: date('date').notNull(),
  description: text('description').notNull().default(''),
  currencyCode: text('currency_code')
    .notNull()
    .references(() => currencies.code),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  paidBy: uuid('paid_by')
    .notNull()
    .references(() => expenseGroupMembers.id),
  recordedBy: uuid('recorded_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Each member's part of an entry (a payment: one, the receiver's). */
export const expenseGroupEntryParts = pgTable('expense_group_entry_parts', {
  id: uuid('id').primaryKey().defaultRandom(),
  entryId: uuid('entry_id')
    .notNull()
    .references(() => expenseGroupEntries.id),
  memberId: uuid('member_id')
    .notNull()
    .references(() => expenseGroupMembers.id),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
})

/** A user's own transaction for a group entry (unique per transaction, and per entry and user). */
export const expenseGroupLinks = pgTable('expense_group_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  entryId: uuid('entry_id')
    .notNull()
    .references(() => expenseGroupEntries.id),
  transactionId: uuid('transaction_id')
    .notNull()
    .unique()
    .references(() => transactions.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
