#!/usr/bin/env bash
# One-time setup on an Ubuntu 22.04/24.04 VPS (e.g. Hostinger). Run as a sudo user from the repo root.
# Everything installed here is free and open source.
set -euo pipefail

sudo apt-get update
sudo apt-get install -y postgresql postgresql-contrib postgis nginx certbot python3-certbot-nginx
if ! command -v node >/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
sudo npm install -g pm2

# Database and user (prompted password goes into DATABASE_URL in .env.local).
read -rsp "New Postgres password for user 'mapboard': " DBPASS; echo
sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'mapboard') THEN
    CREATE ROLE mapboard LOGIN PASSWORD '${DBPASS}';
  END IF;
END \$\$;
SQL
sudo -u postgres createdb -O mapboard mapboard 2>/dev/null || true
sudo -u postgres psql -d mapboard -c 'CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS pgcrypto;'

[ -f .env.local ] || cp .env.example .env.local
echo "Now edit .env.local: DATABASE_URL=postgres://mapboard:<password>@localhost:5432/mapboard, ADMIN_TOKEN, UPI_VPA, PUBLIC_URL"
echo "Then run: npm ci && npm run db:migrate && npm run db:seed && npm run build && pm2 start deploy/ecosystem.config.cjs && pm2 save && pm2 startup"
echo "Set EVENT_SECRET in .env.local to: $(openssl rand -hex 32)"
echo "Cron (crontab -e):"
echo "  30 3 * * 1 cd $(pwd) && npm run report:weekly >> /var/log/mapboard-weekly.log 2>&1"
echo "  15 21 * * * cd $(pwd) && npm run daily >> /var/log/mapboard-daily.log 2>&1"
