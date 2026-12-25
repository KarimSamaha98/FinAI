-- Payments with people recorded in Shared, with or without a transaction.
--
-- Until now a payment with a person (a payback, a settle-up) was always a
-- transaction_shares row on one of the user's transactions: "there are no
-- account-less transactions". Groups never worked that way: a group payment
-- is its own record, and the user's transaction is attached to it, then or
-- later (expense_group_links). This brings payments with a person in line:
--
--   * A payment share may have no transaction. It then carries its own date,
--     currency and description: it was *recorded in Shared* ("Priya paid me
--     €40 in cash"). The amount is the share's, signed like a balance as
--     always (− they paid the user, + the user paid them).
--   * The user can link their own transaction to it later (same currency and
--     amount, the other way round from the share, free to share): that sets
--     transaction_id and keeps the record's own columns.
--   * Unlinking, or deleting that transaction, takes the record back to
--     standalone (like a group link), instead of deleting it. Shares made
--     from a transaction (splits, paybacks from Transactions) have no own
--     columns and are deleted with it, as before.
--
--   recorded in Shared  ⇔  date is not null
--   effective date      =  coalesce(share.date, transaction.date)   (same for currency, description)
--
-- Balances, net worth and the other person's view (sync, matching) count a
-- standalone payment like any payback. It never touches an account balance,
-- and it isn't in the ledger or Insights until a transaction is linked.

alter table transaction_shares alter column transaction_id drop not null;

alter table transaction_shares
  add column date date,
  add column currency_code text references currencies (code),
  add column description text;

alter table transaction_shares
  -- Own columns come together, and only on payments.
  add constraint transaction_shares_record_columns check ((date is null) = (currency_code is null) and (date is null or kind = 'payment')),
  -- No transaction: it must be a payment recorded in Shared.
  add constraint transaction_shares_transaction_or_record check (transaction_id is not null or date is not null);

create index transaction_shares_transaction_idx on transaction_shares (transaction_id);

-- Deleting a transaction keeps the payments recorded in Shared that it was
-- linked to (they go back to standalone); its other shares cascade as before.
-- Runs as the caller, under the shares' RLS (a user's shares sit on their own
-- transactions).
create or replace function unlink_recorded_payments() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
  begin
    update transaction_shares set transaction_id = null where transaction_id = old.id and date is not null;
    return old;
  end;
  $$;

create trigger transactions_unlink_recorded_payments
  before delete on transactions
  for each row execute function unlink_recorded_payments();

-- The cross-user reads below read a payment's date, currency, description
-- and amount from the record itself when there's no transaction behind it.
-- Same columns, same guards as before (connected links only, scoped to the
-- caller, app_service only).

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
      s.id, mine.id, s.amount, coalesce(s.date, t.date), coalesce(s.currency_code, t.currency_code),
      coalesce(nullif(s.description, ''), t.description, ''), coalesce(t.amount, -s.amount),
      c.name, c.icon, s.counterpart_share_id, s.created_at
    from contacts theirs
    join contacts mine on mine.user_id = current_app_user_id() and mine.linked_user_id = theirs.user_id
    join transaction_shares s on s.contact_id = theirs.id and s.user_id = theirs.user_id and s.kind = 'payment'
    left join transactions t on t.id = s.transaction_id and t.user_id = s.user_id
    left join categories c on c.id = t.category_id
    where current_app_user_id() is not null
      and theirs.linked_user_id = current_app_user_id()
      and (s.transaction_id is null or t.id is not null)
  $$;

revoke all on function linked_incoming_payments() from public, anon, authenticated;
grant execute on function linked_incoming_payments() to app_service;

create or replace function linked_share_notices(max_rows integer, before timestamptz default null)
  returns table (
    share_id uuid,
    kind text,
    from_user_id uuid,
    my_contact_id uuid,
    amount numeric,
    currency_code text,
    description text,
    transaction_date date,
    transaction_amount numeric,
    created_at timestamptz
  )
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select s.id, s.kind, theirs.user_id, mine.id, s.amount, coalesce(s.currency_code, t.currency_code),
           coalesce(nullif(s.description, ''), t.description), coalesce(s.date, t.date), coalesce(t.amount, -s.amount), s.created_at
    from contacts theirs
    join contacts mine on mine.user_id = current_app_user_id() and mine.linked_user_id = theirs.user_id
    join transaction_shares s on s.contact_id = theirs.id and s.user_id = theirs.user_id
    left join transactions t on t.id = s.transaction_id and t.user_id = s.user_id
    where current_app_user_id() is not null
      and theirs.linked_user_id = current_app_user_id()
      and (s.transaction_id is null or t.id is not null)
      -- Their money out: what they split with the caller, and what they paid the caller.
      and coalesce(t.amount, -s.amount) < 0
      and (before is null or s.created_at < before)
    order by s.created_at desc, s.id
    limit least(greatest(max_rows, 0), 500)
  $$;

revoke all on function linked_share_notices(integer, timestamptz) from public, anon, authenticated;
grant execute on function linked_share_notices(integer, timestamptz) to app_service;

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
    status text;
    items jsonb := '[]'::jsonb;
    total_count int := 0;
  begin
    select * into inv from contact_invites where token = p_token;
    if not found then
      return null;
    end if;
    select * into inviter from profiles where id = inv.user_id;
    select c.display_name, c.linked_user_id into contact_name, linked from contacts c where c.id = inv.contact_id;
    status := case
      when inv.revoked_at is not null then 'revoked'
      when inv.accepted_at is not null or linked is not null then 'used'
      when inv.created_at < now() - interval '30 days' then 'expired'
      else 'open'
    end;
    if status = 'open' then
      select coalesce(jsonb_agg(row_to_json(x) order by x.date desc, x.description), '[]'::jsonb) into items
      from (
        select coalesce(s.date, t.date) as date,
               coalesce(nullif(s.description, ''), nullif(t.description, ''), case when s.kind = 'payment' then 'Payment' else 'Untitled' end) as description,
               coalesce(s.currency_code, t.currency_code) as "currencyCode",
               abs(coalesce(t.amount, s.amount)) as total, s.amount as "yourPart",
               c.name as "categoryName", c.icon as "categoryIcon", s.kind as kind
        from transaction_shares s
        left join transactions t on t.id = s.transaction_id and t.user_id = s.user_id
        left join categories c on c.id = t.category_id
        -- Splits (money out) and reimbursements either way: everything that makes the balance.
        where s.contact_id = inv.contact_id and s.user_id = inv.user_id
          and (s.transaction_id is null or t.id is not null)
          and ((s.kind = 'split' and t.amount < 0) or s.kind = 'payment')
        order by 1 desc, 2
        limit 100
      ) x;
      select count(*) into total_count from transaction_shares s
        left join transactions t on t.id = s.transaction_id and t.user_id = s.user_id
        where s.contact_id = inv.contact_id and s.user_id = inv.user_id
          and (s.transaction_id is null or t.id is not null)
          and ((s.kind = 'split' and t.amount < 0) or s.kind = 'payment');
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
