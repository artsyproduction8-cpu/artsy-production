# Artsy Local Ops Stack (₹0 / No VPS / 10 AM–10 PM IST)

Runs **Twenty CRM**, **n8n**, and **Listmonk** locally inside Docker Desktop on Windows without conflicting with `artsy-next` (`http://localhost:3000`) or `openwa-api` (`127.0.0.1:2785`).

## Local URLs
- **Twenty CRM:** http://localhost:3100
- **n8n Automation:** http://localhost:5678
- **Listmonk Email Campaigns:** http://localhost:9000

## Automated Workflows Included
1. **`Artsy — 10 AM to 10 PM IST Auto-Sync`** (`ops-local/workflows/01-artsy-10am-10pm-sync.json`)
   - Runs every 15 minutes from 10:00 AM to 9:45 PM IST (`*/15 10-21 * * *`).
   - Pulls leads, quote requests, pending orders, and sanitized creators (`publicDisplayName`, skills, city only — never PAN/bank/IFSC) from `/api/admin/ops-sync`.
   - Adds leads to Listmonk mailing lists and syncs leads + creators to Twenty CRM (once `TWENTY_API_KEY` is added to `ops-local/.env`).
2. **`Artsy — Daytime Lead & Pending Checkout Follow-Ups`** (`ops-local/workflows/02-artsy-daytime-followups.json`)
   - Runs every 2 hours between 10:00 AM and 8:00 PM IST (`0 10,12,14,16,18,20 * * *`).
   - Triggers `/api/cron/lead-followups` to send 24h–72h reminders for incomplete checkouts and new leads via Resend.

## Optional: Connect Twenty CRM Sync (One-Time, 30 Seconds)
1. Open http://localhost:3100 and create your Twenty workspace account.
2. Go to **Settings → Developers → API keys**, create a key, and paste it into `TWENTY_API_KEY=` in `ops-local/.env`.
3. Run `docker compose up -d n8n` from `ops-local/` so n8n picks up the key.

## Switching From Local `artsy-next` to Live Production URL
In `ops-local/.env`, change:
`ARTSY_BASE_URL=https://artsyproduction.com`
(Make sure `OPS_SYNC_SECRET` and `CRON_SECRET` match your Vercel environment variables), then run `docker compose up -d n8n`.

## Auto-Start on Windows Boot
- Docker Desktop `AutoStart` is enabled (`settings-store.json`) and a Windows logon task **`ArtsyLocalOpsAutoStart`** runs `ops-local/auto-start.ps1` automatically whenever you sign into Windows.
- To disable auto-start later:
```powershell
Unregister-ScheduledTask -TaskName "ArtsyLocalOpsAutoStart" -Confirm:$false
```

## Common Commands
Run from `ops-local/`:
```powershell
# Re-run automated Listmonk + n8n provisioning
node setup-automation.mjs

# Start all services in background
docker compose up -d

# Check status and RAM usage
docker compose ps
docker stats --no-stream

# Stop containers (preserves all data)
docker compose stop

# Completely remove containers and volumes
docker compose down -v
```
