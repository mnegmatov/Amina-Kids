-- Used only on plain PostgreSQL, where the three Supabase extensions are absent.
-- Record registration without running background workers or sending requests.
create schema cron;
create table cron.job (jobid bigint generated always as identity, jobname text unique, schedule text, command text);
create function cron.schedule(text, text, text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values ($1, $2, $3)
  on conflict (jobname) do update set schedule = $2, command = $3
  returning jobid
$$;
