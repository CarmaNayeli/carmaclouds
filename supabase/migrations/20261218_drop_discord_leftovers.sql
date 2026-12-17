-- The Discord bot and the old session tracking are gone. Their table and
-- columns were empty and nothing reads or writes them any more.
-- delete_my_account_data checks each table exists, so it keeps working.

begin;

alter table public.clouds_characters drop column if exists pairing_id;      -- also drops its foreign key
alter table public.clouds_characters drop column if exists discord_user_id;
drop table if exists public.clouds_pairings;                                -- its policies and indexes go with it

alter table public.auth_tokens drop column if exists session_id;
alter table public.auth_tokens drop column if exists last_seen;
alter table public.auth_tokens drop column if exists invalidated_at;
alter table public.auth_tokens drop column if exists invalidated_by_session;
alter table public.auth_tokens drop column if exists invalidated_reason;

commit;
