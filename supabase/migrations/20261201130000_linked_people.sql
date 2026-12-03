-- Connected people: a person in your People list can be another Frugal user.
--
-- 1. Every user has a unique username (profiles.username) and can be found
--    by it (prefix) or by their sign-in email (exact match only).
-- 2. Connecting is by request. Adding a Frugal user sets *your* contact's
--    linked_user_id and sends them a connection request; they accept (by
--    linking one of *their* contacts back to you) or decline. A link is
--    *connected* while both sides link each other. Each user only ever writes
--    their own rows — nobody's contact is created or changed by someone else.
-- 3. Only splits sync. A share is either a split (their part of money the
--    user paid out) or a payment (settle up / "paid you back"). Over a
--    connected link each user sees the other's *splits* with them, mirrored;
--    payments stay in each user's own books, so the two balances can differ
--    until each side records the payment.
--
--      my balance with them = Σ my shares on my contact for them (splits and payments)
--                           − Σ their *split* shares on their contact for me
--
-- Tenant isolation is unchanged: RLS on contacts / transaction_shares /
-- profiles is still the user's own rows. connection_requests is visible to
-- its two users only. Every cross-user *read* goes through the read-only
-- SECURITY DEFINER functions below, scoped to current_app_user_id() and
-- executable by app_service only.

-- ── Usernames ───────────────────────────────────────────────────────────────

alter table profiles add column username text;

-- The first free username built from `base` (letters, digits, _ and . only;
-- padded to 3, cut to 16, then 2, 3, … appended on a clash).
create or replace function free_username(base text) returns text
  language plpgsql stable
  set search_path = public, pg_temp
  as $$
  declare
    clean text := left(regexp_replace(lower(coalesce(base, '')), '[^a-z0-9_.]', '', 'g'), 16);
    candidate text;
    n int := 1;
  begin
    if length(clean) < 3 then
      clean := rpad(coalesce(nullif(clean, ''), 'user'), 3, '0');
    end if;
    candidate := clean;
    while exists (select 1 from profiles where username = candidate) loop
      n := n + 1;
      candidate := clean || n;
    end loop;
    return candidate;
  end;
  $$;

-- Existing users: from their email's local part.
do $$
declare
  r record;
begin
  for r in select p.id, u.email from profiles p join auth.users u on u.id = p.id where p.username is null order by p.created_at loop
    update profiles set username = free_username(split_part(r.email, '@', 1)) where id = r.id;
  end loop;
end;
$$;

-- New users: the signup trigger inserts the profile; fill the username there.
create or replace function assign_username() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  begin
    if new.username is null then
      new.username := free_username((select split_part(email, '@', 1) from auth.users where id = new.id));
    end if;
    return new;
  end;
  $$;

create trigger profiles_assign_username
  before insert on profiles
  for each row execute function assign_username();

alter table profiles alter column username set not null;
alter table profiles add constraint profiles_username_format check (username ~ '^[a-z0-9_.]{3,20}$');
create unique index profiles_username_key on profiles (username);
create index profiles_username_pattern_idx on profiles (username text_pattern_ops);

-- ── Linked contacts ─────────────────────────────────────────────────────────

alter table contacts
  add column linked_user_id uuid references auth.users (id) on delete set null;

alter table contacts
  add constraint contacts_not_linked_to_self check (linked_user_id is null or linked_user_id <> user_id);

-- One person per Frugal user, per owner.
create unique index contacts_user_linked_user_key on contacts (user_id, linked_user_id) where linked_user_id is not null;
create index contacts_linked_user_idx on contacts (linked_user_id) where linked_user_id is not null;

-- ── Splits vs payments ──────────────────────────────────────────────────────

alter table transaction_shares
  add column kind text not null default 'split' check (kind in ('split', 'payment'));

-- Money in shared with someone is always them paying the user back. (Money
-- out can't be told apart after the fact — a settle-up "I paid them" looks
-- like a cost paid wholly for them — so it stays a split.)
update transaction_shares s
set kind = 'payment'
from transactions t
where t.id = s.transaction_id and t.amount > 0;

-- ── Connection requests (the Inbox) ─────────────────────────────────────────

create table connection_requests (
  id uuid primary key default gen_random_uuid(),
  from_user_id uuid not null references auth.users (id) on delete cascade,
  to_user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  -- The sender has seen the answer (it leaves their Inbox).
  sender_dismissed_at timestamptz,
  constraint connection_requests_not_self check (from_user_id <> to_user_id)
);

-- At most one open request per direction.
create unique index connection_requests_one_pending_key on connection_requests (from_user_id, to_user_id) where status = 'pending';
create index connection_requests_to_user_idx on connection_requests (to_user_id, status);

alter table connection_requests enable row level security;

create policy connection_requests_select_own on connection_requests
  for select using (from_user_id = current_app_user_id() or to_user_id = current_app_user_id());

create policy connection_requests_insert_as_sender on connection_requests
  for insert with check (from_user_id = current_app_user_id() and status = 'pending');

create policy connection_requests_update_own on connection_requests
  for update using (from_user_id = current_app_user_id() or to_user_id = current_app_user_id());

-- Who may change what: the recipient answers (pending → accepted/declined);
-- the sender cancels (pending → cancelled) or dismisses an answer. Nothing
-- else changes, so neither side can answer for the other.
create or replace function connection_requests_guard() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
  declare
    me uuid := current_app_user_id();
  begin
    if new.id <> old.id or new.from_user_id <> old.from_user_id or new.to_user_id <> old.to_user_id or new.created_at <> old.created_at then
      raise exception 'connection request fields are fixed' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      if old.status <> 'pending' then
        raise exception 'request already answered' using errcode = '42501';
      end if;
      if new.status in ('accepted', 'declined') and me is distinct from old.to_user_id then
        raise exception 'only the recipient can answer' using errcode = '42501';
      end if;
      if new.status = 'cancelled' and me is distinct from old.from_user_id then
        raise exception 'only the sender can cancel' using errcode = '42501';
      end if;
    end if;
    if new.sender_dismissed_at is distinct from old.sender_dismissed_at and me is distinct from old.from_user_id then
      raise exception 'only the sender can dismiss' using errcode = '42501';
    end if;
    return new;
  end;
  $$;

create trigger connection_requests_guard
  before update on connection_requests
  for each row execute function connection_requests_guard();

-- ── Cross-user reads (SECURITY DEFINER, read-only) ──────────────────────────

-- Find people to connect with: an exact email, or usernames starting with
-- the query. Never the caller; never returns emails.
create or replace function search_frugal_users(query text)
  returns table (user_id uuid, username text, display_name text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    -- "@riley" is a username; anything else with an @ is an email.
    with q as (select ltrim(lower(btrim(query)), '@') as v)
    select p.id, p.username, coalesce(nullif(btrim(p.display_name), ''), p.username)
    from profiles p
    join auth.users u on u.id = p.id
    cross join q
    where current_app_user_id() is not null
      and p.id <> current_app_user_id()
      and (
        (position('@' in q.v) > 0 and lower(u.email) = q.v)
        or (position('@' in q.v) = 0 and length(q.v) >= 2 and p.username like replace(replace(q.v, '_', '\_'), '%', '\%') || '%')
      )
    order by p.username
    limit 8
  $$;

-- Name and username of a user the caller is connected to in some way: a
-- connection request either way, or a contact linking either way.
create or replace function frugal_public_profile(target uuid)
  returns table (user_id uuid, username text, display_name text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select p.id, p.username, coalesce(nullif(btrim(p.display_name), ''), p.username)
    from profiles p
    where p.id = target
      and current_app_user_id() is not null
      and (
        exists (select 1 from connection_requests r
                where (r.from_user_id = current_app_user_id() and r.to_user_id = target)
                   or (r.to_user_id = current_app_user_id() and r.from_user_id = target))
        or exists (select 1 from contacts c
                   where (c.user_id = current_app_user_id() and c.linked_user_id = target)
                      or (c.user_id = target and c.linked_user_id = current_app_user_id()))
      )
  $$;

-- The caller's linked contacts: whether the other side links back, and who they are.
create or replace function linked_contact_status()
  returns table (contact_id uuid, linked_user_id uuid, linked_back boolean, username text, display_name text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select
      mine.id,
      mine.linked_user_id,
      exists (select 1 from contacts theirs where theirs.user_id = mine.linked_user_id and theirs.linked_user_id = mine.user_id),
      p.username,
      coalesce(nullif(btrim(p.display_name), ''), p.username)
    from contacts mine
    left join profiles p on p.id = mine.linked_user_id
    where mine.user_id = current_app_user_id()
      and mine.linked_user_id is not null
  $$;

-- Splits connected users made with the caller (their side). Connected links
-- only; splits only (payments stay in their own books). Only what the
-- caller's card and "how it's split" view need: the share; the transaction's
-- date, description, currency, total and category (name and icon); the
-- payer's own part; and what anyone else on it owes, as one unnamed sum —
-- never its account, notes, or who else it's shared with.
create or replace function linked_incoming_shares()
  returns table (
    share_id uuid,
    my_contact_id uuid,
    amount numeric,
    transaction_date date,
    currency_code text,
    description text,
    transaction_amount numeric,
    category_name text,
    category_icon text,
    -- The payer's own part (signed like the transaction: amount + Σ every share).
    payer_part numeric,
    -- Σ the other people's shares on it (not the caller's), unnamed.
    others_part numeric
  )
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select
      s.id, mine.id, s.amount, t.date, t.currency_code, t.description, t.amount,
      c.name, c.icon,
      t.amount + (select coalesce(sum(a.amount), 0) from transaction_shares a where a.transaction_id = t.id),
      (select coalesce(sum(o.amount), 0) from transaction_shares o where o.transaction_id = t.id and o.id <> s.id)
    from contacts theirs
    join contacts mine on mine.user_id = current_app_user_id() and mine.linked_user_id = theirs.user_id
    join transaction_shares s on s.contact_id = theirs.id and s.user_id = theirs.user_id and s.kind = 'split'
    join transactions t on t.id = s.transaction_id and t.user_id = s.user_id
    left join categories c on c.id = t.category_id
    where current_app_user_id() is not null
      and theirs.linked_user_id = current_app_user_id()
  $$;

-- Only the API may call these (PostgREST must not expose them to anon/authenticated).
revoke all on function free_username(text) from public, anon, authenticated;
revoke all on function assign_username() from public, anon, authenticated;
revoke all on function search_frugal_users(text) from public, anon, authenticated;
revoke all on function frugal_public_profile(uuid) from public, anon, authenticated;
revoke all on function linked_contact_status() from public, anon, authenticated;
revoke all on function linked_incoming_shares() from public, anon, authenticated;

grant execute on function search_frugal_users(text) to app_service;
grant execute on function frugal_public_profile(uuid) to app_service;
grant execute on function linked_contact_status() to app_service;
grant execute on function linked_incoming_shares() to app_service;
