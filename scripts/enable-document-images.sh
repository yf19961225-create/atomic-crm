#!/bin/sh
# Run from a linked checkout after installing the schema and deploying the matching function.
set -eu
project=$(cat supabase/.temp/project-ref)
case "${1:-}:$project" in
  preview:ciwaibtotispazfviims|production:vddjodsbmuarshnytyvb) ;;
  *) echo 'Target and linked project must match' >&2; exit 1;;
esac
umask 077
file=$(mktemp)
trap 'rm -f "$file"' EXIT
cat > "$file" <<SQL
begin;
do \$\$ begin
 if not exists(select from vault.secrets where name='romiku_archive_endpoint') then
  perform vault.create_secret('https://$project.supabase.co/functions/v1/romiku-document-images','romiku_archive_endpoint');
 elsif not exists(select from vault.decrypted_secrets where name='romiku_archive_endpoint' and decrypted_secret='https://$project.supabase.co/functions/v1/romiku-document-images') then
  raise exception 'Mismatched archive endpoint';
 end if;
end; \$\$;
select cron.schedule('romiku-document-images','* * * * *','select public.romiku_image_tick();');
select public.romiku_image_tick();
commit;
SQL
supabase db query --linked -f "$file"
