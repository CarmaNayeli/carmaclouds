-- HP, spell slots, resources and uses during play, kept with the character so
-- another device picks up where the last one left off.
--
-- live_state is { "<app>": { base, state, savedAt } }, one record per app
-- (owlcloud, rollcloud). The apps decide which record to use; see
-- packages/carmaclouds/owlbear-extension/live-state.js.

begin;

alter table public.clouds_characters add column if not exists live_state jsonb;

-- Saving play state is not a new copy of the character: keep updated_at, which
-- the apps use to decide when to download the character again.
create or replace function public.clouds_characters_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'live_state' - 'updated_at') = (to_jsonb(old) - 'live_state' - 'updated_at') then
    new.updated_at = old.updated_at;
  else
    new.updated_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists handle_clouds_characters_updated_at on public.clouds_characters;
create trigger handle_clouds_characters_updated_at
  before update on public.clouds_characters
  for each row execute function public.clouds_characters_touch_updated_at();

-- Save one app's record. Runs as the caller, so the owner policies apply; the
-- owner filter is a second guard. Returns true when a character was updated.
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
       and p_app in ('owlcloud', 'rollcloud')
       and jsonb_typeof(p_state) = 'object'
       and octet_length(p_state::text) <= 32768
    returning 1
  )
  select count(*) > 0 from saved;
$$;

revoke all on function public.save_live_state(text, text, jsonb) from public, anon;
grant execute on function public.save_live_state(text, text, jsonb) to authenticated;

commit;
