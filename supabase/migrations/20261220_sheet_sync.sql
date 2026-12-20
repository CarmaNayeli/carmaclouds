-- The Sync button on the Roll20, Owlbear and Foundry sheets
-- (packages/carmaclouds/src/common/sheet-sync.js).
--
-- live_state gets two more records: "foundcloud", what the Foundry sheet has,
-- and "shared", what the player last sent to every sheet. Each app's record now
-- also says what it has in a shape the others can read, so it may be larger.

begin;

create or replace function public.save_live_state(p_dicecloud_character_id text, p_app text, p_state jsonb)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  with saved as (
    update public.clouds_characters
       set live_state = coalesce(live_state, '{}'::jsonb) || jsonb_build_object(p_app, p_state)
     where supabase_user_id = (select auth.uid())
       and dicecloud_character_id = p_dicecloud_character_id
       and p_app in ('owlcloud', 'rollcloud', 'foundcloud', 'shared')
       and jsonb_typeof(p_state) = 'object'
       and octet_length(p_state::text) <= 65536
    returning 1
  )
  select count(*) > 0 from saved;
$$;

revoke all on function public.save_live_state(text, text, jsonb) from public, anon;
grant execute on function public.save_live_state(text, text, jsonb) to authenticated;

commit;
