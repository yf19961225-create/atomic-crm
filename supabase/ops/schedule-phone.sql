-- Opt-in only. The operator first supplies romiku_tick and romiku_fn_url through Vault.
-- Only run inside the environment that owns the corresponding VAPID key pair.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('romiku-phone-minute','* * * * *',$job$
 select net.http_post(
   url:=(select decrypted_secret from vault.decrypted_secrets where name='romiku_fn_url'),
   headers:=jsonb_build_object('Content-Type','application/json','x-romiku-tick',(select decrypted_secret from vault.decrypted_secrets where name='romiku_tick')),
   body:='{}'::jsonb,timeout_milliseconds:=45000)
 where exists(select 1 from public.romiku_phone_targets());
$job$);
select cron.schedule('romiku-phone-retention','12 19 * * *',$job$
 delete from public.romiku_phone_deliveries where created_at<now()-interval '30 days';
 delete from public.romiku_phone_devices d where not exists(select 1 from auth.sessions s where s.id=d.session_id and s.user_id=d.user_id);
$job$);
