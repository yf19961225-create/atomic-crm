-- Independent of document revisions. Only the worker writes image bytes.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
 values ('romiku-document-images','romiku-document-images',false,8388608,array['image/png','image/jpeg','image/webp']);

create table public.romiku_document_images (
 key text primary key,
 kind text not null,
 item_id uuid not null,
 sku text not null,
 source_url text not null,
 object_path text,
 recovered boolean not null default false,
 attempts integer not null default 0,
 next_try timestamptz not null default now(),
 saved_at timestamptz,
 last_issue text
);
create index romiku_image_line on public.romiku_document_images(item_id);
create index romiku_image_path on public.romiku_document_images(object_path);
create index romiku_image_queue on public.romiku_document_images(next_try) where object_path is null;
alter table public.romiku_document_images enable row level security;
revoke all on public.romiku_document_images from anon,authenticated,public;
grant select on public.romiku_document_images to authenticated;
grant select,update on public.romiku_document_images to service_role;

create view public.romiku_image_lines with(security_invoker=true) as
select 'quote'::text kind,id,sku,product_snapshot->>'image_url' as url from public.romiku_quote_items
union all select 'pi',id,sku,product_snapshot->>'image_url' from public.romiku_pi_items
union all select 'order',id,sku,product_snapshot->>'image_url' from public.romiku_order_items
union all select 'production',id,sku,product_snapshot->>'image_url' from public.romiku_production_items
union all select 'packing',id,sku,product_snapshot->>'image_url' from public.romiku_packing_items;
revoke all on public.romiku_image_lines from public,anon,authenticated;
grant select on public.romiku_image_lines to authenticated,service_role;
create policy document_image_read on public.romiku_document_images for select to authenticated
 using (public.romiku_wb_active() and exists (
 select from public.romiku_image_lines l where l.id=item_id and l.kind=romiku_document_images.kind
 and coalesce(l.sku,'')=romiku_document_images.sku and coalesce(l.url,'')=source_url));
create policy document_image_bytes on storage.objects for select to authenticated
 using (bucket_id='romiku-document-images' and exists (
 select from public.romiku_document_images b where b.object_path=storage.objects.name));

create function public.romiku_queue_image(k text,i uuid,s text,u text) returns void
language sql security definer set search_path='' as $$
 insert into public.romiku_document_images(key,kind,item_id,sku,source_url)
 select encode(sha256(convert_to(jsonb_build_array(k,i,coalesce(s,''),coalesce(u,''))::text,'UTF8')),'hex'),k,i,coalesce(s,''),coalesce(u,'')
 where coalesce(s,'')<>'' or coalesce(u,'')<>''
 on conflict(key) do nothing;
$$;
revoke all on function public.romiku_queue_image(text,uuid,text,text) from public,anon,authenticated;
create function public.romiku_capture_image() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.sku is not distinct from old.sku and (new.product_snapshot->>'image_url') is not distinct from (old.product_snapshot->>'image_url') then return new; end if;
 perform public.romiku_queue_image(tg_argv[0],new.id,new.sku,new.product_snapshot->>'image_url');
 return new;
end;
$$;
revoke all on function public.romiku_capture_image() from public,anon,authenticated;
do $$
declare k text;
begin
 foreach k in array array['quote','pi','order','production','packing'] loop
 execute format('create trigger archive_document_image after insert or update of sku,product_snapshot on public.%I for each row execute function public.romiku_capture_image(%L)','romiku_'||k||'_items',k);
 end loop;
 perform public.romiku_queue_image(kind,id,sku,url) from public.romiku_image_lines;
end;
$$;

-- A per-project scheduler credential stays inside Vault. Never expose it in cron.job.
do $$ begin
 perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'romiku_archive_token');
end; $$;
create function public.romiku_claim_images(p_token text) returns table(key text,sku text,source_url text,attempts integer)
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from vault.decrypted_secrets where name='romiku_archive_token' and decrypted_secret=p_token) then
   raise exception 'Invalid scheduler' using errcode='42501';
 end if;
 return query
 with pending as (
 select b.key from public.romiku_document_images b where b.object_path is null and b.next_try<=now()
 order by b.next_try,b.key limit 16 for update skip locked
 )
 update public.romiku_document_images b set next_try=now()+interval '4 minutes',attempts=b.attempts+1
 from pending p where b.key=p.key returning b.key,b.sku,b.source_url,b.attempts;
end;
$$;
revoke all on function public.romiku_claim_images(text) from public,anon,authenticated;
grant execute on function public.romiku_claim_images(text) to service_role;

create function public.romiku_image_tick() returns void
language plpgsql security definer set search_path='' as $$
declare endpoint text;
begin
 if not exists(select from public.romiku_document_images where object_path is null and next_try<=now()) then return; end if;
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='romiku_archive_endpoint';
 if endpoint is null then return; end if;
 if endpoint !~ '^https://[a-z0-9]{20}[.]supabase[.]co/functions/v1/romiku-document-images$' then raise exception 'Invalid archive URL'; end if;
 perform net.http_post(url:=endpoint,headers:=jsonb_build_object('Content-Type','application/json','x-archive-token',
 (select decrypted_secret from vault.decrypted_secrets where name='romiku_archive_token')),body:='{}'::jsonb,timeout_milliseconds:=75000);
end;
$$;
revoke all on function public.romiku_image_tick() from public,anon,authenticated,service_role;
-- Enable after the Edge Function is deployed and the project URL verified.
