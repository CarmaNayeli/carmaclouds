-- Turn on the daily clean-up of expired DiceCloud logins.
-- 20260619_retention_and_delete_my_data.sql only scheduled it if pg_cron was
-- already enabled, which it wasn't. Re-running this replaces the job.
create extension if not exists pg_cron;

select cron.schedule(
  'cc-cleanup-expired-auth-tokens',
  '0 3 * * *',
  $$ delete from public.auth_tokens where token_expires < now() - interval '7 days' $$
);
