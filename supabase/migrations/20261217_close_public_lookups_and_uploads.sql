-- Close two ways of reaching cloud data without signing in.

begin;

-- 1. DiceCloud user ids aren't secret, so they must not unlock a player's
--    characters. The only caller (Coyotes & Candles) now imports directly from
--    DiceCloud. The functions stay so this can be undone with a GRANT.
--    get_character_ir is unchanged: it needs the random per-character token.
revoke execute on function public.list_user_characters(text) from public, anon, authenticated;
revoke execute on function public.get_parsed_character(text, text) from public, anon, authenticated;

-- 2. Portrait uploads: signed-in users only, in the path FoundCloud writes to.
drop policy if exists "Public upload access" on storage.objects;
drop policy if exists "Signed-in portrait upload" on storage.objects;
create policy "Signed-in portrait upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'character-portrait'
    and name like 'portraits/%.png'
  );

-- Both buckets only ever hold PNGs (largest so far: 155 KB).
update storage.buckets set file_size_limit = 1048576, allowed_mime_types = array['image/png']
  where id = 'character-portrait';
update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/png']
  where id = 'clouds-assets';

commit;
