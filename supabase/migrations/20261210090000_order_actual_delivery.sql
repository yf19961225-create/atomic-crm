-- Auto-record romiku_orders.actual_delivery_at when status first becomes a
-- delivered status. Additive only: one function + one trigger, no data rewrite.
CREATE OR REPLACE FUNCTION public.romiku_order_actual_delivery() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
 if new.actual_delivery_at is null
    and new.status in ('shipped','awaiting_payment','completed')
    and (tg_op='INSERT' or old.status is distinct from new.status)
    and (tg_op='INSERT' or old.status not in ('shipped','awaiting_payment','completed')) then
  new.actual_delivery_at := now();
 end if;
 return new;
end $$;

REVOKE ALL ON FUNCTION public.romiku_order_actual_delivery() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS romiku_order_actual_delivery ON public.romiku_orders;
CREATE TRIGGER romiku_order_actual_delivery
    BEFORE INSERT OR UPDATE OF status ON public.romiku_orders
    FOR EACH ROW EXECUTE FUNCTION public.romiku_order_actual_delivery();
