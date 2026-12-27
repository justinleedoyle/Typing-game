-- Harden player_saves per security audit:
-- 1. Enforce object shape and 64 KB ceiling on state JSONB.
-- 2. Add explicit DELETE RLS policy so signed-in users can remove their save.
-- 3. Pin search_path on touch_player_save_updated_at().

alter table public.player_saves
  drop constraint if exists player_saves_state_check;

alter table public.player_saves
  add constraint player_saves_state_check
  check (jsonb_typeof(state) = 'object' and pg_column_size(state) <= 65536);

drop policy if exists "users can delete own save" on public.player_saves;
create policy "users can delete own save"
  on public.player_saves for delete
  to authenticated
  using (auth.uid() = user_id);

create or replace function public.touch_player_save_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
