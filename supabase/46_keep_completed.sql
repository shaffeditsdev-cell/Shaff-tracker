-- Step 46: completed tasks are kept. This switches off the automatic deletion from 43_clear_completed.sql.
-- Run once in a NEW, EMPTY query. Safe to run again. It deletes no data.
--
-- * Completed tasks keep their notes, comments, references and file links, with no time limit. The app lists them in Tasks > Archive.
-- * Plain PostgreSQL: it also works on another host, with or without the pg_cron scheduler.
-- * If 43_clear_completed.sql (the copy that deletes) is ever run again, run this again after it.

do $off$ begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clear-completed-tasks';
  end if;
end $off$;
drop function if exists public.clear_completed_tasks();

-- Check: automatic_deletion must say "off".
select case when to_regprocedure('public.clear_completed_tasks()') is null then 'off' else 'STILL ON' end as automatic_deletion,
       (select count(*) from public.tasks where status = 'Shared with client') as completed_tasks_kept;
