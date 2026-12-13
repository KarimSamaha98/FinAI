-- Shared reimbursements between connected people.
--
-- Until now only splits synced: a reimbursement ("Someone paid you back",
-- "You paid someone back", settle up) stayed in the recorder's own books, so
-- two connected people's balances drifted apart until both recorded every
-- payment. Now reimbursements sync too, and the same payment recorded by both
-- people is *matched* so it counts once:
--
--   * Each person's reimbursement is still their own transaction_shares row
--     (kind = 'payment') on their own transaction. Each user only writes their
--     own rows, as before.
--   * counterpart_share_id, set on *your* reimbursement, points at the *other
--     person's* reimbursement of the same money. The first one recorded is the
--     shared record; the second person links their transaction to it.
--   * A pair (either side pointing at the other) counts once. An unmatched
--     reimbursement from either side counts on its own.
--
--      my balance with them = Σ my shares on my contact for them (splits and payments)
--                           − Σ their split shares on their contact for me
--                           − Σ their payment shares on their contact for me, unmatched
--
-- The other person's reimbursements are read through
-- linked_incoming_payments(), a read-only SECURITY DEFINER function like
-- linked_incoming_shares(): connected links only, scoped to the caller,
-- app_service only.

alter table transaction_shares add column counterpart_share_id uuid;

-- A reimbursement is matched with at most one of the other person's.
create unique index transaction_shares_counterpart_key on transaction_shares (counterpart_share_id) where counterpart_share_id is not null;

alter table transaction_shares
  add constraint transaction_shares_counterpart_is_payment check (counterpart_share_id is null or kind = 'payment');

-- Reimbursements connected users recorded with the caller (their side).
-- Connected links only. Only what the caller's card, matching and balance
-- need: the share; the transaction's date, description, currency, amount
-- and category; when it was recorded; and which of the caller's shares it is
-- matched with (if they linked it). Never the account or notes.
create or replace function linked_incoming_payments()
  returns table (
    share_id uuid,
    my_contact_id uuid,
    -- Signed like *their* balance with the caller (+: the caller owes them).
    amount numeric,
    transaction_date date,
    currency_code text,
    description text,
    transaction_amount numeric,
    category_name text,
    category_icon text,
    -- The caller's share this one is matched with (set by them), if any.
    counterpart_share_id uuid,
    created_at timestamptz
  )
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select
      s.id, mine.id, s.amount, t.date, t.currency_code, t.description, t.amount,
      c.name, c.icon, s.counterpart_share_id, s.created_at
    from contacts theirs
    join contacts mine on mine.user_id = current_app_user_id() and mine.linked_user_id = theirs.user_id
    join transaction_shares s on s.contact_id = theirs.id and s.user_id = theirs.user_id and s.kind = 'payment'
    join transactions t on t.id = s.transaction_id and t.user_id = s.user_id
    left join categories c on c.id = t.category_id
    where current_app_user_id() is not null
      and theirs.linked_user_id = current_app_user_id()
  $$;

revoke all on function linked_incoming_payments() from public, anon, authenticated;
grant execute on function linked_incoming_payments() to app_service;

-- Existing data: reimbursements recorded on both sides before this existed
-- would now count twice. Pair them once: same two connected people, opposite
-- sides (one's +x is the other's −x), same currency, dated within 7 days,
-- closest first; the later-recorded one points at the earlier one. Anything
-- unpaired simply becomes visible to the other side.
do $$
declare
  r record;
  match_id uuid;
begin
  for r in
    select s.id, s.user_id, s.amount, s.created_at, t.currency_code, t.date, mine.linked_user_id as other_user
    from transaction_shares s
    join transactions t on t.id = s.transaction_id
    join contacts mine on mine.id = s.contact_id and mine.linked_user_id is not null
    where s.kind = 'payment'
      -- Connected: they link back.
      and exists (select 1 from contacts back where back.user_id = mine.linked_user_id and back.linked_user_id = s.user_id)
    order by s.created_at
  loop
    -- Already paired (as either side)?
    continue when exists (select 1 from transaction_shares x where x.id = r.id and x.counterpart_share_id is not null)
               or exists (select 1 from transaction_shares x where x.counterpart_share_id = r.id);
    select o.id into match_id
    from transaction_shares o
    join transactions ot on ot.id = o.transaction_id
    join contacts oc on oc.id = o.contact_id
    where o.user_id = r.other_user
      and oc.linked_user_id = r.user_id
      and o.kind = 'payment'
      and o.amount = -r.amount
      and ot.currency_code = r.currency_code
      and abs(ot.date - r.date) <= 7
      and o.counterpart_share_id is null
      and not exists (select 1 from transaction_shares x where x.counterpart_share_id = o.id)
      and o.created_at >= r.created_at
    order by abs(ot.date - r.date), o.created_at
    limit 1;
    if match_id is not null then
      update transaction_shares set counterpart_share_id = r.id where id = match_id;
    end if;
  end loop;
end;
$$;
