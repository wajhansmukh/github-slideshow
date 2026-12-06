# Deploying KinGuard on a rented server (Google Cloud)

One small VM runs everything: the database (private), the API, and the parent web dashboard with automatic HTTPS (Caddy + Let's Encrypt).

## 1. What you need
- A Google account with billing enabled (card required; new accounts usually get free trial credit — check the current offer on the Google Cloud site).
- A domain or subdomain, e.g. `kids.yourname.com`. Any registrar works; Google Cloud Domains or Cloudflare are fine. A free dynamic-DNS name (e.g. DuckDNS) also works for testing.
- HTTPS is required: the Android and Windows agents connect with `wss://`/`https://`.

## 2. Create the VM (Google Cloud Console)
1. Go to console.cloud.google.com → create a project (e.g. `kinguard`).
2. Compute Engine → VM instances → **Create instance**:
   - **Region:** `me-central1` (Doha) — the closest Google region to the UAE. (`me-central2` Dammam also works.)
   - **Machine type:** `e2-small` (2 vCPU shared, 2 GB RAM) is enough for one family. `e2-micro` (1 GB) works but building the images on it is slow.
   - **Boot disk:** Ubuntu 24.04 LTS, 20 GB balanced disk.
   - **Firewall:** tick *Allow HTTP traffic* and *Allow HTTPS traffic*.
3. VPC network → IP addresses → **Reserve** the VM's external IP as *static* (otherwise it can change on restart).

Cost: an `e2-small` plus disk and a static IP is roughly in the tens of US dollars per month; check the Google Cloud pricing calculator for `me-central1` before creating it. Set a **budget alert** (Billing → Budgets & alerts) e.g. at $30.

## 3. Point your domain at the VM
At your DNS provider create an **A record**: `kids.yourname.com → <VM static IP>`. Wait until `ping kids.yourname.com` shows that IP.

## 4. Install (about 10 minutes)
In the console click **SSH** on the VM, then:
```bash
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/<you>/github-slideshow.git
cd github-slideshow && git checkout claude/parental-monitoring-research-a3w6p8
cd product/deploy
sudo ./setup.sh kids.yourname.com
```
The script installs Docker, creates `.env` with random secrets, builds and starts everything. Database migrations run automatically when the API starts.

Check: open `https://kids.yourname.com/health` (should return OK), then `https://kids.yourname.com` for the parent dashboard and sign up.

## 5. Connect the apps
- **Parent app (Android):** on the login screen set the server to `https://kids.yourname.com`.
- **Windows / Android child agents:** use the same server URL during pairing.

## 6. Operations
- Logs: `sudo docker compose logs -f api`
- Update after new code: `git pull && sudo docker compose up -d --build`
- **Backups** (do this): `sudo docker compose exec -T postgres pg_dump -U kinguard kinguard | gzip > backup-$(date +%F).sql.gz` — copy it off the server, or schedule it with cron. Also consider a Compute Engine disk snapshot schedule.
- Keep `.env` private; it holds the database password and the token-signing secret.
- Security: only ports 80/443 (and Google's SSH) are open; the database and API have no public ports.

## Alternatives
- **Free option for testing:** Google's always-free `e2-micro` is only offered in some US regions — it works, just with higher latency from the UAE.
- **UAE-located clouds** (for the later commercial launch, data residency): Microsoft Azure *UAE North* (Dubai), AWS *me-central-1* (UAE), Oracle Cloud Abu Dhabi/Dubai. The same `docker compose` setup runs on any of them.
- **Home server:** any always-on PC or mini PC with Docker works too, but you then need a domain plus port forwarding on your router.
