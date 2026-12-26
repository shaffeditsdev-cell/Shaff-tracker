-- Step 31: one Status per task (Label and Status are now one list in the app), plus Delivery status and Posting status.
-- Run after 30_loophole_fixes.sql, in a NEW, EMPTY query. Safe to run again. If step 30 is ever run again, run this again after it.
-- No task is changed or deleted: it adds two empty boxes to tasks, and the app works out the rest from what is already saved.
--   1. Anyone on a task can mark it Completed, and that finishes it. Approving, marking delivered, dropping and reopening
--      are still only for whoever gave the task and the people who assign work.
--   2. Alerts use the names of the new list.

do $$ begin
  if to_regclass('public.task_changes') is null then
    raise exception 'Run 30_loophole_fixes.sql first. Nothing was changed.';
  end if;
end $$;

alter table public.tasks add column if not exists delivery text, add column if not exists posting text;
alter table public.tasks drop constraint if exists tasks_delivery_ok, drop constraint if exists tasks_posting_ok;
alter table public.tasks add constraint tasks_delivery_ok check (delivery in ('Not delivered', 'Delivered to client')),
  add constraint tasks_posting_ok check (posting in ('Not posted', 'Posted', 'Not for posting'));
grant update (delivery, posting) on public.tasks to authenticated;

-- Empty = never set. Work finished before this step was saved as "Shared with client", so it counts as delivered.
create or replace function public.task_delivery(p_status text, p_delivery text)
returns text language sql immutable set search_path = public as $fn$
  select coalesce(p_delivery, case when p_status = 'Shared with client' then 'Delivered to client' else 'Not delivered' end);
$fn$;
revoke all on function public.task_delivery(text, text) from public, anon, authenticated;

-- The name the app shows (same rules as taskState in src/app/lib.ts).
create or replace function public.task_shown(p_status text, p_label text)
returns text language sql immutable set search_path = public as $fn$
  select case
    when p_label = 'Let''s drop this' then p_label
    when p_status = 'Shared with client' then 'Completed'
    when p_status in ('In review', 'Approved') then p_status
    when p_label in ('Needs attention', 'Carried forward', 'Next in line') then p_label
    when p_status = 'In progress' then 'Work in progress'
    else p_status end;
$fn$;
revoke all on function public.task_shown(text, text) from public, anon, authenticated;

create or replace function public.task_guard()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare me uuid := auth.uid(); p uuid[]; r text[];
  closed text[] := array['Approved', 'Shared with client'];
  completes boolean;
  had text := case when tg_op = 'UPDATE' then public.task_delivery(old.status, old.delivery) end;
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
    -- Anyone on the task may complete it (that ends the task). Approving, delivering, dropping and reopening stay with whoever gave it.
    if old.created_by is distinct from me then
      completes := new.status = 'Shared with client' and old.status <> 'Shared with client';
      if had is distinct from public.task_delivery(new.status, new.delivery) and 'Delivered to client' in (had, public.task_delivery(new.status, new.delivery)) then
        raise exception 'Only whoever gave this task can say it is delivered';
      end if;
      if completes then new.done_on := (now() at time zone 'Asia/Kolkata')::date; end if;
      if not completes and new.status is distinct from old.status and (new.status = any (closed) or old.status = any (closed)) then
        raise exception 'Only whoever gave this task can approve it or open it again';
      end if;
      if new.due is distinct from old.due or new.due_time is distinct from old.due_time then
        raise exception 'Only whoever gave this task can change when it is due';
      end if;
      if not completes and new.done_on is distinct from old.done_on and old.status = any (closed) then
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

create or replace function public.tasks_notify()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare
  me uuid := auth.uid();
  who text := coalesce(public.person_name(me), 'Someone');
  line text := new.title || coalesce(nullif(' · ' || new.client, ' · '), '') || ' · due ' || to_char(new.due, 'DD Mon');
  owners uuid[] := array(select id from public.profiles where is_owner and status = 'approved');
  sendto uuid[] := '{}';
  people uuid[] := public.task_people(new.owner_id, new.co_owner_ids);
  waiting uuid[] := public.task_waiting(new.owner_id, new.co_owner_ids, new.assignee_role, new.co_roles);
  before uuid[] := '{}'; waited uuid[] := '{}';
  shown text := public.task_shown(new.status, new.label);
  ttl text; msg text; r record; u uuid;
begin
  if tg_op = 'UPDATE' then
    before := public.task_people(old.owner_id, old.co_owner_ids);
    waited := public.task_waiting(old.owner_id, old.co_owner_ids, old.assignee_role, old.co_roles);
  end if;
  -- Newly added people
  for u in select unnest(people) except select unnest(before) loop
    if u is distinct from me then
      perform public.notify(u, 'New task from ' || who, line, 'tasks/' || new.id, 'task-' || new.id);
    end if;
  end loop;
  -- Newly given to a whole role (nobody picked from it)
  for r in select id, role_title from public.profiles
           where id = any (waiting) and not id = any (waited) and not id = any (before) and id is distinct from me loop
    perform public.notify(r.id, 'New task for ' || r.role_title || 's', line, 'tasks/' || new.id, 'task-' || new.id);
  end loop;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'In review' then
      ttl := 'Finished, ready for review: ' || new.title;
      msg := case when me = any (people) then who else coalesce(public.task_names(people), who) end || ' finished it. Open it to approve or ask for changes.';
      sendto := array[new.created_by] || owners;
      -- The others sharing the task hear it is finished too.
      for u in select unnest(people) except select unnest(sendto) loop
        if u is distinct from me then
          perform public.notify(u, 'In review: ' || new.title, who || ' marked it finished. It is in review now.', 'tasks/' || new.id, 'task-' || new.id);
        end if;
      end loop;
    elsif new.status = 'Approved' then
      ttl := 'Approved: ' || new.title;
      msg := who || ' approved it. Next: share it with the client.';
      sendto := people || new.created_by;
    elsif new.status = 'Shared with client' then
      ttl := 'Done: ' || new.title;
      msg := who || case when public.task_delivery(new.status, new.delivery) = 'Delivered to client' then ' delivered it to the client.' else ' marked it completed.' end;
      sendto := people || new.created_by || owners;
    elsif shown = 'Let''s drop this' then
      ttl := 'Dropped: ' || new.title;
      msg := who || ' marked it as no longer needed.';
      sendto := people || new.created_by;
    elsif old.status in ('In review', 'Approved') then
      ttl := 'Changes needed: ' || new.title;
      msg := who || ' moved it back to ' || shown || '.';
      sendto := people || new.created_by;
    else
      ttl := new.title || ': ' || shown;
      msg := who || ' moved it from ' || public.task_shown(old.status, old.label) || '.';
      sendto := people || new.created_by;
    end if;
    for u in select distinct x from unnest(sendto) as x where x is not null and x is distinct from me loop
      perform public.notify(u, ttl, msg, 'tasks/' || new.id, 'task-' || new.id);
    end loop;
  end if;
  -- Delivered later than it was completed (or earlier): one alert of its own.
  if tg_op = 'UPDATE' and new.status is not distinct from old.status and new.delivery = 'Delivered to client'
     and public.task_delivery(old.status, old.delivery) <> 'Delivered to client' then
    for u in select distinct x from unnest(people || new.created_by || owners) as x where x is not null and x is distinct from me loop
      perform public.notify(u, 'Delivered: ' || new.title, who || ' delivered it to the client.', 'tasks/' || new.id, 'task-' || new.id);
    end loop;
  end if;
  return null;
end $fn$;
drop trigger if exists tasks_notify on public.tasks;
create trigger tasks_notify after insert or update of owner_id, assignee_role, co_owner_ids, co_roles, status, delivery on public.tasks
  for each row execute function public.tasks_notify();
revoke all on function public.tasks_notify() from public, anon, authenticated;

-- Check: how many tasks show under each Status.
select public.task_shown(status, label) as status, count(*) as tasks from public.tasks group by 1 order by 2 desc;
