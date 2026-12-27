-- People become two-member ledgers: one model for everything in Shared.
--
-- Until now sharing with a person (transaction_shares: one user's rows on
-- one user's transactions, mirrored to a connected person through
-- read-only functions, with counterpart_share_id to match the same payback
-- recorded twice) and groups (expense_groups: one shared ledger, entries
-- with parts, each user linking their own transaction) were two models for
-- the same thing. Now a person is a *direct* ledger: an expense group of
-- kind 'direct' with two members, you and them.
--
--   expense_groups.kind          'group' (a trip, an event) | 'direct' (a person)
--   contacts.direct_group_id     the ledger behind a person. Connected people's
--                                contacts point at the SAME ledger, so both see
--                                the same entries and balances agree by
--                                construction (no mirroring, no matching).
--   expense_group_entries.outside_amount
--                                a split with several people is one entry per
--                                person: the amount is the whole transaction,
--                                the payer's part includes everyone outside the
--                                pair, and this says how much of it that is
--                                (display only: "Demo 30, someone else 30").
--   expense_group_links          each user links THEIR OWN transaction to an
--                                entry, now or later: a payback can carry both
--                                people's transactions ("confirmed by both").
--                                A transaction can be on several entries (one
--                                per person of a split).
--
-- Who writes what doesn't change: an entry and its parts only by whoever
-- recorded it, a link only by its owner (the expense-group RLS). Cross-user
-- writes are limited to keeping a pair's ledger right when they connect or
-- disconnect (contacts trigger, SECURITY DEFINER, the pair only):
--   * connecting (both link each other) merges their two ledgers into one;
--   * disconnecting splits it back: each keeps the entries they recorded
--     (what "each keeps their own records" meant before), the other becomes
--     a plain name in it, and links across the two halves go.
--
-- Existing data: each share becomes an entry plus its owner's link; a
-- payback both people recorded and matched becomes one entry with both
-- links; connected pairs' ledgers are merged. Then transaction_shares and the
-- functions that mirrored it go.

-- ── Schema ──────────────────────────────────────────────────────────────────

alter table expense_groups add column kind text not null default 'group' check (kind in ('group', 'direct'));

alter table expense_group_entries add column outside_amount numeric(14, 2) not null default 0;
alter table expense_group_entries add constraint expense_group_entries_outside_check check (outside_amount >= 0 and outside_amount < amount);

alter table contacts add column direct_group_id uuid references expense_groups (id) on delete set null;
create index contacts_direct_group_idx on contacts (direct_group_id);

-- One transaction can be the user's side of several entries (a split with
-- Sam and Priya: one entry in each ledger). Still one link per entry and user.
alter table expense_group_links drop constraint expense_group_links_transaction_key;
create index expense_group_links_transaction_idx on expense_group_links (transaction_id);

-- ── Direct ledgers ──────────────────────────────────────────────────────────

-- A member name not taken in the group yet: name, name 2, name 3…
create or replace function direct_free_member_name(p_group uuid, p_name text)
  returns text
  language plpgsql stable security definer
  set search_path = public, pg_temp
  as $$
  declare
    base text := left(coalesce(nullif(btrim(p_name), ''), 'Someone'), 76);
    candidate text := base;
    n int := 1;
  begin
    while exists (select 1 from expense_group_members where group_id = p_group and lower(display_name) = lower(candidate)) loop
      n := n + 1;
      candidate := base || ' ' || n;
    end loop;
    return candidate;
  end;
  $$;

-- A new direct ledger for p_owner and the person p_contact_name, with p_other
-- as the other member's user (null: just a name). Internal.
create or replace function direct_new_ledger(p_owner uuid, p_contact_name text, p_other uuid, p_currency text)
  returns uuid
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    g uuid;
    owner_name text;
  begin
    select coalesce(nullif(btrim(p.display_name), ''), p.username, 'You') into owner_name from profiles p where p.id = p_owner;
    insert into expense_groups (name, currency_code, created_by, kind)
      values ('Direct', coalesce(p_currency, (select home_currency_code from profiles where id = p_owner), 'USD'), p_owner, 'direct')
      returning id into g;
    insert into expense_group_members (group_id, display_name, user_id, added_by) values (g, coalesce(owner_name, 'You'), p_owner, p_owner);
    insert into expense_group_members (group_id, display_name, user_id, added_by)
      values (g, direct_free_member_name(g, p_contact_name), p_other, p_owner);
    return g;
  end;
  $$;

-- Moves entries (and their parts) from one ledger to another, mapping
-- members. Internal.
create or replace function direct_move_entries(p_entries uuid[], p_to uuid, p_member_map jsonb)
  returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  begin
    if coalesce(array_length(p_entries, 1), 0) = 0 then
      return;
    end if;
    update expense_group_entry_parts set member_id = (p_member_map ->> member_id::text)::uuid
      where entry_id = any (p_entries) and p_member_map ? member_id::text;
    update expense_group_entries set group_id = p_to,
        paid_by = coalesce((p_member_map ->> paid_by::text)::uuid, paid_by)
      where id = any (p_entries);
  end;
  $$;

-- Connected (both link each other): one ledger for the pair. Adopts the one
-- that exists, or merges the two (the second moves into the first, its
-- members mapped onto the first's). Internal; called by the contacts trigger
-- and the data move below.
create or replace function direct_connect(p_u1 uuid, p_u2 uuid)
  returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    c1 contacts;
    c2 contacts;
    g1 uuid;
    g2 uuid;
    m1_self uuid;
    m1_other uuid;
    m2_self uuid;
    m2_other uuid;
    moved uuid[];
  begin
    select * into c1 from contacts where user_id = p_u1 and linked_user_id = p_u2;
    if not found then return; end if;
    select * into c2 from contacts where user_id = p_u2 and linked_user_id = p_u1;
    if not found then return; end if;
    g1 := c1.direct_group_id;
    g2 := c2.direct_group_id;
    if g1 is null and g2 is null then
      return;
    end if;
    if g1 is null then
      -- Adopt theirs: the member that stood for u1 there becomes u1.
      update contacts set direct_group_id = g2 where id = c1.id;
      update expense_group_members set user_id = p_u1
        where group_id = g2 and user_id is null and id <> (select id from expense_group_members where group_id = g2 and user_id = p_u2);
      return;
    end if;
    if g2 is null then
      update contacts set direct_group_id = g1 where id = c2.id;
      update expense_group_members set user_id = p_u2
        where group_id = g1 and user_id is null and id <> (select id from expense_group_members where group_id = g1 and user_id = p_u1);
      return;
    end if;
    if g1 = g2 then
      return;
    end if;
    -- Merge g2 into g1: u2's member there is g1's other member; the member
    -- that stood for u1 there is u1's member in g1.
    select id into m1_self from expense_group_members where group_id = g1 and user_id = p_u1;
    select id into m1_other from expense_group_members where group_id = g1 and id <> m1_self order by created_at limit 1;
    select id into m2_self from expense_group_members where group_id = g2 and user_id = p_u2;
    select id into m2_other from expense_group_members where group_id = g2 and id <> m2_self order by created_at limit 1;
    select coalesce(array_agg(id), '{}') into moved from expense_group_entries where group_id = g2;
    perform direct_move_entries(moved, g1, jsonb_build_object(m2_self::text, m1_other, m2_other::text, m1_self));
    update expense_group_members set user_id = p_u2 where id = m1_other and user_id is null;
    update contacts set direct_group_id = g1 where id = c2.id;
    delete from expense_groups where id = g2;
  end;
  $$;

-- A person stops being connected (p_contact's owner unlinked them, or they
-- unlinked the owner): if the ledger is still shared with the other side,
-- p_contact gets a new one with the entries its owner recorded; the old one
-- stays with the other side, where the owner becomes a plain name. Links
-- across the two halves go (each person's transactions stay in their
-- accounts). Internal; called by the contacts trigger.
create or replace function direct_disconnect(p_contact uuid)
  returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    c contacts;
    g uuid;
    g_new uuid;
    owner uuid;
    old_self uuid;
    old_other uuid;
    new_self uuid;
    new_other uuid;
    moved uuid[];
  begin
    select * into c from contacts where id = p_contact;
    if not found or c.direct_group_id is null then return; end if;
    g := c.direct_group_id;
    owner := c.user_id;
    if not exists (select 1 from contacts where direct_group_id = g and id <> c.id) then
      return;
    end if;
    g_new := direct_new_ledger(owner, c.display_name, null, (select currency_code from expense_groups where id = g));
    select id into new_self from expense_group_members where group_id = g_new and user_id = owner;
    select id into new_other from expense_group_members where group_id = g_new and id <> new_self;
    select id into old_self from expense_group_members where group_id = g and user_id = owner;
    select id into old_other from expense_group_members where group_id = g and id is distinct from old_self order by created_at limit 1;
    select coalesce(array_agg(id), '{}') into moved from expense_group_entries where group_id = g and recorded_by = owner;
    delete from expense_group_links where entry_id = any (moved) and user_id <> owner;
    delete from expense_group_links l using expense_group_entries e
      where l.entry_id = e.id and e.group_id = g and l.user_id = owner and not (e.id = any (moved));
    perform direct_move_entries(moved, g_new, jsonb_build_object(coalesce(old_self, new_self)::text, new_self, coalesce(old_other, new_other)::text, new_other));
    update expense_group_members set user_id = null where id = old_self;
    update contacts set direct_group_id = g_new where id = c.id;
  end;
  $$;

-- The ledger behind one of the caller's people, made on first use. With a
-- connected person it's the one ledger they share (theirs if they have one).
-- Errors (P0001): contact_not_found.
create or replace function ensure_direct_ledger(p_contact uuid)
  returns uuid
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    me uuid := current_app_user_id();
    c contacts;
    theirs contacts;
    g uuid;
  begin
    if me is null then
      raise exception 'no signed-in user' using errcode = '42501';
    end if;
    select * into c from contacts where id = p_contact and user_id = me for update;
    if not found then
      raise exception 'contact_not_found';
    end if;
    if c.direct_group_id is not null then
      return c.direct_group_id;
    end if;
    if c.linked_user_id is not null then
      select * into theirs from contacts where user_id = c.linked_user_id and linked_user_id = me for update;
    end if;
    if theirs.id is not null and theirs.direct_group_id is not null then
      update contacts set direct_group_id = theirs.direct_group_id where id = c.id;
      update expense_group_members set user_id = me
        where group_id = theirs.direct_group_id and user_id is null
          and id <> (select id from expense_group_members where group_id = theirs.direct_group_id and user_id = c.linked_user_id);
      return theirs.direct_group_id;
    end if;
    g := direct_new_ledger(me, c.display_name, case when theirs.id is not null then c.linked_user_id end, null);
    update contacts set direct_group_id = g where id = c.id or id = theirs.id;
    return g;
  end;
  $$;

-- Keeps a pair's ledger right whenever a person is linked, unlinked, added
-- or removed: connect (merge) when both link each other, disconnect (split)
-- when that stops.
create or replace function contacts_direct_ledgers() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  begin
    if tg_op = 'DELETE' then
      if old.direct_group_id is not null then
        if exists (select 1 from contacts where direct_group_id = old.direct_group_id and id <> old.id) then
          -- Shared with the other side: they keep it, the owner stays on as a name.
          update expense_group_members set user_id = null where group_id = old.direct_group_id and user_id = old.user_id;
        else
          -- The API only deletes a person once nothing is left with them.
          delete from expense_groups where id = old.direct_group_id and not exists (select 1 from expense_group_entries where group_id = old.direct_group_id);
        end if;
      end if;
      return old;
    end if;
    if tg_op = 'UPDATE' and old.linked_user_id is not null and old.linked_user_id is distinct from new.linked_user_id then
      perform direct_disconnect(new.id);
    end if;
    if new.linked_user_id is not null then
      perform direct_connect(new.user_id, new.linked_user_id);
    end if;
    return new;
  end;
  $$;

-- Deleting a transaction takes the splits the user recorded from it with it
-- (as before); payments stay as records, only the link goes (as in groups).
create or replace function transactions_drop_direct_splits() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  begin
    delete from expense_group_entries e
      using expense_group_links l, expense_groups g
      where l.transaction_id = old.id and l.user_id = old.user_id and l.entry_id = e.id
        and g.id = e.group_id and g.kind = 'direct' and e.kind = 'cost' and e.recorded_by = old.user_id;
    return old;
  end;
  $$;

-- ── Existing data ───────────────────────────────────────────────────────────

create temp table share_entries (share_id uuid primary key, entry_id uuid not null, owner uuid not null, counterpart uuid);

do $$
declare
  c record;
  s record;
  g uuid;
  m_self uuid;
  m_other uuid;
  e uuid;
  total numeric;
  outside numeric;
  pair record;
  dup record;
begin
  -- One ledger per person with shares, then an entry per share.
  for c in select distinct ct.* from contacts ct join transaction_shares sh on sh.contact_id = ct.id and sh.user_id = ct.user_id loop
    g := direct_new_ledger(c.user_id, c.display_name, null, null);
    update contacts set direct_group_id = g where id = c.id;
    select id into m_self from expense_group_members where group_id = g and user_id = c.user_id;
    select id into m_other from expense_group_members where group_id = g and id <> m_self;
    for s in
      select sh.*, t.date as t_date, t.description as t_description, t.currency_code as t_currency, t.amount as t_amount
      from transaction_shares sh join transactions t on t.id = sh.transaction_id
      where sh.contact_id = c.id and sh.user_id = c.user_id
    loop
      if s.kind = 'split' and s.t_amount < 0 then
        total := -s.t_amount;
        select coalesce(sum(o.amount), 0) into outside from transaction_shares o where o.transaction_id = s.transaction_id and o.id <> s.id and o.kind = 'split';
        insert into expense_group_entries (group_id, kind, date, description, currency_code, amount, outside_amount, paid_by, recorded_by, created_at, updated_at)
          values (g, 'cost', s.t_date, coalesce(s.t_description, ''), s.t_currency, total, least(greatest(outside, 0), total - 0.01), m_self, c.user_id, s.created_at, s.created_at)
          returning id into e;
        insert into expense_group_entry_parts (entry_id, member_id, amount) values (e, m_other, s.amount);
        if total - s.amount > 0 then
          insert into expense_group_entry_parts (entry_id, member_id, amount) values (e, m_self, total - s.amount);
        end if;
      else
        -- A payment: − they paid the owner, + the owner paid them.
        insert into expense_group_entries (group_id, kind, date, description, currency_code, amount, paid_by, recorded_by, created_at, updated_at)
          values (g, 'payment', s.t_date, coalesce(s.t_description, ''), s.t_currency, abs(s.amount),
                  case when s.amount < 0 then m_other else m_self end, c.user_id, s.created_at, s.created_at)
          returning id into e;
        insert into expense_group_entry_parts (entry_id, member_id, amount)
          values (e, case when s.amount < 0 then m_self else m_other end, abs(s.amount));
      end if;
      insert into expense_group_links (user_id, entry_id, transaction_id, created_at) values (c.user_id, e, s.transaction_id, s.created_at);
      insert into share_entries values (s.id, e, c.user_id, s.counterpart_share_id);
    end loop;
  end loop;

  -- Connected pairs share one ledger.
  for pair in
    select a.user_id as u1, a.linked_user_id as u2
    from contacts a join contacts b on b.user_id = a.linked_user_id and b.linked_user_id = a.user_id
    where a.user_id < b.user_id
  loop
    perform direct_connect(pair.u1, pair.u2);
  end loop;

  -- A payback both recorded and matched: one entry, both links. The matched
  -- one (the first recorded) stays; the other's link moves onto it.
  for dup in
    select mine.entry_id as drop_entry, mine.owner, theirs.entry_id as keep_entry
    from share_entries mine
    join share_entries theirs on theirs.share_id = mine.counterpart
    join expense_group_entries ed on ed.id = mine.entry_id
    join expense_group_entries ek on ek.id = theirs.entry_id
    where ed.group_id = ek.group_id
  loop
    update expense_group_links set entry_id = dup.keep_entry
      where entry_id = dup.drop_entry and user_id = dup.owner
        and not exists (select 1 from expense_group_links x where x.entry_id = dup.keep_entry and x.user_id = dup.owner);
    delete from expense_group_entries where id = dup.drop_entry;
  end loop;
end;
$$;

drop table share_entries;

-- ── Triggers (after the data move) ──────────────────────────────────────────

create trigger contacts_direct_ledgers
  after insert or update of linked_user_id on contacts
  for each row execute function contacts_direct_ledgers();

create trigger contacts_direct_ledgers_delete
  after delete on contacts
  for each row execute function contacts_direct_ledgers();

create trigger transactions_drop_direct_splits
  before delete on transactions
  for each row execute function transactions_drop_direct_splits();

-- ── What the shares model needed, gone ──────────────────────────────────────

drop function if exists linked_incoming_shares();
drop function if exists linked_incoming_payments();
drop function if exists linked_share_notices(integer, timestamptz);
drop table transaction_shares;

-- The public invite page: what the inviter has with the person, from their
-- ledger now. Same output; no category (it lived on the transaction), and a
-- payment recorded without a transaction shows too.
create or replace function contact_invite_preview(p_token text)
  returns jsonb
  language plpgsql stable security definer
  set search_path = public, pg_temp
  as $$
  declare
    inv contact_invites;
    inviter profiles;
    contact_name text;
    linked uuid;
    ledger uuid;
    status text;
    items jsonb := '[]'::jsonb;
    total_count int := 0;
  begin
    select * into inv from contact_invites where token = p_token;
    if not found then
      return null;
    end if;
    select * into inviter from profiles where id = inv.user_id;
    select c.display_name, c.linked_user_id, c.direct_group_id into contact_name, linked, ledger from contacts c where c.id = inv.contact_id;
    status := case
      when inv.revoked_at is not null then 'revoked'
      when inv.accepted_at is not null or linked is not null then 'used'
      when inv.created_at < now() - interval '30 days' then 'expired'
      else 'open'
    end;
    if status = 'open' and ledger is not null then
      select coalesce(jsonb_agg(row_to_json(x) order by x.date desc, x.description), '[]'::jsonb) into items
      from (
        select e.date,
               coalesce(nullif(e.description, ''), case when e.kind = 'payment' then 'Payment' else 'Untitled' end) as description,
               e.currency_code as "currencyCode",
               e.amount as total,
               -- Signed like the inviter's balance with them: + they owe the inviter.
               coalesce((select p.amount from expense_group_entry_parts p where p.entry_id = e.id and p.member_id = them.id), 0)
                 - case when e.paid_by = them.id then e.amount else 0 end as "yourPart",
               null::text as "categoryName", null::text as "categoryIcon",
               case when e.kind = 'cost' then 'split' else 'payment' end as kind
        from expense_group_entries e
        join expense_group_members them on them.group_id = e.group_id and them.user_id is distinct from inv.user_id
        where e.group_id = ledger
        order by e.date desc, e.description
        limit 100
      ) x;
      select count(*) into total_count from expense_group_entries where group_id = ledger;
    end if;
    return jsonb_build_object(
      'status', status,
      'inviterName', coalesce(nullif(btrim(inviter.display_name), ''), inviter.username),
      'inviterUsername', inviter.username,
      'contactName', contact_name,
      'items', items,
      'totalCount', total_count
    );
  end;
  $$;

revoke all on function direct_free_member_name(uuid, text) from public, anon, authenticated;
revoke all on function direct_new_ledger(uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function direct_move_entries(uuid[], uuid, jsonb) from public, anon, authenticated;
revoke all on function direct_connect(uuid, uuid) from public, anon, authenticated;
revoke all on function direct_disconnect(uuid) from public, anon, authenticated;
revoke all on function ensure_direct_ledger(uuid) from public, anon, authenticated;
revoke all on function contacts_direct_ledgers() from public, anon, authenticated;
revoke all on function transactions_drop_direct_splits() from public, anon, authenticated;
grant execute on function ensure_direct_ledger(uuid) to app_service;
