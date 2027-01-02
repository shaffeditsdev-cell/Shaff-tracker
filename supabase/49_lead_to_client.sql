-- Step 49: lead -> proposal -> pro forma -> client. Founder and Developer only, like Leads and Clients.
--   leads.address, leads.gstin       filled into the proposal and the invoice
--   clients.address, clients.gstin   the same, kept when a lead becomes a client
--   leads.client_id                  the client this lead became; the lead stays in Leads, marked Converted
-- Nothing already saved is changed or deleted. Which lead or client a proposal or invoice belongs to is kept inside that
-- proposal or invoice, and is set from the app.
-- Run after 42_leads.sql and 44_money_in_one_place.sql, whole, in a NEW, EMPTY query. Safe to run again.

do $$ begin
  if to_regclass('public.leads') is null or to_regclass('public.clients') is null then
    raise exception 'Run 42_leads.sql and 16_client_names.sql first. Nothing was changed.';
  end if;
end $$;

alter table public.leads add column if not exists address text not null default '' check (length(address) <= 600);
alter table public.leads add column if not exists gstin text not null default '' check (length(gstin) <= 40);
alter table public.leads add column if not exists client_id bigint references public.clients (id) on delete set null;
create index if not exists leads_client_idx on public.leads (client_id);
alter table public.clients add column if not exists address text not null default '' check (length(address) <= 600);
alter table public.clients add column if not exists gstin text not null default '' check (length(gstin) <= 40);
notify pgrst, 'reload schema';

-- Check: new_columns must say 5.
select (select count(*) from information_schema.columns where table_schema = 'public'
          and ((table_name = 'leads' and column_name in ('address', 'gstin', 'client_id')) or (table_name = 'clients' and column_name in ('address', 'gstin')))) as new_columns,
       (select count(*) from public.leads) as leads_kept, (select count(*) from public.clients) as clients_kept;
