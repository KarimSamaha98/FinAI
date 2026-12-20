-- Groups: a trip or an event several people keep one tab for ("Paris Trip",
-- "Roadtrip 2026"), like Splitwise or Tricount. See docs/expense-groups.md.
--
-- Unlike sharing a transaction with people (transaction_shares: one user's
-- books, one pair at a time), a group is SHARED: every member who is on
-- Frugal sees the same members and the same ledger, so a cost Bob paid for
-- Carol shows for Alice too, and everyone's balance in the group agrees.
--
--   expense_groups              the group (name, default currency, join link)
--   expense_group_members       its members: a Frugal user (user_id) or just a
--                               name (someone not on Frugal yet)
--   expense_group_entries       costs and payments, each paid by one member
--   expense_group_entry_parts   each member's part (a payment: the receiver)
--   expense_group_links         a user's own transaction for an entry
--
--   a member's net = Σ what they paid − Σ their parts   (+: the group owes them)
--
-- Who can do what (RLS, plus a guard trigger on members):
--   * a group, its members, entries and parts are visible to the group's
--     Frugal members (is_expense_group_member, a read-only SECURITY DEFINER
--     check, so policies don't recurse);
--   * any member can rename the group, add members and archive it — the
--     group is the members' shared state;
--   * an entry and its parts are written only by whoever recorded it;
--   * a transaction link is written only by its owner (and only their own
--     transactions: checked by the API, which reads them under RLS);
--   * a Frugal user can only be added by someone connected with them (their
--     connection is the consent); anyone else joins through the group's link
--     (join_expense_group), taking over a name or as a new member.
--
-- The user's books stay theirs: only their own transactions move their
-- account balances. An attached transaction counts only the user's part in
-- the real view (a cost they paid: their own part; a payment they made: all
-- of it; one they received: nothing), and net worth counts their net in
-- each group, like balances with people.

create table expense_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- New entries default to it; entries can be in any currency.
  currency_code text not null references currencies (code),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  -- The join link (/join/<token>): reusable, any member can make or replace it.
  invite_token text unique check (invite_token ~ '^[A-Za-z0-9_-]{24,64}$'),
  invite_created_by uuid references auth.users (id) on delete set null
);

create table expense_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references expense_groups (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  -- The Frugal user this member is; null = just a name.
  user_id uuid references auth.users (id) on delete set null,
  added_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint expense_group_members_group_user_key unique (group_id, user_id)
);

create unique index expense_group_members_group_name_key on expense_group_members (group_id, lower(display_name));
create index expense_group_members_user_idx on expense_group_members (user_id);

create table expense_group_entries (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references expense_groups (id) on delete cascade,
  kind text not null check (kind in ('cost', 'payment')),
  date date not null,
  description text not null default '',
  currency_code text not null references currencies (code),
  amount numeric(14, 2) not null check (amount > 0),
  paid_by uuid not null references expense_group_members (id),
  -- Only they can change it. Null once they've left Frugal.
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index expense_group_entries_group_idx on expense_group_entries (group_id);

create table expense_group_entry_parts (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references expense_group_entries (id) on delete cascade,
  member_id uuid not null references expense_group_members (id),
  amount numeric(14, 2) not null check (amount > 0),
  constraint expense_group_entry_parts_entry_member_key unique (entry_id, member_id)
);

create index expense_group_entry_parts_member_idx on expense_group_entry_parts (member_id);

create table expense_group_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_id uuid not null references expense_group_entries (id) on delete cascade,
  transaction_id uuid not null references transactions (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint expense_group_links_transaction_key unique (transaction_id),
  constraint expense_group_links_entry_user_key unique (entry_id, user_id)
);

-- ── Membership checks (read-only, SECURITY DEFINER so policies don't recurse) ──

create or replace function is_expense_group_member(p_group uuid)
  returns boolean
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select current_app_user_id() is not null and exists (
      select 1 from expense_group_members m where m.group_id = p_group and m.user_id = current_app_user_id()
    )
  $$;

create or replace function expense_group_of_entry(p_entry uuid)
  returns uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$ select group_id from expense_group_entries where id = p_entry $$;

create or replace function expense_group_entry_recorder(p_entry uuid)
  returns uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$ select recorded_by from expense_group_entries where id = p_entry $$;

create or replace function expense_group_creator(p_group uuid)
  returns uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$ select created_by from expense_groups where id = p_group $$;

-- Usernames of a group's Frugal members (members only).
create or replace function expense_group_usernames(p_group uuid)
  returns table (member_id uuid, username text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select m.id, p.username
    from expense_group_members m
    join profiles p on p.id = m.user_id
    where m.group_id = p_group and is_expense_group_member(p_group)
  $$;

-- ── RLS ─────────────────────────────────────────────────────────────────────

alter table expense_groups enable row level security;
alter table expense_group_members enable row level security;
alter table expense_group_entries enable row level security;
alter table expense_group_entry_parts enable row level security;
alter table expense_group_links enable row level security;

create policy expense_groups_select on expense_groups
  for select using (created_by = current_app_user_id() or is_expense_group_member(id));
create policy expense_groups_insert on expense_groups
  for insert with check (created_by = current_app_user_id());
create policy expense_groups_update on expense_groups
  for update using (is_expense_group_member(id)) with check (is_expense_group_member(id));
-- Deleting (only an empty group; the API checks) is for whoever opened it.
create policy expense_groups_delete on expense_groups
  for delete using (created_by = current_app_user_id() and is_expense_group_member(id));

-- (Your own row too: a row being inserted isn't visible to the membership
-- check yet, and RETURNING needs to see it.)
create policy expense_group_members_select on expense_group_members
  for select using (user_id = current_app_user_id() or is_expense_group_member(group_id));
-- Members add members; whoever opened the group adds themself first.
create policy expense_group_members_insert on expense_group_members
  for insert with check (
    added_by = current_app_user_id()
    and (is_expense_group_member(group_id) or expense_group_creator(group_id) = current_app_user_id())
  );
create policy expense_group_members_update on expense_group_members
  for update using (is_expense_group_member(group_id)) with check (is_expense_group_member(group_id) or user_id is null);
create policy expense_group_members_delete on expense_group_members
  for delete using (is_expense_group_member(group_id));

create policy expense_group_entries_select on expense_group_entries
  for select using (is_expense_group_member(group_id));
create policy expense_group_entries_insert on expense_group_entries
  for insert with check (recorded_by = current_app_user_id() and is_expense_group_member(group_id));
create policy expense_group_entries_update on expense_group_entries
  for update using (recorded_by = current_app_user_id() and is_expense_group_member(group_id))
  with check (recorded_by = current_app_user_id() and is_expense_group_member(group_id));
create policy expense_group_entries_delete on expense_group_entries
  for delete using (recorded_by = current_app_user_id() and is_expense_group_member(group_id));

create policy expense_group_entry_parts_select on expense_group_entry_parts
  for select using (is_expense_group_member(expense_group_of_entry(entry_id)));
create policy expense_group_entry_parts_write on expense_group_entry_parts
  for all using (expense_group_entry_recorder(entry_id) = current_app_user_id())
  with check (expense_group_entry_recorder(entry_id) = current_app_user_id());

-- Fellow members see *that* a member has the entry in their accounts (a
-- transaction id they can't read), for "In Bob's accounts".
create policy expense_group_links_select on expense_group_links
  for select using (user_id = current_app_user_id() or is_expense_group_member(expense_group_of_entry(entry_id)));
create policy expense_group_links_insert on expense_group_links
  for insert with check (user_id = current_app_user_id() and is_expense_group_member(expense_group_of_entry(entry_id)));
create policy expense_group_links_delete on expense_group_links
  for delete using (user_id = current_app_user_id());

-- ── Guard: who a member can be ──────────────────────────────────────────────
-- A member's user_id can be set to:
--   * the caller themself (opening a group, joining through its link);
--   * a Frugal user the caller is connected with (both link each other).
-- It can be cleared only by that user (leaving: they stay as a name), and
-- otherwise never changes. Cascades with no signed-in user (an account
-- deleted) pass.
create or replace function expense_group_members_guard()
  returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    me uuid := current_app_user_id();
  begin
    if me is null then
      return new;
    end if;
    if tg_op = 'UPDATE' and new.user_id is not distinct from old.user_id then
      return new;
    end if;
    if tg_op = 'UPDATE' and old.user_id is not null then
      if new.user_id is null and old.user_id = me then
        return new;
      end if;
      raise exception 'expense_group_member_taken' using errcode = '42501';
    end if;
    if new.user_id is null or new.user_id = me then
      return new;
    end if;
    if exists (
      select 1 from contacts mine
      join contacts theirs on theirs.user_id = mine.linked_user_id and theirs.linked_user_id = me
      where mine.user_id = me and mine.linked_user_id = new.user_id
    ) then
      return new;
    end if;
    raise exception 'expense_group_member_not_connected' using errcode = '42501';
  end;
  $$;

create trigger expense_group_members_guard
  before insert or update on expense_group_members
  for each row execute function expense_group_members_guard();

-- ── Join link ───────────────────────────────────────────────────────────────

-- What the public join page shows (no signed-in user: never reads
-- current_app_user_id()): the group's name, who shared the link, its members
-- and how much it has tracked. Never the entries. Null for an unknown token.
create or replace function expense_group_invite_preview(p_token text)
  returns jsonb
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select jsonb_build_object(
      'groupName', g.name,
      'invitedBy', coalesce(nullif(btrim(p.display_name), ''), p.username, 'Someone'),
      'members', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'displayName', m.display_name, 'onFrugal', m.user_id is not null) order by m.created_at, m.display_name)
        from expense_group_members m where m.group_id = g.id
      ), '[]'::jsonb),
      'entryCount', (select count(*) from expense_group_entries e where e.group_id = g.id),
      'totalSpent', coalesce((
        select jsonb_agg(jsonb_build_object('currencyCode', x.currency_code, 'amount', x.total) order by x.total desc)
        from (select currency_code, sum(amount) as total from expense_group_entries e where e.group_id = g.id and e.kind = 'cost' group by currency_code) x
      ), '[]'::jsonb)
    )
    from expense_groups g
    left join profiles p on p.id = g.invite_created_by
    where g.invite_token = p_token and g.archived_at is null
  $$;

-- Joins a group from its link as the caller: takes over a member who isn't on
-- Frugal yet (p_member), or joins as a new member (p_name). Already a member:
-- returns the group. Errors (P0001, message is the code):
-- group_invite_not_found, group_member_taken, group_name_taken.
create or replace function join_expense_group(p_token text, p_member uuid, p_name text)
  returns uuid
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    me uuid := current_app_user_id();
    g expense_groups;
    taken uuid;
  begin
    if me is null then
      raise exception 'no signed-in user' using errcode = '42501';
    end if;
    select * into g from expense_groups where invite_token = p_token and archived_at is null;
    if not found then
      raise exception 'group_invite_not_found';
    end if;
    if exists (select 1 from expense_group_members where group_id = g.id and user_id = me) then
      return g.id;
    end if;
    if p_member is not null then
      update expense_group_members set user_id = me
        where id = p_member and group_id = g.id and user_id is null
        returning id into taken;
      if taken is null then
        raise exception 'group_member_taken';
      end if;
    else
      if exists (select 1 from expense_group_members where group_id = g.id and lower(display_name) = lower(btrim(p_name))) then
        raise exception 'group_name_taken';
      end if;
      insert into expense_group_members (group_id, display_name, user_id, added_by)
        values (g.id, btrim(p_name), me, me);
    end if;
    return g.id;
  end;
  $$;

revoke all on function is_expense_group_member(uuid) from public, anon, authenticated;
revoke all on function expense_group_of_entry(uuid) from public, anon, authenticated;
revoke all on function expense_group_entry_recorder(uuid) from public, anon, authenticated;
revoke all on function expense_group_creator(uuid) from public, anon, authenticated;
revoke all on function expense_group_usernames(uuid) from public, anon, authenticated;
revoke all on function expense_group_members_guard() from public, anon, authenticated;
revoke all on function expense_group_invite_preview(text) from public, anon, authenticated;
revoke all on function join_expense_group(text, uuid, text) from public, anon, authenticated;
grant execute on function is_expense_group_member(uuid) to app_service;
grant execute on function expense_group_of_entry(uuid) to app_service;
grant execute on function expense_group_entry_recorder(uuid) to app_service;
grant execute on function expense_group_creator(uuid) to app_service;
grant execute on function expense_group_usernames(uuid) to app_service;
grant execute on function expense_group_invite_preview(text) to app_service;
grant execute on function join_expense_group(text, uuid, text) to app_service;
