-- Every day, remove guest (anonymous) accounts that hold nothing and haven't
-- signed in for 90 days: no synced characters, no character IR, no saved
-- DiceCloud login, no stored files. Accounts with an email are never touched.

select cron.unschedule('cc-cleanup-unused-guests')
where exists (select 1 from cron.job where jobname = 'cc-cleanup-unused-guests');

select cron.schedule(
  'cc-cleanup-unused-guests',
  '15 3 * * *',
  $$
  delete from auth.users u
   where u.is_anonymous
     and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '90 days'
     and not exists (select 1 from public.clouds_characters c where c.supabase_user_id = u.id)
     and not exists (select 1 from public.clouds_character_ir i where i.owner_id = u.id)
     and not exists (select 1 from public.auth_tokens t where t.owner_id = u.id)
     and not exists (select 1 from storage.objects o where o.owner = u.id)
  $$
);
