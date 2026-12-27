-- Additive. No changes to commercial records, payments, or the existing task schema.
create table public.romiku_phone_preferences(
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 prefs jsonb not null check(jsonb_typeof(prefs)='object' and pg_column_size(prefs)<4096)
);
create table public.romiku_phone_state(
 user_id uuid default auth.uid() references auth.users(id) on delete cascade,
 key text check(length(key) between 1 and 300),
 seen boolean not null default false,
 done boolean not null default false,
 snooze timestamptz,
 primary key(user_id,key)
);
create table public.romiku_phone_devices(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 session_id uuid not null default ((auth.jwt()->>'session_id')::uuid),
 endpoint text unique not null check(length(endpoint)<1800 and endpoint like 'https://%'),
 keys jsonb not null check(jsonb_typeof(keys)='object' and pg_column_size(keys)<1024),
 created_at timestamptz not null default now()
);
create index romiku_phone_device_user on public.romiku_phone_devices(user_id);
create table public.romiku_phone_deliveries(
 device_id uuid references public.romiku_phone_devices(id) on delete cascade,
 key text, kind text not null, created_at timestamptz not null default now(),
 sent_at timestamptz, primary key(device_id,key)
);
create table public.romiku_phone_config(
 singleton boolean primary key default true check(singleton),
 public_key text not null
);
alter table public.romiku_phone_preferences enable row level security;
alter table public.romiku_phone_state enable row level security;
alter table public.romiku_phone_devices enable row level security;
alter table public.romiku_phone_deliveries enable row level security;
alter table public.romiku_phone_config enable row level security;
revoke all on public.romiku_phone_preferences,public.romiku_phone_state,public.romiku_phone_devices,public.romiku_phone_deliveries,public.romiku_phone_config from public,anon,authenticated;
grant select,insert,update,delete on public.romiku_phone_preferences,public.romiku_phone_state,public.romiku_phone_devices to authenticated;
grant select on public.romiku_phone_config,public.romiku_phone_deliveries to authenticated;
grant all on public.romiku_phone_preferences,public.romiku_phone_state,public.romiku_phone_devices,public.romiku_phone_deliveries,public.romiku_phone_config to service_role;
create policy phone_prefs on public.romiku_phone_preferences for all to authenticated using(user_id=auth.uid() and public.romiku_wb_active());
create policy phone_state on public.romiku_phone_state for all to authenticated using(user_id=auth.uid() and public.romiku_wb_active());
create policy phone_devices on public.romiku_phone_devices for all to authenticated using(user_id=auth.uid() and public.romiku_wb_active())
 with check(user_id=auth.uid() and session_id=(auth.jwt()->>'session_id')::uuid and public.romiku_wb_active());
create policy phone_config on public.romiku_phone_config for select to authenticated using(public.romiku_wb_active());
create policy phone_history on public.romiku_phone_deliveries for select to authenticated using(exists(select 1 from public.romiku_phone_devices d where d.id=device_id));

-- This worker-only list ties a subscription to an active login, including on shared phones.
create function public.romiku_phone_targets() returns setof public.romiku_phone_devices
language sql stable security definer set search_path='' as $$
 select d.* from public.romiku_phone_devices d
 join auth.sessions s on s.id=d.session_id and s.user_id=d.user_id
 join public.sales u on u.user_id=d.user_id and not u.disabled
 where s.not_after is null or s.not_after>now()
$$;
revoke all on function public.romiku_phone_targets() from public,anon,authenticated;
grant execute on function public.romiku_phone_targets() to service_role;

-- romiku_audit sets updated_at on every save. Keep the timestamp of the
-- active incident across unrelated edits, including the first legacy edit.
alter table public.romiku_production_orders add column anomaly_changed_at timestamptz;
create function public.romiku_phone_anomaly_clock() returns trigger
language plpgsql set search_path='' as $$
begin
 if cardinality(new.anomaly_flags)=0 then
  new.anomaly_changed_at := null;
 elsif tg_op='INSERT' then
  new.anomaly_changed_at := new.updated_at;
 elsif (old.anomaly_flags @> new.anomaly_flags and new.anomaly_flags @> old.anomaly_flags)
       and btrim(coalesce(new.anomaly_notes,''))=btrim(coalesce(old.anomaly_notes,'')) then
  new.anomaly_changed_at := coalesce(old.anomaly_changed_at,old.updated_at);
 else
  new.anomaly_changed_at := new.updated_at;
 end if;
 return new;
end $$;
revoke all on function public.romiku_phone_anomaly_clock() from public,anon,authenticated;
create trigger romiku_phone_anomaly_clock before insert or update on public.romiku_production_orders
 for each row execute function public.romiku_phone_anomaly_clock();

create function public.romiku_phone_source(p_user uuid default auth.uid()) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb; include_all boolean;
begin
 if p_user is null or (current_user <> 'postgres' and (p_user is distinct from auth.uid() or auth.role() is distinct from 'authenticated'))
 then
  raise exception 'FORBIDDEN' using errcode='42501';
 end if;
 -- Read the account role here for both the signed-in app and the scheduled worker.
 select coalesce(s.administrator,false) into include_all
 from public.sales s where s.user_id=p_user and not s.disabled;
 if not found then
  raise exception 'FORBIDDEN' using errcode='42501';
 end if;
 with orders as materialized (
 select o.id,o.document_number,coalesce(nullif(o.document_name,''),o.document_number) title,
 coalesce(p_user in (o.owner_id,o.co_owner_id),false) as mine,
 o.status,o.total,o.remaining_amount,o.currency,o.actual_delivery_at,o.expected_delivery_at,
 o.deposit_due_at,o.balance_due_at,o.due_at,o.deposit_remaining,o.deposit_percent,
 case when (o.terms_snapshot->>'credit_days') ~ '^[0-9]{1,3}$'
 then least(365,(o.terms_snapshot->>'credit_days')::int) end credit,
 c.customer_confirmation,c.deposit_override,c.next_follow_up_on
 from public.romiku_order_totals o left join public.romiku_order_collection_state c on c.order_id=o.id
 where o.archived_at is null and (include_all or p_user in (o.owner_id,o.co_owner_id))
 ), cash as (
 select *,case when deposit_percent=100 or (deposit_remaining>0 and deposit_override is distinct from 'accepted') then least(remaining_amount,deposit_remaining) else 0 end dep
 from orders where customer_confirmation='confirmed' and status not in ('draft','cancelled','voided') and remaining_amount>0
 ), factory as (
 select p.id,p.order_id,p.document_number,p.anomaly_flags,coalesce(p.anomaly_changed_at,p.updated_at) anomaly_at,
 o.status='completed' review,o.status_changed_at completed_at,
 coalesce(nullif(o.document_name,''),nullif(p.name,''),p.document_number) title,
 case when s.due_classification is null or s.due_classification='confirmed' then p.factory_due_at end due,s.next_follow_up_on
 from public.romiku_production_orders p join public.romiku_orders o on o.id=p.order_id
 left join public.romiku_production_due_state s on s.production_order_id=p.id
 where (include_all or p_user in(p.owner_id,p.co_owner_id,o.owner_id,o.co_owner_id)) and p.archived_at is null and o.archived_at is null
 and o.status not in ('voided','cancelled') and p.status not in ('received','cancelled')
 ), events as (
 select 'deposit'::text kind,id,title,coalesce(deposit_due_at,due_at) due,jsonb_build_object('amount',dep,'currency',currency) extra from cash where dep>0
 union all
 select 'balance',id,title,coalesce(balance_due_at,due_at),jsonb_build_object('amount',remaining_amount-dep,'currency',currency,'days',case when actual_delivery_at is null and status in ('shipped','awaiting_payment','completed') then null else credit end,'delivery',actual_delivery_at)
 from cash where remaining_amount>dep
 union all
 select 'collection',id,title,next_follow_up_on::timestamp at time zone 'Asia/Shanghai',jsonb_build_object('amount',remaining_amount,'currency',currency) from cash where next_follow_up_on is not null
 union all
 select 'factory',id,title,least(due,next_follow_up_on::timestamp at time zone 'Asia/Shanghai'),
 jsonb_build_object('parent',order_id,'number',document_number,'factoryDue',due) from factory where not review
 union all
 select 'factory',id,title,completed_at,jsonb_build_object('parent',order_id,'number',document_number,'review',true)
 from factory where review
 union all
 select 'anomaly',id,document_number,anomaly_at,'{}' from factory where not review and cardinality(anomaly_flags)>0
 union all
 select 'delivery',id,title,expected_delivery_at,'{}' from orders where actual_delivery_at is null and status in ('confirmed','in_production','ready_to_ship')
 union all
 select 'packing',p.id,p.document_number,p.packing_at,'{}' from public.romiku_packing_lists p join public.romiku_orders o on o.id=p.order_id
 where (include_all or p_user in (p.owner_id,o.owner_id,o.co_owner_id)) and p.archived_at is null and p.status in ('draft','incomplete')
 and o.archived_at is null and o.status not in ('voided','cancelled','shipped','awaiting_payment','completed')
 union all
 select 'quote',q.id,coalesce(nullif(q.document_name,''),q.document_number),q.follow_up_at,'{}' from public.romiku_quotes q
 where q.owner_id=p_user and q.archived_at is null and q.status not in ('won','invalid','cancelled','converted')
 and not exists(select 1 from public.romiku_orders o where o.source_quote_id=q.id and o.archived_at is null and o.status not in ('cancelled','voided'))
 and not exists(select 1 from public.romiku_pis a where a.source_quote_id=q.id and a.archived_at is null and a.status<>'cancelled')
 union all
 select 'pi',q.id,coalesce(nullif(q.document_name,''),q.document_number),q.follow_up_at,'{}' from public.romiku_pis q
 where q.owner_id=p_user and q.archived_at is null and q.status in ('draft','sent')
 and not exists(select 1 from public.romiku_orders o where o.source_pi_id=q.id and o.archived_at is null and o.status not in ('cancelled','voided'))
 union all
 select 'customer',id,name,next_follow_up_at,'{}' from public.romiku_outbound_companies where owner_id=p_user and archived_at is null and status not in ('paused','invalid','won')
 union all
 select 'task',id,title,due_at,jsonb_build_object('early',recurrence->>'early','repeat',recurrence->>'repeat','urgent',priority in ('high','urgent'))
 from public.romiku_manual_tasks where p_user in(owner_id,co_owner_id) and completed_at is null
 )
 select jsonb_build_object('uid',p_user,
 'items',coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'id',id,'title',title,'due',due)||extra order by kind,id) from events where due is not null or (kind='balance' and (extra->>'days')::int>0 and extra->>'delivery' is not null)),'[]'),
 'allOrders',include_all,
 'orders',coalesce((select jsonb_agg(jsonb_build_object('id',id,'number',document_number,'name',title,'currency',currency,'total',total,'remaining',remaining_amount,'status',status,'mine',mine) order by document_number desc) from orders where current_user='authenticated'),'[]'),
 'prefs',coalesce((select prefs from public.romiku_phone_preferences where user_id=p_user),'{}'),
 'states',coalesce((select jsonb_object_agg(key,jsonb_build_object('done',done,'seen',seen,'snooze',snooze)) from public.romiku_phone_state where user_id=p_user),'{}'),
 'publicKey',(select public_key from public.romiku_phone_config limit 1),
 'history',coalesce((select jsonb_agg(h) from (select distinct on (l.key) l.kind,l.sent_at as at,l.key like 'review:%' as review from public.romiku_phone_deliveries l join public.romiku_phone_devices d on d.id=l.device_id where d.user_id=p_user and l.sent_at is not null and current_user='authenticated' order by l.key,l.sent_at desc) h),'[]')
 ) into result;
 return result;
end $$;
revoke all on function public.romiku_phone_source(uuid) from public,anon;
revoke all on function public.romiku_phone_source(uuid) from service_role;
grant execute on function public.romiku_phone_source(uuid) to authenticated;

-- Expose only this role-scoped projection to the scheduled job. The worker
-- cannot read the restricted workbench state tables directly.
create function public.romiku_phone_worker_source(p_user uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select public.romiku_phone_source(p_user)
$$;
revoke all on function public.romiku_phone_worker_source(uuid) from public,anon,authenticated;
grant execute on function public.romiku_phone_worker_source(uuid) to service_role;
