-- Step 48: pro forma and final invoices can be deleted from the app (Proposals & invoices).
-- Run after 45_proposal_invoices.sql, whole, in a NEW, EMPTY query. Safe to run again. It deletes nothing by itself.
-- Only the people who can already see and change invoices can delete one: public.is_owner().
-- If 45 is ever run again, run this again after it.

do $$ begin
  if to_regclass('public.proposal_invoices') is null then
    raise exception 'Run 45_proposal_invoices.sql first. Nothing was changed.';
  end if;
end $$;

drop policy if exists "proposal invoices: delete" on public.proposal_invoices;
create policy "proposal invoices: delete" on public.proposal_invoices for delete to authenticated
  using (public.is_owner());
grant delete on public.proposal_invoices to authenticated;
notify pgrst, 'reload schema';

-- Check: can_delete must say true.
select has_table_privilege('authenticated', 'public.proposal_invoices', 'DELETE') as can_delete,
       (select count(*) from public.proposal_invoices) as invoices_kept;
