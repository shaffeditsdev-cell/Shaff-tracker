-- Step 47: ideation is approved before it becomes copywriting, and approved copywriting reaches the client's calendar.
-- Run after 39_content_to_calendar.sql, whole, in a NEW, EMPTY query. Safe to run again. No saved idea, copy, task or post is changed.
-- If 11, 23 or 29 is ever run again, run this after it.
--
-- 1. Ideas get the status Approved. Everyone on the team can set it, as they already can with the other statuses.
-- 2. The person who did the ideation is told when someone else approves it.
-- 3. The client link also gives the text of a post's copywriting, but only once that copy is Approved or Sent to client.
--    The text is read from the copy itself, so there is one text and nothing to keep in step.
-- 4. A publish date that is removed from a copy is removed from its post too.

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'calendar_items' and column_name = 'content_id') then
    raise exception 'Run 39_content_to_calendar.sql first. Nothing was changed.';
  end if;
end $$;

create or replace function public.set_content_status(p_id bigint, p_status text default null, p_label text default null)
returns void language plpgsql security definer set search_path = public as $fn$
declare k text; st text;
begin
  if not public.is_approved() then raise exception 'Not allowed'; end if;
  select kind into k from public.content_entries where id = p_id;
  if k is null then raise exception 'This entry is no longer here'; end if;
  if p_status is not null and not (p_status = any (case k
      when 'copy' then array['To write', 'Writing', 'In review', 'Approved', 'Sent to client']
      else array['Brainstorm', 'Under review', 'Revisions', 'Approved', 'Finalized'] end)) then
    raise exception 'Unknown status';
  end if;
  update public.content_entries set status = coalesce(p_status, status), label = coalesce(p_label, label) where id = p_id;
  -- The "Write copy" task of a copy always shows the same stage.
  if k = 'copy' and p_status is not null then
    st := case p_status when 'To write' then 'To do' when 'Writing' then 'In progress' when 'Sent to client' then 'Shared with client' else p_status end;
    update public.tasks set status = st, stage = null, label = '',
      done_on = case when st = 'Shared with client' then (now() at time zone 'Asia/Kolkata')::date end
    where content_id = p_id and status <> st;
  end if;
end $fn$;
revoke all on function public.set_content_status(bigint, text, text) from public, anon;
grant execute on function public.set_content_status(bigint, text, text) to authenticated;

create or replace function public.content_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  who text := coalesce(public.person_name(me), 'Someone');
  url text := 'content/' || case when new.kind = 'copy' then 'copy' else 'ideas' end || '/' || new.id;
  name text := coalesce(nullif(new.title, ''), 'Untitled entry');
  ttl text; target text; u uuid;
begin
  if new.kind = 'ideation' then
    if tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('Revisions', 'Approved', 'Finalized') then
      ttl := case new.status when 'Revisions' then 'Idea needs revisions: ' when 'Approved' then 'Idea approved: ' else 'Idea finalized: ' end;
      target := new.author;
    end if;
  else
    if new.author <> '' and (tg_op = 'INSERT' or new.author is distinct from old.author) then
      ttl := 'Copywriting for you: '; target := new.author;
    elsif tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('Completed', 'Sent to client') then
      ttl := 'Copy completed: ';
      select i.author into target from public.content_entries i where i.id = new.idea_id;
    end if;
  end if;
  if ttl is null or coalesce(target, '') = '' then return null; end if;
  for u in
    select p.id from public.profiles p
    where p.status = 'approved' and p.id is distinct from me and lower(trim(p.full_name)) = lower(trim(target))
  loop
    perform public.notify(u, ttl || name, coalesce(nullif(new.client, ''), new.format) || ' · ' || who || case when tg_op = 'INSERT' then ' opened it.' else ' moved it to ' || new.status || '.' end, url, 'content-' || new.id);
  end loop;
  return null;
end $$;

create or replace function public.shared_calendar(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'client_name', c.client_name,
    'start_month', c.start_month,
    'months', c.months,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month_no', i.month_no, 'week_no', i.week_no, 'slot', i.slot, 'content_type', i.content_type,
        'title', i.title, 'post_date', i.post_date, 'caption', i.caption, 'notes', i.notes, 'status', i.status,
        -- Notes carried over from the idea stay inside the team.
        'copy', case when e.status in ('Approved', 'Sent to client', 'Completed') then trim(split_part(e.body, '--- Finalized ideas ---', 1), E' \n\r\t') else '' end)
        order by i.month_no, i.week_no, i.slot)
      from public.calendar_items i left join public.content_entries e on e.id = i.content_id and e.kind = 'copy'
      where i.calendar_id = c.id), '[]'::jsonb))
  from public.client_calendars c
  where length(coalesce(p_token, '')) >= 32 and c.share_token = p_token and c.share_enabled;
$$;
revoke all on function public.shared_calendar(text) from public;
grant execute on function public.shared_calendar(text) to anon, authenticated;

create or replace function public.calendar_clear_date()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  update public.calendar_items set post_date = null where content_id = new.id and task_id is null and post_date is not null;
  return null;
end $fn$;
revoke all on function public.calendar_clear_date() from public, anon, authenticated;
drop trigger if exists content_calendar_date on public.content_entries;
create trigger content_calendar_date after update of publish_date on public.content_entries
  for each row when (new.kind = 'copy' and new.publish_date is null and old.publish_date is not null) execute function public.calendar_clear_date();
notify pgrst, 'reload schema';
