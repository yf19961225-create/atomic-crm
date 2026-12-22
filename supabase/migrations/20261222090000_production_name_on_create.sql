-- Keep the existing invoker RPC and all its allocation, permission and date checks.
do $patch$
declare
 definition text := pg_get_functiondef('public.romiku_save_production_workspace(uuid,uuid,jsonb,jsonb,jsonb)'::regprocedure);
 old_insert text := $old$insert into public.romiku_production_orders(order_id,status,marking_snapshot,factory_due_at) values(o.id,'pending_send',saved,nullif(header->>'factory_due_at','')::timestamptz) returning * into p;$old$;
 new_insert text := $new$insert into public.romiku_production_orders(order_id,name,status,marking_snapshot,factory_due_at) values(o.id,header->>'name','pending_send',saved,nullif(header->>'factory_due_at','')::timestamptz) returning * into p;$new$;
 old_return text := $old$return jsonb_build_object('ok',true,'id',target);$old$;
 new_return text := $new$if production_id is null and nullif(btrim(header->>'name'),'') is not null
    and not exists (select 1 from public.romiku_production_orders h where h.id=target and h.name=header->>'name') then
  message:='生产名称未能保存，已保留输入内容，请重试。'; code:='NAME_NOT_SAVED'; raise exception 'invalid';
 end if;
 return jsonb_build_object('ok',true,'id',target);$new$;
begin
 if (length(definition)-length(replace(definition,old_insert,''))) <> length(old_insert)
    or (length(definition)-length(replace(definition,old_return,''))) <> length(old_return) then
  raise exception 'Unexpected production workspace function definition. Review before migrating.';
 end if;
 execute replace(replace(definition,old_insert,new_insert),old_return,new_return);
end $patch$;
