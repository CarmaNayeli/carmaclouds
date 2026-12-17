-- The caller's own portrait files, so delete-my-data can remove them.
create or replace function public.my_portrait_paths()
returns setof text
language sql stable security definer set search_path = ''
as $$
  select o.name from storage.objects o
  where o.bucket_id = 'character-portrait'
    and auth.uid() is not null
    and o.owner_id = auth.uid()::text;
$$;
revoke all on function public.my_portrait_paths() from public, anon;
grant execute on function public.my_portrait_paths() to authenticated;
