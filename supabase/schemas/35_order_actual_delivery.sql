-- Record the actual delivery moment automatically when an order first reaches a
-- delivered status (shipped / awaiting_payment / completed). The expected date
-- is never touched, so the list can show how many days late the delivery was.
-- A date the user entered by hand is kept.
create or replace function public.romiku_order_actual_delivery() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.actual_delivery_at is null
    and new.status in ('shipped','awaiting_payment','completed')
    and (tg_op='INSERT' or old.status is distinct from new.status)
    and (tg_op='INSERT' or old.status not in ('shipped','awaiting_payment','completed')) then
  new.actual_delivery_at := now();
 end if;
 return new;
end $$;
revoke all on function public.romiku_order_actual_delivery() from public,anon,authenticated;
create trigger romiku_order_actual_delivery before insert or update of status on public.romiku_orders
 for each row execute function public.romiku_order_actual_delivery();
