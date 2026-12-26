-- Step 30: closes the gaps found in the December 2026 audit.
-- Dashboard > SQL Editor > New query > paste > Run. Safe to run again. Running it deletes nothing
-- and changes no existing task, client, proposal, letter, leave or attendance record.
-- Needs 28a and 28b first. Works with or without 29_business_money.sql. If an older file is ever run again
-- (01, 03, 06, 08, 10, 15, 19, 24 or 28), run this one again afterwards.
--
--  1. Only the Founder's owner accounts can change an owner or full-access account, or give full access.
--  2. An added email is approved only once the person has proved it is theirs.
--  3. Optional two-step sign-in: whoever switches it on must enter the code to see anything.
--  4. Whoever a task is given to cannot approve it, share it, move its due date or drop it.
--  5. Removed people get no more alerts and come off open tasks.
--  6. HR letters: hi@ and adhi@ only, and a final letter is locked.
--  7. Deleted work is kept and can be put back.
--  8. Leave: decisions can be changed, less back-dating, yearly days, no punch-in on leave.
--  9. Attendance: device and last activity are kept, and the Founder can correct a forgotten punch-out.
-- 10. Client Drive folders: people who assign work only. Visitors who are not signed in can run nothing internal.

do $check$
begin
  if to_regprocedure('public.task_people(uuid, uuid[])') is null then
    raise exception 'Run 28a_shared_tasks.sql and 28b_shared_tasks_notify.sql first. Nothing was changed.';
  end if;
end $check$;

/* ---------- 3. Two-step sign-in (first, because the access checks below use it) ---------- */

-- True unless this person has two-step sign-in on and has not entered the code in this session.
create or replace function public.mfa_ok()
returns boolean language plpgsql stable security definer set search_path = public as $fn$
begin
  return coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
exception when undefined_table or insufficient_privilege then
  return true; -- a project without two-step tables: nobody can have it on
end $fn$;

/* ---------- 1. Who has access ---------- */

create or replace function public.is_approved()
returns boolean language sql stable security definer set search_path = public as $fn$
  select coalesce((select status = 'approved' from public.profiles where id = auth.uid()), false) and public.mfa_ok();
$fn$;
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $fn$
  select role_title from public.profiles where id = auth.uid() and status = 'approved' and public.mfa_ok();
$fn$;
-- Full access (kept under its old name so every earlier rule picks it up).
create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $fn$
  select coalesce((select status = 'approved' and (is_owner or role_title in ('Founder & Creative Director', 'Web Developer & Search Marketing Specialist'))
                   from public.profiles where id = auth.uid()), false) and public.mfa_ok();
$fn$;
-- The Founder's owner accounts only.
create or replace function public.is_true_owner()
returns boolean language sql stable security definer set search_path = public as $fn$
  select coalesce((select is_owner and status = 'approved' from public.profiles where id = auth.uid()), false) and public.mfa_ok();
$fn$;
-- Business and HR letters: the same two people as BUSINESS_EMAILS in src/supa.ts.
create or replace function public.can_see_business()
returns boolean language sql stable security definer set search_path = public as $fn$
  select coalesce((
    select lower(u.email) in ('hi@shaffedits.com', 'adhi@shaffedits.com')
       and u.email_confirmed_at is not null
       and p.status = 'approved'
    from auth.users u join public.profiles p on p.id = u.id
    where u.id = auth.uid()
  ), false) and public.mfa_ok();
$fn$;

create or replace function public.full_access_role(r text)
returns boolean language sql immutable set search_path = public as $fn$
  select coalesce(lower(trim(r)) in ('founder & creative director', 'web developer & search marketing specialist', 'founder', 'developer'), false);
$fn$;

-- Runs for changes made in the app. The Supabase dashboard (no signed-in person) can still repair anything.
create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  if auth.uid() is null then return new; end if;
  if old.is_owner and (new.status <> 'approved' or not new.is_owner or new.role_title is distinct from old.role_title) then
    raise exception 'The Founder''s account cannot be removed or changed here';
  end if;
  if public.is_true_owner() then return new; end if;
  if old.is_owner or public.full_access_role(old.role_title) then
    raise exception 'Only the Founder can change this account';
  end if;
  if public.full_access_role(new.role_title) then
    raise exception 'Only the Founder can give full access';
  end if;
  if old.id = auth.uid() and (new.status is distinct from old.status or new.role_title is distinct from old.role_title) then
    raise exception 'You cannot change your own access';
  end if;
  return new;
end $fn$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

drop policy if exists "invites: owner only" on public.member_invites;
create policy "invites: owner only" on public.member_invites for all to authenticated
  using (public.is_true_owner() or (public.is_owner() and not public.full_access_role(role_title)))
  with check (public.is_true_owner() or (public.is_owner() and not public.full_access_role(role_title)));
-- Everyone with full access still sees the whole list.
drop policy if exists "invites: read" on public.member_invites;
create policy "invites: read" on public.member_invites for select to authenticated using (public.is_owner());

/* ---------- 2. Added emails: approved once the email is proved ---------- */

-- Proved = they opened the link in a confirmation or invitation email, or signed in with Google or Apple.
-- If "Confirm email" is off in Supabase, nothing is proved and the account waits for approval by hand.
create or replace function public.email_proven(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $fn$
  select coalesce((select u.email_confirmed_at is not null
      and (coalesce(u.raw_app_meta_data ->> 'provider', 'email') <> 'email' or u.confirmation_sent_at is not null or u.invited_at is not null)
    from auth.users u where u.id = p_user), false);
$fn$;

-- Gives a proved account what was prepared for its email: the owner title, or the added member's details.
create or replace function public.apply_added_email(p_user uuid)
returns void language plpgsql security definer set search_path = public as $fn$
declare em text; own public.owner_emails%rowtype; inv public.member_invites%rowtype;
begin
  if not public.email_proven(p_user) then return; end if;
  select lower(email) into em from auth.users where id = p_user;
  select * into own from public.owner_emails where email = em;
  if own.email is not null then
    update public.profiles set is_owner = true, role_title = own.role_title, status = 'approved', reviewed_at = now()
    where id = p_user and status = 'pending';
    return;
  end if;
  select * into inv from public.member_invites where email = em;
  if inv.email is not null then
    update public.profiles p set full_name = inv.full_name, role_title = inv.role_title,
      phone = case when inv.phone <> '' then inv.phone else p.phone end,
      services = case when cardinality(inv.services) > 0 then inv.services else p.services end,
      status = 'approved', reviewed_at = now(), reviewed_by = inv.created_by
    where p.id = p_user and p.status = 'pending';
  end if;
end $fn$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  em text := lower(new.email);
  signup_roles text[] := array['Video Editor', 'Graphic Designer', 'Web Developer & Paid Social Intern', 'Content & Social Media Intern'];
  allowed_services text[] := array['Content', 'Design', 'Video', 'Website', 'Meta Ads', 'Google Ads & SEO'];
  nm text := left(trim(coalesce(nullif(m->>'full_name', ''), m->>'name', '')), 80);
  rl text := public.website_role(coalesce(m->>'role_title', ''));
  sv text[];
begin
  if nm = '' then nm := split_part(em, '@', 1); end if;
  if not (rl = any (signup_roles)) then rl := 'Team member'; end if;
  select coalesce(array_agg(x), '{}') into sv
  from jsonb_array_elements_text(coalesce(m->'services', '[]'::jsonb)) as x where x = any (allowed_services);
  insert into public.profiles (id, email, full_name, role_title, phone, services, status, is_owner)
  values (new.id, em, nm, rl, left(trim(coalesce(m->>'phone', '')), 30), sv, 'pending', false)
  on conflict (id) do nothing;
  perform public.apply_added_email(new.id);
  return new;
end $fn$;

create or replace function public.handle_confirmed_user()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  perform public.apply_added_email(new.id);
  return new;
end $fn$;
drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.handle_confirmed_user();

-- Adding the email of someone already waiting approves them, if they have proved it.
-- Someone already approved gets the new details, as before.
create or replace function public.apply_invite()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  update public.profiles p set full_name = new.full_name, role_title = new.role_title,
    phone = case when new.phone <> '' then new.phone else p.phone end,
    services = case when cardinality(new.services) > 0 then new.services else p.services end,
    status = case when p.status = 'approved' or public.email_proven(p.id) then 'approved' else p.status end,
    reviewed_at = now(), reviewed_by = auth.uid()
  where p.email = new.email and not p.is_owner;
  return new;
end $fn$;

/* ---------- 4. Tasks: the person doing the work does not sign it off ---------- */

create or replace function public.task_guard()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare me uuid := auth.uid(); p uuid[]; r text[];
  closed text[] := array['Approved', 'Shared with client'];
  final_labels text[] := array['Let''s drop this', 'Deliverables', 'Completed'];
begin
  if tg_op = 'INSERT' then
    new.created_by := me;
  elsif me is not null and not public.can_assign() then
    if new.assignee_role is distinct from old.assignee_role or new.co_roles is distinct from old.co_roles then
      raise exception 'Only the Founder, the Web Developer or the Content & Social Media Coordinator can change who a task is for';
    end if;
    if (new.owner_id is distinct from old.owner_id and (new.owner_id is distinct from me or old.owner_id is not null))
       or exists (select 1 from unnest(new.co_owner_ids) x where x is distinct from me and not x = any (old.co_owner_ids))
       or exists (select 1 from unnest(old.co_owner_ids) x where x is distinct from me and not x = any (new.co_owner_ids)) then
      raise exception 'Only the Founder, the Web Developer or the Content & Social Media Coordinator can assign tasks to others';
    end if;
    -- People may finish their own to-dos (tasks they added themselves). Work given to them goes to In review.
    if old.created_by is distinct from me then
      if new.status is distinct from old.status and (new.status = any (closed) or old.status = any (closed)) then
        raise exception 'Only whoever gave this task can approve it or share it with the client';
      end if;
      if new.due is distinct from old.due or new.due_time is distinct from old.due_time then
        raise exception 'Only whoever gave this task can change when it is due';
      end if;
      if new.done_on is distinct from old.done_on and old.status = any (closed) then
        raise exception 'Only whoever gave this task can change when it was finished';
      end if;
      if coalesce(new.label, '') is distinct from coalesce(old.label, '')
         and (new.label = any (final_labels) or old.label = 'Let''s drop this') then
        raise exception 'Only whoever gave this task can drop it or mark it delivered';
      end if;
    end if;
  end if;
  select coalesce(array_agg(x order by o), '{}') into p from (
    select x, min(o) as o from unnest(array[new.owner_id] || new.co_owner_ids) with ordinality u(x, o)
    where exists (select 1 from public.profiles where id = x) group by x) s;
  new.owner_id := p[1]; new.co_owner_ids := coalesce(p[2:], '{}');
  select coalesce(array_agg(x order by o), '{}') into r from (
    select x, min(o) as o from unnest(array[new.assignee_role] || new.co_roles) with ordinality u(x, o)
    where x is not null group by x) s;
  new.assignee_role := r[1]; new.co_roles := coalesce(r[2:], '{}');
  return new;
end $fn$;

-- The copy behind a "Write copy" task follows the same rule, or approving it there would approve the task.
create or replace function public.content_guard()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare closed text[] := array['Approved', 'Sent to client', 'Completed'];
begin
  if auth.uid() is null or new.kind <> 'copy' or public.can_assign() then return new; end if;
  if tg_op = 'INSERT' then
    if new.status = any (closed) then raise exception 'Only someone who assigns work can approve copy'; end if;
  elsif new.status is distinct from old.status and (new.status = any (closed) or old.status = any (closed)) then
    raise exception 'Only someone who assigns work can approve copy or send it to the client';
  end if;
  return new;
end $fn$;
drop trigger if exists content_guard on public.content_entries;
create trigger content_guard before insert or update on public.content_entries
  for each row execute function public.content_guard();

-- Who moved a due date or dropped a task, and when. Written only by the trigger.
create table if not exists public.task_changes (
  id bigint generated always as identity primary key,
  task_id bigint not null references public.tasks (id) on delete cascade,
  field text not null check (field in ('due', 'label')),
  was text not null default '',
  now_is text not null default '',
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists task_changes_task_idx on public.task_changes (task_id, id);
alter table public.task_changes enable row level security;
drop policy if exists "task_changes: read" on public.task_changes;
create policy "task_changes: read" on public.task_changes for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));
revoke all on public.task_changes from anon, authenticated;
grant select on public.task_changes to authenticated;

create or replace function public.log_task_change()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  if new.due is distinct from old.due and coalesce(old.title, '') <> '' then
    insert into public.task_changes (task_id, field, was, now_is, changed_by) values (new.id, 'due', old.due::text, new.due::text, auth.uid());
  end if;
  if coalesce(new.label, '') <> coalesce(old.label, '') and 'Let''s drop this' in (new.label, old.label) then
    insert into public.task_changes (task_id, field, was, now_is, changed_by) values (new.id, 'label', coalesce(old.label, ''), coalesce(new.label, ''), auth.uid());
  end if;
  return null;
end $fn$;
drop trigger if exists tasks_log_change on public.tasks;
create trigger tasks_log_change after update of due, label on public.tasks
  for each row execute function public.log_task_change();

/* ---------- 5. People who left ---------- */

create or replace function public.task_people(p_owner uuid, p_co uuid[])
returns uuid[] language sql stable security definer set search_path = public as $fn$
  select coalesce(array_agg(id), '{}') from public.profiles where status = 'approved' and (id = p_owner or id = any (p_co));
$fn$;

-- Same as in 10_push.sql, but only for people who still have access.
create or replace function public.notify(p_user uuid, p_title text, p_body text, p_url text, p_tag text default '')
returns void language plpgsql security definer set search_path = public as $fn$
declare nid bigint;
begin
  if not exists (select 1 from public.profiles where id = p_user and status = 'approved') then return; end if;
  insert into public.notifications (user_id, title, body, url, tag)
  values (p_user, left(p_title, 120), left(coalesce(p_body, ''), 300), coalesce(p_url, ''), coalesce(p_tag, ''))
  returning id into nid;
  begin
    perform net.http_post(
      url := 'https://cpotplthflijyiewjdii.supabase.co/functions/v1/push',
      body := jsonb_build_object('id', nid),
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  exception when others then
    raise notice 'push ping failed: %', sqlerrm;  -- the 5-minute job retries unsent rows
  end;
end $fn$;

create or replace function public.clear_leaver(p_user uuid)
returns void language plpgsql security definer set search_path = public as $fn$
begin
  delete from public.push_subscriptions where user_id = p_user;
  delete from public.notifications where user_id = p_user and sent_at is null;
  delete from public.google_tokens where user_id = p_user;
  update public.tasks set owner_id = case when owner_id = p_user then null else owner_id end, co_owner_ids = array_remove(co_owner_ids, p_user)
  where status <> 'Shared with client' and (owner_id = p_user or p_user = any (co_owner_ids));
  update public.meetings set attendees = array_remove(attendees, p_user) where starts_at > now() and p_user = any (attendees);
  update public.attendance_status set ended_at = now() where user_id = p_user and ended_at is null;
  update public.attendance set punch_out = now() where user_id = p_user and punch_out is null;
end $fn$;

create or replace function public.profile_left()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  perform public.clear_leaver(new.id);
  return null;
end $fn$;
drop trigger if exists profile_left on public.profiles;
create trigger profile_left after update of status on public.profiles
  for each row when (old.status = 'approved' and new.status <> 'approved') execute function public.profile_left();
-- People removed earlier already get no alerts (see notify above). Their old tasks are left exactly as they are.

/* ---------- 6. HR letters ---------- */

drop policy if exists "hr_documents: owners" on public.hr_documents;
create policy "hr_documents: owners" on public.hr_documents for all to authenticated
  using (public.can_see_business()) with check (public.can_see_business());

alter table public.hr_documents add column if not exists locked_at timestamptz;
create or replace function public.hr_lock_guard()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  if auth.uid() is null or old.locked_at is null then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'UPDATE' and new.locked_at is null and public.is_true_owner()
     and (new.data, new.title, new.reference, new.template, new.employee, new.designation)
       is not distinct from (old.data, old.title, old.reference, old.template, old.employee, old.designation) then
    return new; -- the Founder unlocks it
  end if;
  raise exception 'This letter is final. Duplicate it to make changes, or ask the Founder to unlock it';
end $fn$;
drop trigger if exists hr_lock_guard on public.hr_documents;
create trigger hr_lock_guard before update or delete on public.hr_documents
  for each row execute function public.hr_lock_guard();

/* ---------- 7. A copy of everything deleted ---------- */

create table if not exists public.deleted_items (
  id bigint generated always as identity primary key,
  source text not null,
  item_id bigint not null,
  title text not null default '',
  data jsonb not null,
  -- Comments and reference links that went with a task.
  extra jsonb not null default '{}'::jsonb,
  deleted_by uuid references auth.users (id) on delete set null,
  deleted_at timestamptz not null default now(),
  restored_at timestamptz
);
create index if not exists deleted_items_when_idx on public.deleted_items (deleted_at desc);
alter table public.deleted_items enable row level security;
drop policy if exists "deleted: read" on public.deleted_items;
create policy "deleted: read" on public.deleted_items for select to authenticated
  using (case when source in ('tasks', 'content_entries', 'proposals', 'clients', 'leads') then public.is_owner() else public.can_see_business() end);
revoke all on public.deleted_items from anon, authenticated;
grant select on public.deleted_items to authenticated;

create or replace function public.keep_deleted()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare d jsonb := to_jsonb(old); t text; x jsonb := '{}'::jsonb;
begin
  t := trim(coalesce(nullif(d->>'title', ''), nullif(d->>'name', ''), nullif(d->>'number', ''), nullif(d->>'person', ''), nullif(d->>'client', ''), ''));
  if tg_table_name in ('tasks', 'content_entries') and t = '' then return old; end if; -- an empty draft
  if tg_table_name = 'tasks' then
    x := jsonb_build_object(
      'comments', (select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]') from public.task_comments c where c.task_id = old.id),
      'refs', (select coalesce(jsonb_agg(to_jsonb(r) order by r.id), '[]') from public.task_refs r where r.task_id = old.id));
  end if;
  insert into public.deleted_items (source, item_id, title, data, extra, deleted_by)
  values (tg_table_name, old.id, left(t, 300), d, x, auth.uid());
  return old;
end $fn$;

do $kd$
declare t text;
begin
  foreach t in array array['tasks', 'content_entries', 'proposals', 'clients', 'leads', 'hr_documents',
                           'team_pay', 'business_money', 'business_projects', 'business_invoices'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists keep_deleted on public.%I', t);
      execute format('create trigger keep_deleted before delete on public.%I for each row execute function public.keep_deleted()', t);
    end if;
  end loop;
end $kd$;

-- Puts a deleted item back with its old number, comments and links.
create or replace function public.restore_deleted(p_id bigint)
returns void language plpgsql security definer set search_path = public as $fn$
declare d public.deleted_items; cols text;
begin
  select * into d from public.deleted_items where id = p_id for update;
  if d.id is null or d.restored_at is not null then raise exception 'This was already put back'; end if;
  if not public.can_see_business() and not (d.source in ('tasks', 'content_entries', 'proposals', 'clients', 'leads') and public.is_owner()) then
    raise exception 'Not allowed';
  end if;
  -- Links to things that are gone too are left out.
  if d.data->>'content_id' is not null and not exists (select 1 from public.content_entries where id = (d.data->>'content_id')::bigint) then d.data := d.data - 'content_id'; end if;
  if d.data->>'idea_id' is not null and not exists (select 1 from public.content_entries where id = (d.data->>'idea_id')::bigint) then d.data := d.data - 'idea_id'; end if;
  select string_agg(quote_ident(column_name), ', ') into cols from information_schema.columns
    where table_schema = 'public' and table_name = d.source and is_generated = 'NEVER' and d.data ? column_name;
  execute format('insert into public.%1$I (%2$s) overriding system value select %2$s from jsonb_populate_record(null::public.%1$I, $1)', d.source, cols) using d.data;
  if d.source = 'tasks' then
    update public.tasks set created_by = nullif(d.data->>'created_by', '')::uuid where id = d.item_id;
    insert into public.task_comments overriding system value select * from jsonb_populate_recordset(null::public.task_comments, d.extra->'comments');
    insert into public.task_refs overriding system value select * from jsonb_populate_recordset(null::public.task_refs, d.extra->'refs');
  end if;
  update public.deleted_items set restored_at = now() where id = p_id;
end $fn$;

/* ---------- 8. Leave ---------- */

-- Settings the Founder can change in the app. leave_days = approved leave days allowed in a year (none = no limit shown).
create table if not exists public.app_settings (
  key text primary key check (key in ('leave_days')),
  value jsonb not null,
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
drop policy if exists "settings: read" on public.app_settings;
create policy "settings: read" on public.app_settings for select to authenticated using (public.is_approved());
drop policy if exists "settings: founder" on public.app_settings;
create policy "settings: founder" on public.app_settings for all to authenticated using (public.is_true_owner()) with check (public.is_true_owner());
revoke all on public.app_settings from anon;
grant select, insert, update, delete on public.app_settings to authenticated;

create or replace function public.request_leave(p_type text, p_start date, p_end date, p_reason text)
returns public.leave_requests language plpgsql security definer set search_path = public as $fn$
declare r public.leave_requests; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if auth.uid() is null or not public.is_approved() then raise exception 'Not allowed'; end if;
  -- Planned leave is asked for ahead. Sick and unplanned leave can be entered up to a week later.
  if p_start < today - (p_type <> 'Planned')::int * 7 then raise exception 'Start date is too far in the past'; end if;
  if exists (select 1 from public.leave_requests where user_id = auth.uid() and status in ('Pending', 'Approved')
             and start_date <= p_end and end_date >= p_start) then
    raise exception 'You already have leave on some of these dates';
  end if;
  insert into public.leave_requests (user_id, leave_type, start_date, end_date, reason)
  values (auth.uid(), p_type, p_start, p_end, trim(p_reason)) returning * into r;
  return r;
end $fn$;

-- Your own request: any time while it waits, and until the day before it starts once approved.
create or replace function public.cancel_leave(p_id bigint)
returns void language plpgsql security definer set search_path = public as $fn$
begin
  update public.leave_requests set status = 'Cancelled'
  where id = p_id and user_id = auth.uid()
    and (status = 'Pending' or (status = 'Approved' and start_date > (now() at time zone 'Asia/Kolkata')::date));
  if not found then raise exception 'This leave has started or was already withdrawn. Ask the Founder to change it'; end if;
end $fn$;

-- Approve or deny; the Founder can change the decision later.
create or replace function public.decide_leave(p_id bigint, p_approve boolean, p_note text default '')
returns public.leave_requests language plpgsql security definer set search_path = public as $fn$
declare r public.leave_requests; want text := case when p_approve then 'Approved' else 'Denied' end;
begin
  if not public.is_true_owner() then raise exception 'Only the Founder can approve leave'; end if;
  select * into r from public.leave_requests where id = p_id for update;
  if r.id is null or r.status = 'Cancelled' or r.status = want then raise exception 'This request was already decided or withdrawn'; end if;
  if p_approve and exists (select 1 from public.leave_requests o where o.user_id = r.user_id and o.id <> r.id and o.status in ('Pending', 'Approved')
                           and o.start_date <= r.end_date and o.end_date >= r.start_date) then
    raise exception 'They already have leave on some of these dates';
  end if;
  update public.leave_requests set status = want, decided_by = auth.uid(), decided_at = now(), decision_note = left(coalesce(p_note, ''), 500)
  where id = p_id returning * into r;
  return r;
end $fn$;

create or replace function public.leave_notify()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare
  span text := to_char(new.start_date, 'DD Mon') || case when new.end_date > new.start_date then ' – ' || to_char(new.end_date, 'DD Mon') else '' end;
  r record;
begin
  if tg_op = 'INSERT' or (new.status = 'Cancelled' and old.status = 'Approved') then
    for r in select id from public.profiles where is_owner and status = 'approved' loop
      perform public.notify(r.id, case when tg_op = 'INSERT' then 'Leave request from ' else 'Approved leave withdrawn by ' end || public.person_name(new.user_id),
        new.leave_type || ' leave · ' || span, 'attendance/requests', 'leave-' || new.id);
    end loop;
  elsif new.status is distinct from old.status and new.status in ('Approved', 'Denied') then
    perform public.notify(new.user_id, case when old.status = 'Pending' then 'Leave ' else 'Leave changed to ' end || lower(new.status),
      span || coalesce(nullif(' · ' || new.decision_note, ' · '), ''), 'attendance/leave', 'leave-' || new.id);
  end if;
  return null;
end $fn$;

/* ---------- 9. Attendance ---------- */

alter table public.attendance add column if not exists device text not null default '';
-- When they were last seen in the tracker, for a punch the app had to close.
alter table public.attendance add column if not exists last_seen timestamptz;
alter table public.attendance add column if not exists fixed_by uuid references auth.users (id) on delete set null;

create or replace function public.auto_punch_out()
returns integer language plpgsql security definer set search_path = public as $fn$
declare n integer;
begin
  with due as (
    select id, user_id, punch_in,
      case when punch_in < ((day + time '18:30') at time zone 'Asia/Kolkata')
        then ((day + time '18:30') at time zone 'Asia/Kolkata')
        else ((day + 1)::timestamp at time zone 'Asia/Kolkata') end as out_at
    from public.attendance
    where punch_out is null
      and ((punch_in < ((day + time '18:30') at time zone 'Asia/Kolkata') and now() >= ((day + time '18:30') at time zone 'Asia/Kolkata'))
        or now() >= ((day + 1)::timestamp at time zone 'Asia/Kolkata'))
  ), closed as (
    update public.attendance a set punch_out = due.out_at, auto_out = true,
      last_seen = greatest(a.punch_in, (select max(least(s.last_seen_at, due.out_at)) from public.member_sessions s
                                        where s.user_id = due.user_id and s.started_at < due.out_at and s.last_seen_at >= due.punch_in))
    from due where a.id = due.id
    returning a.id, a.punch_out
  ), st as (
    update public.attendance_status s set ended_at = greatest(s.started_at, closed.punch_out)
    from closed where s.attendance_id = closed.id and s.ended_at is null
    returning 1
  )
  select count(*) into n from closed;
  return n;
end $fn$;

create or replace function public.punch_in()
returns public.attendance language plpgsql security definer set search_path = public as $fn$
declare r public.attendance; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if auth.uid() is null or not public.is_approved() then raise exception 'Not allowed'; end if;
  perform public.auto_punch_out();
  select * into r from public.attendance where user_id = auth.uid() and punch_out is null;
  if found then return r; end if;
  if exists (select 1 from public.leave_requests where user_id = auth.uid() and status = 'Approved' and today between start_date and end_date) then
    raise exception 'You are on approved leave today. Ask the Founder to change it first';
  end if;
  insert into public.attendance (user_id, device)
  values (auth.uid(), left(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'user-agent', ''), 300)) returning * into r;
  insert into public.attendance_status (attendance_id, user_id, status) values (r.id, auth.uid(), 'Working');
  return r;
end $fn$;

-- The Founder sets the real time for a punch the app closed by itself.
create or replace function public.fix_punch_out(p_id bigint, p_out timestamptz)
returns void language plpgsql security definer set search_path = public as $fn$
declare a public.attendance;
begin
  if not public.is_true_owner() then raise exception 'Only the Founder can correct attendance'; end if;
  select * into a from public.attendance where id = p_id for update;
  if a.id is null or not a.auto_out then raise exception 'Only a punch the app closed can be corrected'; end if;
  if p_out < a.punch_in or p_out > now() or p_out > ((a.day + 1)::timestamp at time zone 'Asia/Kolkata') then
    raise exception 'Pick a time after they punched in, on the same day';
  end if;
  update public.attendance set punch_out = p_out, fixed_by = auth.uid() where id = p_id;
  delete from public.attendance_status where attendance_id = p_id and started_at >= p_out and started_at > a.punch_in;
  update public.attendance_status s set ended_at = p_out where attendance_id = p_id
    and id = (select id from public.attendance_status where attendance_id = p_id order by started_at desc, id desc limit 1);
end $fn$;

/* ---------- 10. Drive folders and functions ---------- */

drop policy if exists "client_drive: write" on public.client_drive;
create policy "client_drive: write" on public.client_drive for all to authenticated
  using (public.can_assign()) with check (public.can_assign());

-- People who are not signed in may run one thing: open a client calendar from its link.
do $fnlock$
declare f record; app_can boolean;
begin
  for f in select p.oid, p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname <> 'shared_calendar'
             and pg_get_userbyid(p.proowner) = current_user
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    app_can := has_function_privilege('authenticated', f.oid, 'execute');
    execute format('revoke all on function %s from public, anon', f.sig);
    if app_can then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $fnlock$;
-- Used only by the database itself.
revoke all on function public.notify(uuid, text, text, text, text), public.person_name(uuid), public.task_people(uuid, uuid[]),
  public.email_proven(uuid), public.apply_added_email(uuid), public.clear_leaver(uuid), public.handle_new_user(), public.handle_confirmed_user(),
  public.apply_invite(), public.keep_deleted(), public.profile_left(), public.profiles_guard(), public.content_guard(),
  public.hr_lock_guard(), public.log_task_change() from authenticated;
grant execute on function public.mfa_ok(), public.is_approved(), public.is_owner(), public.is_true_owner(), public.can_see_business(),
  public.full_access_role(text), public.restore_deleted(bigint), public.fix_punch_out(bigint, timestamptz), public.request_leave(text, date, date, text),
  public.cancel_leave(bigint), public.decide_leave(bigint, boolean, text), public.punch_in(), public.auto_punch_out() to authenticated;

-- Check: every value should be true.
select exists (select 1 from pg_trigger where tgname = 'profiles_guard') as founder_protected,
       exists (select 1 from pg_trigger where tgname = 'on_auth_user_confirmed') as emails_checked,
       to_regclass('public.deleted_items') is not null as deletes_kept,
       not has_function_privilege('anon', 'public.notify(uuid, text, text, text, text)', 'execute') as visitors_blocked,
       (select count(*) > 0 from public.profiles where is_owner and status = 'approved') as founder_has_access;
