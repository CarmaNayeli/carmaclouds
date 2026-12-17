-- Tidy-up after the Discord bot and the old session tracking were removed.
-- No tables or columns change here; only unused functions and indexes go,
-- and the owner policies are rewritten in the form the Supabase advisor asks for.

begin;

-- 1. Functions nothing calls any more. The first two point at tables that no
--    longer exist; cleanup_old_sessions is replaced by the daily
--    cc-cleanup-expired-auth-tokens cron job; the two trigger functions are
--    attached to no trigger. storage.update_updated_at_column is Supabase's own
--    and is left alone.
drop function if exists public.cleanup_expired_commands();
drop function if exists public.cleanup_old_turns();
drop function if exists public.cleanup_expired_pairings();
drop function if exists public.cleanup_old_sessions();
drop function if exists public.update_updated_at_column();
drop function if exists public.update_foundcloud_characters_updated_at();

-- 2. Trigger functions still in use get a fixed search_path
--    (advisor: function_search_path_mutable). now() lives in pg_catalog,
--    which is always searched.
alter function public.handle_updated_at() set search_path = '';
alter function public.update_clouds_character_ir_updated_at() set search_path = '';

-- 3. Owner policies: (select auth.uid()) is evaluated once per query instead
--    of once per row (advisor: auth_rls_initplan). Same rules as before.
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('clouds_characters', 'supabase_user_id'),
      ('clouds_character_ir', 'owner_id'),
      ('clouds_pairings', 'owner_id')
    ) as v(tbl, col)
  loop
    execute format('drop policy if exists "Owner can select" on public.%I', t.tbl);
    execute format('drop policy if exists "Owner can insert" on public.%I', t.tbl);
    execute format('drop policy if exists "Owner can update" on public.%I', t.tbl);
    execute format('drop policy if exists "Owner can delete" on public.%I', t.tbl);

    execute format('create policy "Owner can select" on public.%I for select to authenticated using ((select auth.uid()) = %I)', t.tbl, t.col);
    execute format('create policy "Owner can insert" on public.%I for insert to authenticated with check ((select auth.uid()) = %I)', t.tbl, t.col);
    execute format('create policy "Owner can update" on public.%I for update to authenticated using ((select auth.uid()) = %I) with check ((select auth.uid()) = %I)', t.tbl, t.col, t.col);
    execute format('create policy "Owner can delete" on public.%I for delete to authenticated using ((select auth.uid()) = %I)', t.tbl, t.col);
  end loop;
end $$;

-- 4. Indexes that are never used or that repeat another index.
drop index if exists public.idx_clouds_characters_discord_user_id;  -- Discord bot removed
drop index if exists public.idx_clouds_characters_pairing_id;       -- Discord bot removed
drop index if exists public.idx_discord_guild;                      -- Discord bot removed
drop index if exists public.idx_pairing_code;                       -- same as clouds_pairings_pairing_code_key
drop index if exists public.idx_auth_tokens_owner_id;               -- same as auth_tokens_owner_id_key
drop index if exists public.idx_auth_tokens_session_id;             -- sessions no longer tracked
drop index if exists public.idx_auth_tokens_last_seen;              -- only cleanup_old_sessions used it
drop index if exists public.idx_clouds_character_ir_owner_id;       -- covered by idx_clouds_character_ir_owner_char

commit;
