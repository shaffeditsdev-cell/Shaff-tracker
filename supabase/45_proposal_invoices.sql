-- Step 45: pro forma and final invoices made from proposals (Proposals page). Run after 12_proposals.sql.
-- Dashboard > SQL Editor > New query > paste > Run. Safe to run again. It changes and deletes nothing that is already there.
--
-- One row is one bill: it starts as a pro forma invoice or a final invoice, collects its payments, and a pro forma
-- becomes final on the same row, so a payment is never typed or counted twice.
-- Access is the same as proposals: public.is_owner() (04_roles_access.sql). Nobody can delete a bill, only cancel it,
-- so an invoice number is never used again.

create table if not exists public.proposal_invoices (
  id bigint generated always as identity primary key,
  -- Deleting a proposal keeps its invoices.
  proposal_id bigint references public.proposals (id) on delete set null,
  client text not null check (length(btrim(client)) between 1 and 160),
  stage text not null check (stage in ('proforma', 'final')),
  status text not null default 'open' check (status in ('open', 'cancelled')),
  pf_number text unique check (length(pf_number) between 1 and 40),
  pf_date date,
  number text unique check (length(number) between 1 and 40),
  issued date,
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 2000000),
  -- The pro forma as it stood when it became final.
  pf_data jsonb check (pg_column_size(pf_data) < 2000000),
  payments jsonb not null default '[]'::jsonb check (jsonb_typeof(payments) = 'array' and pg_column_size(payments) < 200000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (stage = 'proforma' and pf_number is not null and pf_date is not null and number is null
      or stage = 'final' and number is not null and issued is not null)
);
create index if not exists proposal_invoices_proposal_idx on public.proposal_invoices (proposal_id);

drop trigger if exists proposal_invoices_touch on public.proposal_invoices;
create trigger proposal_invoices_touch before update on public.proposal_invoices
  for each row execute function public.touch_updated_at();

alter table public.proposal_invoices enable row level security;

drop policy if exists "proposal invoices: read" on public.proposal_invoices;
create policy "proposal invoices: read" on public.proposal_invoices for select to authenticated
  using (public.is_owner());
drop policy if exists "proposal invoices: insert" on public.proposal_invoices;
create policy "proposal invoices: insert" on public.proposal_invoices for insert to authenticated
  with check (public.is_owner());
drop policy if exists "proposal invoices: update" on public.proposal_invoices;
create policy "proposal invoices: update" on public.proposal_invoices for update to authenticated
  using (public.is_owner()) with check (public.is_owner());

revoke all on public.proposal_invoices from anon, authenticated;
grant select, insert, update on public.proposal_invoices to authenticated;
