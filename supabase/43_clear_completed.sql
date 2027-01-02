-- Step 43: when a task was completed, and the name and dates of tasks deleted earlier (for the reports).
-- Run once in a NEW, EMPTY query. Safe to run again. It deletes no data.
--
-- * Until January 2027 this step also deleted completed tasks after one month. That part is gone: completed tasks are kept
--   and listed in Tasks > Archive. If you ran the older copy, run 46_keep_completed.sql to switch the deletion off.

-- 1. When it was completed (set only by the database) ------------------------------------------------
alter table public.tasks add column if not exists completed_at timestamptz;
create index if not exists tasks_completed_idx on public.tasks (completed_at) where completed_at is not null;

create or replace function public.task_completed_at()
returns trigger language plpgsql set search_path = public as $fn$
begin
  if new.status = 'Shared with client' and coalesce(new.label, '') <> 'To be uploaded' then
    new.completed_at := case when tg_op = 'UPDATE' then coalesce(old.completed_at, now()) else now() end;
  else
    new.completed_at := null;
  end if;
  return new;
end $fn$;
revoke all on function public.task_completed_at() from public, anon, authenticated;
drop trigger if exists tasks_zz_completed on public.tasks;
create trigger tasks_zz_completed before insert or update on public.tasks
  for each row execute function public.task_completed_at();

update public.tasks set completed_at = now()
where completed_at is null and status = 'Shared with client' and coalesce(label, '') <> 'To be uploaded';

-- 2. The highest code number used (Found47_Reel05 -> 5), so a deleted task's number is never given out again.
--    Only the client, the format and the number are kept.
create table if not exists public.code_numbers (
  client_key text not null, format text not null, top int not null, primary key (client_key, format)
);
alter table public.code_numbers enable row level security;
revoke all on public.code_numbers from anon, authenticated;

create or replace function public.next_code_number(p_client text, p_format text, p_except text default '')
returns integer language plpgsql stable security definer set search_path = public as $fn$
declare k text := lower(regexp_replace(coalesce(p_client, ''), '[^A-Za-z0-9]', '', 'g')); ideas int; top int; used int;
begin
  if not public.is_approved() then raise exception 'Not allowed'; end if;
  if k = '' or p_format is null or p_format not in ('Reel', 'Carousel', 'Static', 'Story') then return null; end if;
  with mine as (
    select title, kind = 'ideation' and lower(format) = lower(p_format) as idea from public.content_entries
      where 'c' || id <> coalesce(p_except, '') and (lower(regexp_replace(client, '[^A-Za-z0-9]', '', 'g')) = k or lower(title) like k || '\_%')
    union all
    select title, false from public.tasks
      where 't' || id <> coalesce(p_except, '') and (lower(regexp_replace(client, '[^A-Za-z0-9]', '', 'g')) = k or lower(title) like k || '\_%')
  )
  select count(*) filter (where idea),
         max((select max(m[1]::int) from regexp_matches(title, p_format || 's?\s*[-_#:.]?\s*(\d{1,3})(?![0-9A-Za-z])', 'gi') m))
    into ideas, top from mine;
  select c.top into used from public.code_numbers c where c.client_key = k and c.format = p_format;
  return greatest(ideas, coalesce(top, 0), coalesce(used, 0)) + 1;
end $fn$;
revoke all on function public.next_code_number(text, text, text) from public, anon;
grant execute on function public.next_code_number(text, text, text) to authenticated;

-- 3. What the reports need from a deleted task. Seen by the same people who could see the task -----------
create table if not exists public.past_tasks (
  id bigint primary key, title text, client text, service text not null, status text not null,
  owner_id uuid, co_owner_ids uuid[] not null default '{}', assignee_role text, co_roles text[] not null default '{}',
  created_by uuid, content_id bigint, due date not null, done_on date, created_at timestamptz not null, completed_at timestamptz not null
);
alter table public.past_tasks enable row level security;
drop policy if exists "past_tasks: read" on public.past_tasks;
create policy "past_tasks: read" on public.past_tasks for select to authenticated
  using (public.is_owner() or (public.is_approved() and (owner_id = auth.uid() or created_by = auth.uid()
    or assignee_role = public.my_role() or auth.uid() = any (co_owner_ids) or public.my_role() = any (co_roles))));
revoke all on public.past_tasks from anon, authenticated;
grant select on public.past_tasks to authenticated;

-- 4. Google Calendar events left by deleted tasks: the app asks for these and has Google remove them.
create or replace function public.leftover_task_events()
returns setof bigint language sql stable security definer set search_path = public as $fn$
  select distinct e.source_id from public.calendar_events e
  where e.source = 'task' and public.can_assign() and not exists (select 1 from public.tasks t where t.id = e.source_id)
  limit 20;
$fn$;
revoke all on function public.leftover_task_events() from public, anon;
grant execute on function public.leftover_task_events() to authenticated;
