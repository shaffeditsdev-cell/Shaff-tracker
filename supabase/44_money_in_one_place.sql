-- Step 44: Business money in one place.
--   clients.billing         Monthly, On and off, or One-time
--   money_entries.payments  every payment on an amount: part payments, advances, dates
--   money_entries.auto      added by itself from a salary or monthly fee, and follows it until settled
-- Nothing is deleted. Amounts already marked paid get one payment for the full amount on that day.
-- Run after 43_clear_completed.sql. Dashboard > SQL Editor > New query > paste > Run. Safe to run again.

-- Safety check: stop at once if this is not the live Shaff-tracker project, or step 41 has not been run.
do $guard$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'tasks' and column_name = 'assignee_role') then
    raise exception 'WRONG SUPABASE PROJECT: this database is not the live Shaff tracker (it has no tasks.assignee_role). Nothing was changed. Open https://supabase.com/dashboard/project/cpotplthflijyiewjdii/sql/new and run this file there.';
  end if;
  if to_regclass('public.money_entries') is null then
    raise exception 'Run 41_salary.sql first. Nothing was changed.';
  end if;
end
$guard$;

alter table public.clients add column if not exists billing text not null default 'Monthly';
alter table public.clients drop constraint if exists clients_billing_check;
alter table public.clients add constraint clients_billing_check check (billing in ('Monthly', 'On and off', 'One-time'));

alter table public.money_entries add column if not exists payments jsonb not null default '[]'::jsonb;
alter table public.money_entries add column if not exists auto boolean not null default false;
alter table public.money_entries drop constraint if exists money_entries_payments_check;
alter table public.money_entries add constraint money_entries_payments_check check (jsonb_typeof(payments) = 'array');

-- Salaries and retainers filled in earlier, still unpaid and never changed by hand, follow the salary or fee from now on.
update public.money_entries set auto = true
where not auto and source_key ~ '^(pay|client):' and paid_on is null and payments = '[]'::jsonb and amount > 0 and updated_at = created_at;

update public.money_entries
set payments = jsonb_build_array(jsonb_build_object('on', to_char(paid_on, 'YYYY-MM-DD'), 'amount', amount, 'note', '', 'advance', false))
where paid_on is not null and payments = '[]'::jsonb and amount > 0;

notify pgrst, 'reload schema';

-- Check: 3 rows.
select table_name, column_name, data_type from information_schema.columns
where table_schema = 'public' and ((table_name = 'clients' and column_name = 'billing') or (table_name = 'money_entries' and column_name in ('payments', 'auto')))
order by 1, 2;
