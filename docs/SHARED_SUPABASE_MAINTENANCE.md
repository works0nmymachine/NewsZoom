# Shared Craftstudio Supabase maintenance

This runbook applies to the shared VPS, not the hosted TripForge projects. The audit is read-only and has no network notification dependency. Do not execute it via the public web app or grant the app/deploy user unrestricted root access.

## First server session
From a trusted checkout of this repository, as root:
```bash
bash scripts/supabase-host-audit.sh
```
The default Compose directory is /root/docker/webapps/infrastructure/supabase. Override with SUPABASE_COMPOSE_DIR if needed. Exit codes: 0 = thresholds not exceeded, 1 = warning, 2 = critical. A successful result is not proof of recoverability or absence of all bloat.

Review free disk and inodes, RAM/swap, Docker image/build cache usage, log policies, backup directories, WAL size/retention, slot lag, table sizes, dead tuples, archiver errors and old transactions. Dead tuple counts are estimates, not measured bloat. Take a second measurement after 24 hours to establish growth. Verify off-host backups and perform an isolated restore test before any destructive cleanup.

## Safe recurring reporting
After the initial audit succeeds, install the audited script as root:
```bash
install -o root -g root -m 0750 scripts/supabase-host-audit.sh /usr/local/sbin/craftstudio-supabase-audit
```
Create /etc/systemd/system/craftstudio-supabase-audit.service:
```ini
[Unit]
Description=Read-only shared Supabase host audit
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/craftstudio-supabase-audit
TimeoutStartSec=180
UMask=0077
```
Create /etc/systemd/system/craftstudio-supabase-audit.timer:
```ini
[Unit]
Description=Hourly shared Supabase host audit
[Timer]
OnCalendar=hourly
Persistent=true
[Install]
WantedBy=timers.target
```
Run systemctl daemon-reload, systemctl start craftstudio-supabase-audit.service, inspect journalctl -u craftstudio-supabase-audit.service -n 100, then enable --now the timer with systemctl. Warning/critical exits intentionally mark the service failed; connect a separate external notification channel and a heartbeat before relying on alerts. Limit journal retention after inspecting existing journald settings. The full audit is hourly because disk scans and Docker stats are heavier than simple metrics; use a separate lightweight 5-minute WAL/disk check if required.

## Changes requiring live review
- WAL: inspect active and inactive slots, lag, archive health, and actual Postgres version. max_wal_size is not a hard limit. A finite max_slot_wal_keep_size may invalidate a lagging slot; do not set it until the consumers and recovery procedure are known. Never manually remove pg_wal files or drop a replication slot blindly.
- Docker: review every existing container and the daemon configuration. NewsZoom already has log caps. For other json-file containers, propose max-size 10m and max-file 3. Preserve existing daemon configuration; recreate affected containers deliberately, with a maintenance window where required.
- Storage: review existing Docker images, builder cache, volumes and bind mounts. Never run docker system prune --volumes on the shared host. Keep rollback images and persistent volumes.
- Backups: NewsZoom deploy now writes dumps atomically and, only after successful health checks, retains at least the newest five nonempty automatic pre-deploy dumps plus all generated in the last seven days. Manual backups are untouched. This is not a full database or offsite backup policy. Review all other app backup directories and preserve recovery copies before cleanup.
- Database: assess autovacuum, long transactions, app-specific retention, and schema/table growth. Do not run VACUUM FULL or change/delete application data without evaluating locks, extra disk space, and product requirements.
- No changes to the hosted Supabase databases are required for this work.

References: https://www.postgresql.org/docs/current/runtime-config-replication.html and https://docs.docker.com/engine/logging/configure/
