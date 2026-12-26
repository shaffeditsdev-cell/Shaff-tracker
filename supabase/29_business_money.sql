-- Step 29: salaries, stipends, projects, invoices, payments and profit (Business page). Shafeeq (hi@) and Adhi (adhi@) only.
-- Run after 14_clients_hidden.sql. Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
-- Until this is run, these figures are saved only in the browser that entered them.
--
-- Pay is more private than the rest of the tracker, so this does not use is_owner() (which also lets in
-- every Web Developer & Search Marketing Specialist). The database checks the two email addresses itself,
-- the same two as BUSINESS_EMAILS in src/supa.ts. Everyone else gets no rows, whatever the app shows.

-- 1. Who can see the money -----------------------------------------------------------------
-- 30_loophole_fixes.sql has a stricter version (it also asks for the sign-in code). That one is kept.
do $see$
begin
  if to_regprocedure('public.mfa_ok()') is null then
    execute $body$
create or replace function public.can_see_business()
returns boolean
language sql
stable
security definer
set search_path = public
as $q$
  select coalesce((
    select lower(u.email) in ('hi@shaffedits.com', 'adhi@shaffedits.com')
       and u.email_confirmed_at is not null
       and p.status = 'approved'
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.id = auth.uid()
  ), false);
$q$;
    $body$;
  end if;
end $see$;
revoke all on function public.can_see_business() from public, anon;
grant execute on function public.can_see_business() to authenticated;

-- 2. Monthly pay. A raise is a new row from the month it starts, so earlier months keep the old amount. ---
create table if not exists public.team_pay (
  id bigint generated always as identity primary key,
  -- Empty for someone without an account (a freelancer), or once their account is deleted.
  member_id uuid references public.profiles (id) on delete set null,
  person text not null check (length(trim(person)) between 1 and 120),
  kind text not null check (kind in ('Salary', 'Stipend')),
  amount numeric(12, 2) not null check (amount >= 0),
  from_month date not null check (extract(day from from_month) = 1),
  -- Last month paid; empty = still being paid.
  to_month date check (to_month is null or (extract(day from to_month) = 1 and to_month >= from_month)),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists team_pay_member_month on public.team_pay (member_id, from_month) where member_id is not null;

-- 3. One-off projects for clients (a website, a brand film...). Monthly retainers stay on the client. ---
create table if not exists public.business_projects (
  id bigint generated always as identity primary key,
  client_id bigint references public.clients (id) on delete set null,
  client text not null check (length(trim(client)) between 1 and 160),
  name text not null check (length(trim(name)) between 1 and 160),
  service text not null default '' check (length(service) <= 60),
  -- Agreed with the client, before GST.
  amount numeric(12, 2) not null check (amount >= 0),
  -- Month the rest of the money is expected.
  due_month date not null check (extract(day from due_month) = 1),
  -- Costs not yet entered as bills, before GST. Used by Expected profit.
  costs_to_come numeric(12, 2) not null default 0 check (costs_to_come >= 0),
  status text not null default 'Running' check (status in ('Running', 'Finished', 'Cancelled')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Money in and other costs, by month ------------------------------------------------------
--   client: a payment from a client: the month's retainer, or a project payment when project_id is set
--   income: anything else that came in     cost: rent, software, a freelancer for one client...
create table if not exists public.business_money (
  id bigint generated always as identity primary key,
  type text not null check (type in ('client', 'income', 'cost')),
  client_id bigint references public.clients (id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 160),
  month date not null check (extract(day from month) = 1),
  amount numeric(12, 2) not null check (amount >= 0),
  -- Counts every month from month to to_month (empty = still going). Never for client payments.
  repeats boolean not null default false,
  to_month date check (to_month is null or (extract(day from to_month) = 1 and to_month >= month)),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type <> 'client' or not repeats)
);

-- Added after the first version of this file, so running it again also updates an older table.
-- A project with payments or costs cannot be deleted: its payments would turn into retainers. Cancel it instead.
alter table public.business_money add column if not exists project_id bigint references public.business_projects (id) on delete restrict;
-- GST inside amount. Profit is worked out on amount - gst.
alter table public.business_money add column if not exists gst numeric(12, 2) not null default 0;
create index if not exists business_money_project on public.business_money (project_id) where project_id is not null;
drop index if exists public.business_money_client_month;
-- Clients can pay a month in parts, so a month can have several payments.
drop index if exists public.business_money_retainer_month;
-- The month of work a retainer payment is for, when it was paid in another month.
alter table public.business_money add column if not exists for_month date check (for_month is null or extract(day from for_month) = 1);
-- What was agreed for that month. 0 = the payment settles the month.
alter table public.business_money add column if not exists agreed numeric(12, 2) not null default 0 check (agreed >= 0);
-- How a project's price is split: [{title, pct, text, month}]. Empty = one payment.
alter table public.business_projects add column if not exists phases jsonb not null default '[]'::jsonb check (jsonb_typeof(phases) = 'array');

-- 5. Invoices, usually made from a proposal -------------------------------------------------------
-- An invoice only says what is owed. Payments stay in business_money, so the same money never counts twice.
create table if not exists public.business_invoices (
  id bigint generated always as identity primary key,
  number text not null unique check (length(trim(number)) between 1 and 40),
  proposal_id bigint,
  client_id bigint references public.clients (id) on delete set null,
  client text not null check (length(trim(client)) between 1 and 160),
  address text not null default '' check (length(address) <= 600),
  gstin text not null default '' check (length(gstin) <= 20),
  issued date not null,
  due date not null check (due >= issued),
  -- The month its monthly lines are for.
  month date not null check (extract(day from month) = 1),
  -- [{name, text, amount, full, once, project_id}], before GST. full = the whole price when amount is one part of it.
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 40),
  -- Agreed for the month, before GST.
  monthly numeric(12, 2) not null default 0 check (monthly >= 0),
  tax text not null default 'none' check (tax in ('none', 'local', 'other')),
  pay_to text not null default '' check (length(pay_to) <= 600),
  status text not null default 'Open' check (status in ('Open', 'Cancelled')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- The split, and which part the invoice bills (empty = all of it). Each part has at most one open invoice.
alter table public.business_invoices add column if not exists phases jsonb not null default '[]'::jsonb check (jsonb_typeof(phases) = 'array');
alter table public.business_invoices add column if not exists phase smallint check (phase >= 0);
drop index if exists public.business_invoices_retainer;
drop index if exists public.business_invoices_proposal;
create unique index if not exists business_invoices_proposal_part on public.business_invoices (proposal_id, coalesce(phase, -1)) where status = 'Open' and proposal_id is not null;
create unique index if not exists business_invoices_part on public.business_invoices (client_id, month, coalesce(phase, -1)) where status = 'Open' and monthly > 0 and client_id is not null;

-- 6. What closes a gap between what was agreed and what came in -------------------------------------
-- TDS the client kept back. It is inside amount: it counts as income, and is claimed back in the tax return.
alter table public.business_money add column if not exists tds numeric(12, 2) not null default 0;
-- Before GST: owed, but not coming in (written off, or taken off by a credit note). It settles what is owed and is not income.
alter table public.business_money add column if not exists waived numeric(12, 2) not null default 0;
-- What the app saw as already settled when it sent this payment. Checked below, then emptied.
alter table public.business_money add column if not exists paid_before numeric(12, 2);
-- Money paid back to a client is a client payment below zero.
alter table public.business_money drop constraint if exists business_money_amount_check;
alter table public.business_money add constraint business_money_amount_check check (amount >= 0 or type = 'client');
alter table public.business_money drop constraint if exists business_money_gst_check;
alter table public.business_money add constraint business_money_gst_check check (gst between least(amount, 0) and greatest(amount, 0));
alter table public.business_money drop constraint if exists business_money_parts_check;
alter table public.business_money add constraint business_money_parts_check check (waived >= 0 and tds between 0 and greatest(amount, 0));

-- What the tax invoice needs: the service code (SAC), the client's state, and credit notes for corrections.
alter table public.business_invoices add column if not exists sac text not null default '' check (length(sac) <= 20);
alter table public.business_invoices add column if not exists place text not null default '' check (length(place) <= 60);
alter table public.business_invoices add column if not exists kind text not null default 'invoice' check (kind in ('invoice', 'credit'));
alter table public.business_invoices add column if not exists credit_of bigint references public.business_invoices (id) on delete restrict;

-- 7. Monthly fees over time ------------------------------------------------------------------------
-- The Clients page keeps only today's fee. Every fee a client has had is kept here, so that a raise does not change
-- earlier months, and pausing or deleting a client does not clear what they still owe.
create table if not exists public.business_fees (
  id bigint generated always as identity primary key,
  client_id bigint references public.clients (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  from_month date not null check (extract(day from from_month) = 1),
  -- Last month it counts; empty = still going.
  to_month date check (to_month is null or (extract(day from to_month) = 1 and to_month >= from_month)),
  -- The month it was entered in.
  since date not null check (extract(day from since) = 1),
  unique (client_id, from_month)
);

create or replace function public.business_month() returns date language sql stable set search_path = public as $$
  select date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
$$;

-- The same steps as syncFee() in src/app/fees.ts.
create or replace function public.client_fee(c public.clients) returns void
language plpgsql security definer set search_path = public as $fn$
declare
  m date := public.business_month(); fee numeric := coalesce(c.monthly_fee, 0);
  billing boolean := not c.hidden and c.status in ('Active', 'Onboarding');
  start date := date_trunc('month', c.start_date)::date;
  last public.business_fees; n int;
begin
  select * into last from public.business_fees where client_id = c.id order by from_month desc limit 1;
  select count(*) into n from public.business_fees where client_id = c.id;
  if not billing or fee <= 0 then
    if last.id is null or last.to_month is not null then return; end if;
    if last.from_month > m or (billing and (last.since = m or last.from_month = m)) then delete from public.business_fees where id = last.id;
    else update public.business_fees set to_month = case when billing then (m - interval '1 month')::date else m end where id = last.id; end if;
  elsif last.id is null then
    insert into public.business_fees (client_id, amount, from_month, since) values (c.id, fee, coalesce(start, m), m);
  elsif last.to_month is null and (last.amount = fee or last.since = m or last.from_month >= m) then
    update public.business_fees set amount = fee, from_month = case when n = 1 then coalesce(start, last.from_month) else last.from_month end where id = last.id;
  elsif last.to_month is null then
    update public.business_fees set to_month = (m - interval '1 month')::date where id = last.id;
    insert into public.business_fees (client_id, amount, from_month, since) values (c.id, fee, m, m);
  elsif last.from_month >= m or (last.to_month >= m and last.amount = fee) then
    update public.business_fees set amount = fee, to_month = null where id = last.id;
  else
    update public.business_fees set to_month = least(to_month, (m - interval '1 month')::date) where id = last.id;
    insert into public.business_fees (client_id, amount, from_month, since) values (c.id, fee, m, m);
  end if;
end $fn$;
create or replace function public.client_fee_changed() returns trigger
language plpgsql security definer set search_path = public as $fn$ begin perform public.client_fee(new); return null; end $fn$;
drop trigger if exists client_fee on public.clients;
create trigger client_fee after insert or update of monthly_fee, status, start_date, hidden on public.clients
  for each row execute function public.client_fee_changed();
-- Clients that have a fee already.
do $$ declare c public.clients; begin
  for c in select * from public.clients x where not exists (select 1 from public.business_fees f where f.client_id = x.id) loop perform public.client_fee(c); end loop;
end $$;

-- A client with money on record is hidden instead of deleted, so their payments and invoices stay theirs.
create or replace function public.client_keep() returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if exists (select 1 from public.business_money where client_id = old.id) or exists (select 1 from public.business_invoices where client_id = old.id)
    or exists (select 1 from public.business_projects where client_id = old.id) or exists (select 1 from public.business_fees where client_id = old.id and since < public.business_month()) then
    update public.clients set hidden = true where id = old.id;
    return null;
  end if;
  return old;
end $fn$;
drop trigger if exists a_client_keep on public.clients;
create trigger a_client_keep before delete on public.clients for each row execute function public.client_keep();

-- A proposal with an open invoice stays, so the invoice can always be traced back to it.
create or replace function public.proposal_keep() returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if exists (select 1 from public.business_invoices where proposal_id = old.id and status = 'Open') then
    raise exception 'This proposal has an invoice. Cancel the invoice first';
  end if;
  return old;
end $fn$;
drop trigger if exists a_proposal_keep on public.proposals;
create trigger a_proposal_keep before delete on public.proposals for each row execute function public.proposal_keep();

-- Someone who leaves is paid up to this month.
create or replace function public.leaver_pay() returns trigger
language plpgsql security definer set search_path = public as $fn$
declare who uuid := old.id;
begin
  delete from public.team_pay where member_id = who and from_month > public.business_month();
  update public.team_pay set to_month = public.business_month() where member_id = who and (to_month is null or to_month > public.business_month());
  return case when tg_op = 'DELETE' then old else new end;
end $fn$;
drop trigger if exists leaver_pay on public.profiles;
create trigger leaver_pay after update of status on public.profiles for each row
  when (old.status = 'approved' and new.status <> 'approved') execute function public.leaver_pay();
drop trigger if exists leaver_pay_gone on public.profiles;
create trigger leaver_pay_gone before delete on public.profiles for each row execute function public.leaver_pay();

-- 8. The same payment cannot be recorded twice ------------------------------------------------------
create or replace function public.payment_once() returns trigger
language plpgsql security definer set search_path = public as $fn$
declare was numeric;
begin
  if new.type = 'client' and new.paid_before is not null then
    perform pg_advisory_xact_lock(hashtext('pay:' || coalesce('p' || new.project_id, 'c' || new.client_id || ':' || coalesce(new.for_month, new.month))));
    select coalesce(sum(amount - gst + waived), 0) into was from public.business_money
      where type = 'client' and case when new.project_id is not null then project_id = new.project_id
        else project_id is null and client_id = new.client_id and coalesce(for_month, month) = coalesce(new.for_month, new.month) end;
    if abs(was - new.paid_before) > 0.01 then raise exception 'Money for this was recorded a moment ago, maybe on another device. Reload to see it'; end if;
  end if;
  new.paid_before := null;
  return new;
end $fn$;
drop trigger if exists payment_once on public.business_money;
create trigger payment_once before insert on public.business_money for each row execute function public.payment_once();

-- 9. Closed months and history ----------------------------------------------------------------------
create table if not exists public.business_lock (
  id int primary key default 1 check (id = 1),
  -- Everything up to this month is closed. Empty = nothing is.
  through date check (through is null or extract(day from through) = 1),
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
create or replace function public.lock_past() returns trigger language plpgsql set search_path = public as $fn$
begin
  if new.through >= public.business_month() then raise exception 'Only months that are over can be closed'; end if;
  new.updated_by := auth.uid(); new.updated_at := now();
  return new;
end $fn$;
drop trigger if exists lock_past on public.business_lock;
create trigger lock_past before insert or update on public.business_lock for each row execute function public.lock_past();

-- In a closed month nothing is added, changed or deleted. Something that repeats can still be ended later on.
create or replace function public.month_closed() returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  l date := (select through from public.business_lock); o jsonb; n jsonb; om date; nm date;
  col text := case tg_table_name when 'team_pay' then 'from_month' when 'business_money' then 'month' else 'issued' end;
  free text[] := case when tg_table_name = 'business_invoices' then array['status'] else array['to_month'] end || array['client_id', 'member_id', 'created_by', 'updated_at'];
begin
  if l is not null then
    if tg_op <> 'INSERT' then o := to_jsonb(old); om := date_trunc('month', (o->>col)::date)::date; end if;
    if tg_op <> 'DELETE' then n := to_jsonb(new); nm := date_trunc('month', (n->>col)::date)::date; end if;
    if least(om, nm) <= l and not (tg_op = 'UPDATE' and (o - free) = (n - free) and om = nm
        and (o->>'to_month' is not distinct from n->>'to_month' or least((o->>'to_month')::date, (n->>'to_month')::date) >= l)) then
      raise exception '% is closed. Reopen it on Summary first', trim(to_char(l, 'Month')) || to_char(l, ' YYYY');
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $fn$;

-- Every change to a figure: who, when, and what it was before.
create table if not exists public.business_log (
  id bigint generated always as identity primary key,
  source text not null,
  item_id bigint not null,
  action text not null,
  was jsonb,
  now_is jsonb,
  by_id uuid default auth.uid(),
  at timestamptz not null default now()
);
create or replace function public.log_business() returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if tg_op = 'UPDATE' and to_jsonb(old) - 'updated_at' = to_jsonb(new) - 'updated_at' then return null; end if;
  insert into public.business_log (source, item_id, action, was, now_is)
  values (tg_table_name, case when tg_op = 'DELETE' then old.id else new.id end, lower(tg_op),
    case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $fn$;
do $$ declare t text; begin
  foreach t in array array['team_pay', 'business_money', 'business_projects', 'business_invoices', 'business_fees', 'business_lock'] loop
    execute format('drop trigger if exists log_business on public.%I', t);
    execute format('create trigger log_business after insert or update or delete on public.%I for each row execute function public.log_business()', t);
    if t in ('team_pay', 'business_money', 'business_invoices') then
      execute format('drop trigger if exists month_closed on public.%I', t);
      execute format('create trigger month_closed before insert or update or delete on public.%I for each row execute function public.month_closed()', t);
    end if;
    -- "Recently deleted" (30_loophole_fixes.sql).
    if to_regprocedure('public.keep_deleted()') is not null and t in ('team_pay', 'business_money', 'business_projects', 'business_invoices') then
      execute format('drop trigger if exists keep_deleted on public.%I', t);
      execute format('create trigger keep_deleted before delete on public.%I for each row execute function public.keep_deleted()', t);
    end if;
  end loop;
end $$;

-- 10. Rules -------------------------------------------------------------------------------------
drop trigger if exists team_pay_touch on public.team_pay;
create trigger team_pay_touch before update on public.team_pay
  for each row execute function public.touch_updated_at();
drop trigger if exists business_money_touch on public.business_money;
create trigger business_money_touch before update on public.business_money
  for each row execute function public.touch_updated_at();

drop trigger if exists business_projects_touch on public.business_projects;
create trigger business_projects_touch before update on public.business_projects
  for each row execute function public.touch_updated_at();

drop trigger if exists business_invoices_touch on public.business_invoices;
create trigger business_invoices_touch before update on public.business_invoices
  for each row execute function public.touch_updated_at();

alter table public.business_invoices enable row level security;
alter table public.team_pay enable row level security;
alter table public.business_projects enable row level security;
alter table public.business_money enable row level security;

drop policy if exists "team_pay: business" on public.team_pay;
create policy "team_pay: business" on public.team_pay for all to authenticated
  using (public.can_see_business()) with check (public.can_see_business());
drop policy if exists "business_money: business" on public.business_money;
create policy "business_money: business" on public.business_money for all to authenticated
  using (public.can_see_business()) with check (public.can_see_business());

drop policy if exists "business_projects: business" on public.business_projects;
create policy "business_projects: business" on public.business_projects for all to authenticated
  using (public.can_see_business()) with check (public.can_see_business());

drop policy if exists "business_invoices: business" on public.business_invoices;
create policy "business_invoices: business" on public.business_invoices for all to authenticated
  using (public.can_see_business()) with check (public.can_see_business());

alter table public.business_fees enable row level security;
alter table public.business_lock enable row level security;
alter table public.business_log enable row level security;
drop policy if exists "business_fees: read" on public.business_fees;
create policy "business_fees: read" on public.business_fees for select to authenticated using (public.can_see_business());
drop policy if exists "business_log: read" on public.business_log;
create policy "business_log: read" on public.business_log for select to authenticated using (public.can_see_business());
drop policy if exists "business_lock: business" on public.business_lock;
create policy "business_lock: business" on public.business_lock for all to authenticated
  using (public.can_see_business()) with check (public.can_see_business());
-- Fees and history are written only by the database itself.
revoke all on public.business_fees, public.business_log, public.business_lock from anon, authenticated;
grant select on public.business_fees, public.business_log to authenticated;
grant select, insert, update on public.business_lock to authenticated;
revoke all on function public.business_month(), public.client_fee(public.clients), public.client_fee_changed(), public.client_keep(), public.proposal_keep(),
  public.leaver_pay(), public.payment_once(), public.lock_past(), public.month_closed(), public.log_business() from public, anon, authenticated;
grant execute on function public.business_month() to authenticated;

revoke all on public.team_pay, public.business_money, public.business_projects, public.business_invoices from anon;
grant select, insert, update, delete on public.team_pay, public.business_money, public.business_projects, public.business_invoices to authenticated;

-- Check: seven rows, rls_on must be true for all.
select relname as table_name, relrowsecurity as rls_on from pg_class
where relname in ('team_pay', 'business_money', 'business_projects', 'business_invoices', 'business_fees', 'business_lock', 'business_log')
  and relnamespace = 'public'::regnamespace;
