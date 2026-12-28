-- Production only. Private ledger, no lead writes or external calls.
-- Seed the single row separately from a verified Free Plan usage statement.
begin;
create schema apollo_private;
revoke all on schema apollo_private from public, anon, authenticated;
create table apollo_private.budget (
 singleton boolean primary key default true check (singleton),
 total integer not null check(total between 1 and 80),
 balance integer not null check(balance between 0 and total),
 cap integer not null default 75 check(cap between 0 and 75),
 renews timestamptz not null,
 checked timestamptz not null default now(),
 revision integer not null default 1,
 emails integer not null default 0 check(emails between 0 and 75),
 phones integer not null default 0 check(phones between 0 and 9),
 check (emails + 8*phones <= balance)
);
alter table apollo_private.budget enable row level security;
revoke all on apollo_private.budget from public, anon, authenticated;

-- This RPC records manual Free Plan checks and holds. It never calls Apollo.
create function public.romiku_apollo_budget(
 action text default 'read', expected integer default null,
 amount integer default null, email_count integer default null,
 phone_count integer default null, confirmed boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 b apollo_private.budget%rowtype;
 cost integer;
begin
 if auth.uid() is null or not exists (
   select 1 from public.sales where user_id=auth.uid() and administrator is true and disabled is false
 ) then raise insufficient_privilege; end if;
 select * into strict b from apollo_private.budget where singleton for update;
 if action is distinct from 'read' then
   if expected is distinct from b.revision then raise exception 'STALE_BUDGET'; end if;
   if action='limit' and amount between 0 and 75 then
     if b.emails+b.phones>0 and amount < b.total-b.balance+b.emails+8*b.phones then raise exception 'OPEN_HOLD'; end if;
     b.cap:=amount;
   elsif action='reserve' and confirmed is true and email_count between 0 and 75 and phone_count between 0 and 9 then
     cost:=email_count+phone_count*8;
     if now()>=b.renews or b.checked < now()-interval '24 hours' then raise exception 'CHECK_BALANCE'; end if;
     if b.emails+b.phones>0 or cost=0 or cost>least(b.balance,b.cap-(b.total-b.balance)) then raise exception 'LIMIT_REACHED'; end if;
     b.emails:=email_count;
     b.phones:=phone_count;
   elsif action='reconcile' and confirmed is true and amount between 0 and 80 then
     if now()>=b.renews then
       -- No automatic refill. Require a manual Free Plan check after each renewal.
       while now()>=b.renews loop
         b.renews:=b.renews+interval '1 month';
       end loop;
       b.total:=75;
       b.balance:=75;
     end if;
     if amount>b.balance then raise exception 'INVALID_BALANCE'; end if;
     b.balance:=amount;
     b.emails:=0;
     b.phones:=0;
     b.checked:=now();
   else raise exception 'INVALID_REQUEST'; end if;
   update apollo_private.budget set total=b.total,balance=b.balance,cap=b.cap,
     renews=b.renews,checked=b.checked,emails=b.emails,phones=b.phones,
     revision=b.revision+1 where singleton returning * into b;
 end if;
 return (to_jsonb(b)-'singleton') || jsonb_build_object('now',now());
end
$$;
revoke all on function public.romiku_apollo_budget(text,integer,integer,integer,integer,boolean) from public, anon;
grant execute on function public.romiku_apollo_budget(text,integer,integer,integer,integer,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
