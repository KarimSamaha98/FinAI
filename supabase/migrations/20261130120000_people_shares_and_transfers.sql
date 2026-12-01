-- People, shared expenses and transfers.
--
-- Two separate ideas:
--
-- 1. Sharing a transaction with people. A shared expense is one transaction.
--    Each person's portion is a share on it (transaction_shares), signed like
--    a balance: + they owe the user. Paying the user back is money in shared
--    wholly with that person (a − share). Shares and payments aren't linked:
--      balance with a person = Σ their shares
--    Only amounts are stored: how a split was worked out (equal, %, amounts)
--    is the editor's business. Letting someone off is editing the split.
--
-- 2. Linking the user's own transactions (transaction_groups, formerly
--    reconciliation_groups): whole transactions, one group each.
--      link     — a purchase and its refund, anything that nets out;
--      transfer — money moving between the user's own accounts (sides can be
--                 in different currencies).
--
-- A transaction with shares, or paying someone's share, is never in a group or
-- month-split (enforced in the services).

-- ── Groups: renamed, and given a kind ───────────────────────────────────────

alter table reconciliation_groups rename to transaction_groups;
alter policy reconciliation_groups_all_own on transaction_groups rename to transaction_groups_all_own;

alter table reconciliation_group_members rename to transaction_group_members;
alter policy reconciliation_group_members_all_own on transaction_group_members rename to transaction_group_members_all_own;

alter table transaction_groups
  add column kind text not null default 'link' check (kind in ('link', 'transfer'));

-- Existing groups that are transfers: money both out and in, across two or
-- more accounts.
update transaction_groups g
set kind = 'transfer'
where (
    select count(distinct t.account_id) from transaction_group_members m
    join transactions t on t.id = m.transaction_id
    where m.group_id = g.id
  ) >= 2
  and exists (
    select 1 from transaction_group_members m join transactions t on t.id = m.transaction_id
    where m.group_id = g.id and t.amount < 0
  )
  and exists (
    select 1 from transaction_group_members m join transactions t on t.id = m.transaction_id
    where m.group_id = g.id and t.amount > 0
  );

-- ── People ──────────────────────────────────────────────────────────────────

create table contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  created_at timestamptz not null default now()
);

create unique index contacts_user_lower_name_key on contacts (user_id, lower(display_name));

alter table contacts enable row level security;

create policy contacts_all_own on contacts
  for all using (user_id = current_app_user_id()) with check (user_id = current_app_user_id());

-- ── Shares: each person's part of a transaction ─────────────────────────────

create table transaction_shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  transaction_id uuid not null references transactions (id) on delete cascade,
  contact_id uuid not null references contacts (id),
  -- Signed like a balance: + they owe the user (their part of money out),
  -- − they paid the user back (money in from them).
  amount numeric(14, 2) not null check (amount <> 0),
  created_at timestamptz not null default now(),
  constraint transaction_shares_transaction_contact_key unique (transaction_id, contact_id)
);

create index transaction_shares_contact_idx on transaction_shares (contact_id);

alter table transaction_shares enable row level security;

create policy transaction_shares_all_own on transaction_shares
  for all using (user_id = current_app_user_id()) with check (user_id = current_app_user_id());

-- ── Profile setting ─────────────────────────────────────────────────────────

alter table profiles
  add column count_ious_in_net_worth boolean not null default true;
