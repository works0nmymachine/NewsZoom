# Craftstudio shared Supabase — security hardening runbook

Status: repository changes prepared; live server verification and hardening pending. Apply to the self-hosted VPS only. Do not apply to hosted TripForge. The deployment scripts are not a security boundary until the root wrappers are replaced.

## 0. Preparation and rollback

Use the provider's emergency console and a second independent SSH session. Check access to both before changing anything. Reserve a maintenance window, pause GitHub deployments and take an encrypted off-host backup of PostgreSQL, roles, Supabase Storage files, configuration, SSH/sudoers and nginx. Verify sufficient free disk space. A provider snapshot alone is not a tested database backup. Do not print .env, full docker inspect output, JWT signing keys or private keys. Keep reports private (they reveal topology and policies).

On a trusted workstation obtain this exact reviewed revision from the PR, inspect the scripts, and transfer just the files to a root-owned directory on the VPS. Do not execute scripts from a deploy-writable checkout as root. The following assumes Bash and the existing paths. Root console:
```bash
umask 077
install -d -m 0700 /root/craftstudio-audit
# Transfer reviewed scripts to /root/craftstudio-audit/ from your workstation.
cd /root/craftstudio-audit
bash -n supabase-host-audit.sh
bash -n supabase-security-audit.sh
bash supabase-host-audit.sh > storage-before.txt 2>&1
bash supabase-security-audit.sh > security-before.txt 2>&1
```
The storage script intentionally exits 1/2 for warnings/critical status. Review the files locally; redact IPs, internal hostnames and any sensitive policy expressions before sharing. The security script's exit status is not a security rating. Save current nginx, sshd, sudoers and compose files in a private root-owned directory. Record image versions and currently healthy app URLs. Do not copy secret-bearing backups into a repository.

## 1. Network and firewall (critical)

Inventory listening sockets and Docker port publications:
```bash
ss -lntup
docker ps --format 'table {{.Names}}\t{{.Ports}}'
nft list ruleset
```
Confirm Hetzner cloud firewall ingress independently in the provider console. Check IPv4 and IPv6. Desired public ingress: HTTPS 443, HTTP 80 only when needed for redirect/ACME, and narrowly restricted SSH. Ports 5432, 6543 (pooler), 8000/8443 (Kong), 3000 (Studio), analytics, database metadata and all internal app ports must not be directly public unless a documented, authenticated business requirement exists. Bind nginx upstreams on loopback or use a private Docker network. Do not bind Postgres directly to the internet; use a VPN/SSH tunnel for administrators. Check whether migrations depend on external database connections before closing ports.

Apply provider firewall rules first, with console access ready. If using Cloudflare proxy, verify every origin hostname is proxied and restrict public web ingress to the current official Cloudflare IP ranges only where compatible with certificate renewal and your other sites. Do not paste an outdated CIDR list. Keep the existing deploy SSH connectivity until step 3 provides an alternative. GitHub-hosted runner addresses change; use a private authenticated deployment channel (e.g. tightly scoped VPN or trusted runner outside production) rather than blindly opening SSH to all or whitelisting stale runner ranges.

Docker published ports can bypass ordinary UFW rules; validate the Docker firewall backend and actual external reachability. Prefer removal of unnecessary published ports at source. Do not flush firewall rules or disable Docker's firewall integration. From a separate trusted machine/network test only your own server:
```bash
# Replace HOST with your server's IP; repeat against IPv6 where configured.
nmap -Pn -p 22,80,443,3000,5432,6543,8000,8443 HOST
```
Expected: only intentionally exposed services reachable. Test all app health URLs and deployments after a change. Rollback: restore prior provider firewall rule(s) and prior compose port mapping through the provider console. Do not reboot blindly.

## 2. SSH and host account isolation (critical)

```bash
sshd -T | grep -E '^(permitrootlogin|passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication|allowtcpforwarding) '
id deploy
sudo -l -U deploy
getent group docker
```
Before disabling root login, verify a separate named admin account with key-based SSH and working sudo from a second session. Ensure deploy is not in docker or sudo groups and is not able to alter any privileged script, its configuration, parent directory or PATH. Docker group membership is effectively root. Separate admin identity from each app's deployment identity. Use distinct deploy keys, revoke unused keys, disable agent forwarding, X11 and PTY for automated identities, and do not give an automation identity interactive root access.

On Debian/Ubuntu, review existing sshd drop-ins and Match blocks first. Use a root-owned drop-in containing PasswordAuthentication no, KbdInteractiveAuthentication no and PermitRootLogin no only after the alternative admin access is verified. Test `sshd -t`, check effective settings using `sshd -T` and for each identity `sshd -T -C user=NAME,host=HOST,addr=CLIENT_IP`, then reload the appropriate ssh/sshd service (do not restart the server). Keep existing SSH sessions open until both admin and deployment logins succeed. Rollback: remove the new drop-in or restore the original config via the still-open console and reload.

## 3. Replace root-equivalent deployment design (critical)

Confirmed in NewsZoom source: /usr/local/sbin/newszoom-stack runs privileged Docker Compose against /srv/newszoom/app/docker-compose.yml, which deploy can replace. .env, release paths and their parent directories also need protection. A root-owned wrapper alone is not sufficient. Other apps using the same deploy identity must be inventoried; fixing only NewsZoom leaves other privilege paths available.

Preferred target: GitHub builds/tests immutable OCI images outside the VPS, then publishes them to a private registry. Deploy credentials should be scoped to a single app and production environment. Root-owned fixed compose files accept only an approved image digest, not a path or arbitrary flags. No host builds from deploy-controlled Dockerfiles; no root execution of repository scripts.

Migration sequence (per app):
1. List all sudo grants and wrappers; check every path with namei -l. Document current image, app port, env file, networks, volume mounts, migration command, backup command and health endpoint. Check whether any other deploy identity can modify those files.
2. Build an image in GitHub CI, test migrations against a disposable database, publish to private GHCR with minimum packages:write permission only in the publishing job. Use digest-pinned images and a read-only registry credential on the VPS. Protect the production environment and main branch. Verify the trusted workflow and image provenance before activation.
3. Create a root-owned directory outside /srv deploy trees, e.g. /etc/craftstudio/newszoom, owner root:root mode 0700; all ancestors must also be non-writable by deploy. Copy only a reviewed fixed runtime compose template there, omitting build: and all unnecessary mounts/capabilities. Keep env_file at an absolute root-owned location with mode 0600. Keep NewsZoom app and ingest on their existing intended networks initially. Image runs as non-root, with no-new-privileges and cap_drop ALL. Test these settings and resource limits before adding read-only filesystem restrictions. Docker socket must not be mounted.
4. Implement a root-owned deployment command with an explicit app allowlist and exact digest format (sha256 followed by colon and 64 lowercase hex characters); repository and Compose project/path are hardcoded. Do not accept compose paths, Docker args, commands, environment overrides or arbitrary registry names. Use fixed PATH, clean environment, absolute paths and a root-owned lock. Root records previous digest, pulls the approved digest, takes app-scoped database backup, runs the fixed migration container with a least-privileged migration role, then starts the fixed services and tests health. Never run arbitrary shell from the app repo as root. The runtime process must not be a database superuser. If migrations are not backwards compatible, image rollback alone is insufficient; plan data recovery separately.
5. Establish a trusted handoff for approved digests (manual root approval initially is acceptable). Give the new per-app deployment account only the exact root-owned activation operation via sudoers or a forced-command broker, not general docker, psql, shell, env editing or file copying as root. Validate sudoers with visudo -cf. Inspect every parent directory and file with namei -l; test negative cases using a disposable identity (wrong digest, extra arguments, alternative app, writable paths). A compromise of this app may still expose its own credentials, but must not be able to modify host privileges or read other apps' secrets.
6. Deploy one app as a canary, compare baseline HTTP status, login, CRUD, worker and rollback. Then remove the corresponding legacy wrapper's sudo grants. Repeat for all apps, including removing the shared deploy user's remaining root-equivalent permissions. Disable old keys only after each migration succeeds.

Do not simply chmod the current docker-compose.yml: the existing deploy script overwrites it, and writable ancestor directories still allow replacement. No cutover has been performed by this PR. Final fixed wrapper and image workflow need the live inventory to preserve service compatibility. If cutover fails, stop new deployments, restore the previous image via the admin console and restore data only from the verified backup if necessary; do not silently restore unsafe sudo grants.

## 4. Supabase Studio, gateway, Auth and secrets (critical)

Review current nginx routes, Kong routes and actual exposed schemas in PostgREST configuration locally; do not paste secret-bearing compose output. Restrict Studio and administrative endpoints to a VPN/private admin network or authenticated access proxy with MFA. Test that an external unauthenticated client cannot reach Studio or metadata/admin APIs. Preserve normal /auth/v1, /rest/v1, /realtime/v1, /storage/v1 and needed functions endpoints. Do not put an interactive browser challenge in front of mobile APIs.

Review Supabase .env with a local editor: no default dashboard password, database password or signing secret. Verify restrictive permissions on secrets and backups. Never print keys into logs. The public anon/publishable key is intentionally public; RLS and grants are the real authorization boundary. Legacy service_role keys bypass RLS; keep them out of web/mobile bundles and avoid sharing with ordinary apps. Inventory secret usage by name and file path (not values), including compiled artifacts, deployment logs and git history; use secret scanning. If any real secret leaked, revoke/rotate it first, then clean history. Plan coordinated JWT signing key/anon/service_role rotation for the exact Supabase version; it may invalidate sessions or break every app. Do not rotate blindly.

Auth settings: verify email confirmation, SMTP, password recovery, narrow redirect allowlists, signup/anonymous settings, rate limits and captcha where appropriate. Shared Auth means disabling signup globally may break HelpOut/EventMate guests; review app requirements first. Use server-controlled membership and app_metadata for authorization, not editable user_metadata. Add MFA for administrator accounts where supported. Verify reset links do not redirect to unrelated origins. Keep client API key handling separate from admin credentials.

## 5. Database authorization audit (critical)

Use security-before.txt to review accessible tables, row policies, role memberships, SECURITY DEFINER functions, views and writable schemas. These are candidates, not automatic vulnerabilities. Determine the actual exposed schemas; public is common, not guaranteed. Storage and Realtime policies need review as well.

For every app, document owner/membership/guest/share model and every table/function it needs. Table name prefixes are not a boundary. Check all grants inherited through PUBLIC and role memberships, not just direct grants. A role owning its tables normally bypasses RLS; ideally use separate NOLOGIN owner, narrowly scoped migration role and runtime role without BYPASSRLS, with app-level authorization or correctly configured RLS. A private schema role should not read other apps' tables, auth user secrets or administrative functions. Keep explicit exceptions documented. Check cross-schema access for each runtime role, not just NewsZoom (the script samples NewsZoom).

Fix individual tables in a reviewed migration, after backing up policies and testing against a disposable instance:
```sql
-- Illustrative ONLY, replace names and predicates with reviewed app-specific rules.
-- Do not apply to all tables in bulk.
BEGIN;
ALTER TABLE public.example ENABLE ROW LEVEL SECURITY;
CREATE POLICY example_owner_read ON public.example
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY example_owner_insert ON public.example
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY example_owner_update ON public.example
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY example_owner_delete ON public.example
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
ROLLBACK;
```
ROLLBACK is intentional for the illustration. Existing permissive policies combine with OR and may defeat new policies; review and remove only the unintended ones. Shared lists, family finance accounts, group invitations, public catalogue and guest access need different predicates. Restrict unnecessary SQL grants, including EXECUTE on SECURITY DEFINER functions. Restrict privileged functions to intended roles, fix search_path and qualify objects; check authorization inside each function. Views need invoker security where supported (PostgreSQL 15+) or restricted grants. Audit foreign tables, RPCs, Storage buckets (public/private), object policies, signed URL expiry and Realtime subscriptions. Avoid blanket GRANT/REVOKE across the shared database.

Negative tests: using two disposable non-admin accounts A and B plus anonymous and guest sessions, attempt read, create, update and delete on A's data as B, direct API access ignoring UI, cross-app requests, role/group escalation and invite expiry. Assert no data returned and no rows changed for unauthorized actions. Test expected sharing, ownership and recovery paths too. Use test records, not real finance or personal data. Record expected vs actual. Apply one app's changes at a time; rollback using reviewed previous grants/policies, not a full database restore unless necessary.

## 6. Docker, patching and supply chain (high)

Review audit for privileged mode, host networking, host PID, extra capabilities, sensitive bind mounts, Docker socket and root processes. Use per-app Docker networks where possible; shared database access does not require unrestricted peer connectivity. Keep memory and CPU limits and capped logs. Do not change Supabase container users or mounts globally; vendor images can require specific permissions. Check current Supabase release and changelog, pin compatible image versions/digests, upgrade the stack using the official procedure, back up first, validate Auth, REST, Storage, Realtime and jobs. Major PostgreSQL upgrades require a separate migration plan.

For Debian/Ubuntu, after checking OS support:
```bash
apt-get update
apt list --upgradable
apt-get -s upgrade
```
Review proposed changes, then schedule upgrades with console and rollback available. Configure unattended-upgrades for supported security updates, review its config, test with dry-run and plan reboots separately. Verify running kernel after planned reboot. If using another distro use its supported package tools. Enable GitHub 2FA, branch protection, production environment restrictions, dependency/secret scanning where available. Pin third-party Actions to reviewed commit SHAs, run npm audit on trusted dependency lockfiles, update vulnerable dependencies with tests. Do not use npm audit fix --force blindly.

## 7. Backups and availability (high)

Use the companion SHARED_SUPABASE_MAINTENANCE.md for disk/WAL/log checks. Database dump alone does not include physical Storage object files or all roles/configuration. Maintain encrypted off-host backups of the database, roles, Storage files and configuration with an independent encryption key and separate credentials. Prefer a root-only restic repository or equivalent. Keep 7 daily and 4 weekly copies as a starting policy; ensure retention meets your recovery needs. Restore into an isolated non-production environment, verify row counts, login, attachments and permissions, record backup age and recovery time. Do not delete the only recovery copy. Verify backup alerts even when Supabase is down.

## 8. Monitoring and final acceptance

Schedule lightweight disk/WAL checks, capped logs and a periodic security inventory; do not publish reports in a web dashboard accessible to ordinary users. Set external notification and heartbeat, monitor SSH/auth failures, unexpected privilege or port changes, container restart loops, patch status and backup failures. Logs must not store access tokens or passwords. Keep logs limited by rotation, with enough retention for incident investigation.

Acceptance checklist:
- [ ] Emergency access and rollback verified.
- [ ] IPv4/IPv6 external port checks pass; admin interfaces private.
- [ ] SSH key-only access; every deployment identity lacks unrestricted host privileges.
- [ ] Root-owned immutable runtime configuration for each app; legacy sudo grants removed.
- [ ] No unintended cross-app access; direct API negative tests pass.
- [ ] No leaked secrets; admin keys scoped; signup/redirects verified.
- [ ] All apps pass health, login and key workflow checks after each change.
- [ ] Supported patched OS and Supabase components.
- [ ] Encrypted off-host backup and independent restore test pass.
- [ ] Monitoring sends an external test alert.

Record evidence and dates. No audit can guarantee absolute security. This runbook is a staged plan, not an instruction to paste all commands at once.

References: https://supabase.com/docs/guides/self-hosting/docker ; https://supabase.com/docs/guides/database/postgres/row-level-security ; https://supabase.com/docs/guides/api/securing-your-api ; https://docs.docker.com/engine/network/packet-filtering-firewalls/ ; https://docs.docker.com/engine/security/ ; https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions ; https://www.postgresql.org/docs/current/ddl-rowsecurity.html
