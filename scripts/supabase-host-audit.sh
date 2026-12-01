#!/usr/bin/env bash
# Read-only host + self-hosted Supabase audit. Run as root on the VPS.
set -uo pipefail
export LC_ALL=C
compose_dir="${SUPABASE_COMPOSE_DIR:-/root/docker/webapps/infrastructure/supabase}"
status=0
warn() { printf 'WARNING: %s\n' "$*" >&2; if (( status < 1 )); then status=1; fi; }
critical() { printf 'CRITICAL: %s\n' "$*" >&2; status=2; }
section() { printf '\n=== %s ===\n' "$*"; }
section "Audit time"
date -Is
section "Disk capacity and inodes"
df -h
df -i
for flag in -P -Pi; do
  while read -r used mount; do
    used=${used%%%}
    [[ "$used" =~ ^[0-9]+$ ]] || continue
    if (( used >= 85 )); then critical "$flag $mount: ${used}% used"
    elif (( used >= 70 )); then warn "$flag $mount: ${used}% used"; fi
  done < <(df "$flag" -x tmpfs -x devtmpfs -x overlay | awk 'NR>1 {print $5, $6}')
done
section "Memory and swap"
free -h
section "Docker footprint and state"
docker system df || critical "Docker storage unavailable"
docker ps -a --format '{{.Names}} {{.Status}}' || critical "Docker status unavailable"
docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.CPUPerc}}' || warn "Docker stats unavailable"
section "Docker logging policy"
while read -r id; do
  [[ -n "$id" ]] || continue
  docker inspect --format '{{.Name}} {{json .HostConfig.LogConfig}}' "$id" || warn "Cannot inspect container $id"
  driver=$(docker inspect --format '{{.HostConfig.LogConfig.Type}}' "$id")
  if [[ "$driver" == json-file ]]; then
    cap=$(docker inspect --format '{{index .HostConfig.LogConfig.Config "max-size"}}' "$id")
    [[ -n "$cap" && "$cap" != "-1" && "$cap" != "<no value>" ]] || warn "Unbounded json-file logs for $id"
  fi
done < <(docker ps -aq)
section "Disk use by app and backup directory"
du -xhd1 /srv /var/log /root/docker 2>/dev/null | sort -h || warn "Some directory usage unavailable"
while IFS= read -r -d '' dir; do
  du -sh -- "$dir" || warn "Cannot measure backup directory"
done < <(find /srv /root/docker -xdev -maxdepth 5 -type d -iname '*backup*' -prune -print0 2>/dev/null)
section "Journal disk usage"
journalctl --disk-usage || warn "Journal usage unavailable"
section "Supabase PostgreSQL"
if [[ ! -d "$compose_dir" ]]; then critical "Compose directory missing: $compose_dir"; exit "$status"; fi
cd "$compose_dir" || exit 2
psql() { docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
if ! psql <<'SQL'
BEGIN READ ONLY;
SET LOCAL statement_timeout = '15s';
SELECT version();
SELECT datname, pg_size_pretty(pg_database_size(datname)) AS size
FROM pg_database ORDER BY pg_database_size(datname) DESC;
SELECT name, setting, unit FROM pg_settings WHERE name IN
('max_wal_size','min_wal_size','max_slot_wal_keep_size','wal_keep_size','archive_mode','autovacuum','logging_collector','max_connections');
SELECT slot_name, slot_type, active, wal_status,
pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(),restart_lsn)) AS retained_wal
FROM pg_replication_slots;
SELECT schemaname, pg_size_pretty(sum(pg_total_relation_size(relid))) AS size
FROM pg_stat_user_tables GROUP BY schemaname ORDER BY sum(pg_total_relation_size(relid)) DESC;
SELECT schemaname, relname, pg_size_pretty(pg_total_relation_size(relid)) AS size,
n_live_tup, n_dead_tup, last_autovacuum
FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 25;
SELECT schemaname, relname, n_dead_tup, n_live_tup, last_autovacuum
FROM pg_stat_user_tables WHERE n_dead_tup > 10000 ORDER BY n_dead_tup DESC LIMIT 15;
SELECT archived_count, failed_count, last_failed_time FROM pg_stat_archiver;
SELECT state, count(*) FROM pg_stat_activity GROUP BY state;
SELECT pid, state, now()-xact_start AS age FROM pg_stat_activity
WHERE xact_start < now()-interval '5 minutes' AND pid <> pg_backend_pid()
ORDER BY xact_start LIMIT 10;
ROLLBACK;
SQL
then critical "PostgreSQL audit failed"; exit "$status"; fi
wal=$(psql -Atc 'SELECT coalesce(sum(size),0)::bigint FROM pg_ls_waldir()') || { critical "Cannot measure WAL"; exit "$status"; }
printf 'WAL bytes: %s\n' "$wal"
if [[ "$wal" =~ ^[0-9]+$ ]]; then
  if (( wal >= 2147483648 )); then critical "WAL >= 2 GiB"
  elif (( wal >= 1073741824 )); then warn "WAL >= 1 GiB"; fi
else critical "Unexpected WAL measurement"; fi
slots=$(psql -Atc "SELECT count(*) FROM pg_replication_slots WHERE pg_wal_lsn_diff(pg_current_wal_lsn(),restart_lsn) >= 536870912") || { critical "Cannot measure replication lag"; exit "$status"; }
if [[ "$slots" =~ ^[0-9]+$ ]] && (( slots > 0 )); then warn "$slots replication slots retaining >= 512 MiB each"; fi
unlimited=$(psql -Atc "SELECT setting FROM pg_settings WHERE name='max_slot_wal_keep_size'") || { critical "Cannot read WAL retention limit"; exit "$status"; }
[[ "$unlimited" != "-1" ]] || warn "Replication slot WAL retention is unlimited; review active consumers before changing"
section "Result"
printf 'Exit code: %s (0 healthy thresholds, 1 warning, 2 critical)\n' "$status"
exit "$status"
