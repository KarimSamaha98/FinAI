-- Dissolve linked-transaction groups left with fewer than two members.
--
-- reconciliation_group_members.transaction_id cascades on delete, but deleting
-- a transaction never removed its group, so deleting one side of a linked pair
-- left a one-member group that still showed in the ledger as a "linked" row
-- containing only the remaining transaction. TransactionsService.delete now
-- dissolves such groups (the same rule unlinking already follows in
-- ReconciliationService.removeMember); this cleans up the ones that already
-- exist. No transactions are touched: their rows simply show unlinked again.

delete from reconciliation_group_members
where group_id in (
  select g.id
  from reconciliation_groups g
  left join reconciliation_group_members m on m.group_id = g.id
  group by g.id
  having count(m.id) < 2
);

delete from reconciliation_groups g
where not exists (
  select 1 from reconciliation_group_members m where m.group_id = g.id
);
