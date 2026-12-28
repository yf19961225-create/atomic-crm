-- Read-only discovery data is isolated from both the prospect and customer tables.
create schema romiku_research;
revoke all on schema romiku_research from public, anon, authenticated;
create table romiku_research.library (
  dataset text primary key check (dataset in ('prospects','mx')),
  payload jsonb not null check(jsonb_typeof(payload)='object')
);
alter table romiku_research.library enable row level security;
revoke all on romiku_research.library from public, anon, authenticated;

create function public.romiku_research_library(dataset text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.sales where user_id=auth.uid() and administrator is true and disabled is false
  ) then raise insufficient_privilege; end if;
  select r.payload into strict result from romiku_research.library r where r.dataset=$1;
  return result;
end
$$;
revoke all on function public.romiku_research_library(text) from public, anon;
grant execute on function public.romiku_research_library(text) to authenticated;
