-- These four indexes had zero scans from 2025-12-08 to 2026-12-21.
-- The tables are small enough that Postgres reads them directly anyway.
-- To restore one, recreate it from the migration that added it.
drop index if exists public.idx_auth_tokens_owlbear_player_id;
drop index if exists public.idx_clouds_characters_platform;
drop index if exists public.idx_clouds_character_ir_name;
drop index if exists public.idx_clouds_character_ir_updated;
