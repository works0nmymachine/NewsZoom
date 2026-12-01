#!/usr/bin/env bash
# Read-only security inventory; run locally as root from a reviewed, trusted checkout.
set -uo pipefail
export LC_ALL=C
section() { printf '\n=== %s ===\n' "$*"; }
compose_dir="${SUPABASE_COMPOSE_DIR:-/root/docker/webapps/infrastructure/supabase}"
section "Host OS and patch status"
cat /etc/os-release
uname -r
if command -v apt-get >/dev/null; then apt list --upgradable 2>/dev/null; fi
if command -v dnf >/dev/null; then dnf --cacheonly check-update || true; fi
systemctl is-enabled unattended-upgrades 2>/dev/null || true
section "Listening sockets (include IPv6)"
ss -lntup
section "Firewall"
if command -v nft >/dev/null; then nft list ruleset; fi
if command -v iptables >/dev/null; then iptables -S; iptables -t nat -S; fi
if command -v ip6tables >/dev/null; then ip6tables -S; fi
if command -v ufw >/dev/null; then ufw status verbose; fi
section "SSH settings and deploy privileges"
if command -v sshd >/dev/null; then
  sshd -T | grep -E '^(permitrootlogin|passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication|allowtcpforwarding|permittty|authenticationmethods|maxauthtries) '
fi
if id deploy >/dev/null 2>&1; then id deploy; sudo -l -U deploy; fi
for p in /var/run/docker.sock /etc/docker/daemon.json /etc/sudoers /etc/sudoers.d "$compose_dir" "$compose_dir/.env" /srv/newszoom/app /srv/newszoom/app/docker-compose.yml /srv/newszoom/app/.env /srv/newszoom/app/.env.newszoom /usr/local/sbin/newszoom-stack /usr/local/sbin/newszoom-db; do
  if [[ -e "$p" ]]; then namei -l "$p"; fi
done
section "Container configuration (no environment variables)"
docker version --format '{{.Server.Version}}' || true
while read -r id; do
  [[ -n "$id" ]] || continue
  docker inspect --format '{{.Name}} image={{.Config.Image}} user={{.Config.User}} privileged={{.HostConfig.Privileged}} network={{.HostConfig.NetworkMode}} pid={{.HostConfig.PidMode}} capadd={{json .HostConfig.CapAdd}} security={{json .HostConfig.SecurityOpt}} readonly={{.HostConfig.ReadonlyRootfs}} ports={{json .NetworkSettings.Ports}}' "$id"
  docker inspect --format '{{range .Mounts}}{{println .Source "->" .Destination "RW=" .RW}}{{end}}' "$id"
done < <(docker ps -aq)
section "Database security metadata"
cd "$compose_dir" || exit 2
docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
BEGIN READ ONLY;
SET LOCAL statement_timeout = '30s';
SELECT version();
SELECT name,setting FROM pg_settings WHERE name IN
('listen_addresses','ssl','password_encryption','log_connections','log_disconnections');
SELECT rolname,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls,rolcanlogin
FROM pg_roles WHERE rolcanlogin OR rolbypassrls OR rolsuper ORDER BY rolname;
SELECT m.rolname AS member,r.rolname AS granted_role
FROM pg_auth_members a JOIN pg_roles m ON a.member=m.oid JOIN pg_roles r ON a.roleid=r.oid
WHERE m.rolname NOT LIKE 'pg_%' ORDER BY 1,2;
SELECT n.nspname AS schema,c.relname AS relation,c.relrowsecurity AS rls,
c.relforcerowsecurity AS force_rls, pg_get_userbyid(c.relowner) AS owner,
has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') AS anon_access,
has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') AS authenticated_access
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'
AND (n.nspname='public' OR has_schema_privilege('anon',n.oid,'USAGE') OR has_schema_privilege('authenticated',n.oid,'USAGE'))
ORDER BY n.nspname,c.relname;
SELECT schemaname,tablename,policyname,roles,cmd,qual,with_check
FROM pg_policies ORDER BY schemaname,tablename,policyname;
SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) AS args,
pg_get_userbyid(p.proowner) AS owner,p.proconfig AS function_settings,
has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog','information_schema')
ORDER BY 1,2,3;
SELECT n.nspname,c.relname,c.reloptions,
has_table_privilege('anon',c.oid,'SELECT') AS anon_select,
has_table_privilege('authenticated',c.oid,'SELECT') AS authenticated_select
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE c.relkind IN ('v','m') AND n.nspname NOT IN ('pg_catalog','information_schema')
AND (has_schema_privilege('anon',n.oid,'USAGE') OR has_schema_privilege('authenticated',n.oid,'USAGE'))
ORDER BY 1,2;
SELECT r.rolname,n.nspname,c.relname
FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE r.rolname='newszoom' AND c.relkind IN ('r','p','v','m') AND n.nspname NOT IN ('newszoom','newszoom_jobs','pg_catalog','information_schema')
AND n.nspname NOT LIKE 'pg_toast%' AND has_schema_privilege(r.oid,n.oid,'USAGE')
AND has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE')
ORDER BY 1,2,3;
SELECT n.nspname,has_schema_privilege('anon',n.oid,'CREATE') AS anon_create,
has_schema_privilege('authenticated',n.oid,'CREATE') AS authenticated_create
FROM pg_namespace n WHERE n.nspname NOT LIKE 'pg_%' ORDER BY 1;
ROLLBACK;
SQL
result=$?
printf '\nAudit SQL exit code: %s. Findings require review; this is not a pass/fail scanner.\n' "$result"
exit "$result"
